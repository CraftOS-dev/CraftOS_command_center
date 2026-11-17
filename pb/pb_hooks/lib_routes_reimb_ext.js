/// <reference path="../pb_data/types.d.ts" />
/**
 * Route handlers for reimb_ext.pb.js, shared by its /xapi routes (the UI) and the
 * /api/ops agent operations (lib_agent_ops.js), so both run the same code.
 * Each takes the request event; helpers are required inside the function.
 */

// POST /xapi/reimbursements
function reimbursementSubmit(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const body = U.safeBody(e);
  const purpose = U.str(body.purpose).trim();
  const total = Number(body.total);
  const currency = U.str(body.currency).toUpperCase() === 'USD' ? 'USD' : 'JPY';
  if (!purpose) return e.json(400, { detail: 'Purpose is required' });
  if (!isFinite(total) || total <= 0) return e.json(400, { detail: 'Amount must be a positive number' });

  const submitted = /^\d{4}-\d{2}-\d{2}$/.test(U.str(body.submitted)) ? U.str(body.submitted) : new Date().toISOString().slice(0, 10);
  const receiptsIn = Array.isArray(body.receipts) ? body.receipts : [];
  const receipts = [];
  for (const r of receiptsIn.slice(0, 5)) {
    if (!r || typeof r !== 'object') continue;
    const url = U.str(r.url);
    if (url.indexOf('/api/files/uploads/') !== 0) continue; // only our own uploads
    receipts.push({ url: url, name: U.str(r.name).slice(0, 200) || 'receipt', kind: U.str(r.kind) === 'image' ? 'image' : 'file' });
  }

  // Sequential app claim id (single-founder scale; uniqueness enforced by idx).
  let seq = 1;
  try {
    seq = e.app.findRecordsByFilter('reimbursement_entries', "origin = 'app'", '', 0, 0).filter(Boolean).length + 1;
  } catch (err) { seq = 1; }
  const claimKey = 'APP-RB-' + String(seq).padStart(4, '0');

  const rec = new Record(e.app.findCollectionByNameOrId('reimbursement_entries'));
  rec.set('claim_key', claimKey);
  rec.set('origin', 'app');
  rec.set('employee', U.str(body.employee).trim() || U.str(a.user.get('username')) || 'unknown');
  rec.set('department', U.str(body.department).slice(0, 120));
  rec.set('submitted', submitted);
  rec.set('period', U.str(body.period).slice(0, 60));
  rec.set('purpose', purpose.slice(0, 255));
  rec.set('total', total);
  rec.set('currency', currency);
  rec.set('status', 'pending');
  rec.set('notes', U.str(body.notes).slice(0, 2000));
  rec.set('receipts', receipts);
  rec.set('items', []);
  rec.set('file', '');
  e.app.save(rec);

  U.activity(e.app, {
    actor: U.str(a.user.get('username')) || 'user', kind: 'reimbursement.submitted',
    target: 'reimbursement:' + claimKey,
    summary: 'Reimbursement ' + claimKey + ' submitted: ' + purpose + ' (' + (currency === 'JPY' ? '¥' : '$') + total + ')',
    status: 'info',
  });
  return e.json(200, U.serialize(e.app, 'reimbursement_entries', rec));
}

// POST /xapi/reimbursements/{id}/decide
function reimbursementDecide(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  let rec;
  try { rec = e.app.findRecordById('reimbursement_entries', e.request.pathValue('id')); }
  catch (err) { return e.json(404, { detail: 'Claim not found' }); }

  // Both app claims (pending) and repo claims (submitted/no status yet) are
  // decidable; already-decided and historical 'paid' rows are terminal.
  const origin = U.str(rec.get('origin')) || 'repo';
  const status = U.str(rec.get('status')) || 'submitted';
  const undecided = origin === 'app' ? status === 'pending' : (status === 'submitted' || status === '');
  if (!undecided) return e.json(400, { detail: 'Claim is already ' + status });

  const body = U.safeBody(e);
  const decision = U.str(body.decision);
  if (decision !== 'approved' && decision !== 'rejected') return e.json(400, { detail: "decision must be 'approved' or 'rejected'" });
  if (decision === 'approved' && U.num(rec.get('total'), 0) <= 0) {
    return e.json(400, { detail: 'Cannot approve a zero-amount row (receipt without claim form), create the claim first.' });
  }

  if (decision === 'approved') {
    // Record the expense in cash flow (same both-currencies convention as the
    // Money > Cash flow create hook, so runway/burn math includes it).
    let jpyPerUsd = 150;
    try {
      const fx = require(`${__hooks}/lib_revenue.js`).fxRates(e.app);
      const u = fx && Number(fx.jpy);
      if (u && isFinite(u) && u > 0) jpyPerUsd = Math.round((1 / u) * 100) / 100;
    } catch (err) { /* keep default */ }

    const total = U.num(rec.get('total'), 0);
    const currency = U.str(rec.get('currency')) || 'JPY';
    const cf = new Record(e.app.findCollectionByNameOrId('cash_flow_entries'));
    cf.set('occurred_at', U.str(rec.get('submitted')) || new Date().toISOString().slice(0, 10));
    cf.set('kind', 'expense');
    cf.set('category', 'reimbursement');
    cf.set('description', 'Reimbursement ' + U.str(rec.get('claim_key')) + ', ' + U.str(rec.get('employee')) + ': ' + U.str(rec.get('purpose')));
    if (currency === 'JPY') {
      cf.set('amount', Math.round((total / jpyPerUsd) * 100) / 100);
      cf.set('amount_jpy', Math.round(total));
      cf.set('currency', 'JPY');
    } else {
      cf.set('amount', total);
      cf.set('amount_jpy', Math.round(total * jpyPerUsd));
      cf.set('currency', 'USD');
    }
    cf.set('fx_rate', jpyPerUsd);
    e.app.save(cf);
    rec.set('cash_flow_id', cf.id);
    rec.set('status', 'approved');
  } else {
    rec.set('status', 'rejected');
  }
  rec.set('approved_by', U.str(a.user.get('username')) || 'admin');
  rec.set('decided_at', new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z');
  rec.set('decision_note', U.str(body.note).slice(0, 500));
  e.app.save(rec);

  U.activity(e.app, {
    actor: U.str(a.user.get('username')) || 'admin', kind: 'reimbursement.' + decision,
    target: 'reimbursement:' + U.str(rec.get('claim_key')),
    summary: 'Reimbursement ' + U.str(rec.get('claim_key')) + ' ' + decision + (decision === 'approved' ? ', recorded in cash flow' : ''),
    status: decision === 'approved' ? 'success' : 'info',
  });
  return e.json(200, U.serialize(e.app, 'reimbursement_entries', rec));
}

// DELETE /xapi/reimbursements/{id}
function reimbursementDelete(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  let rec;
  try { rec = e.app.findRecordById('reimbursement_entries', e.request.pathValue('id')); }
  catch (err) { return e.json(404, { detail: 'Claim not found' }); }
  if (U.str(rec.get('origin')) !== 'app') return e.json(400, { detail: 'Repo-mirrored claims are read-only, remove the file in money/reimbursements/.' });

  const cfId = U.str(rec.get('cash_flow_id'));
  if (cfId) {
    try { e.app.delete(e.app.findRecordById('cash_flow_entries', cfId)); } catch (err) { /* already gone */ }
  }
  const key = U.str(rec.get('claim_key'));
  e.app.delete(rec);
  U.activity(e.app, {
    actor: U.str(a.user.get('username')) || 'admin', kind: 'reimbursement.deleted',
    target: 'reimbursement:' + key,
    summary: 'Reimbursement ' + key + ' deleted' + (cfId ? ' (cash-flow entry removed)' : ''),
    status: 'info',
  });
  return e.json(200, { ok: true });
}

module.exports = { reimbursementSubmit, reimbursementDecide, reimbursementDelete };
