/**
 * PromptGuard — local, consistent pseudonymisation.
 *
 * Replaces detected spans with stable tokens such as [BSN-1]. The same value
 * in one conversation always gets the same token. Keep the map in the
 * extension's isolated world, never in the page's sessionStorage (the site
 * can read that). The map is never sent anywhere.
 *
 * Tokens are used instead of fictitious-but-valid BSN/IBAN values: a checksum-
 * valid stand-in would be detected again and could be mistaken for a real
 * number. Category hits that are not a single value (payslip, contract, zorg)
 * are left in place; the banner still covers them.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PromptGuardPseudonym = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TOKEN = {
    bsn: 'BSN',
    rsin: 'RSIN',
    kvk: 'KVK',
    'iban-nl': 'IBAN',
    iban: 'IBAN',
    btw: 'BTW',
    postcode: 'POSTCODE',
    'phone-nl': 'TEL',
    email: 'EMAIL',
    creditcard: 'KAART',
    'api-key': 'GEHEIM',
    naam: 'NAAM',
    geboortedatum: 'GEB',
  };

  // Heuristic hits cover a keyword or a whole region, not one replaceable value.
  const SKIP = new Set(['loonstrook', 'contract', 'zorg', 'nl-system', 'source-code', 'digid-bsn', 'bestand']);

  function tokenPrefix(type) {
    if (TOKEN[type]) return TOKEN[type];
    if (/^r_[a-z0-9]+$/.test(type)) return 'REGEL';
    return 'GEGEVEN';
  }

  function normalise(type, raw) {
    const value = String(raw || '');
    if (type === 'bsn' || type === 'rsin' || type === 'kvk' || type === 'phone-nl' || type === 'creditcard' || type === 'geboortedatum') {
      return value.replace(/\D/g, '');
    }
    if (type === 'iban-nl' || type === 'iban' || type === 'btw') {
      return value.replace(/\s+/g, '').toUpperCase();
    }
    if (type === 'email') return value.trim().toLowerCase();
    if (type === 'postcode') return value.replace(/\s+/g, '').toUpperCase();
    return value.replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function emptyStore() {
    return { map: {}, seq: {} };
  }

  function loadStore(storage, key) {
    try {
      const raw = storage.getItem(key);
      if (!raw) return emptyStore();
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || typeof parsed.map !== 'object') return emptyStore();
      return { map: parsed.map, seq: parsed.seq && typeof parsed.seq === 'object' ? parsed.seq : {} };
    } catch (e) {
      return emptyStore();
    }
  }

  function saveStore(storage, key, store) {
    try {
      storage.setItem(key, JSON.stringify({ map: store.map, seq: store.seq }));
    } catch (e) {
      /* sessionStorage may be full or blocked; pseudonyms still work in-memory */
    }
  }

  /**
   * @param {string} text
   * @param {Array<{type:string,start:number,end:number}>} matches
   * @param {{map:Object, seq:Object}} store mutated
   */
  function apply(text, matches, store) {
    if (!text) return { text: text || '', replaced: 0 };
    const spans = (matches || [])
      .filter((m) => m && typeof m.start === 'number' && typeof m.end === 'number' && m.end > m.start)
      .filter((m) => !SKIP.has(m.type))
      .filter((m) => (m.end - m.start) <= 180)
      .sort((a, b) => b.start - a.start || a.end - b.end);

    let out = text;
    let cursor = text.length;
    let replaced = 0;
    for (let i = 0; i < spans.length; i++) {
      const m = spans[i];
      if (m.end > cursor) continue; // overlaps a span we already replaced
      const raw = text.slice(m.start, m.end);
      const norm = normalise(m.type, raw);
      if (!norm) continue;
      const prefix = tokenPrefix(m.type);
      const mapKey = prefix + '\u0000' + norm;
      let token = store.map[mapKey];
      if (!token) {
        store.seq[prefix] = (store.seq[prefix] || 0) + 1;
        token = '[' + prefix + '-' + store.seq[prefix] + ']';
        store.map[mapKey] = token;
      }
      out = out.slice(0, m.start) + token + out.slice(m.end);
      cursor = m.start;
      replaced++;
    }
    return { text: out, replaced };
  }

  function conversationKey(tool, path) {
    return 'pg_pseudo_v1:' + String(tool || 'unknown') + ':' + String(path || '/');
  }

  return { apply, loadStore, saveStore, conversationKey, emptyStore, TOKEN, SKIP };
});
