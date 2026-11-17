/// <reference path="../pb_data/types.d.ts" />
/**
 * Built-in workflow engine — faithful port of V1 `workflows_engine.py`.
 * REQUIRE THIS INSIDE THE TRIGGER ROUTE (Goja VMs are isolated per callback):
 *   const WF = require(`${__hooks}/lib_workflows.js`);
 *   const result = WF.runBuiltin(e.app, key, payload); // -> { md, payload }
 *
 * This is a required module (not a route callback), so module-scope helpers are
 * fine here. Side effects (Discord post) go through the CraftBot integration
 * bridge via lib_integrations; LLM polish via I.llmOr. Everything degrades
 * gracefully when the bridge is down (deterministic markdown, no throw).
 */

const U = require(`${__hooks}/lib_util.js`);
const I = require(`${__hooks}/lib_integrations.js`);

// ---- formatting helpers (reproduce Python f-string number formats) ---------
function commas(intStr) { return String(intStr).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function money0(n) { const neg = n < 0; const v = Math.round(Math.abs(Number(n) || 0)); return (neg ? '-' : '') + commas(v); }           // ${x:,.0f}
function money2(n) { const neg = n < 0; const f = (Math.abs(Number(n) || 0)).toFixed(2); const p = f.split('.'); return (neg ? '-' : '') + commas(p[0]) + '.' + p[1]; } // ${x:,.2f}
function fixed1(n) { return (Number(n) || 0).toFixed(1); } // {x:.1f}
function fixed0(n) { return String(Math.round(Number(n) || 0)); } // {x:.0f}

// ---- date helpers ----------------------------------------------------------
function sinceStr(msAgo) {
  // PB-comparable datetime string, e.g. "2026-08-10 10:20:30.123Z"
  return new Date(Date.now() - msAgo).toISOString().replace('T', ' ');
}
function hhmm(dtStr) {
  try {
    const d = new Date(dtStr);
    const h = String(d.getUTCHours()).padStart(2, '0');
    const m = String(d.getUTCMinutes()).padStart(2, '0');
    return h + ':' + m;
  } catch (err) { return '00:00'; }
}
function todayStr() { return new Date().toISOString().slice(0, 10); }
function periodStr() { return new Date().toISOString().slice(0, 7); }

// ---- query helpers ---------------------------------------------------------
function rows(app, coll, filter, sort, limit, params) {
  try { return app.findRecordsByFilter(coll, filter || '', sort || '-created', limit || 0, 0, params || {}).filter(Boolean); }
  catch (err) { return []; }
}
function latest(app, coll, sort) {
  const r = rows(app, coll, '', sort, 1, {});
  return r.length ? r[0] : null;
}

// ---- Discord side-effect (V1 _discord_post) --------------------------------
function discordPost(app, content) {
  const channelId = U.getSetting(app, 'discord_default_channel_id', '');
  if (!channelId) return { posted: false, reason: 'no_channel_configured' };
  if (!I.isAvailable()) return { posted: false, reason: 'bridge_unavailable' };
  try {
    const res = I.proxy('discord', 'POST', 'https://discord.com/api/v10/channels/' + channelId + '/messages', { content: String(content).slice(0, 1900) });
    const st = (res && res.status) || 0;
    return { posted: st === 200 || st === 201, status: st };
  } catch (err) { return { posted: false, error: String(err) }; }
}

// LLM with deterministic markdown fallback (V1 _llm_or_fallback)
function llmOrFallback(prompt, fallback) { return I.llmOr(prompt, '', fallback); }

// ---------------------------------------------------------------------------
// Built-in handlers — each returns { md, payload }
// ---------------------------------------------------------------------------

function daily_digest(app, payload) {
  const targetDate = payload.for_date || todayStr();
  const recent = rows(app, 'activity_log', 'created >= {:since}', '-created', 40, { since: sinceStr(24 * 3600 * 1000) });
  const activeObjs = rows(app, 'objectives', "status = 'active'", 'created', 0, {});

  const lines = [
    '# Daily Digest — ' + targetDate,
    '',
    '- Active objectives: ' + activeObjs.length,
    '- Activity events in last 24h: ' + recent.length,
  ];
  if (recent.length) {
    lines.push('\n## Highlights');
    for (const ev of recent.slice(0, 8)) {
      lines.push('- [' + hhmm(ev.get('created')) + '] ' + U.str(ev.get('actor')) + ' — ' + U.str(ev.get('summary')));
    }
  }
  const fallback = lines.join('\n');
  const finalMd = llmOrFallback('Rewrite as a punchy 5-bullet daily digest in markdown:\n\n' + fallback, fallback);
  const side = payload.post_to_discord ? discordPost(app, finalMd) : { posted: false };
  return { md: finalMd, payload: { sideEffects: side } };
}

function standup_rollup(app, payload) {
  const recent = rows(app, 'activity_log', 'created >= {:since}', '-created', 80, { since: sinceStr(24 * 3600 * 1000) });
  const byActor = {};
  const order = [];
  for (const ev of recent) {
    const actor = U.str(ev.get('actor')) || 'system';
    if (!(actor in byActor)) { byActor[actor] = []; order.push(actor); }
    byActor[actor].push(U.str(ev.get('summary')));
  }
  const lines = ['**Standup rollup — last 24h**', ''];
  for (const actor of order) {
    const items = byActor[actor];
    lines.push('- _' + actor + '_: ' + items.length + ' event(s)');
    for (const s of items.slice(0, 3)) lines.push('  - ' + s);
  }
  const fallback = lines.join('\n');
  const finalMd = llmOrFallback(
    'Turn this raw activity into a 4-bullet standup recap, one line per teammate. Markdown only:\n\n' + fallback,
    fallback
  );
  const side = payload.post_to_discord ? discordPost(app, finalMd) : { posted: false };
  return { md: finalMd, payload: { sideEffects: side } };
}

function weekly_review(app, payload) {
  const events = rows(app, 'activity_log', 'created >= {:since}', '-created', 200, { since: sinceStr(7 * 24 * 3600 * 1000) });
  const lines = [
    '# Weekly Review',
    '- Activity events this week: ' + events.length,
    '',
    '## Wins',
    '- (Fill in)',
    '## Misses',
    '- (Fill in)',
    '## Next week',
    '- (Fill in)',
  ];
  const fallback = lines.join('\n');
  const finalMd = llmOrFallback(
    "Pre-fill 'Wins' and 'Misses' bullets from the activity context. Keep the rest as placeholders.\n\n" + fallback,
    fallback
  );
  return { md: finalMd, payload: {} };
}

function research_sweep(app, payload) {
  const topics = rows(app, 'research_topics', '', 'created', 0, {});
  if (!topics.length) {
    return { md: '_No research topics yet — add one in Growth > Research first._', payload: { launched: 0 } };
  }

  // Faithful best-effort: use the research pipeline module if present, else
  // queue a pending run per topic (external agent picks it up).
  let R = null;
  try { R = require(`${__hooks}/lib_research.js`); } catch (err) { R = null; }

  const launched = [];
  const skipped = [];
  for (const topic of topics.slice(0, 8)) {
    const name = U.str(topic.get('name'));
    const active = U.firstOrNull(app, 'research_runs', "topic_id = {:t} && status = 'running'", { t: topic.id });
    if (active) { skipped.push(name); continue; }
    try {
      const rec = new Record(app.findCollectionByNameOrId('research_runs'));
      rec.set('topic_id', topic.id);
      rec.set('stage', 'planning');
      if (R && typeof R.executeRun === 'function') {
        rec.set('status', 'running');
        app.save(rec);
        try { R.executeRun(app, rec.id, payload.actor || 'workflow'); } catch (err) { /* pipeline is fire-and-forget */ }
      } else {
        rec.set('status', 'pending');
        app.save(rec);
      }
      launched.push(name);
    } catch (err) { skipped.push(name); }
  }

  let lines = ['## Research sweep — ' + launched.length + ' pipeline(s) launched', ''];
  lines = lines.concat(launched.map((n) => '- ' + n + ' — running now'));
  if (skipped.length) {
    lines.push('');
    lines = lines.concat(skipped.map((n) => '- ' + n + ' — skipped (already running)'));
  }
  lines.push('\nReports land in **Growth > Research** as each pipeline finishes.');
  return { md: lines.join('\n'), payload: { launched: launched.length, skipped: skipped.length } };
}

function content_ideas(app, payload) {
  // Context: latest research summaries + past performers + existing ideas
  const researchBits = [];
  for (const topic of rows(app, 'research_topics', '', 'created', 5, {})) {
    const done = rows(app, 'research_runs', "topic_id = {:t} && status = 'done'", '-created', 1, { t: topic.id });
    const run = done.length ? done[0] : null;
    const summary = run ? U.str(run.get('summary')) : '';
    if (run && summary) researchBits.push('- ' + U.str(topic.get('name')) + ': ' + summary);
  }
  const performers = rows(app, 'content_items', "status = 'published'", '-created', 0, {})
    .filter((c) => U.jget(c, 'performance', null))
    .slice(0, 5);
  const perfBits = performers.map((c) => {
    const perf = U.jget(c, 'performance', {}) || {};
    return "- '" + U.str(c.get('title')) + "' (" + U.str(c.get('channel')) + '): ' + (perf.likes || 0) + ' likes, ' + (perf.impressions || 0) + ' impressions';
  });
  const existing = rows(app, 'content_items', '', '-created', 30, {}).map((c) => U.str(c.get('title')));

  if (!I.isAvailable()) {
    return {
      md: '_The LLM bridge is offline — idea generation needs it. Try again when CraftBot is connected._',
      payload: { created: 0 },
    };
  }

  const prompt = 'You are a content strategist for an AI-agent startup. Propose exactly 5 content ideas.\n'
    + (researchBits.length ? 'Fresh research signal:\n' + researchBits.join('\n') + '\n\n' : '')
    + (perfBits.length ? 'What performed before:\n' + perfBits.join('\n') + '\n\n' : '')
    + (existing.length ? 'Do NOT repeat these existing pieces: ' + existing.slice(0, 20).join('; ') + '\n\n' : '')
    + 'Return EXACTLY 5 lines, no preamble, each formatted as:\n'
    + 'TITLE | channel | one-line angle\n'
    + 'where channel is one of: blog, x, linkedin, youtube, newsletter.';

  const text = I.llm(prompt, '') || '';
  const validChannels = { blog: 1, x: 1, linkedin: 1, youtube: 1, newsletter: 1, other: 1 };
  const created = [];
  const linesIn = String(text).split(/\r?\n/);
  for (const line of linesIn) {
    const parts = line.split('|').map((p) => p.trim());
    if (parts.length < 2 || !parts[0] || parts[0].toUpperCase().indexOf('TITLE') === 0) continue;
    const chLower = (parts.length > 1 ? parts[1].toLowerCase() : '');
    const channel = (chLower && validChannels[chLower]) ? chLower : 'blog';
    const title = parts[0].replace(/^[-*0-9. ]+/, '').slice(0, 250);
    const summary = parts.length > 2 ? parts[2] : '';
    U.create(app, 'content_items', {}, {
      title: title, channel: channel, status: 'idea', summary: summary, source: 'workflow:content_ideas',
    });
    created.push({ title: title, channel: channel, summary: summary });
    if (created.length >= 5) break;
  }

  if (!created.length) {
    return { md: 'The LLM returned nothing parseable — no ideas created.', payload: { created: 0 } };
  }
  U.activity(app, {
    actor: 'workflow', kind: 'content.created', target: 'content:batch',
    summary: 'Content ideas workflow added ' + created.length + ' idea(s) to the pipeline', status: 'success',
  });
  let lines = ['## ' + created.length + ' idea(s) added to the pipeline', ''];
  lines = lines.concat(created.map((c) => '- **' + c.title + '** (' + c.channel + ') — ' + (c.summary || 'no angle')));
  return { md: lines.join('\n'), payload: { created: created.length } };
}

function hiring_digest(app, payload) {
  const candidates = rows(app, 'candidates', '', 'created', 0, {});
  if (!candidates.length) return { md: '_No candidates in the funnel yet._', payload: {} };

  const byStage = {};
  const stageOrder = [];
  for (const c of candidates) {
    const stage = U.str(c.get('stage')) || 'applied';
    if (!(stage in byStage)) { byStage[stage] = 0; stageOrder.push(stage); }
    byStage[stage] += 1;
  }

  const activeStages = { applied: 1, screen: 1, interview: 1, offer: 1 };
  const today = todayStr();
  const stale = [];
  const upcoming = [];
  for (const c of candidates) {
    const stage = U.str(c.get('stage'));
    const changed = U.str(c.get('stage_changed_at'));
    if (activeStages[stage] && changed) {
      const days = Math.floor((Date.now() - new Date(changed).getTime()) / 86400000);
      if (days >= 7) stale.push(c);
    }
    const iv = U.str(c.get('interview_date'));
    if (iv && iv >= today && activeStages[stage]) upcoming.push(c);
  }
  upcoming.sort((a, b) => (U.str(a.get('interview_date')) < U.str(b.get('interview_date')) ? -1 : 1));

  const funnel = stageOrder.map((k) => k + ' ' + byStage[k]).join(' · ');
  const lines = ['**Hiring digest**', '', 'Funnel: ' + funnel];
  if (upcoming.length) {
    lines.push('');
    lines.push('Upcoming interviews:');
    for (const c of upcoming.slice(0, 5)) lines.push('- ' + U.str(c.get('interview_date')) + ' — ' + U.str(c.get('name')) + ' (' + (U.str(c.get('role')) || 'role tbd') + ')');
  }
  if (stale.length) {
    lines.push('');
    lines.push('Stuck ≥7 days (nudge these):');
    for (const c of stale.slice(0, 5)) lines.push('- ' + U.str(c.get('name')) + ' — ' + U.str(c.get('stage')) + ' since ' + U.str(c.get('stage_changed_at')).slice(0, 10));
  }
  const md = lines.join('\n');

  const side = payload.post_to_discord ? discordPost(app, md) : { posted: false };
  return { md: md, payload: { stale: stale.length, upcoming: upcoming.length, sideEffects: side } };
}

function repo_health(app, payload) {
  const products = rows(app, 'products', '', 'created', 0, {}).filter((p) => U.str(p.get('github_repo')).trim());
  if (!products.length) {
    return { md: '_No products have a GitHub repo bound — set one in Product > Dashboard._', payload: {} };
  }
  if (!I.isAvailable()) {
    return { md: '_The integration bridge is offline — repo health needs GitHub access._', payload: {} };
  }

  const lines = ['## Repo health', ''];
  let checked = 0;
  for (const p of products.slice(0, 6)) {
    const repo = U.str(p.get('github_repo'));
    const info = I.proxy('github', 'GET', 'https://api.github.com/repos/' + repo);
    if (!info || info.status !== 200) {
      lines.push('- **' + U.str(p.get('name')) + '** (' + repo + ') — unreachable (HTTP ' + (info ? info.status : '?') + ')');
      continue;
    }
    const d = info.data || {};
    const prs = I.proxy('github', 'GET', 'https://api.github.com/search/issues?q=repo:' + repo + '+type:pr+state:open&per_page=1');
    const openPrs = (prs && prs.status === 200) ? ((prs.data || {}).total_count) : '?';
    const pushed = U.str(d.pushed_at).slice(0, 10);
    lines.push(
      '- **' + U.str(p.get('name')) + '** (' + repo + ') — ★ ' + commas(d.stargazers_count || 0) + ' · '
      + (d.open_issues_count || 0) + ' open issues · ' + openPrs + ' open PRs · last push ' + pushed
    );
    checked += 1;
  }
  return { md: lines.join('\n'), payload: { checked: checked } };
}

// ---------------------------------------------------------------------------
// Dispatch
// ---------------------------------------------------------------------------

const HANDLERS = {
  daily_digest: daily_digest,
  standup_rollup: standup_rollup,
  weekly_review: weekly_review,
  research_sweep: research_sweep,
  content_ideas: content_ideas,
  hiring_digest: hiring_digest,
  repo_health: repo_health,
};

function runBuiltin(app, key, payload) {
  const handler = HANDLERS[key];
  const p = payload || {};
  if (!handler) {
    return { md: '_No built-in handler for `' + key + '` — queued for external agent._', payload: { handled: false, key: key } };
  }
  return handler(app, p);
}

module.exports = { runBuiltin: runBuiltin };
