# -*- coding: utf-8 -*-
"""
Mirror company_os workbooks into the Command Center's PocketBase collections.
The Excel files in data/company_os stay the source of truth (per
sales-relationships-and-pr/crm/INDEX.md); this script re-mirrors them:

  crm       6 contact workbooks -> crm_records (single-workbook model: the row
            owns identity, research, and live relationship state)
  captable  money/corporate/cap-table.xlsx -> cap_table_entries
  payroll   money/payroll/**  -> payroll_entries   (xlsx parsed; PDFs as file rows)
  reimb     money/reimbursements/** -> reimbursement_entries
  finplan   financial-planning forecast -> financial_plan
  support   operations/customer-support/cases.xlsx -> support_cases
  loops     operations/operating-loops/loop-*.md frontmatter -> loops
            (semantic fields only; the app-owned `layout` JSON is never sent,
            so card positions survive re-imports)

Sync semantics: UPSERT by natural key + delete-missing (stable record ids, no
empty-table flicker). If any workbook in a section fails to parse (e.g. locked
by Excel), that section still upserts what it parsed but NEVER deletes, so a
transient lock can't wipe the mirror.

Watcher mode: --if-changed compares each section's file mtimes+sizes against
data/workbook_import_state.json and skips untouched sections (fast exit). The
scheduler runs this every couple of minutes so workbook edits reflect in the
app without any manual step.

Writes go through the native PB API with the X-A2App-Token header. Always
exits 0 and prints a single JSON summary as the LAST line so hooks can parse it.

Usage: python import_company_data.py [--app-root PATH] [--base URL]
                                     [--only a,b] [--if-changed]
"""
import argparse
import datetime
import json
import urllib.request
import urllib.error
import re
import time
import warnings
from pathlib import Path

warnings.filterwarnings("ignore")

# PocketBase rate-limits /api/collections/ to 1200 requests a minute; a 429 is
# retried every 5s for up to one full window before it counts as an error.
RATE_LIMIT_RETRIES = 12
RATE_LIMIT_WAIT_S = 5

TRACKS = {
    "01-investors-seed-us": "money/crm/investors-crm.xlsx",
    "02-leads-craftbot-live": "sales-relationships-and-pr/crm/workbooks/craftbot-live-craftos-leads-users-crm.xlsx",
    "03-developers-oss": "sales-relationships-and-pr/crm/workbooks/developers-contributors-integrators-crm.xlsx",
    "04-creators-commission": "growth/crm/content-creators-affiliate-partners-crm.xlsx",
    "05-collaborators-reach": "sales-relationships-and-pr/crm/workbooks/strategic-partners-collaborators-crm.xlsx",
    "06-enterprise-direct": "sales-relationships-and-pr/crm/workbooks/ai-automation-services-sales-crm.xlsx",
}

# Contact-workbook header -> crm_records field. Unmapped headers go to `extra`.
CONTACT_MAP = {
    "Candidate ID": "record_id",
    "Name": "name",
    "Organization": "organization",
    "Role / Persona": "role",
    "Market": "market",
    "Priority": "priority",
    "Status": "status",
    "Contact Path / Handle": "contact_path",
    "Source URL": "source_url",
    "Secondary Source URL": "secondary_url",
    "Qualification Score (0-25)": "qual_score",
    "Evidence Score (0-5)": "evidence_score",
    "Reachability Score (0-5)": "reach_score",
    "Primary Outreach Channel": "outreach_channel",
    "Warm Path / Contact Route": "warm_path",
    "Why It Fits": "why_fit",
    "Owner": "owner",
    "Verified Date": "verified_date",
    "Next Review Date": "next_review_date",
    "Last Contact Date": "last_contact",
    "Relationship Outcome": "outcome",
    "Next Action": "next_action",
    "Next Action Date": "next_action_date",
    "Email": "email",
    "Do Not Contact": "do_not_contact",
    "Notes": "notes",
}
NUM_FIELDS = {"qual_score", "evidence_score", "reach_score"}
MONTHS = {m.lower(): i + 1 for i, m in enumerate(
    ["January", "February", "March", "April", "May", "June",
     "July", "August", "September", "October", "November", "December"])}


def cell(v):
    if v is None:
        return ""
    if isinstance(v, (datetime.datetime, datetime.date)):
        return v.strftime("%Y-%m-%d")
    return v


def s(v):
    v = cell(v)
    return v if isinstance(v, str) else str(v)


def n(v):
    try:
        if v is None or v == "":
            return 0
        return float(v)
    except Exception:
        return 0


class PB:
    """Native PocketBase API client with upsert-by-natural-key sync."""

    def __init__(self, base, token):
        self.base = base.rstrip("/")
        self.token = token
        self.errors = []

    def req(self, method, path, body=None):
        url = self.base + path
        data = json.dumps(body).encode("utf-8") if body is not None else None
        for attempt in range(RATE_LIMIT_RETRIES + 1):
            r = urllib.request.Request(url, data=data, method=method)
            r.add_header("X-A2App-Token", self.token)
            if data is not None:
                r.add_header("Content-Type", "application/json")
            try:
                with urllib.request.urlopen(r, timeout=30) as resp:
                    return json.loads(resp.read().decode("utf-8") or "{}")
            except urllib.error.HTTPError as e:
                # PocketBase's rate limit (per IP, shared with the app's UI)
                # answers 429. Wait the window out: failing here fails the
                # section, and a failed section re-PATCHes every row next tick.
                if e.code == 429 and attempt < RATE_LIMIT_RETRIES:
                    time.sleep(RATE_LIMIT_WAIT_S)
                    continue
                detail = e.read().decode("utf-8", "replace")[:300]
                self.errors.append(f"{method} {path} -> {e.code} {detail}")
                return None
            except Exception as e:  # noqa: BLE001
                self.errors.append(f"{method} {path} -> {e}")
                return None

    def list_all(self, coll, fields):
        out = []
        page = 1
        f = ",".join(["id"] + fields)
        while True:
            resp = self.req("GET", f"/api/collections/{coll}/records?perPage=500&page={page}&fields={f}")
            items = (resp or {}).get("items") or []
            out.extend(items)
            if len(items) < 500:
                break
            page += 1
        return out

    def sync(self, coll, key_fields, rows, allow_delete=True, protect=None):
        """Upsert `rows` by natural key; delete DB rows whose key is gone.

        protect=(field, value): rows where the DB record's `field` equals
        `value` are app-owned — they are never deleted and never patched by
        the import (e.g. reimbursements submitted in the app)."""
        fetch = list(key_fields) + ([protect[0]] if protect else [])
        existing = self.list_all(coll, fetch)
        by_key = {}
        protected_ids = set()
        for e in existing:
            k = tuple(str(e.get(kf) or "") for kf in key_fields)
            by_key[k] = e["id"]
            if protect and str(e.get(protect[0]) or "") == protect[1]:
                protected_ids.add(e["id"])
        seen = set()
        created = updated = deleted = 0
        for row in rows:
            k = tuple(str(row.get(kf) or "") for kf in key_fields)
            if k in seen:
                self.errors.append(f"{coll}: duplicate natural key {k} — skipped")
                continue
            seen.add(k)
            if k in by_key:
                if by_key[k] in protected_ids:
                    continue
                if self.req("PATCH", f"/api/collections/{coll}/records/{by_key[k]}", row) is not None:
                    updated += 1
            else:
                if self.req("POST", f"/api/collections/{coll}/records", row) is not None:
                    created += 1
        if allow_delete:
            for k, rid in by_key.items():
                if k not in seen and rid not in protected_ids:
                    if self.req("DELETE", f"/api/collections/{coll}/records/{rid}") is not None:
                        deleted += 1
        return {"upserted": created + updated, "created": created, "deleted": deleted}


def sheet_rows(ws):
    return list(ws.iter_rows(values_only=True))


# ------------------------------------------------------------------ parsers --
# Each parser returns (rows_by_collection, parse_ok). parse_ok=False means at
# least one source file could not be read -> the caller must not delete-missing.

def parse_crm(root, now, errors):
    from openpyxl import load_workbook
    records = []
    ok = True

    for track, rel in TRACKS.items():
        path = root / rel
        if not path.exists():
            errors.append(f"missing workbook {rel}")
            ok = False
            continue
        try:
            wb = load_workbook(path, read_only=True, data_only=True)
        except Exception as e:  # noqa: BLE001
            errors.append(f"open {rel}: {e}")
            ok = False
            continue
        ws = wb["People & Organizations"] if "People & Organizations" in wb.sheetnames else wb.worksheets[0]
        rows = sheet_rows(ws)
        wb.close()
        if not rows:
            continue
        hdr = [s(h).strip() for h in rows[0]]
        for raw in rows[1:]:
            row = {"track": track, "source_file": rel, "imported_at": now, "extra": {}}
            empty = True
            for i, h in enumerate(hdr):
                if not h or i >= len(raw):
                    continue
                v = raw[i]
                if v is None or v == "":
                    continue
                empty = False
                f = CONTACT_MAP.get(h)
                if f in NUM_FIELDS:
                    row[f] = n(v)
                elif f:
                    row[f] = s(v)
                else:
                    row["extra"][h] = s(v)
            if empty or not row.get("record_id"):
                continue
            records.append(row)
    return {"crm_records": records}, ok


def parse_captable(root, now, errors):
    from openpyxl import load_workbook
    out = []
    path = root / "money/corporate/cap-table.xlsx"
    if not path.exists():
        errors.append("missing cap-table.xlsx")
        return {"cap_table_entries": []}, False
    try:
        wb = load_workbook(path, read_only=True, data_only=True)
    except Exception as e:  # noqa: BLE001
        errors.append(f"open cap-table.xlsx: {e}")
        return {"cap_table_entries": []}, False

    if "CapTable" in wb.sheetnames:
        in_table = False
        for raw in sheet_rows(wb["CapTable"]):
            a = s(raw[0]).strip() if raw else ""
            if a == "Holder":
                in_table = True
                continue
            if not in_table or not a or a in ("TOTAL", "Check"):
                if a == "TOTAL":
                    in_table = False
                continue
            out.append({
                "kind": "holder", "holder": a, "label": "", "entity_type": s(raw[1]), "category": s(raw[2]),
                "common": n(raw[3]), "seed_pref": n(raw[4]), "options_fd": n(raw[5]),
                "warrants_fd": n(raw[6]), "total_basic": n(raw[7]), "pct_basic": n(raw[8]),
                "total_fd": n(raw[9]), "pct_fd": n(raw[10]), "notes": s(raw[11]) if len(raw) > 11 else "",
                "imported_at": now,
            })

    if "Financing_Model" in wb.sheetnames:
        section = "financing_input"
        for raw in sheet_rows(wb["Financing_Model"]):
            a = s(raw[0]).strip() if raw else ""
            if a == "Inputs":
                section = "financing_input"
                continue
            if a == "Outputs":
                section = "financing_output"
                continue
            if not a or a == "Financing Model" or len(raw) < 2 or raw[1] is None:
                continue
            v = raw[1]
            row = {"kind": section, "label": a, "holder": "", "imported_at": now}
            if isinstance(v, (int, float)):
                row["value_num"] = float(v)
            else:
                row["value_text"] = s(v)
            out.append(row)
    wb.close()
    return {"cap_table_entries": out}, True


def parse_payslip(path):
    from openpyxl import load_workbook
    wb = load_workbook(path, read_only=True, data_only=True)
    rows = sheet_rows(wb.worksheets[0])
    wb.close()
    out = {}
    for raw in rows:
        if not raw or raw[0] is None:
            continue
        label = s(raw[0])
        val = next((v for v in raw[1:] if v is not None), None)
        if "氏名" in label:
            out["employee"] = s(val)
        elif "支給日" in label:
            out["pay_date"] = s(val)
        elif "基本給" in label:
            out["base_salary"] = n(val)
        elif "通勤手当" in label:
            out["allowance"] = n(val)
        elif "総支給額" in label:
            out["total_earnings"] = n(val)
        elif "所得税" in label:
            out["income_tax"] = n(val)
        elif "住民税" in label:
            out["resident_tax"] = n(val)
        elif "社会保険" in label:
            out["social_insurance"] = n(val)
        elif "控除合計" in label:
            out["total_deductions"] = n(val)
        elif "差引支給額" in label:
            out["net_pay"] = n(val)
        elif "備考" in label:
            out["notes"] = s(val)
    return out


def period_from(parts):
    year = month = None
    for p in parts:
        if re.fullmatch(r"20\d\d", p):
            year = p
        if p.lower() in MONTHS:
            month = MONTHS[p.lower()]
    return f"{year}-{month:02d}" if year and month else ""


def parse_payroll(root, now, errors):
    base = root / "money/payroll"
    out = []
    ok = True
    if not base.exists():
        return {"payroll_entries": []}, True
    for f in sorted(base.rglob("*")):
        if not f.is_file() or "templates" in f.parts:
            continue
        rel = f.relative_to(root).as_posix()
        period = period_from(f.relative_to(base).parts)
        if f.suffix.lower() == ".xlsx":
            try:
                data = parse_payslip(f)
            except Exception as e:  # noqa: BLE001
                errors.append(f"payslip parse {rel}: {e}")
                ok = False
                continue
            emp = data.get("employee") or f.stem.replace("payslip-", "").replace("salary-slip-", "").title()
            row = {"period": period, "employee": emp, "currency": "JPY", "file": rel, "imported_at": now}
            row.update({k: v for k, v in data.items() if k != "employee"})
        elif f.suffix.lower() == ".pdf":
            row = {"period": period, "employee": "", "currency": "JPY", "file": rel,
                   "notes": "PDF payslip — open the file (not parsed)", "imported_at": now}
        else:
            continue
        out.append(row)
    return {"payroll_entries": out}, ok


def parse_claim(path):
    from openpyxl import load_workbook
    wb = load_workbook(path, read_only=True, data_only=True)
    rows = sheet_rows(wb.worksheets[0])
    wb.close()
    out = {"items": []}
    in_items = False
    for raw in rows:
        if not raw:
            continue
        label = s(raw[0])
        val = next((v for v in raw[1:] if v is not None), None)
        joined = " ".join(s(v) for v in raw if v is not None)
        if "申請者" in label:
            out["employee"] = s(val)
        elif "部署" in label:
            out["department"] = s(val)
        elif "申請日" in label:
            out["submitted"] = s(val)
        elif "期間" in label:
            out["period"] = s(val)
        elif "目的" in label:
            out["purpose"] = s(val)
        elif "日付" in label and "区分" in joined:
            in_items = True
            continue
        elif "合計" in joined and not label.startswith("承認"):
            nums = [v for v in raw if isinstance(v, (int, float))]
            if nums:
                out["total"] = float(nums[-1])
            in_items = False
        elif in_items and any(v is not None for v in raw):
            out["items"].append({
                "date": s(raw[0]), "category": s(raw[1]).strip(), "description": s(raw[2]),
                "from": s(raw[3]), "to": s(raw[4]), "amount": n(raw[5]),
                "notes": s(raw[6]) if len(raw) > 6 else "",
            })
    if "total" not in out:
        out["total"] = sum(i["amount"] for i in out["items"])
    return out


def parse_reimb(root, now, errors):
    """money/reimbursements/**: one row per xlsx claim form; receipt files
    (pdf/images) in the SAME folder attach to that claim as receipt refs.
    A folder holding receipts but no claim form yields one row per receipt so
    nothing disappears from the app. `status` is deliberately NOT in the
    payload: it is app-managed workflow state (approve/reject in Money >
    Reimbursements) and must survive re-imports untouched."""
    base = root / "money/reimbursements"
    out = []
    ok = True
    if not base.exists():
        return {"reimbursement_entries": []}, True
    receipt_exts = {".pdf", ".png", ".jpg", ".jpeg", ".webp", ".gif"}
    claims_by_dir = {}
    receipts_by_dir = {}
    for f in sorted(base.rglob("*")):
        if not f.is_file() or "templates" in f.parts:
            continue
        rel = f.relative_to(root).as_posix()
        if f.suffix.lower() == ".xlsx":
            try:
                data = parse_claim(f)
            except Exception as e:  # noqa: BLE001
                errors.append(f"claim parse {rel}: {e}")
                ok = False
                continue
            row = {"claim_key": rel, "currency": "JPY", "file": rel,
                   "origin": "repo", "receipts": [], "imported_at": now}
            row.update(data)
            claims_by_dir[f.parent] = row
            out.append(row)
        elif f.suffix.lower() in receipt_exts:
            receipts_by_dir.setdefault(f.parent, []).append({
                "file": rel, "name": f.name,
                "kind": "file" if f.suffix.lower() == ".pdf" else "image",
                "parts": f.relative_to(base).parts,
            })
    for parent, refs in receipts_by_dir.items():
        clean = [{"file": r["file"], "name": r["name"], "kind": r["kind"]} for r in refs]
        if parent in claims_by_dir:
            claims_by_dir[parent]["receipts"] = clean
        else:
            for r in refs:
                out.append({"claim_key": r["file"], "purpose": "Receipt without claim form",
                            "currency": "JPY", "file": r["file"], "total": 0, "items": [],
                            "origin": "repo",
                            "receipts": [{"file": r["file"], "name": r["name"], "kind": r["kind"]}],
                            "period": period_from(r["parts"]), "imported_at": now})
    return {"reimbursement_entries": out}, ok


def parse_finplan(root, now, errors):
    from openpyxl import load_workbook
    models = root / "money/financial-planning/models"
    # The plan is the workbook that HAS the sheets read below. Other models in
    # this folder (e.g. unit-economics options) are not forecasts; taking the
    # first file by name once picked one of those and emptied the plan.
    # Excel's "~$" lock files are not workbooks.
    wb = None
    for path in sorted(models.glob("*.xlsx")) if models.exists() else []:
        if path.name.startswith("~$"):
            continue
        try:
            candidate = load_workbook(path, read_only=True, data_only=True)
        except Exception as e:  # noqa: BLE001
            errors.append(f"open {path.name}: {e}")
            return {"financial_plan": []}, False
        if "Monthly Forecast" in candidate.sheetnames:
            wb = candidate
            break
        candidate.close()
    if wb is None:
        errors.append("no financial-planning model xlsx with a Monthly Forecast sheet")
        return {"financial_plan": []}, False
    out = []

    if "Monthly Forecast" in wb.sheetnames:
        for raw in sheet_rows(wb["Monthly Forecast"]):
            if not raw or not isinstance(raw[0], (datetime.datetime, datetime.date)):
                continue
            vals = [n(raw[i]) if i < len(raw) else 0 for i in range(15)]
            out.append({
                "kind": "month", "month": raw[0].strftime("%Y-%m"), "name": "",
                "mrr_usd": vals[1], "revenue_jpy": vals[2], "cost_of_sales": vals[3],
                "gross_profit": vals[4], "personnel": vals[5], "statutory": vals[6],
                "professional": vals[7], "business_operating": vals[8], "total_opex": vals[9],
                "op_profit": vals[10], "vc_funding": vals[11], "interest": vals[12],
                "net_cash_flow": vals[13], "opening_cash": vals[14], "imported_at": now,
            })

    if "Assumptions" in wb.sheetnames:
        started = False
        for raw in sheet_rows(wb["Assumptions"]):
            a = s(raw[0]).strip() if raw else ""
            if a == "Assumption":
                started = True
                continue
            if not started or not a:
                continue
            out.append({"kind": "assumption", "name": a, "month": "", "value": s(raw[1]),
                        "unit": s(raw[2]), "source": s(raw[3]),
                        "status": s(raw[4]) if len(raw) > 4 else "", "imported_at": now})
    wb.close()
    return {"financial_plan": out}, True


def parse_support(root, now, errors):
    from openpyxl import load_workbook
    path = root / "operations/customer-support/cases.xlsx"
    if not path.exists():
        return {"support_cases": []}, True
    try:
        wb = load_workbook(path, read_only=True, data_only=True)
    except Exception as e:  # noqa: BLE001
        errors.append(f"open cases.xlsx: {e}")
        return {"support_cases": []}, False
    rows = sheet_rows(wb.worksheets[0])
    wb.close()
    out = []
    if not rows:
        return {"support_cases": []}, True
    hdr = [s(h).strip() for h in rows[0]]
    idx = {h: i for i, h in enumerate(hdr)}
    field = {
        "ID": "case_id", "Account ID": "account_id", "Product": "product",
        "Reported Date": "reported_date", "Problem": "problem", "Priority": "priority",
        "Owner": "owner", "Status": "status", "Next Action": "next_action",
        "Due Date": "due_date", "Resolution": "resolution", "Source": "source",
        "Evidence Date": "evidence_date",
    }
    for raw in rows[1:]:
        if not any(v not in (None, "") for v in raw):
            continue
        row = {"imported_at": now}
        for h, f in field.items():
            i = idx.get(h)
            if i is not None and i < len(raw):
                row[f] = s(raw[i])
        if row.get("case_id"):
            out.append(row)
    return {"support_cases": out}, True


def _loop_time(v):
    """Coerce a frontmatter cadence time to HH:MM. PyYAML parses unquoted
    times like 10:00 as sexagesimal ints (600), so both forms arrive here."""
    if isinstance(v, int):
        return f"{(v // 60) % 24:02d}:{v % 60:02d}"
    m = re.fullmatch(r"(\d{1,2}):(\d{2})", s(v).strip())
    if not m:
        return "09:00"
    return f"{int(m.group(1)) % 24:02d}:{m.group(2)}"


def _instruction_block(body, section):
    """First fenced code block under the '## <section>' heading the loop's
    frontmatter explicitly declares (instruction_section). No prose sniffing."""
    if not section:
        return ""
    lines = body.split("\n")
    try:
        start = lines.index("## " + section)
    except ValueError:
        return ""
    buf = []
    in_fence = False
    for line in lines[start + 1:]:
        if line.startswith("## ") and not in_fence:
            break
        if line.startswith("```"):
            if in_fence:
                return "\n".join(buf)
            in_fence = True
            continue
        if in_fence:
            buf.append(line)
    return "\n".join(buf)


def parse_loops(root, now, errors):
    import yaml
    out = []
    ok = True
    ldir = root / "operations/operating-loops"
    if not ldir.exists():
        errors.append("missing operations/operating-loops")
        return {"loops": []}, False
    for path in sorted(ldir.glob("loop-*.md")):
        try:
            text = path.read_text(encoding="utf-8")
        except Exception as e:  # noqa: BLE001
            errors.append(f"read {path.name}: {e}")
            ok = False
            continue
        if not text.startswith("---\n"):
            errors.append(f"{path.name}: no frontmatter — skipped")
            ok = False
            continue
        try:
            end = text.index("\n---\n", 4)
        except ValueError:
            errors.append(f"{path.name}: unterminated frontmatter")
            ok = False
            continue
        try:
            fm = yaml.safe_load(text[4:end]) or {}
        except Exception as e:  # noqa: BLE001
            errors.append(f"{path.name}: yaml: {e}")
            ok = False
            continue
        body = text[end + 5:].lstrip("\n")

        steps = []
        for st in fm.get("steps") or []:
            if not isinstance(st, dict):
                continue
            sid = s(st.get("id")).strip()
            if not sid:
                continue
            kind = s(st.get("kind")).strip() or "read"
            steps.append({
                "id": sid,
                "title": s(st.get("title")).strip() or sid,
                "kind": kind,
                "owner": s(st.get("owner")).strip() or ("founder" if kind == "gate" else "agent"),
            })

        cadence = []
        for c in fm.get("cadence") or []:
            if not isinstance(c, dict):
                continue
            entry = {"time": _loop_time(c.get("time")), "scope": s(c.get("scope")).strip() or "full"}
            if c.get("daily"):
                entry["daily"] = True
            elif c.get("monthly_day") is not None:
                try:
                    entry["monthly_day"] = int(c.get("monthly_day"))
                except Exception:  # noqa: BLE001
                    continue
            elif s(c.get("weekday")).strip():
                entry["weekday"] = s(c.get("weekday")).strip().lower()
            else:
                continue
            cadence.append(entry)

        key = s(fm.get("loop")).strip() or path.stem
        out.append({
            "loop_key": key,
            "number": n(fm.get("number")),
            "name": s(fm.get("name")).strip() or key,
            "agent": s(fm.get("agent")).strip() or "agent",
            "activation": s(fm.get("activation")).strip() or "active",
            "activation_condition": s(fm.get("activation_condition")).strip(),
            "cadence": cadence,
            "state_refs": [s(x).strip() for x in (fm.get("state") or []) if s(x).strip()],
            "steps": steps,
            "instruction": _instruction_block(body, s(fm.get("instruction_section")).strip()),
            "body_md": body,
            "source_file": f"operations/operating-loops/{path.name}",
            "imported_at": now,
        })
    return {"loops": out}, ok


# Section -> (parser, {collection: natural-key fields}, watched paths builder)
SECTIONS = {
    "crm": (parse_crm, {"crm_records": ["track", "record_id"]}),
    "captable": (parse_captable, {"cap_table_entries": ["kind", "holder", "label"]}),
    "payroll": (parse_payroll, {"payroll_entries": ["file"]}),
    "reimb": (parse_reimb, {"reimbursement_entries": ["claim_key"]}),
    "finplan": (parse_finplan, {"financial_plan": ["kind", "month", "name"]}),
    "support": (parse_support, {"support_cases": ["case_id"]}),
    "loops": (parse_loops, {"loops": ["loop_key"]}),
}

# App-owned rows the importer must never touch: (field, value) per collection.
PROTECTED = {
    "reimbursement_entries": ("origin", "app"),
}


def watched_files(root, section):
    """Files whose mtime/size gate the section in --if-changed mode."""
    if section == "crm":
        return [root / rel for rel in TRACKS.values()]
    if section == "captable":
        return [root / "money/corporate/cap-table.xlsx"]
    if section == "payroll":
        return list((root / "money/payroll").rglob("*")) if (root / "money/payroll").exists() else []
    if section == "reimb":
        return list((root / "money/reimbursements").rglob("*")) if (root / "money/reimbursements").exists() else []
    if section == "finplan":
        return list((root / "money/financial-planning/models").glob("*.xlsx")) \
            if (root / "money/financial-planning/models").exists() else []
    if section == "support":
        return [root / "operations/customer-support/cases.xlsx"]
    if section == "loops":
        ldir = root / "operations/operating-loops"
        return sorted(ldir.glob("loop-*.md")) if ldir.exists() else []
    return []


def fingerprint(root, section):
    fp = {}
    for f in watched_files(root, section):
        try:
            if f.is_file():
                st = f.stat()
                fp[f.relative_to(root).as_posix()] = f"{int(st.st_mtime)}:{st.st_size}"
        except OSError:
            fp[str(f)] = "unreadable"
    return fp


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--app-root", default=str(Path(__file__).resolve().parent.parent))
    ap.add_argument("--base", default="")
    ap.add_argument("--only", default="")
    ap.add_argument("--if-changed", action="store_true",
                    help="skip sections whose watched files are unchanged since the last run")
    args = ap.parse_args()

    app_root = Path(args.app_root)
    root = app_root / "data" / "company_os"
    base = args.base
    if not base:
        try:
            port = json.loads((app_root / "manifest.json").read_text(encoding="utf-8")).get("port", 3110)
        except Exception:  # noqa: BLE001
            port = 3110
        base = f"http://127.0.0.1:{port}"
    try:
        token = (app_root / ".agent-token").read_text(encoding="utf-8").strip()
    except Exception:  # noqa: BLE001
        print(json.dumps({"ok": False, "error": ".agent-token not readable"}))
        return
    if not root.exists():
        print(json.dumps({"ok": False, "error": f"company_os repo not found at {root}"}))
        return

    state_path = app_root / "data" / "workbook_import_state.json"
    try:
        state = json.loads(state_path.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        state = {}

    only = [x for x in args.only.split(",") if x] or list(SECTIONS)
    pb = PB(base, token)
    now = datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%S")

    counts = {}
    ran = []
    skipped = []
    for name in only:
        entry = SECTIONS.get(name)
        if not entry:
            pb.errors.append(f"unknown section {name}")
            continue
        parser, keymap = entry
        fp = fingerprint(root, name)
        if args.if_changed and state.get(name) == fp:
            skipped.append(name)
            continue
        try:
            rows_by_coll, parse_ok = parser(root, now, pb.errors)
        except Exception as e:  # noqa: BLE001
            pb.errors.append(f"section {name} crashed: {e}")
            continue
        section_ok = True
        for coll, keys in keymap.items():
            res = pb.sync(coll, keys, rows_by_coll.get(coll, []), allow_delete=parse_ok,
                          protect=PROTECTED.get(coll))
            counts[coll] = res["upserted"]
            if res["deleted"]:
                counts[coll + "_deleted"] = res["deleted"]
            if pb.errors:
                section_ok = False
        ran.append(name)
        # Only advance the fingerprint when the section fully succeeded, so a
        # failed run retries on the next tick.
        if parse_ok and section_ok:
            state[name] = fp

    try:
        state_path.write_text(json.dumps(state, indent=1), encoding="utf-8")
    except Exception as e:  # noqa: BLE001
        pb.errors.append(f"state write: {e}")

    print(json.dumps({"ok": len(pb.errors) == 0, "counts": counts, "ran": ran,
                      "skipped": skipped, "errors": pb.errors[:20]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
