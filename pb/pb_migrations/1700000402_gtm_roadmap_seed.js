/// <reference path="../pb_data/types.d.ts" />
/**
 * Seed the Go-to-market roadmap (Strategy > Go-to-market) from the company-os
 * GTM diagram (market-and-customers/gtm-roadmap-2026-08-13.drawio): the 12 GTM
 * motions across the three rollout phases, one roadmap card each.
 *
 * Rows live in roadmap_items scoped by product_id='gtm', so they never mix
 * with the company roadmap (product_id='') or per-product roadmaps (PB ids).
 * Positions form three columns matching the frontend's default work-week
 * dividers (WW 14 x=40, WW 36 x=360, WW 49 x=680; cards at x=60/380/700).
 */
migrate(
  (app) => {
    // [title, description, quarter, status, posX, posY]
    const MOTIONS = [
      // ── Phase 1 (April 2026~) ─────────────────────────────────────────
      ['A · Dogfooding marketing',
        'Phase 1 (Apr 2026~) · ¥50,000/M. Motion A: internal CraftBot instances run the research → content generation → posting loop; the same loop feeds the Founder Newsletter and outreach.',
        '2026-Q2', 'in_progress', 60, 40],
      // ── Phase 2 (September 2026~): B + E + F + UGC + Commission ──────
      ['B · Living UI Ecosystem',
        'Phase 2 (Sep 2026~) · ¥150,000/M. Motion B: Living UI Marketplace, where developers and opportunists supply Living UIs and founders and power-users consume them; third-party marketplaces follow.',
        '2026-Q3', 'in_progress', 380, 40],
      ['E · Open-source distribution',
        'Phase 2 (Sep 2026~) · ¥0. Motion E: open-source project as a distribution channel.',
        '2026-Q3', 'in_progress', 380, 140],
      ['F · Free tools as demo',
        'Phase 2 (Sep 2026~) · ¥50,000/M. Motion F: offer a useful free micro-SaaS tool (fee calculator, resume builder, people finder, ...) that sends interested users into CraftOS.',
        '2026-Q3', 'in_progress', 380, 240],
      ['Commission Program',
        'Phase 2 (Sep 2026~) · ¥50,000/M. Commission for creators/partners who bring in customers (runs as growth/campaigns/creator-commission-program).',
        '2026-Q3', 'in_progress', 380, 340],
      ['UGC program',
        'Phase 2 (Sep 2026~) · ¥500,000/M. User-generated content program.',
        '2026-Q3', 'in_progress', 380, 440],
      // ── Phase 3 (December 2026~): C + D + G + Ads + Joint + US Beta ──
      ['C · Community growth',
        'Phase 3 (Dec 2026~) · ¥50,000/M. Motion C: CraftBot community plus startup communities (JETRO, StartX, Startpass, Antler, ...); host small meetups, dinners and roundtables.',
        '2026-Q4', 'planned', 700, 40],
      ['D · CraftOS Startup Program',
        'Phase 3 (Dec 2026~) · ¥200,000/M. Motion D: education program that teaches founders to automate their business, free CraftOS usage, and a CraftOS startup community.',
        '2026-Q4', 'planned', 700, 140],
      ['G · Sales-led growth (SLG)',
        'Phase 3 (Dec 2026~) · ¥400,000/M. Motion G: founder-led sales, paid workflow setup sessions, helping existing customers use more of CraftOS, email/LinkedIn outreach to target companies, and recruiting agencies that sell and set up CraftOS.',
        '2026-Q4', 'planned', 700, 240],
      ['Ads campaign',
        'Phase 3 (Dec 2026~) · ¥200,000/M. Paid ads campaign.',
        '2026-Q4', 'planned', 700, 340],
      ['Joint partner campaigns',
        'Phase 3 (Dec 2026~) · ¥50,000/M. Choose integrations customers already want and run joint campaigns promoting the combined solution with the partner.',
        '2026-Q4', 'planned', 700, 440],
      ['US Beta Group',
        'Phase 3 (Dec 2026~) · ¥100,000/M. Recruit 10-20 US users, help them weekly, and give successful users a clear paid offer.',
        '2026-Q4', 'planned', 700, 540],
    ];

    const col = app.findCollectionByNameOrId('roadmap_items');
    for (const m of MOTIONS) {
      const r = new Record(col);
      r.set('title', m[0]); r.set('description', m[1]);
      r.set('quarter', m[2]); r.set('status', m[3]);
      r.set('owner', ''); r.set('target_date', '');
      r.set('pos_x', m[4]); r.set('pos_y', m[5]);
      r.set('prerequisite_ids', []); r.set('product_id', 'gtm'); r.set('github_ref', '');
      app.save(r);
    }
  },
  (app) => {
    try {
      const rows = app.findRecordsByFilter('roadmap_items', "product_id = 'gtm'", '', 0, 0);
      for (const r of rows) { if (r) app.delete(r); }
    } catch (e) { /* ignore */ }
  },
);
