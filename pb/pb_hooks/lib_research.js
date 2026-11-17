/// <reference path="../pb_data/types.d.ts" />
/**
 * Growth research pipeline — a synchronous PocketBase port of the V1 FastAPI
 * `backend/api/research.py` staged deep-research runner.
 *
 * V1 ran the pipeline asynchronously (asyncio + httpx + BackgroundTasks). Goja
 * hooks are SINGLE-THREADED and `$http.send` is SYNCHRONOUS, so `executeRun`
 * runs the whole pipeline inline in the run request (a few seconds — fine for a
 * loopback tool). Behaviour is kept faithful: plan -> sweep -> read -> analyze
 * -> write -> summarize, with the SAME deterministic fallbacks V1 uses when the
 * bridge LLM is offline. Every source and every LLM call degrades independently;
 * the pipeline NEVER throws out of `executeRun`.
 *
 * Public sources swept directly (no bridge): Hacker News (Algolia), Reddit,
 * Google News RSS, arXiv, Hugging Face, Wikipedia pageviews. Bridge-only V1
 * sources (YouTube via google_workspace, X via twitter, GitHub search) are not
 * swept here; the trend math degrades gracefully to empty for them.
 *
 * REQUIRE inside a route handler (Goja VMs are isolated per callback):
 *   const R = require(`${__hooks}/lib_research.js`);
 *   R.executeRun(e.app, runId);
 */

const U = require(`${__hooks}/lib_util.js`);
const I = require(`${__hooks}/lib_integrations.js`);

// Some public APIs (reddit especially) reject requests without a UA.
const UA = { 'User-Agent': 'CraftOS-CommandCenter/1.0 (founder research dashboard)' };

const CURRENT_DAYS = 7;    // "this week"
const BASELINE_DAYS = 28;  // total lookback; days 8-28 form the 3-week baseline
const MAX_DEEP_READS = 6;

const SOURCE_LABELS = {
  reddit: 'Reddit',
  news: 'News',
  wikipedia: 'Wikipedia',
  youtube: 'YouTube',
  x: 'X',
  hackernews: 'Hacker News',
  github: 'GitHub',
  arxiv: 'arXiv',
  huggingface: 'Hugging Face',
};

// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------
function enc(s) { return encodeURIComponent(String(s === null || s === undefined ? '' : s)); }

function httpGet(url, headers, timeoutSec) {
  return $http.send({ url: url, method: 'GET', headers: headers || {}, timeout: timeoutSec || 12 });
}

function bodyText(res) {
  try { return toString(res.body); } catch (e) { try { return String(res.raw || ''); } catch (e2) { return ''; } }
}

function daysAgo(isoDate) {
  if (!isoDate) return null;
  const d = String(isoDate).slice(0, 10);
  const t = Date.parse(d + 'T00:00:00Z');
  if (isNaN(t)) return null;
  return Math.floor((Date.now() - t) / 86400000);
}

function fmtNum(n) {
  const v = Number(n) || 0;
  try { return v.toLocaleString('en-US'); } catch (e) { return String(v); }
}

function ymd(dateObj) { return dateObj.toISOString().slice(0, 10).replace(/-/g, ''); }

function netloc(u) { const m = /^https?:\/\/([^/]+)/i.exec(String(u || '')); return m ? m[1] : ''; }

function decodeEntities(s) {
  return String(s)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(Number(d)); });
}

function tagText(block, tag) {
  const m = new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + tag + '>', 'i').exec(block);
  if (!m) return '';
  return decodeEntities(m[1]).trim();
}

// ---------------------------------------------------------------------------
// Stage 1 — Plan: domain classification + query expansion
// ---------------------------------------------------------------------------
function fallbackPlan(name, keywords) {
  const base = (U.str(keywords).trim()) || name;
  const queries = [base];
  if (name.toLowerCase().indexOf(base.toLowerCase()) < 0) queries.push(name);
  queries.push(name + ' trend');
  return { domain: 'general', ai_related: false, queries: queries.slice(0, 4), wikipedia_titles: [name] };
}

function buildPlan(topic) {
  const name = U.str(topic.get('name'));
  const keywords = U.str(topic.get('keywords'));
  const notes = U.str(topic.get('notes')).trim();
  if (!I.isAvailable()) return fallbackPlan(name, keywords);

  const prompt =
    'You are planning a trend-research sweep. Topic: ' +
    '"' + name + '". Search keywords hint: "' + (keywords || name) + '". ' +
    (notes ? 'What the team cares about: "' + notes + '". ' : '') +
    'Return STRICT JSON, nothing else, with keys:\n' +
    '  "domain": one of "tech" | "science" | "business" | "consumer" | "entertainment" | "general"\n' +
    '  "ai_related": true/false (is this about AI/ML?)\n' +
    '  "queries": 3-5 short search queries covering distinct facets ' +
    '(latest news/launches, competitors/players, data/metrics, community sentiment)\n' +
    '  "wikipedia_titles": 1-2 likely English Wikipedia article titles for demand tracking\n';
  try {
    const raw = I.llm(prompt);
    if (raw) {
      const m = /\{[\s\S]*\}/.exec(String(raw));
      if (m) {
        const plan = JSON.parse(m[0]);
        const queries = (plan.queries || []).filter(function (q) { return typeof q === 'string' && q.trim(); });
        if (queries.length) {
          const wt = (plan.wikipedia_titles || []).filter(function (t) { return typeof t === 'string'; }).slice(0, 2);
          return {
            domain: plan.domain || 'general',
            ai_related: !!plan.ai_related,
            queries: queries.slice(0, 5),
            wikipedia_titles: wt.length ? wt : [name],
          };
        }
      }
    }
  } catch (err) { console.log('[Research] plan LLM failed: ' + err); }
  return fallbackPlan(name, keywords);
}

function selectSources(plan) {
  // Public sources only. V1 also swept youtube/x (bridge) and github (search);
  // those are omitted here and the trend math degrades to empty for them.
  const sources = ['reddit', 'news', 'wikipedia'];
  const d = plan.domain;
  if (d === 'tech' || d === 'science' || d === 'business') sources.push('hackernews');
  if (d === 'tech' || d === 'science') sources.push('arxiv');
  if (plan.ai_related) sources.push('huggingface');
  return sources;
}

// ---------------------------------------------------------------------------
// Stage 2 — Windowed sweep. Every item: {title, url, engagement, date, meta}.
// ---------------------------------------------------------------------------
function sw_hackernews(queries) {
  const since = Math.floor((Date.now() - BASELINE_DAYS * 86400000) / 1000);
  const out = [];
  for (const q of queries.slice(0, 2)) {
    const url = 'https://hn.algolia.com/api/v1/search?query=' + enc(q) +
      '&tags=story&numericFilters=' + enc('created_at_i>' + since) + '&hitsPerPage=15';
    const res = httpGet(url, {}, 12);
    const hits = (res.json && res.json.hits) || [];
    for (const h of hits) {
      if (!h || !h.title) continue;
      out.push({
        title: h.title,
        url: h.url || ('https://news.ycombinator.com/item?id=' + h.objectID),
        engagement: (h.points || 0) + 2 * (h.num_comments || 0),
        date: String(h.created_at || '').slice(0, 10),
        meta: (h.points || 0) + ' points, ' + (h.num_comments || 0) + ' comments',
      });
    }
  }
  return out;
}

function sw_reddit(queries) {
  const out = [];
  for (const q of queries.slice(0, 2)) {
    const url = 'https://www.reddit.com/search.json?q=' + enc(q) + '&sort=top&t=month&limit=15';
    const res = httpGet(url, UA, 12);
    const children = (res.json && res.json.data && res.json.data.children) || [];
    for (const child of children) {
      const d = (child && child.data) || {};
      if (!d.title) continue;
      let date = '';
      if (d.created_utc) date = new Date(d.created_utc * 1000).toISOString().slice(0, 10);
      out.push({
        title: d.title,
        url: 'https://www.reddit.com' + (d.permalink || ''),
        engagement: (d.score || 0) + 2 * (d.num_comments || 0),
        date: date,
        meta: 'r/' + (d.subreddit || '') + ', ' + (d.score || 0) + ' upvotes, ' + (d.num_comments || 0) + ' comments',
      });
    }
  }
  return out;
}

function sw_news(queries) {
  const out = [];
  for (const q of queries.slice(0, 3)) {
    const url = 'https://news.google.com/rss/search?q=' + enc(q + ' when:' + BASELINE_DAYS + 'd') +
      '&hl=en-US&gl=US&ceid=US:en';
    const res = httpGet(url, UA, 12);
    const xml = bodyText(res);
    const chunks = xml.split('<item>');
    let n = 0;
    for (let i = 1; i < chunks.length; i++) {
      const block = chunks[i].split('</item>')[0];
      const title = tagText(block, 'title');
      if (!title) continue;
      let date = '';
      const pd = tagText(block, 'pubDate');
      if (pd) { const t = Date.parse(pd); if (!isNaN(t)) date = new Date(t).toISOString().slice(0, 10); }
      out.push({
        title: title,
        url: tagText(block, 'link'),
        engagement: 0,
        date: date,
        meta: tagText(block, 'source'),
      });
      n += 1;
      if (n >= 12) break;
    }
  }
  return out;
}

function sw_arxiv(queries) {
  const q = queries[0];
  const url = 'http://export.arxiv.org/api/query?search_query=' + enc('all:"' + q + '"') +
    '&sortBy=submittedDate&sortOrder=descending&max_results=8';
  const res = httpGet(url, {}, 12);
  const xml = bodyText(res);
  const out = [];
  const chunks = xml.split('<entry>');
  for (let i = 1; i < chunks.length; i++) {
    const block = chunks[i].split('</entry>')[0];
    const title = tagText(block, 'title').replace(/\s+/g, ' ').trim();
    const date = tagText(block, 'published').slice(0, 10);
    const dd = daysAgo(date);
    if (dd !== null && dd > BASELINE_DAYS * 2) continue;
    out.push({ title: title, url: tagText(block, 'id'), engagement: 0, date: date, meta: 'paper' });
  }
  return out;
}

function sw_huggingface(queries) {
  const url = 'https://huggingface.co/api/models?search=' + enc(queries[0]) +
    '&sort=lastModified&direction=-1&limit=8';
  const res = httpGet(url, UA, 12);
  const arr = Array.isArray(res.json) ? res.json : [];
  const out = [];
  for (const m of arr) {
    const mid = (m && (m.id || m.modelId)) || '';
    if (!mid) continue;
    out.push({
      title: mid,
      url: 'https://huggingface.co/' + mid,
      engagement: (m.likes || 0) + Math.floor((m.downloads || 0) / 1000),
      date: String(m.lastModified || '').slice(0, 10),
      meta: (m.likes || 0) + ' likes, ' + (m.downloads || 0) + ' downloads',
    });
  }
  return out;
}

const SWEEPERS = {
  hackernews: sw_hackernews,
  reddit: sw_reddit,
  news: sw_news,
  arxiv: sw_arxiv,
  huggingface: sw_huggingface,
};

function wikipediaVelocity(titles) {
  const end = new Date(Date.now() - 86400000);              // yesterday
  const start = new Date(end.getTime() - (BASELINE_DAYS - 1) * 86400000);
  const out = [];
  for (const rawTitle of (titles || []).slice(0, 2)) {
    try {
      const sr = httpGet('https://en.wikipedia.org/w/api.php?action=opensearch&search=' +
        enc(rawTitle) + '&limit=1&format=json', UA, 12);
      const found = (sr.json && sr.json[1]) || [];
      if (!found.length) continue;
      const title = String(found[0]).replace(/ /g, '_');
      const pvUrl = 'https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/' +
        'en.wikipedia/all-access/user/' + enc(title) + '/daily/' + ymd(start) + '/' + ymd(end);
      const pv = httpGet(pvUrl, UA, 12);
      const items = (pv.json && pv.json.items) || [];
      const daily = items.map(function (d) { return [String(d.timestamp || '').slice(0, 8), d.views || 0]; });
      if (daily.length < 14) continue;
      const cutoff = ymd(new Date(end.getTime() - (CURRENT_DAYS - 1) * 86400000));
      let current = 0, baseline = 0, baselineCount = 0;
      for (const row of daily) {
        if (row[0] >= cutoff) current += row[1];
        else { baseline += row[1]; baselineCount += 1; }
      }
      const baselineWeekly = baseline / Math.max(baselineCount / 7, 1);
      const growth = baselineWeekly > 0 ? Math.round((current - baselineWeekly) / baselineWeekly * 100) : null;
      out.push({ title: found[0], views7d: current, weeklyBaseline: Math.round(baselineWeekly), growthPct: growth });
    } catch (err) { console.log('[Research] wikipedia velocity failed for ' + rawTitle + ': ' + err); }
  }
  return out;
}

function sweepSources(plan) {
  const sources = selectSources(plan);
  const queries = plan.queries || [];
  const signals = {};
  for (const s of sources) {
    if (s === 'wikipedia') continue;
    const fn = SWEEPERS[s];
    if (!fn) continue;
    let res = [];
    try { res = fn(queries) || []; } catch (err) { console.log('[Research] Source ' + s + ' failed: ' + err); res = []; }
    // Dedupe by url (fallback title), keep highest engagement first.
    res.sort(function (a, b) { return (b.engagement || 0) - (a.engagement || 0); });
    const seen = {}, uniq = [];
    for (const it of res) {
      const key = it.url || it.title;
      if (seen[key]) continue;
      seen[key] = 1;
      uniq.push(it);
    }
    signals[s] = uniq;
  }
  let wiki = [];
  try { wiki = wikipediaVelocity(plan.wikipedia_titles || []) || []; } catch (err) { wiki = []; }
  return { signals: signals, wikipedia: wiki };
}

// ---------------------------------------------------------------------------
// Stage 3 — Deep read: fetch top documents, extract facts with the LLM
// ---------------------------------------------------------------------------
function htmlToText(html) {
  html = String(html || '').replace(/<(script|style|nav|header|footer|aside|noscript)[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  const am = /<article[^>]*>([\s\S]*?)<\/article>/i.exec(html);
  if (am) html = am[1];
  let text = html.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
  const sm = /[A-Z][^.!?]{80,}[.!?]/.exec(text);
  if (sm && sm.index < text.length / 2) text = text.slice(sm.index);
  return text.slice(0, 3500);
}

function pickReadCandidates(signals) {
  const candidates = [];
  for (const source of ['hackernews', 'news']) {
    for (const it of (signals[source] || [])) {
      const url = it.url || '';
      if (url.indexOf('http') !== 0) continue;
      const dd = daysAgo(it.date || '');
      const recency = (dd !== null && dd <= CURRENT_DAYS) ? 3 : 1;
      candidates.push(Object.assign({}, it, { _score: ((it.engagement || 0) + 10) * recency, _source: source }));
    }
  }
  candidates.sort(function (a, b) { return b._score - a._score; });
  const picked = [], perDomain = {};
  for (const c of candidates) {
    const dom = netloc(c.url);
    if ((perDomain[dom] || 0) >= 2) continue;
    perDomain[dom] = (perDomain[dom] || 0) + 1;
    picked.push(c);
    if (picked.length >= MAX_DEEP_READS) break;
  }
  return picked;
}

function deepRead(signals) {
  const picked = pickReadCandidates(signals);
  if (!picked.length) return [];
  const haveLlm = I.isAvailable();
  const docs = [];
  for (const c of picked) {
    let text = '';
    try {
      const r = httpGet(c.url, UA, 10);
      const ct = (r.headers && r.headers['Content-Type'] && r.headers['Content-Type'][0]) || 'html';
      if (r.statusCode !== 200 || String(ct).indexOf('html') < 0) continue;
      text = htmlToText(bodyText(r));
      if (text.length < 300) continue;
    } catch (err) { continue; }

    let facts = '', entities = [];
    if (haveLlm) {
      try {
        const resp = I.llm(
          'Extract the key CURRENT facts from this article for a trend researcher. ' +
          'Return 2-4 bullets, each with concrete numbers/dates where present, then a ' +
          "final line 'ENTITIES: comma, separated, names' listing companies/products/people mentioned.\n\n" +
          'Article (' + (c.date || 'undated') + '): ' + c.title + '\n\n' + text);
        if (resp) {
          const lines = String(resp).trim().split(/\r?\n/);
          let entLine = '';
          for (const l of lines) { if (l.toUpperCase().indexOf('ENTITIES:') === 0) { entLine = l; break; } }
          entities = entLine.split(':').slice(1).join(':').split(',').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 8);
          facts = lines.filter(function (l) { return l.toUpperCase().indexOf('ENTITIES:') !== 0; }).join('\n').trim();
        }
      } catch (err) { /* fall through to text fallback */ }
    }
    if (!facts) facts = '- ' + text.slice(0, 400) + '…';
    docs.push({ title: c.title, url: c.url, date: c.date || '', source: c._source || '', facts: facts, entities: entities });
  }
  return docs;
}

// ---------------------------------------------------------------------------
// Stage 4 — Trend math (pure code)
// ---------------------------------------------------------------------------
function computeTrends(signals, wikipedia, docs, prevMetrics) {
  const momentum = {};
  const sourceKeys = Object.keys(signals);
  for (const source of sourceKeys) {
    const items = signals[source] || [];
    let current = 0, baseline = 0, undated = 0;
    for (const it of items) {
      const dd = daysAgo(it.date || '');
      if (dd === null) undated += 1;
      else if (dd <= CURRENT_DAYS) current += 1;
      else if (dd <= BASELINE_DAYS) baseline += 1;
    }
    const weeklyBaseline = baseline / 3.0;
    let growth;
    if (weeklyBaseline > 0) growth = Math.round((current - weeklyBaseline) / weeklyBaseline * 100);
    else growth = (current === 0) ? null : 100;
    momentum[source] = {
      current: current,
      weeklyBaseline: Math.round(weeklyBaseline * 10) / 10,
      growthPct: growth,
      undated: undated,
    };
  }

  // GitHub star deltas vs the previous run (github not swept here -> usually empty).
  const starMap = {};
  for (const it of (signals.github || [])) { if (it.title) starMap[it.title] = it.stars || 0; }
  const prevStars = (prevMetrics && prevMetrics.starMap) || {};
  const starDeltas = [];
  for (const name of Object.keys(starMap)) {
    if (Object.prototype.hasOwnProperty.call(prevStars, name) && starMap[name] > prevStars[name]) {
      starDeltas.push({ repo: name, stars: starMap[name], delta: starMap[name] - prevStars[name] });
    }
  }
  starDeltas.sort(function (a, b) { return b.delta - a.delta; });

  // New since the previous run: URLs never seen for this topic.
  const urlSet = {};
  for (const source of sourceKeys) for (const it of (signals[source] || [])) { if (it.url) urlSet[it.url] = 1; }
  const urls = Object.keys(urlSet).sort();
  const prevUrls = {};
  let hasPrevUrls = false;
  for (const u of ((prevMetrics && prevMetrics.urls) || [])) { prevUrls[u] = 1; hasPrevUrls = true; }
  let newItems = [];
  if (hasPrevUrls) {
    for (const source of sourceKeys) for (const it of (signals[source] || [])) {
      if (it.url && !prevUrls[it.url]) newItems.push({ title: it.title, url: it.url || '', source: source });
    }
  }

  const entSet = {};
  for (const d of docs) for (const en of (d.entities || [])) entSet[en] = 1;
  const entities = Object.keys(entSet).sort();
  const prevEnt = {};
  let hasPrevEnt = false;
  for (const en of ((prevMetrics && prevMetrics.entities) || [])) { prevEnt[en] = 1; hasPrevEnt = true; }
  const newEntities = hasPrevEnt ? entities.filter(function (en) { return !prevEnt[en]; }) : [];

  return {
    momentum: momentum,
    wikipedia: wikipedia,
    starMap: starMap,
    starDeltas: starDeltas.slice(0, 5),
    urls: urls,
    entities: entities,
    newEntities: newEntities.slice(0, 10),
    newSinceLastRun: hasPrevUrls ? newItems.length : null,
    newItems: newItems.slice(0, 8),
    firstRun: !hasPrevUrls,
  };
}

// ---------------------------------------------------------------------------
// Stage 5 — Synthesis
// ---------------------------------------------------------------------------
function arrow(g) { return g === null || g === undefined ? 'flat' : (g >= 0 ? '+' + g + '% w/w' : g + '% w/w'); }

function momentumLines(metrics) {
  const lines = [];
  const mm = metrics.momentum || {};
  for (const source of Object.keys(mm)) {
    const m = mm[source];
    if (m.current === 0 && m.weeklyBaseline === 0) continue;
    lines.push('- ' + (SOURCE_LABELS[source] || source) + ': ' + m.current + ' mentions this week vs ' +
      m.weeklyBaseline + '/week baseline (' + arrow(m.growthPct) + ')');
  }
  for (const w of (metrics.wikipedia || [])) {
    lines.push("- Wikipedia '" + w.title + "': " + fmtNum(w.views7d) + ' views this week vs ' +
      fmtNum(w.weeklyBaseline) + '/week (' + arrow(w.growthPct) + ')');
  }
  for (const s of (metrics.starDeltas || [])) {
    lines.push('- GitHub ' + s.repo + ': +' + s.delta + ' stars since last run (' + fmtNum(s.stars) + ' total)');
  }
  return lines;
}

function topSignalLines(signals, perSource) {
  perSource = perSource || 4;
  const lines = [];
  for (const source of Object.keys(signals)) {
    const items = signals[source] || [];
    if (!items.length) continue;
    lines.push('**' + (SOURCE_LABELS[source] || source) + '**');
    for (const it of items.slice(0, perSource)) {
      const date = it.date ? ', ' + it.date : '';
      const meta = it.meta ? ' (' + it.meta + date + ')' : (date ? ' (' + it.date + ')' : '');
      const link = it.url ? '[' + it.title + '](' + it.url + ')' : it.title;
      lines.push('- ' + link + meta);
    }
    lines.push('');
  }
  return lines;
}

function structuredDigest(topicName, metrics, docs, signals) {
  let parts = ['## Momentum — ' + topicName, ''];
  const momentum = momentumLines(metrics);
  parts = parts.concat(momentum.length ? momentum : ['- Not enough dated signal to measure velocity this run.']);
  if (metrics.newSinceLastRun) {
    parts = parts.concat(['', '## New since last run (' + metrics.newSinceLastRun + ')', '']);
    parts = parts.concat((metrics.newItems || []).map(function (n) {
      return '- [' + n.title + '](' + n.url + ') — ' + (SOURCE_LABELS[n.source] || n.source);
    }));
  }
  if (docs.length) {
    parts = parts.concat(['', '## Key developments', '']);
    for (const d of docs) {
      parts.push('### [' + d.title + '](' + d.url + ') (' + (d.date || 'undated') + ')');
      parts.push(d.facts);
      parts.push('');
    }
  }
  parts = parts.concat(['', '## Top signals', '']);
  parts = parts.concat(topSignalLines(signals));
  return parts.join('\n').trim();
}

function synthesizeReport(topic, plan, signals, metrics, docs) {
  const name = U.str(topic.get('name'));
  const digestInputs = {
    momentum: momentumLines(metrics).join('\n') || '(no dated signal)',
    new: (metrics.newItems || []).map(function (n) { return '- [' + n.title + '](' + n.url + ') — ' + n.source; }).join('\n') ||
      (metrics.firstRun ? '(first run — no previous run to diff against)' : '(nothing new)'),
    docs: docs.map(function (d) { return 'SOURCE: [' + d.title + '](' + d.url + ') — ' + (d.date || 'undated') + '\n' + d.facts; }).join('\n\n') ||
      '(no documents could be read)',
    signals: topSignalLines(signals).join('\n'),
  };
  if (I.isAvailable()) {
    const today = new Date().toISOString().slice(0, 10);
    const notes = U.str(topic.get('notes')).trim();
    const prompt =
      'You are a trend researcher. Today is ' + today + '. Topic: "' + name + '" ' +
      '(domain: ' + (plan.domain || 'general') + ').' +
      (notes ? ' The team cares about: ' + notes + '.' : '') +
      '\n\nBelow is structured, dated intelligence gathered TODAY. HARD RULES: every claim ' +
      'must cite one of the provided links with its date; use ONLY the material below — no ' +
      'background knowledge filler; if a section has no supporting material, write one line ' +
      'saying so.\n\n' +
      '=== MOMENTUM (computed) ===\n' + digestInputs.momentum + '\n\n' +
      '=== NEW SINCE LAST RUN ===\n' + digestInputs.new + '\n\n' +
      '=== DOCUMENT EXTRACTS (read today) ===\n' + digestInputs.docs + '\n\n' +
      '=== TOP SIGNALS BY SOURCE ===\n' + digestInputs.signals + '\n\n' +
      'Write a markdown report with EXACTLY these sections:\n' +
      '## TL;DR\n' +
      '## What changed since last run\n' +
      '## Momentum\n(interpret the computed numbers — what is accelerating, what is cooling)\n' +
      '## Key developments\n(from the document extracts, each bullet cited [title](url) with date)\n' +
      '## Community signal\n(what Reddit/X/HN/YouTube discussion reveals)\n' +
      '## Data worth quoting\n(hard numbers with sources)\n' +
      '## Content angles\n(3 specific pieces we could publish, one-line hook each)\n' +
      'Return ONLY the markdown report.';
    try {
      const report = I.llm(prompt);
      if (report && String(report).trim().length > 100) return String(report).trim();
    } catch (err) { console.log('[Research] synthesis LLM failed: ' + err); }
  }
  return structuredDigest(name, metrics, docs, signals);
}

function summarizeRun(topicName, reportMd) {
  if (I.isAvailable()) {
    try {
      const s = I.llm('Summarize this trend report on "' + topicName + '" in 2 sentences for a dashboard card. ' +
        'Lead with the single most important development. Plain text only.\n\n' + String(reportMd).slice(0, 5000));
      if (s) return String(s).trim().slice(0, 600);
    } catch (err) { /* fall through */ }
  }
  const lines = String(reportMd || '').split(/\r?\n/);
  let line = '';
  for (const l of lines) { const t = l.trim(); if (t && t[0] !== '#') { line = t; break; } }
  return line.slice(0, 300);
}

// ---------------------------------------------------------------------------
// The synchronous pipeline runner
// ---------------------------------------------------------------------------
function setStage(app, run, stage) {
  try { run.set('stage', stage); app.save(run); } catch (e) { /* keep going */ }
}

function executeRun(app, runId, actor) {
  actor = actor || 'system';
  let run;
  try { run = app.findRecordById('research_runs', runId); } catch (e) { return; }
  if (!run || U.str(run.get('status')) !== 'running') return;

  try {
    let topic;
    try { topic = app.findRecordById('research_topics', U.str(run.get('topic_id'))); } catch (e) { topic = null; }
    if (!topic) {
      run.set('status', 'failed');
      run.set('error', 'Topic no longer exists');
      run.set('stage', 'done');
      run.set('finished_at', U.nowIso());
      app.save(run);
      return;
    }

    // Most recent completed run for this topic, created before this one.
    const prevRun = U.firstOrNull(app, 'research_runs',
      'topic_id = {:t} && status = "done" && created < {:c}',
      { t: topic.id, c: U.str(run.get('created')) });
    const prevMetrics = prevRun ? U.jget(prevRun, 'metrics', null) : null;

    setStage(app, run, 'planning');
    const plan = buildPlan(topic);

    setStage(app, run, 'sweeping');
    const sweep = sweepSources(plan);
    const signals = sweep.signals || {};
    const wikipedia = sweep.wikipedia || [];
    let total = 0;
    for (const k of Object.keys(signals)) total += (signals[k] || []).length;

    let docs = [];
    if (total > 0) {
      setStage(app, run, 'reading');
      try { docs = deepRead(signals); } catch (err) { console.log('[Research] deep read failed: ' + err); docs = []; }
    }

    setStage(app, run, 'analyzing');
    const metrics = computeTrends(signals, wikipedia, docs, prevMetrics);
    metrics.plan = { domain: plan.domain, queries: plan.queries };

    let report = '';
    if (total > 0 || wikipedia.length) {
      setStage(app, run, 'writing');
      report = synthesizeReport(topic, plan, signals, metrics, docs);
    }

    if (report) {
      run.set('status', 'done');
      run.set('report_md', report);
      run.set('summary', summarizeRun(U.str(topic.get('name')), report));
    } else {
      run.set('status', 'failed');
      run.set('error', 'No sources reachable — check the network and run again.');
    }

    // Preserve V1 run.sources shape: { counts, items } (serializer splits these).
    const counts = {}, items = {};
    for (const k of Object.keys(signals)) {
      const v = signals[k] || [];
      counts[k] = v.length;
      items[k] = v.slice(0, 6).map(function (it) {
        return { title: it.title, url: it.url, date: it.date, meta: it.meta };
      });
    }
    run.set('sources', { counts: counts, items: items });
    run.set('metrics', metrics);
    run.set('stage', 'done');
    run.set('finished_at', U.nowIso());
    app.save(run);

    try { topic.set('last_run_at', U.nowIso()); app.save(topic); } catch (e) { /* non-fatal */ }

    U.activity(app, {
      actor: actor,
      kind: 'research.run',
      target: 'research_topic:' + topic.id,
      summary: "Research run on '" + U.str(topic.get('name')) + "': " + total + ' signals, ' + docs.length +
        ' documents read' + (plan.domain ? ', domain=' + plan.domain : ''),
      status: U.str(run.get('status')) === 'done' ? 'success' : 'failure',
    });
  } catch (err) {
    console.log('[Research] Run ' + runId + ' crashed: ' + err);
    try {
      const r2 = app.findRecordById('research_runs', runId);
      if (r2 && U.str(r2.get('status')) === 'running') {
        r2.set('status', 'failed');
        r2.set('error', String(err).slice(0, 490));
        r2.set('stage', 'done');
        r2.set('finished_at', U.nowIso());
        app.save(r2);
      }
    } catch (e2) { /* give up */ }
  }
}

// ---------------------------------------------------------------------------
// Serializer: topic + latestRun (V1 `_topic_dict`).
// ---------------------------------------------------------------------------
function latestRunFor(app, topicId) {
  const rows = app.findRecordsByFilter('research_runs', 'topic_id = {:t}', '-created', 1, 0, { t: topicId }).filter(Boolean);
  return rows.length ? U.serialize(app, 'research_runs', rows[0]) : null;
}

function topicDict(app, topicRec) {
  const d = U.serialize(app, 'research_topics', topicRec);
  d.latestRun = latestRunFor(app, topicRec.id);
  return d;
}

module.exports = {
  executeRun: executeRun,
  topicDict: topicDict,
  latestRunFor: latestRunFor,
  // exported for reuse/testing
  buildPlan: buildPlan,
  sweepSources: sweepSources,
  deepRead: deepRead,
  computeTrends: computeTrends,
  synthesizeReport: synthesizeReport,
  summarizeRun: summarizeRun,
};
