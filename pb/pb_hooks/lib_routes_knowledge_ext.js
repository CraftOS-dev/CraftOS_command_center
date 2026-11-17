/// <reference path="../pb_data/types.d.ts" />
/**
 * Route handlers for knowledge_ext.pb.js, shared by its /xapi routes (the UI) and the
 * /api/ops agent operations (lib_agent_ops.js), so both run the same code.
 * Each takes the request event; helpers are required inside the function.
 */

// POST /xapi/digests
function digestGenerate(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const I = require(`${__hooks}/lib_integrations.js`);
  const a = A.auth(e, 'operator');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  try {
    const app = e.app;
    const b = U.safeBody(e);
    const targetDate = U.str(b.for_date || b.forDate) || U.todayStr();

    // "since yesterday" activity for context (V1: created_at >= utcnow - 1d).
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().replace('T', ' ');
    const recentEvents = app
      .findRecordsByFilter('activity_log', 'created >= {:since}', '-created', 60, 0, { since: since })
      .filter(Boolean);
    const activeObjs = app
      .findRecordsByFilter('objectives', 'status = {:s}', '', 0, 0, { s: 'active' })
      .filter(Boolean);

    const sources = recentEvents.slice(0, 20).map((r) => ({
      kind: 'activity', id: r.id, label: U.str(r.get('summary')),
    }));

    const summaryLines = [
      '# Daily Digest — ' + targetDate,
      '',
      '- Active objectives: ' + activeObjs.length,
      '- Activity events in last 24h: ' + recentEvents.length,
    ];
    if (recentEvents.length) {
      summaryLines.push('\n## Activity highlights');
      for (const r of recentEvents.slice(0, 10)) {
        const hhmm = U.str(r.get('created')).slice(11, 16); // %H:%M (UTC)
        summaryLines.push('- [' + hhmm + '] ' + U.str(r.get('actor')) + ' — ' + U.str(r.get('summary')));
      }
    }
    const fallbackMd = summaryLines.join('\n');

    const prompt =
      'Summarize the following raw activity into a punchy 6-bullet daily digest ' +
      'for an AI-agent startup founder. Use markdown, be concrete:\n\n' + fallbackMd;
    const finalMd = I.llmOr(prompt, '', fallbackMd);

    const rec = new Record(app.findCollectionByNameOrId('knowledge_digests'));
    rec.set('for_date', targetDate);
    rec.set('content_md', finalMd);
    rec.set('sources_json', sources);
    app.save(rec);

    U.activity(app, {
      actor: U.str(a.user.get('username')),
      kind: 'digest.generated',
      target: 'digest:' + rec.id,
      summary: 'Generated digest for ' + targetDate,
      status: 'success',
    });

    return e.json(200, U.serialize(app, 'knowledge_digests', rec));
  } catch (err) {
    return e.json(500, { detail: 'digest generation failed: ' + err });
  }
}

// POST /xapi/qa
function qaAsk(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const I = require(`${__hooks}/lib_integrations.js`);
  const a = A.auth(e, 'operator');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  try {
    const app = e.app;
    const question = U.str(U.safeBody(e).question);

    const recentActivity = app
      .findRecordsByFilter('activity_log', '', '-created', 30, 0, {})
      .filter(Boolean);

    const citations = recentActivity.slice(0, 10).map((r) => ({
      kind: 'activity', id: r.id, label: U.str(r.get('summary')),
    }));

    const contextBlob = recentActivity.slice(0, 20)
      .map((r) => 'ACTIVITY ' + U.iso(r.get('created')) + ' ' + U.str(r.get('actor')) + ': ' + U.str(r.get('summary')))
      .join('\n');

    const fallback = '_No LLM available right now. Recent context:_\n\n```\n' + contextBlob.slice(0, 2000) + '\n```';
    const prompt =
      'You are answering a founder\'s question about their startup, citing only the ' +
      'context blocks provided. Be concise. If the context doesn\'t answer it, say so.\n\n' +
      'Question: ' + question + '\n\nContext:\n' + contextBlob;
    const answerMd = I.llmOr(prompt, '', fallback);

    const rec = new Record(app.findCollectionByNameOrId('knowledge_qa'));
    rec.set('question', question);
    rec.set('answer_md', answerMd);
    rec.set('citations_json', citations);
    rec.set('asked_by', U.str(a.user.get('username')));
    rec.set('asked_at', U.nowIso());
    app.save(rec);

    return e.json(200, U.serialize(app, 'knowledge_qa', rec));
  } catch (err) {
    return e.json(500, { detail: 'qa failed: ' + err });
  }
}

module.exports = { digestGenerate, qaAsk };
