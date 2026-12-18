/**
 * PromptGuard — Local Sensitive Data Detection Engine
 *
 * All detection runs locally in the browser. Nothing here calls the network.
 * Open source by design: customers can read and verify every rule.
 *
 * Detectors are designed to minimise false positives by validating
 * checksums (BSN/RSIN elfproef, IBAN mod-97, credit card Luhn) wherever
 * a checksum exists.
 *
 * DETECTOR_VERSION is the semver of the ruleset. It is included in every
 * ingest payload so an auditor can reconstruct exactly which rules ran
 * at the time of detection. Bump on any rule change.
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PromptGuardDetector = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DETECTOR_VERSION = '1.1.0';
  // Scans stay under the 10 ms budget on typical prompts. Longer pastes are
  // truncated locally; the omitted tail is not sent anywhere.
  const MAX_SCAN_CHARS = 80000;

  const Severity = {
    HIGH: 'high',
    MEDIUM: 'medium',
    LOW: 'low',
  };

  // ---------- Helpers ----------

  /** Elfproef for BSN / RSIN (9 digits, last weight = -1). */
  function elfproef(digits) {
    if (digits.length !== 9) return false;
    let sum = 0;
    for (let i = 0; i < 8; i++) sum += parseInt(digits[i], 10) * (9 - i);
    sum += parseInt(digits[8], 10) * -1;
    return sum % 11 === 0;
  }

  /** ISO/IEC 7064 mod-97 check for IBAN. */
  function ibanValid(iban) {
    const compact = iban.replace(/\s+/g, '').toUpperCase();
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(compact)) return false;
    const rearranged = compact.slice(4) + compact.slice(0, 4);
    const numeric = rearranged.replace(/[A-Z]/g, (c) => (c.charCodeAt(0) - 55).toString());
    let remainder = 0;
    for (const ch of numeric) {
      remainder = (remainder * 10 + parseInt(ch, 10)) % 97;
    }
    return remainder === 1;
  }

  /** Luhn check for credit card numbers. */
  function luhn(digits) {
    let sum = 0;
    let alt = false;
    for (let i = digits.length - 1; i >= 0; i--) {
      let n = parseInt(digits[i], 10);
      if (alt) {
        n *= 2;
        if (n > 9) n -= 9;
      }
      sum += n;
      alt = !alt;
    }
    return sum % 10 === 0;
  }

  // ---------- Detectors ----------

  const detectors = [];

  // BSN — 9 digits, elfproef. Allow spaces/dashes/dots inside.
  detectors.push({
    id: 'bsn',
    label: 'BSN',
    severity: Severity.HIGH,
    detect(text) {
      const out = [];
      const re = /(?<![\d])(?:\d[\s.\-]?){8}\d(?![\d])/g;
      let m;
      while ((m = re.exec(text)) !== null) {
        const digits = m[0].replace(/[\s.\-]/g, '');
        if (digits.length === 9 && elfproef(digits) && digits !== '000000000') {
          out.push({ type: 'bsn', start: m.index, end: m.index + m[0].length, severity: Severity.HIGH });
        }
      }
      return out;
    },
  });

  // RSIN — 9 digits, same elfproef. We classify any elfproef-passing 9-digit
  // number as 'bsn' by default; if it's preceded by RSIN/KvK keywords, classify as rsin.
  detectors.push({
    id: 'rsin',
    label: 'RSIN',
    severity: Severity.HIGH,
    detect(text) {
      const out = [];
      const re = /\bRSIN[:\s]*((?:\d[\s.\-]?){8}\d)\b/gi;
      let m;
      while ((m = re.exec(text)) !== null) {
        const digits = m[1].replace(/[\s.\-]/g, '');
        if (digits.length === 9 && elfproef(digits)) {
          out.push({ type: 'rsin', start: m.index, end: m.index + m[0].length, severity: Severity.HIGH });
        }
      }
      return out;
    },
  });

  // KvK number — 8 digits, often labelled. No checksum.
  detectors.push({
    id: 'kvk',
    label: 'KvK-nummer',
    severity: Severity.MEDIUM,
    detect(text) {
      const out = [];
      const re = /\b(?:KvK|Kamer van Koophandel)[\s.:#-]*(\d{8})\b/gi;
      let m;
      while ((m = re.exec(text)) !== null) {
        out.push({ type: 'kvk', start: m.index, end: m.index + m[0].length, severity: Severity.MEDIUM });
      }
      return out;
    },
  });

  // Dutch IBAN — NL + 2 check + 4 letters + 10 digits, mod-97.
  detectors.push({
    id: 'iban-nl',
    label: 'IBAN (NL)',
    severity: Severity.HIGH,
    detect(text) {
      const out = [];
      const re = /\bNL\d{2}[\s]?[A-Z]{4}[\s]?\d{4}[\s]?\d{4}[\s]?\d{2}\b/g;
      let m;
      while ((m = re.exec(text)) !== null) {
        if (ibanValid(m[0])) {
          out.push({ type: 'iban-nl', start: m.index, end: m.index + m[0].length, severity: Severity.HIGH });
        }
      }
      return out;
    },
  });

  // Generic IBAN — any country, mod-97.
  detectors.push({
    id: 'iban',
    label: 'IBAN (international)',
    severity: Severity.HIGH,
    detect(text) {
      const out = [];
      const re = /\b[A-Z]{2}\d{2}(?:[\s]?[A-Z0-9]){11,30}\b/g;
      let m;
      while ((m = re.exec(text)) !== null) {
        if (m[0].startsWith('NL')) continue; // covered by iban-nl
        if (ibanValid(m[0])) {
          out.push({ type: 'iban', start: m.index, end: m.index + m[0].length, severity: Severity.HIGH });
        }
      }
      return out;
    },
  });

  // BTW-id — NL + 9 digits + B + 2 digits.
  detectors.push({
    id: 'btw',
    label: 'BTW-nummer',
    severity: Severity.MEDIUM,
    detect(text) {
      const out = [];
      const re = /\bNL\d{9}B\d{2}\b/gi;
      let m;
      while ((m = re.exec(text)) !== null) {
        out.push({ type: 'btw', start: m.index, end: m.index + m[0].length, severity: Severity.MEDIUM });
      }
      return out;
    },
  });

  // Dutch postcode — 4 digits + 2 letters (uppercase).
  // Context-check: only flag when surrounded by address indicators within 50 chars,
  // or when the word "postcode"/"pc:" appears nearby. This avoids false positives on
  // room numbers, product codes, reference numbers etc.
  detectors.push({
    id: 'postcode',
    label: 'Postcode',
    severity: Severity.LOW,
    detect(text) {
      const out = [];
      const re = /\b\d{4}\s?[A-Z]{2}\b/g;
      // Street-type suffixes that indicate an actual address context.
      // We use a non-left-boundary match so compound words like "Keizersgracht"
      // and "Kalverstraat" are caught by their street-type suffix.
      const streetIndicators = /(?:straat|laan|weg|plein|kade|singel|dijk|gracht|allee|boulevard|dreef|steeg|pad|hof|ring|baan)\b/i;
      // "postcode", "pc:", or "postadres" also signal address context.
      const postcodeKeyword = /\b(?:postcode|postadres|pc\s*:)/i;
      let m;
      while ((m = re.exec(text)) !== null) {
        // Extract a 50-char window around the match for context inspection.
        const windowStart = Math.max(0, m.index - 50);
        const windowEnd = Math.min(text.length, m.index + m[0].length + 50);
        const window = text.slice(windowStart, windowEnd);
        if (streetIndicators.test(window) || postcodeKeyword.test(window)) {
          out.push({ type: 'postcode', start: m.index, end: m.index + m[0].length, severity: Severity.LOW });
        }
      }
      return out;
    },
  });

  // Dutch phone — +31 or 06-prefix mobile or landline.
  detectors.push({
    id: 'phone-nl',
    label: 'Telefoonnummer',
    severity: Severity.MEDIUM,
    detect(text) {
      const out = [];
      // +31 6 1234 5678 or 06-12345678 or 020-1234567
      // The lookbehind keeps the 10-digit tail of an IBAN (…ABNA0417164300)
      // from being read as a landline.
      const re = /(?<![A-Za-z0-9])(?:\+31[\s-]?|0)(?:6[\s-]?\d{8}|[1-5,7-9]\d[\s-]?\d{7})\b/g;
      let m;
      while ((m = re.exec(text)) !== null) {
        out.push({ type: 'phone-nl', start: m.index, end: m.index + m[0].length, severity: Severity.MEDIUM });
      }
      return out;
    },
  });

  // Email — single conservative pattern.
  detectors.push({
    id: 'email',
    label: 'E-mailadres',
    severity: Severity.MEDIUM,
    detect(text) {
      const out = [];
      const re = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
      let m;
      while ((m = re.exec(text)) !== null) {
        out.push({ type: 'email', start: m.index, end: m.index + m[0].length, severity: Severity.MEDIUM });
      }
      return out;
    },
  });

  // Credit card — 13–19 digits with Luhn check.
  detectors.push({
    id: 'creditcard',
    label: 'Creditcardnummer',
    severity: Severity.HIGH,
    detect(text) {
      const out = [];
      const re = /\b(?:\d[\s-]?){13,19}\b/g;
      let m;
      while ((m = re.exec(text)) !== null) {
        const digits = m[0].replace(/[\s-]/g, '');
        if (digits.length >= 13 && digits.length <= 19 && luhn(digits)) {
          out.push({ type: 'creditcard', start: m.index, end: m.index + m[0].length, severity: Severity.HIGH });
        }
      }
      return out;
    },
  });

  // API keys — well-known prefixes.
  detectors.push({
    id: 'api-key',
    label: 'API-key / token',
    severity: Severity.HIGH,
    detect(text) {
      const out = [];
      const patterns = [
        { name: 'openai', re: /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}\b/g },
        { name: 'anthropic', re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g },
        { name: 'aws', re: /\bAKIA[0-9A-Z]{16}\b/g },
        { name: 'github', re: /\bgh[pousr]_[A-Za-z0-9_]{36,}\b/g },
        { name: 'slack', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g },
        { name: 'google', re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
        { name: 'stripe', re: /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{24,}\b/g },
        { name: 'private-key', re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g },
        { name: 'jwt', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
      ];
      for (const p of patterns) {
        let m;
        while ((m = p.re.exec(text)) !== null) {
          out.push({ type: 'api-key', subtype: p.name, start: m.index, end: m.index + m[0].length, severity: Severity.HIGH });
        }
      }
      return out;
    },
  });

  // Salary / loonstrook signatures — Dutch payroll-specific keywords.
  // Detects structured presence of salary information, not individual numbers.
  detectors.push({
    id: 'loonstrook',
    label: 'Salarisgegevens',
    severity: Severity.HIGH,
    detect(text) {
      const out = [];
      const keywords = ['loonheffing', 'vakantiegeld', 'bruto loon', 'nettoloon', 'pensioenpremie', 'aow-premie', 'wga-premie', 'zvw-bijdrage', 'salarisstrook', 'jaaropgaaf'];
      const lower = text.toLowerCase();
      let hits = 0;
      let firstHit = -1;
      for (const kw of keywords) {
        const idx = lower.indexOf(kw);
        if (idx !== -1) {
          hits++;
          if (firstHit === -1 || idx < firstHit) firstHit = idx;
        }
      }
      // Two or more salary terms indicates an actual loonstrook, not a passing mention.
      if (hits >= 2 && firstHit !== -1) {
        out.push({ type: 'loonstrook', start: firstHit, end: firstHit + 30, severity: Severity.HIGH, hits });
      }
      return out;
    },
  });

  // Dutch healthcare data — EPD/HIS exports, patient records, care-specific identifiers.
  // Three or more distinct zorg-domain keywords indicate likely patient data.
  detectors.push({
    id: 'zorg',
    label: 'Zorgdata',
    severity: Severity.HIGH,
    detect(text) {
      const out = [];
      const keywords = [
        'patientnummer', 'patiëntnummer', 'bsn-nummer', 'zorgverzekeringsnummer',
        'agb-code', 'uzovi', 'diagnose', 'behandelplan', 'epd', 'his ',
        'medicatie', 'anamnese', 'dbc-code',
      ];
      const lower = text.toLowerCase();
      let hits = 0;
      let firstHit = -1;
      for (const kw of keywords) {
        const idx = lower.indexOf(kw);
        if (idx !== -1) {
          hits++;
          if (firstHit === -1 || idx < firstHit) firstHit = idx;
        }
      }
      // 3+ distinct healthcare keywords strongly suggests a patient record / EPD export.
      if (hits >= 3 && firstHit !== -1) {
        out.push({ type: 'zorg', start: firstHit, end: firstHit + 30, severity: Severity.HIGH, hits });
      }
      return out;
    },
  });

  // Dutch contract / legal signature
  detectors.push({
    id: 'contract',
    label: 'Contracttekst',
    severity: Severity.MEDIUM,
    detect(text) {
      const out = [];
      const lower = text.toLowerCase();
      const keywords = ['ondergetekende', 'hierna te noemen', 'in aanmerking nemende', 'komen overeen', 'algemene voorwaarden', 'aldus overeengekomen'];
      let hits = 0;
      let firstHit = -1;
      for (const kw of keywords) {
        const idx = lower.indexOf(kw);
        if (idx !== -1) {
          hits++;
          if (firstHit === -1 || idx < firstHit) firstHit = idx;
        }
      }
      if (hits >= 2 && firstHit !== -1) {
        out.push({ type: 'contract', start: firstHit, end: firstHit + 30, severity: Severity.MEDIUM, hits });
      }
      return out;
    },
  });

  // NL business systems — signatures of common payroll/ERP exports
  detectors.push({
    id: 'nl-system',
    label: 'NL-systeem export',
    severity: Severity.MEDIUM,
    detect(text) {
      const out = [];
      const signatures = [
        { sys: 'exact-online', re: /(?:Administratie\s*[:\-]|Grootboekrekening|Dagboek)/i },
        { sys: 'afas', re: /(?:Profit\s+(?:HRM|Financieel)|Medewerker(?:ID|nummer)|InSite|Connector)/i },
        { sys: 'visma', re: /(?:Visma\.net|Visma\s+Severa|Visma\s+Talent)/i },
        { sys: 'loket', re: /(?:Loket\.nl|loket\s+self\s*service|loonstrook\s+via\s+Loket)/i },
        { sys: 'nmbrs', re: /Nmbrs(?:\.nl|\s+payroll)?/i },
        { sys: 'twinfield', re: /Twinfield/i },
      ];
      for (const s of signatures) {
        const m = s.re.exec(text);
        if (m) {
          out.push({ type: 'nl-system', subtype: s.sys, start: m.index, end: m.index + m[0].length, severity: Severity.MEDIUM });
        }
      }
      return out;
    },
  });

  // Source code with secret-likely content (heuristic)
  detectors.push({
    id: 'source-code',
    label: 'Broncode',
    severity: Severity.MEDIUM,
    detect(text) {
      const out = [];
      // Look for code-like density: braces, semicolons, function/class/import keywords
      const codeKeywords = /\b(?:function|class|import|export|const|let|var|public|private|def|return|async|await|=>)\b/g;
      const codeSymbols = /[{};()=]/g;
      const kw = (text.match(codeKeywords) || []).length;
      const sym = (text.match(codeSymbols) || []).length;
      if (text.length > 300 && kw >= 6 && sym / text.length > 0.07) {
        out.push({ type: 'source-code', start: 0, end: Math.min(40, text.length), severity: Severity.MEDIUM });
      }
      return out;
    },
  });

  // Dutch personal name, only after an explicit label. Unlabelled prose
  // ("De Vries won de etappe") is not a hit — that would flood false positives.
  detectors.push({
    id: 'naam',
    label: 'Naam',
    severity: Severity.MEDIUM,
    detect(text) {
      const out = [];
      const re = /(?:^|[\n\r\s,;|(])((?:[Pp]ati[eë]ntnaam|[Pp]atientnaam|[Pp]ati[eë]nt|[Pp]atient|[Cc]li[eë]nt|[Vv]erzekerde|[Mm]edewerker|[Ww]erknemer|[Nn]aam|[Dd]hr\.?|[Mm]evr\.?|[Dd]e[ \t]+[Hh]eer|[Mm]evrouw))(?![A-Za-zÀ-ÿ])[ \t]*[:\-][ \t]+((?:[A-ZÀ-Ý][a-zà-ÿ]{1,}(?:[-'][A-ZÀ-Ý][a-zà-ÿ]+)?|[Vv]an|[Dd]e|[Dd]en|[Dd]er|[Tt]er|[Tt]en|[Hh]et)(?:[ \t]+(?:[A-ZÀ-Ý][a-zà-ÿ]{1,}(?:[-'][A-ZÀ-Ý][a-zà-ÿ]+)?|[Vv]an|[Dd]e|[Dd]en|[Dd]er|[Tt]er|[Tt]en|[Hh]et)){0,5})/g;
      let m;
      while ((m = re.exec(text)) !== null) {
        const name = m[2];
        if (!/[A-ZÀ-Ý][a-zà-ÿ]/.test(name)) continue;
        const start = m.index + m[0].indexOf(name);
        out.push({ type: 'naam', start, end: start + name.length, severity: Severity.MEDIUM });
      }
      return out;
    },
  });

  function validDob(day, month, year) {
    if (year < 1900 || year > new Date().getFullYear()) return false;
    if (month < 1 || month > 12 || day < 1 || day > 31) return false;
    const dt = new Date(Date.UTC(year, month - 1, day));
    return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
  }

  // Date of birth only with a nearby Dutch/English cue. A bare 01-02-2020
  // (invoice, appointment) is not a hit.
  detectors.push({
    id: 'geboortedatum',
    label: 'Geboortedatum',
    severity: Severity.MEDIUM,
    detect(text) {
      const out = [];
      const date = '((?:0?[1-9]|[12]\\d|3[01])[-/.](?:0?[1-9]|1[0-2])[-/.](?:19|20)\\d{2})';
      const cue = '(?:geboortedatum|geboren(?:\\s+op)?|geb\\.?\\s*datum|geb\\.?\\s*dat\\.?|date\\s+of\\s+birth)';
      const patterns = [
        new RegExp('\\b' + cue + '\\b[^0-9]{0,24}' + date, 'gi'),
        new RegExp(date + '[^A-Za-z]{0,16}\\b' + cue + '\\b', 'gi'),
      ];
      for (let p = 0; p < patterns.length; p++) {
        const re = patterns[p];
        let m;
        while ((m = re.exec(text)) !== null) {
          const found = (m[1] && /^\d/.test(m[1])) ? m[1] : m[2];
          if (!found) continue;
          const parts = found.split(/[-/.]/).map((n) => parseInt(n, 10));
          if (parts.length !== 3 || !validDob(parts[0], parts[1], parts[2])) continue;
          const start = m.index + m[0].indexOf(found);
          if (out.some((hit) => hit.start === start)) continue;
          out.push({ type: 'geboortedatum', start, end: start + found.length, severity: Severity.MEDIUM });
        }
      }
      return out;
    },
  });

  function compileSafe(source) {
    if (typeof source !== 'string') return null;
    const src = source.trim();
    if (src.length < 2 || src.length > 200) return null;
    if (/\\[1-9]/.test(src)) return null;
    if (/(?:[*+]|\{\d+,?\d*\})\s*(?:[*+]|\{\d+)/.test(src)) return null;
    if (/\([^)]*[+*][^)]*\)\s*[+*{]/.test(src)) return null;
    try {
      const re = new RegExp(src, 'g');
      const started = Date.now();
      re.test('abcdefghijklmnopqrstuvwxyz');
      re.lastIndex = 0;
      if (Date.now() - started > 15) return null;
      return re;
    } catch (e) {
      return null;
    }
  }

  function applyCustomRules(text, rules, matches) {
    if (!Array.isArray(rules) || rules.length === 0) return;
    const list = rules.slice(0, 20);
    for (let r = 0; r < list.length; r++) {
      const rule = list[r];
      if (!rule || rule.enabled === false) continue;
      const id = typeof rule.id === 'string' && /^r_[a-z0-9]{6,24}$/.test(rule.id) ? rule.id : '';
      if (!id) continue;
      const severity = rule.severity === 'high' || rule.severity === 'low' ? rule.severity : 'medium';
      if (rule.kind === 'regex') {
        const re = compileSafe(rule.pattern);
        if (!re) continue;
        let n = 0;
        let m;
        const started = Date.now();
        while ((m = re.exec(text)) !== null && n < 30) {
          if (Date.now() - started > 8) break;
          if (!m[0]) {
            re.lastIndex++;
            continue;
          }
          matches.push({ type: id, start: m.index, end: m.index + m[0].length, severity, custom: true });
          n++;
        }
      } else if (rule.kind === 'wordlist') {
        const words = String(rule.pattern || '')
          .split(/[\n,;]+/)
          .map((w) => w.trim())
          .filter((w) => w.length >= 4 && w.length <= 80)
          .slice(0, 50);
        const lower = text.toLowerCase();
        for (let w = 0; w < words.length; w++) {
          const needle = words[w].toLowerCase();
          let from = 0;
          let n = 0;
          while (n < 20) {
            const idx = lower.indexOf(needle, from);
            if (idx < 0) break;
            const before = idx === 0 ? '' : lower.charAt(idx - 1);
            const after = lower.charAt(idx + needle.length);
            const edge = (ch) => !ch || !/[a-z0-9]/i.test(ch);
            if (edge(before) && edge(after)) {
              matches.push({ type: id, start: idx, end: idx + needle.length, severity, custom: true });
              n++;
            }
            from = idx + needle.length;
          }
        }
      }
    }
  }

  // ---------- Engine ----------

  /**
   * Run all detectors over text.
   * @param {string} text
   * @returns {{
   *   matches: Array,
   *   counts: Object,         // {bsn: 14, iban-nl: 2, ...}
   *   severityCounts: Object, // {high: 16, medium: 1, low: 0}
   *   total: number,
   *   highest: 'high'|'medium'|'low'|null,
   * }}
   */
  function emptyScan() {
    return { matches: [], counts: {}, severityCounts: {}, total: 0, highest: null };
  }

  function scan(text, options) {
    if (!text || typeof text !== 'string' || text.length === 0) {
      return emptyScan();
    }
    const capped = text.length > MAX_SCAN_CHARS ? text.slice(0, MAX_SCAN_CHARS) : text;
    const matches = [];
    for (const d of detectors) {
      try {
        const found = d.detect(capped);
        for (const f of found) matches.push(f);
      } catch (e) {
        // detectors must never break the whole scan
      }
    }
    try {
      applyCustomRules(capped, options && options.rules, matches);
    } catch (e) {
      // a custom rule must never break built-in detection
    }

    // DigiD context boost: when a BSN is found AND the word "DigiD" appears in the
    // text, this strongly suggests a DigiD session export or SAML token is present.
    // Flag it as an additional high-severity synthetic match so the UI surfaces it.
    const hasBSN = matches.some((m) => m.type === 'bsn');
    const hasDigiD = /\bDigiD\b/i.test(capped);
    if (hasBSN && hasDigiD) {
      matches.push({
        type: 'digid-bsn',
        start: 0,
        end: 0,
        severity: Severity.HIGH,
        hint: 'DigiD context met BSN — mogelijk SAML/sessie-export',
      });
    }

    const counts = {};
    const severityCounts = { high: 0, medium: 0, low: 0 };
    for (const m of matches) {
      counts[m.type] = (counts[m.type] || 0) + 1;
      severityCounts[m.severity] = (severityCounts[m.severity] || 0) + 1;
    }
    let highest = null;
    if (severityCounts.high > 0) highest = 'high';
    else if (severityCounts.medium > 0) highest = 'medium';
    else if (severityCounts.low > 0) highest = 'low';
    return { matches, counts, severityCounts, total: matches.length, highest };
  }

  /** Returns label for a detector type id. */
  function labelFor(typeId) {
    const d = detectors.find((d) => d.id === typeId);
    return d ? d.label : typeId;
  }

  return {
    version: DETECTOR_VERSION,
    scan,
    labelFor,
    compileSafe,
    Severity,
    MAX_SCAN_CHARS,
    detectors: detectors.map((d) => ({ id: d.id, label: d.label, severity: d.severity })),
    // exported for tests
    _internal: { elfproef, ibanValid, luhn },
  };
});
