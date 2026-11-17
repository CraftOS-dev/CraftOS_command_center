/// <reference path="../pb_data/types.d.ts" />
/**
 * Integration bridge wrapper — V1 `integration_client` semantics over the
 * system `_craftbot_bridge.js`. REQUIRE inside handlers:
 *   const I = require(`${__hooks}/lib_integrations.js`);
 *
 * Everything degrades gracefully when the CraftBot bridge is absent (env unset).
 */

function env() {
  const url = $os.getenv('CRAFTBOT_BRIDGE_URL');
  const token = $os.getenv('CRAFTBOT_BRIDGE_TOKEN');
  if (!url || !token) return null;
  return { url: url, token: token };
}

function isAvailable() { return env() !== null; }

// GET /api/integrations/available -> [{ id, connected, granted }]
function available() {
  const e = env();
  if (!e) return [];
  try {
    const res = $http.send({
      url: e.url + '/api/integrations/available',
      method: 'GET',
      headers: { authorization: 'Bearer ' + e.token },
      timeout: 30,
    });
    const j = res.json;
    if (Array.isArray(j)) return j;
    if (j && Array.isArray(j.integrations)) return j.integrations;
    return [];
  } catch (err) { return []; }
}

function isConnected(integrationId) {
  const list = available();
  for (const it of list) if (it && it.id === integrationId) return !!it.connected;
  return false;
}

// Raw provider proxy. Returns { status, data } (bridge shape); { status: 503 } offline.
//
// The CraftBot bridge enforces a CAPABILITY gate: an integration is usable only
// if it appears in manifest.capabilities.integrations, which the validation gate
// DERIVES by scanning hooks for literal `callIntegration('<id>')` references.
// A generic `callIntegration(integration, …)` with a variable id is invisible to
// that scan, so the manifest ends up with no integrations and the bridge 403s
// every call. We therefore dispatch through LITERAL ids the gate can see.
function proxy(integration, method, url, body, headers) {
  const bridge = require(`${__hooks}/_craftbot_bridge.js`);
  const b = body || null;
  const h = headers || {};
  switch (integration) {
    case 'github': return bridge.callIntegration('github', method, url, b, h);
    case 'stripe': return bridge.callIntegration('stripe', method, url, b, h);
    case 'discord': return bridge.callIntegration('discord', method, url, b, h);
    case 'google_workspace': return bridge.callIntegration('google_workspace', method, url, b, h);
    case 'google_drive': return bridge.callIntegration('google_drive', method, url, b, h);
    case 'google_youtube': return bridge.callIntegration('google_youtube', method, url, b, h);
    case 'twitter': return bridge.callIntegration('twitter', method, url, b, h);
    default: return bridge.callIntegration(integration, method, url, b, h);
  }
}

// LLM completion -> string ('' when bridge is down), matching V1 llm_complete.
function llm(prompt, systemMessage) {
  const bridge = require(`${__hooks}/_craftbot_bridge.js`);
  return bridge.callLLM(prompt, systemMessage || '');
}

// Convenience: LLM with deterministic fallback text when the bridge is unavailable.
function llmOr(prompt, systemMessage, fallback) {
  const out = llm(prompt, systemMessage);
  return out && String(out).trim() ? out : (fallback || '');
}

module.exports = { env, isAvailable, available, isConnected, proxy, llm, llmOr };
