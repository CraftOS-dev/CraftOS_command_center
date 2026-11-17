/// <reference path="../pb_data/types.d.ts" />
/**
 * Route handlers for growth_ext.pb.js, shared by its /xapi routes (the UI) and the
 * /api/ops agent operations (lib_agent_ops.js), so both run the same code.
 * Each takes the request event; helpers are required inside the function.
 */

// POST /xapi/content/{id}/repurpose
function contentRepurpose(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const I = require(`${__hooks}/lib_integrations.js`);
  const a = A.auth(e, 'operator');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  try {
    const app = e.app;
    const CHANNEL_STYLE = {
      x: 'a punchy X/Twitter thread: 3-6 numbered tweets, strong hook first, no hashtag spam',
      linkedin: 'a LinkedIn post: strong first line, short paragraphs, professional but personal voice',
      newsletter: 'a newsletter section of roughly 150 words, conversational, ending with one clear call to action',
      blog: 'a blog post outline: H2/H3 bullets with a one-line note per section',
      youtube: 'a YouTube video outline: hook, sections, and closing call to action',
      other: 'a general-purpose adaptation that keeps the core message',
    };

    const id = e.request.pathValue('id');
    let parent;
    try { parent = app.findRecordById('content_items', id); }
    catch (err) { return e.json(404, { detail: 'Content not found' }); }

    const b = U.safeBody(e);
    const channels = Array.isArray(b.channels) ? b.channels : [];
    if (!channels.length) return e.json(400, { detail: 'Pick at least one channel' });

    const sourceMaterial =
      'Title: ' + U.str(parent.get('title')) + '\n' +
      'Summary: ' + (U.str(parent.get('summary')) || '(none)') + '\n' +
      'Body:\n' + (U.str(parent.get('body')) || '(none)').slice(0, 6000);

    const llmAvailable = I.isAvailable();

    const created = [];
    for (const channel of channels.slice(0, 6)) {
      const style = CHANNEL_STYLE[channel] || CHANNEL_STYLE.other;
      const prompt =
        'Repurpose the following content into ' + style +
        '. Return ONLY the drafted content, no preamble.\n\n' + sourceMaterial;
      const fallback =
        '[Draft me: adapt for ' + channel + ']\n\n' +
        (U.str(parent.get('body')) || U.str(parent.get('summary')) || '');
      const body = I.llmOr(prompt, '', fallback);

      const childSer = U.create(app, 'content_items', {}, {
        title: parent.get('title'),
        channel: channel,
        status: 'draft',
        owner: U.str(parent.get('owner')),
        summary: U.str(parent.get('summary')),
        body: body,
        parent_id: parent.id,
        source: 'repurposed',
      });
      created.push(childSer);
    }

    U.activity(app, {
      actor: U.str(a.user.get('username')),
      kind: 'content.repurposed',
      target: 'content:' + parent.id,
      summary: "Repurposed '" + U.str(parent.get('title')) + "' into " + created.length +
        ' channel draft(s)' + (llmAvailable ? '' : ' (LLM offline — placeholder drafts)'),
      status: 'success',
    });

    return e.json(200, { created: created, llm: llmAvailable });
  } catch (err) {
    return e.json(500, { detail: 'repurpose failed: ' + err });
  }
}

module.exports = { contentRepurpose };
