# -*- coding: utf-8 -*-
"""
Write app edits back into the company_os Excel workbooks (the source of truth).

Scope is deliberately TABULAR ONLY (user decision 2026-09-23): the six CRM
contact workbooks (single-workbook model — the row owns identity, research,
and live relationship state) and operations/customer-support/cases.xlsx.
Formula models (cap table, financial plan) and formatted documents (payslips,
expense claims) are never written.

Behavior:
  - update: locate the row by its ID column, write only the cells whose value
    actually differs. Zero diffs -> no save at all (and no Updated Date bump),
    so a same-value PUT is a true no-op.
  - create: fill the first empty row under the header (the trackers keep a
    blank template row) or append; IDs are auto-generated (OPP-<PFX>-NNN /
    SUP-NNNN).
  - delete (support cases only): remove the row.
  - Fields whose column does not exist in that workbook are SKIPPED and
    reported (e.g. Email exists only in the creators workbook).
  - A workbook open in Excel holds a Windows lock -> PermissionError ->
    {ok:false, error:"locked…"}; nothing is half-written.
  - NO git operations (user decision: repo stays manual).

Always exits 0 and prints ONE JSON line:
  {ok, file, changed, applied:[...], skipped:[...], id?, error?}

Usage: python writeback_company_data.py --app-root PATH --payload '<json>'
  payload: {action: update|create|delete,
            collection: crm_records|support_cases,
            track?, key?, fields?: {pb_field: value}}
"""
import argparse
import datetime
import json
import warnings
from pathlib import Path

warnings.filterwarnings("ignore")

TRACKS = {
    "01-investors-seed-us": "money/crm/investors-crm.xlsx",
    "02-leads-craftbot-live": "sales-relationships-and-pr/crm/workbooks/craftbot-live-craftos-leads-users-crm.xlsx",
    "03-developers-oss": "sales-relationships-and-pr/crm/workbooks/developers-contributors-integrators-crm.xlsx",
    "04-creators-commission": "growth/crm/content-creators-affiliate-partners-crm.xlsx",
    "05-collaborators-reach": "sales-relationships-and-pr/crm/workbooks/strategic-partners-collaborators-crm.xlsx",
    "06-enterprise-direct": "sales-relationships-and-pr/crm/workbooks/ai-automation-services-sales-crm.xlsx",
}
# App-created rows get their own ID series per track: <PFX>-APP-NNN.
ID_PREFIX = {
    "01-investors-seed-us": "INV", "02-leads-craftbot-live": "PRD",
    "03-developers-oss": "DEV", "04-creators-commission": "CRT",
    "05-collaborators-reach": "STR", "06-enterprise-direct": "SRV",
}

# Editable pb_field -> workbook column header (whitelists; schema stays intact).
# All six contact workbooks share the standardized operational columns
# (2026-09-23 consolidation): Last Contact Date, Relationship Outcome,
# Next Action, Next Action Date, Do Not Contact.
CONTACT_FIELDS = {
    "status": "Status",
    "priority": "Priority",
    "owner": "Owner",
    "contact_path": "Contact Path / Handle",
    "notes": "Notes",
    "last_contact": "Last Contact Date",
    "outcome": "Relationship Outcome",
    "next_action": "Next Action",
    "next_action_date": "Next Action Date",
    "email": "Email",
    "do_not_contact": "Do Not Contact",
}
# Identity fields allowed at CREATE time (in addition to CONTACT_FIELDS).
CONTACT_CREATE_FIELDS = {
    **CONTACT_FIELDS,
    "name": "Name",
    "organization": "Organization",
    "role": "Role / Persona",
    "market": "Market",
    "source_url": "Source URL",
    "why_fit": "Why It Fits",
}
CASE_FIELDS = {
    "case_id": "ID", "account_id": "Account ID", "product": "Product",
    "reported_date": "Reported Date", "problem": "Problem", "priority": "Priority",
    "owner": "Owner", "status": "Status", "next_action": "Next Action",
    "due_date": "Due Date", "resolution": "Resolution", "source": "Source",
    "evidence_date": "Evidence Date",
}
NUM_HEADERS = {"Amount"}


def today():
    return datetime.date.today().strftime("%Y-%m-%d")


def norm(v):
    """Normalize a cell/incoming value for comparison."""
    if v is None:
        return ""
    if isinstance(v, (datetime.datetime, datetime.date)):
        return v.strftime("%Y-%m-%d")
    if isinstance(v, float) and v == int(v):
        return str(int(v))
    return str(v).strip()


def open_sheet(path, sheet=None):
    from openpyxl import load_workbook
    wb = load_workbook(path)  # NOT data_only, NOT read_only: preserve + write
    ws = wb[sheet] if sheet and sheet in wb.sheetnames else wb.worksheets[0]
    return wb, ws


def header_map(ws, header_row=1):
    hm = {}
    for c in range(1, ws.max_column + 1):
        v = ws.cell(row=header_row, column=c).value
        if v is not None and str(v).strip():
            hm[str(v).strip()] = c
    return hm


def find_row(ws, hm, id_header, key, header_row=1):
    col = hm.get(id_header)
    if not col:
        return None
    for r in range(header_row + 1, ws.max_row + 1):
        if norm(ws.cell(row=r, column=col).value) == norm(key):
            return r
    return None


def first_empty_row(ws, hm, header_row=1):
    cols = list(hm.values())
    for r in range(header_row + 1, ws.max_row + 1):
        if all(ws.cell(row=r, column=c).value in (None, "") for c in cols):
            return r
    return ws.max_row + 1


def apply_fields(ws, row, hm, field_map, fields):
    """Write differing cells. Returns (applied, skipped, changed_count)."""
    applied, skipped = [], []
    changed = 0
    for f, val in fields.items():
        header = field_map.get(f)
        if not header:
            skipped.append(f)
            continue
        col = hm.get(header)
        if not col:
            skipped.append(f)  # column absent in this workbook (e.g. Email)
            continue
        cell = ws.cell(row=row, column=col)
        new_val = val
        if header in NUM_HEADERS:
            try:
                new_val = float(val) if val not in (None, "") else None
            except (TypeError, ValueError):
                new_val = None
        if norm(cell.value) != norm(new_val):
            cell.value = new_val if new_val != "" else None
            changed += 1
        applied.append(f)
    return applied, skipped, changed


def next_id(ws, hm, id_header, prefix, digits):
    col = hm.get(id_header)
    mx = 0
    if col:
        for r in range(2, ws.max_row + 1):
            v = norm(ws.cell(row=r, column=col).value)
            if v.startswith(prefix):
                tail = v[len(prefix):]
                if tail.isdigit():
                    mx = max(mx, int(tail))
    return f"{prefix}{str(mx + 1).zfill(digits)}"


def save(wb, path):
    try:
        wb.save(path)
        return None
    except PermissionError:
        return "locked: the workbook is open in Excel — close it and retry"
    except OSError as e:
        return f"save failed: {e}"


def find_name_across_crms(root, name):
    """Cross-CRM duplicate guard (INDEX rule: search all six lists first).
    Returns (candidate_id, track) of the first exact case-insensitive Name
    match, or None."""
    from openpyxl import load_workbook
    target = str(name or "").strip().lower()
    if not target:
        return None
    for track, rel in TRACKS.items():
        try:
            wb = load_workbook(root / rel, read_only=True, data_only=True)
            ws = wb["People & Organizations"] if "People & Organizations" in wb.sheetnames else wb.worksheets[0]
            rows = list(ws.iter_rows(values_only=True))
            wb.close()
        except Exception:  # noqa: BLE001
            continue
        if not rows:
            continue
        hm = {str(h).strip(): i for i, h in enumerate(rows[0]) if h}
        nc, ic = hm.get("Name"), hm.get("Candidate ID")
        if nc is None or ic is None:
            continue
        for r in rows[1:]:
            if r[ic] and str(r[nc] or "").strip().lower() == target:
                return (str(r[ic]), track)
    return None


# ---------------- Operating loops (md frontmatter write-back) ----------------
# The loop md files in operations/operating-loops are the source of truth for
# the Loops tab. Edits rewrite ONLY the YAML frontmatter (the prose body is
# preserved byte-for-byte); creates emit a fresh file from the template.

LOOPS_DIR = "operations/operating-loops"
LOOP_AGENTS = {"growth-agent", "analytics-agent", "relations-agent", "codex", "founder", "agent"}
LOOP_KINDS = {"read", "analyze", "draft", "gate", "write", "report"}
LOOP_ACTIVATIONS = {"active", "conditional", "paused"}
LOOP_WEEKDAYS = {"monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"}


def _clean_loop_spec(spec, loop_key, number):
    """Typed sanitation of an app-provided loop spec -> frontmatter dict."""
    import re as _re
    name = str(spec.get("name") or "").strip() or loop_key
    agent = str(spec.get("agent") or "agent").strip()
    if agent not in LOOP_AGENTS:
        agent = "agent"
    activation = str(spec.get("activation") or "active").strip()
    if activation not in LOOP_ACTIVATIONS:
        activation = "active"
    cadence = []
    for c in spec.get("cadence") or []:
        if not isinstance(c, dict):
            continue
        t = str(c.get("time") or "09:00").strip()
        m = _re.fullmatch(r"(\d{1,2}):(\d{2})", t)
        t = f"{int(m.group(1)) % 24:02d}:{m.group(2)}" if m else "09:00"
        base = {"time": t, "scope": str(c.get("scope") or "full").strip() or "full"}
        if c.get("daily"):
            cadence.append({"daily": True, **base})
        elif c.get("monthly_day") not in (None, "", 0):
            try:
                cadence.append({"monthly_day": int(c["monthly_day"]), **base})
            except Exception:  # noqa: BLE001
                continue
        elif str(c.get("weekday") or "").strip().lower() in LOOP_WEEKDAYS:
            cadence.append({"weekday": str(c["weekday"]).strip().lower(), **base})
    state = [str(x).strip() for x in (spec.get("state") or []) if str(x).strip()][:12]
    steps, seen = [], set()
    for st in spec.get("steps") or []:
        if not isinstance(st, dict):
            continue
        sid = _re.sub(r"[^a-z0-9-]+", "-", str(st.get("id") or st.get("title") or "").strip().lower()).strip("-")[:40]
        if not sid or sid in seen:
            continue
        seen.add(sid)
        kind = str(st.get("kind") or "read").strip()
        if kind not in LOOP_KINDS:
            kind = "read"
        owner = str(st.get("owner") or "").strip() or ("founder" if kind == "gate" else "agent")
        steps.append({"id": sid, "title": str(st.get("title") or sid).strip()[:200], "kind": kind, "owner": owner})
    if not steps:
        return None, "at least one step is required"
    fm = {
        "loop": loop_key, "number": int(number), "name": name, "agent": agent,
        "activation": activation,
        "activation_condition": str(spec.get("activation_condition") or "").strip(),
        "cadence": cadence, "state": state,
        "instruction_section": str(spec.get("instruction_section") or "Instruction").strip(),
        "steps": steps,
    }
    return fm, None


def loop_update(root, payload):
    import yaml
    key = str(payload.get("loop_key") or "").strip()
    path = root / LOOPS_DIR / f"{key}.md"
    if not key or not path.exists():
        return {"ok": False, "error": f"loop file not found: {key}"}
    text = path.read_text(encoding="utf-8")
    if not text.startswith("---\n"):
        return {"ok": False, "error": f"{key}.md has no frontmatter"}
    try:
        end = text.index("\n---\n", 4)
    except ValueError:
        return {"ok": False, "error": f"{key}.md: unterminated frontmatter"}
    try:
        old = yaml.safe_load(text[4:end]) or {}
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "error": f"{key}.md: bad frontmatter: {e}"}
    body = text[end + 5:]
    fm, err = _clean_loop_spec(payload.get("spec") or {}, key, old.get("number") or 0)
    if err:
        return {"ok": False, "error": err}
    # The instruction pointer anchors into the untouched body — never rewrite it.
    fm["instruction_section"] = str(old.get("instruction_section") or fm["instruction_section"])
    out = "---\n" + yaml.safe_dump(fm, sort_keys=False, allow_unicode=True, width=1000) + "---\n" + body
    try:
        path.write_text(out, encoding="utf-8", newline="\n")
    except PermissionError:
        return {"ok": False, "error": "locked: the loop file is open elsewhere — close it and retry"}
    return {"ok": True, "file": f"{LOOPS_DIR}/{key}.md", "changed": 1, "loop_key": key}


def loop_create(root, payload):
    import re as _re
    import yaml
    spec = payload.get("spec") or {}
    name = str(spec.get("name") or "").strip()
    if not name:
        return {"ok": False, "error": "name is required"}
    ldir = root / LOOPS_DIR
    ldir.mkdir(parents=True, exist_ok=True)
    max_n = 0
    for p in ldir.glob("loop-*.md"):
        m = _re.match(r"loop-(\d+)", p.stem)
        if m:
            max_n = max(max_n, int(m.group(1)))
    number = max_n + 1
    slug = _re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:50] or "loop"
    key = f"loop-{number:02d}-{slug}"
    path = ldir / f"{key}.md"
    if path.exists():
        return {"ok": False, "error": f"{key}.md already exists"}
    fm, err = _clean_loop_spec(spec, key, number)
    if err:
        return {"ok": False, "error": err}
    fm["instruction_section"] = "Instruction"
    goal = str(spec.get("goal") or "").strip()
    instruction = str(spec.get("instruction") or "").strip() or (
        "Run one iteration of this loop. Read the declared state first; never invent data; "
        "every external action is drafted for founder approval, never sent directly.")
    body = [f"# Loop {number:02d}: {name}", ""]
    if goal:
        body += [f"**Goal**: {goal}", ""]
    body += ["## Instruction", "", "```text", instruction, "```", "", "## Run Log", ""]
    out = "---\n" + yaml.safe_dump(fm, sort_keys=False, allow_unicode=True, width=1000) + "---\n\n" + "\n".join(body)
    try:
        path.write_text(out, encoding="utf-8", newline="\n")
    except PermissionError:
        return {"ok": False, "error": "locked: could not write the new loop file"}
    return {"ok": True, "file": f"{LOOPS_DIR}/{key}.md", "changed": 1, "loop_key": key, "number": number}


def run(app_root, payload):
    root = app_root / "data" / "company_os"
    action = payload.get("action")
    coll = payload.get("collection")
    fields = payload.get("fields") or {}
    key = payload.get("key") or ""

    # ---------------- Operating loops (md frontmatter) ----------------
    if action == "loop_update":
        return loop_update(root, payload)
    if action == "loop_create":
        return loop_create(root, payload)

    # ---------------- CRM contacts (update / create) ----------------
    if coll == "crm_records":
        track = payload.get("track") or ""
        rel = TRACKS.get(track)
        if not rel:
            return {"ok": False, "error": f"unknown track {track}"}
        path = root / rel
        try:
            wb, ws = open_sheet(path, "People & Organizations")
        except PermissionError:
            return {"ok": False, "error": "locked: the workbook is open in Excel — close it and retry"}
        except Exception as e:  # noqa: BLE001
            return {"ok": False, "error": f"open failed: {e}"}
        hm = header_map(ws)

        if action == "update":
            row = find_row(ws, hm, "Candidate ID", key)
            if not row:
                return {"ok": False, "error": f"record {key} not found in {rel}"}
            applied, skipped, changed = apply_fields(ws, row, hm, CONTACT_FIELDS, fields)
            if changed:
                uc = hm.get("Updated Date")
                if uc:
                    ws.cell(row=row, column=uc).value = today()
                err = save(wb, path)
                if err:
                    return {"ok": False, "error": err}
            return {"ok": True, "file": rel, "changed": changed, "applied": applied, "skipped": skipped}

        if action == "create":
            name = str(fields.get("name") or "").strip()
            if not name:
                return {"ok": False, "error": "name is required"}
            # INDEX rule: search all six lists before adding someone. A person
            # may legitimately live in more than one workbook — the caller
            # acknowledges that with allow_duplicate.
            if not payload.get("allow_duplicate"):
                dup = find_name_across_crms(root, name)
                if dup:
                    return {"ok": False, "duplicate": True,
                            "error": f"'{name}' already exists as {dup[0]} in {dup[1]}. Edit that row, or tick 'Add anyway' for a legitimate cross-CRM duplicate (then record Cross-CRM References)."}
            new_id = next_id(ws, hm, "Candidate ID", ID_PREFIX[track] + "-APP-", 3)
            row = first_empty_row(ws, hm)
            idc = hm.get("Candidate ID")
            if not idc:
                return {"ok": False, "error": f"no Candidate ID column in {rel}"}
            ws.cell(row=row, column=idc).value = new_id
            merged = {"status": "Researching", "priority": "P2"}
            merged.update({k: v for k, v in fields.items() if v not in (None, "")})
            applied, skipped, _ = apply_fields(ws, row, hm, CONTACT_CREATE_FIELDS, merged)
            # Provenance stamps (fixed columns, not caller-editable).
            for col, val in (("Source", "Added via Command Center app"),
                             ("Created Date", today()), ("Updated Date", today())):
                c = hm.get(col)
                if c:
                    ws.cell(row=row, column=c).value = val
            err = save(wb, path)
            if err:
                return {"ok": False, "error": err}
            return {"ok": True, "file": rel, "changed": 1, "id": new_id,
                    "row": merged, "applied": applied, "skipped": skipped}

        return {"ok": False, "error": f"unsupported action {action} for crm_records"}

    # ---------------- Support cases ----------------
    if coll == "support_cases":
        rel = "operations/customer-support/cases.xlsx"
        path = root / rel
        if not path.exists():
            return {"ok": False, "error": f"{rel} does not exist"}
        try:
            wb, ws = open_sheet(path, "Cases")
        except PermissionError:
            return {"ok": False, "error": "locked: the workbook is open in Excel — close it and retry"}
        except Exception as e:  # noqa: BLE001
            return {"ok": False, "error": f"open failed: {e}"}
        hm = header_map(ws)

        if action == "create":
            new_id = next_id(ws, hm, "ID", "SUP-", 4)
            row = first_empty_row(ws, hm)
            merged = {"case_id": new_id, "reported_date": fields.get("reported_date") or today(),
                      "status": fields.get("status") or "open", "source": fields.get("source") or "app"}
            merged.update({k: v for k, v in fields.items() if v not in (None, "")})
            merged["case_id"] = new_id
            applied, skipped, _ = apply_fields(ws, row, hm, CASE_FIELDS, merged)
            err = save(wb, path)
            if err:
                return {"ok": False, "error": err}
            return {"ok": True, "file": rel, "changed": 1, "id": new_id,
                    "row": merged, "applied": applied, "skipped": skipped}

        if action == "update":
            row = find_row(ws, hm, "ID", key)
            if not row:
                return {"ok": False, "error": f"{key} not found in {rel}"}
            applied, skipped, changed = apply_fields(ws, row, hm, CASE_FIELDS, fields)
            if changed:
                err = save(wb, path)
                if err:
                    return {"ok": False, "error": err}
            return {"ok": True, "file": rel, "changed": changed, "applied": applied, "skipped": skipped}

        if action == "delete":
            row = find_row(ws, hm, "ID", key)
            if not row:
                return {"ok": False, "error": f"{key} not found in {rel}"}
            ws.delete_rows(row)
            err = save(wb, path)
            if err:
                return {"ok": False, "error": err}
            return {"ok": True, "file": rel, "changed": 1, "deleted": key}

        return {"ok": False, "error": f"unsupported action {action} for support_cases"}

    return {"ok": False, "error": f"unsupported collection {coll}"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--app-root", default=str(Path(__file__).resolve().parent.parent))
    ap.add_argument("--payload", required=True)
    args = ap.parse_args()
    try:
        payload = json.loads(args.payload)
    except Exception as e:  # noqa: BLE001
        print(json.dumps({"ok": False, "error": f"bad payload: {e}"}))
        return
    try:
        result = run(Path(args.app_root), payload)
    except Exception as e:  # noqa: BLE001
        result = {"ok": False, "error": f"writeback crashed: {e}"}
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
