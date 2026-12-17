/**
 * PromptGuard — payload allowlist.
 *
 * The only object that may be queued or POSTed. Prompt text, match spans,
 * filenames and file bytes are not fields on this object. If a content script
 * accidentally attaches them, they are dropped here.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PromptGuardPayload = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KEYS = ['tool', 'source', 'counts', 'severityCounts', 'total', 'highest', 'characterCount', 'detectorVersion', 'action', 'url'];

  const TYPES = new Set([
    'bsn', 'rsin', 'kvk', 'iban-nl', 'iban', 'btw', 'postcode', 'phone-nl', 'email',
    'creditcard', 'api-key', 'loonstrook', 'contract', 'nl-system', 'source-code',
    'zorg', 'digid-bsn', 'naam', 'geboortedatum', 'bestand',
  ]);

  const TOOLS = new Set([
    'chatgpt', 'chatgpt-work', 'claude', 'claude-team', 'gemini', 'gemini-workspace',
    'copilot', 'copilot-m365', 'mistral', 'mistral-team', 'perplexity', 'perplexity-enterprise',
    'you', 'unknown',
  ]);

  const SOURCES = new Set(['paste', 'submit', 'upload']);
  const ACTIONS = new Set(['monitored', 'warned', 'blocked', 'anonymised']);
  const SEVERITIES = new Set(['high', 'medium', 'low']);

  function allowedType(key) {
    return TYPES.has(key) || /^r_[a-z0-9]{6,24}$/.test(key);
  }

  function numericMap(input, keyOk) {
    const out = {};
    if (!input || typeof input !== 'object') return out;
    for (const [k, v] of Object.entries(input)) {
      if (!keyOk(k)) continue;
      if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) continue;
      out[k] = Math.min(10000, Math.floor(v));
    }
    return out;
  }

  /**
   * @param {unknown} payload
   * @returns {object|null}
   */
  function sanitize(payload) {
    if (!payload || typeof payload !== 'object') return null;
    const src = /** @type {Record<string, unknown>} */ (payload);
    const out = {};

    const tool = typeof src.tool === 'string' && TOOLS.has(src.tool) ? src.tool : 'unknown';
    out.tool = tool;
    out.source = typeof src.source === 'string' && SOURCES.has(src.source) ? src.source : 'paste';
    out.action = typeof src.action === 'string' && ACTIONS.has(src.action) ? src.action : 'monitored';
    out.highest = typeof src.highest === 'string' && SEVERITIES.has(src.highest) ? src.highest : 'low';

    const total = Number(src.total);
    out.total = Number.isFinite(total) ? Math.max(0, Math.min(10000, Math.floor(total))) : 0;
    const chars = Number(src.characterCount);
    out.characterCount = Number.isFinite(chars) ? Math.max(0, Math.min(2_000_000, Math.floor(chars))) : 0;

    out.counts = numericMap(src.counts, allowedType);
    const sev = { high: 0, medium: 0, low: 0 };
    if (src.severityCounts && typeof src.severityCounts === 'object') {
      for (const k of ['high', 'medium', 'low']) {
        const v = src.severityCounts[k];
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) sev[k] = Math.min(10000, Math.floor(v));
      }
    }
    out.severityCounts = sev;

    if (typeof src.detectorVersion === 'string' && /^[a-zA-Z0-9.\-]{1,32}$/.test(src.detectorVersion)) {
      out.detectorVersion = src.detectorVersion;
    } else {
      out.detectorVersion = 'unknown';
    }

    if (typeof src.url === 'string' && src.url.length < 300) {
      try {
        out.url = new URL(src.url).origin;
      } catch (e) {
        /* drop unparsable url */
      }
    }

    // Hard ceiling. A legitimate metadata event is a few hundred bytes.
    if (JSON.stringify(out).length > 4000) return null;
    // Defence in depth: the allowlisted object must not carry the forbidden keys.
    for (const k of Object.keys(out)) {
      if (!KEYS.includes(k)) delete out[k];
    }
    return out;
  }

  return { sanitize, allowedType, TYPES, TOOLS };
});
