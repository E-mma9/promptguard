/**
 * PromptGuard — content script.
 *
 * Runs on supported AI tools. Reads the composer (textarea, contenteditable,
 * ProseMirror, Quill, and open shadow roots), plus the send button, Enter,
 * and file drops. Detection stays in the page. The message sent to the
 * background worker is an allowlisted metadata object.
 *
 * Modes: monitor (log only), warn (banner), block (no proceed), off (do nothing
 * on this tool — comes from per-tool policy).
 */
(function () {
  'use strict';

  if (window.__promptguardLoaded__) return;
  window.__promptguardLoaded__ = true;

  const api = (typeof chrome !== 'undefined' && chrome.runtime) ? chrome : (typeof browser !== 'undefined' ? browser : null);
  if (!api) return;

  const Detector = window.PromptGuardDetector;
  const Sites = window.PromptGuardSites;
  const Pseudo = window.PromptGuardPseudonym;
  const Extract = window.PromptGuardExtract;
  const Payload = window.PromptGuardPayload;
  if (!Detector || !Sites) {
    console.warn('[PromptGuard] detector or site profiles not loaded');
    return;
  }

  const resolved = Sites.resolveTool(location.hostname, document);
  let baseTool = resolved.base;
  let tool = resolved.tool;
  let profile = resolved.profile;

  const settings = {
    mode: 'warn',
    enabled: true,
    minSeverity: 'medium',
  };
  let policy = { tools: {}, rules: [] };

  function refreshTool() {
    const next = Sites.resolveTool(location.hostname, document);
    baseTool = next.base;
    tool = next.tool;
    profile = next.profile;
  }

  function toolConfig() {
    return (policy.tools && (policy.tools[tool] || policy.tools[baseTool])) || null;
  }

  function effectiveMode() {
    const cfg = toolConfig();
    if (cfg && cfg.mode && cfg.mode !== 'inherit') return cfg.mode;
    return settings.mode;
  }

  function effectiveUploads() {
    const cfg = toolConfig();
    if (cfg && cfg.uploads && cfg.uploads !== 'inherit') return cfg.uploads;
    const mode = effectiveMode();
    if (mode === 'off') return 'off';
    if (mode === 'monitor') return 'allow';
    if (mode === 'block') return 'block';
    return 'warn';
  }

  function severityRank(s) {
    return s === 'high' ? 3 : s === 'medium' ? 2 : s === 'low' ? 1 : 0;
  }

  function shouldAct(result) {
    if (!result || !result.highest) return false;
    return severityRank(result.highest) >= severityRank(settings.minSeverity);
  }

  function hashText(s) {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = (((h << 5) + h) + s.charCodeAt(i)) | 0;
    return s.length + ':' + h;
  }

  function scanSignature(result) {
    const counts = result.counts || {};
    return Object.keys(counts).sort().map((k) => k + ':' + counts[k]).join('|');
  }

  function scanText(text) {
    return Detector.scan(text, { rules: policy.rules || [] });
  }

  function editorOf(el) {
    return Sites.editorRoot(el);
  }

  function readEditor(el) {
    const root = editorOf(el);
    if (!root) return '';
    if (root.tagName === 'TEXTAREA' || root.tagName === 'INPUT') return root.value || '';
    return root.innerText || root.textContent || '';
  }

  function writeEditor(el, text) {
    const root = editorOf(el);
    if (!root) return;
    if (root.tagName === 'TEXTAREA' || root.tagName === 'INPUT') {
      const proto = root.tagName === 'TEXTAREA'
        ? window.HTMLTextAreaElement
        : window.HTMLInputElement;
      const desc = proto && Object.getOwnPropertyDescriptor(proto.prototype, 'value');
      if (desc && desc.set) desc.set.call(root, text);
      else root.value = text;
      root.dispatchEvent(new Event('input', { bubbles: true }));
      try { root.focus(); } catch (e) { /* ignore */ }
      return;
    }
    try { root.focus(); } catch (e) { /* ignore */ }
    let wrote = false;
    try {
      const sel = window.getSelection();
      if (sel) {
        const range = document.createRange();
        range.selectNodeContents(root);
        sel.removeAllRanges();
        sel.addRange(range);
        wrote = document.execCommand('insertText', false, text);
      }
    } catch (e) {
      wrote = false;
    }
    const current = root.innerText || root.textContent || '';
    if (!wrote || current.indexOf(text.slice(0, Math.min(12, text.length))) === -1) {
      root.textContent = text;
      root.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    }
  }

  const ACTION_BY_MODE = { monitor: 'monitored', warn: 'warned', block: 'blocked', off: 'monitored' };

  function reportDetection(result, source, characterCount, action) {
    const mode = effectiveMode();
    const payload = {
      tool,
      source,
      counts: result.counts,
      severityCounts: result.severityCounts,
      total: result.total,
      highest: result.highest,
      characterCount,
      detectorVersion: Detector.version || 'unknown',
      action: action || (shouldAct(result) ? (ACTION_BY_MODE[mode] || 'monitored') : 'monitored'),
      url: location.origin,
    };
    const safe = Payload && Payload.sanitize ? Payload.sanitize(payload) : payload;
    if (!safe) return;
    // A port opened at load stays up across awaits (file reads). sendMessage
    // after an await is not a reliable way to wake the worker.
    const live = ensurePort();
    if (live) {
      try {
        live.postMessage({ kind: 'detection', payload: safe });
        return;
      } catch (e) {
        port = null;
      }
    }
    try {
      api.runtime.sendMessage({ kind: 'detection', payload: safe });
    } catch (e) {
      /* background may still be waking */
    }
  }

  let port = null;
  function ensurePort() {
    if (port) return port;
    try {
      port = api.runtime.connect({ name: 'pg' });
      port.onDisconnect.addListener(() => { port = null; });
      return port;
    } catch (e) {
      port = null;
      return null;
    }
  }

  const LABEL = {
    bsn: 'BSN', rsin: 'RSIN', kvk: 'KvK-nummer', 'iban-nl': 'NL IBAN', iban: 'IBAN',
    btw: 'BTW-nummer', postcode: 'postcode', 'phone-nl': 'telefoonnummer', email: 'e-mailadres',
    creditcard: 'creditcardnummer', 'api-key': 'API-key', loonstrook: 'salarisgegevens',
    contract: 'contracttekst', 'nl-system': 'NL-systeem export', 'source-code': 'broncode',
    zorg: 'zorgdata', naam: 'naam', geboortedatum: 'geboortedatum', bestand: 'bestand niet volledig leesbaar',
    'digid-bsn': 'DigiD met BSN',
  };

  function toolLabel(t) {
    return ({
      chatgpt: 'ChatGPT', 'chatgpt-work': 'ChatGPT Team/Enterprise',
      claude: 'Claude', 'claude-team': 'Claude Team',
      gemini: 'Gemini', 'gemini-workspace': 'Gemini Workspace',
      copilot: 'Copilot', 'copilot-m365': 'Microsoft 365 Copilot',
      mistral: 'Mistral', 'mistral-team': 'Mistral Team',
      perplexity: 'Perplexity', 'perplexity-enterprise': 'Perplexity Enterprise',
      you: 'You.com',
    })[t] || t;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function describe(result) {
    return Object.entries(result.counts || {})
      .map(([k, v]) => v + '× ' + (LABEL[k] || (String(k).indexOf('r_') === 0 ? 'eigen regel' : k)))
      .join(', ');
  }

  let bannerEl = null;
  function hideBanner() {
    if (bannerEl && bannerEl.parentNode) bannerEl.parentNode.removeChild(bannerEl);
    bannerEl = null;
  }

  /**
   * actions: { dismiss, proceed, anonymise } — each optional callbacks.
   * dismissLabel overrides the secondary button.
   */
  function showBanner(result, actions) {
    hideBanner();
    actions = actions || {};
    bannerEl = document.createElement('div');
    bannerEl.className = 'pg-banner';
    bannerEl.setAttribute('role', 'dialog');
    bannerEl.setAttribute('aria-modal', 'true');
    bannerEl.setAttribute('aria-labelledby', 'pg-banner-title');

    const safeSeverity = ['high', 'medium', 'low'].includes(result.highest) ? result.highest : 'low';
    const safeTotal = Number(result.total) || 0;
    const dismissLabel = actions.dismissLabel || 'Annuleren';

    const buttons = [];
    buttons.push('<button class="pg-btn pg-btn-dismiss" type="button">' + escapeHtml(dismissLabel) + '</button>');
    if (actions.anonymise) {
      buttons.push('<button class="pg-btn pg-btn-anon" type="button">' + (actions.editOnly ? 'Anonimiseer' : 'Anonimiseer en verstuur') + '</button>');
    }
    if (actions.proceed) {
      buttons.push('<button class="pg-btn pg-btn-proceed" type="button">' + (actions.editOnly ? 'Ongewijzigd laten' : 'Toch versturen') + '</button>');
    }

    bannerEl.innerHTML = ''
      + '<div class="pg-banner-inner pg-sev-' + safeSeverity + '">'
      + '<div class="pg-banner-icon" aria-hidden="true">[ ]</div>'
      + '<div class="pg-banner-body">'
      + '<div class="pg-banner-title" id="pg-banner-title">PromptGuard · <strong>' + safeTotal + '</strong> ' + (safeTotal === 1 ? 'melding' : 'meldingen') + '</div>'
      + '<div class="pg-banner-detail">' + escapeHtml(describe(result)) + '</div>'
      + '<div class="pg-banner-help">Lokaal gecontroleerd voor <strong>' + escapeHtml(toolLabel(tool)) + '</strong>. Controleer wat u deelt.</div>'
      + '</div>'
      + '<div class="pg-banner-actions">' + buttons.join('') + '</div>'
      + '<button class="pg-btn-cancel" type="button" aria-label="Sluiten">×</button>'
      + '</div>';

    document.documentElement.appendChild(bannerEl);
    const dismiss = () => { hideBanner(); if (actions.dismiss) actions.dismiss(); };
    bannerEl.querySelector('.pg-btn-dismiss').addEventListener('click', dismiss);
    bannerEl.querySelector('.pg-btn-cancel').addEventListener('click', dismiss);
    const anon = bannerEl.querySelector('.pg-btn-anon');
    if (anon) anon.addEventListener('click', () => { hideBanner(); actions.anonymise(); });
    const proceed = bannerEl.querySelector('.pg-btn-proceed');
    if (proceed) proceed.addEventListener('click', () => { hideBanner(); actions.proceed(); });
  }

  function canPseudonymise(matches) {
    if (!Pseudo) return false;
    return (matches || []).some((m) => m && m.end > m.start && !Pseudo.SKIP.has(m.type) && (m.end - m.start) <= 180);
  }

  // The map lives in this content-script world only. Page sessionStorage is
  // readable by the AI site, so the original values must not be written there.
  const pseudoMaps = new Map();
  function pseudonymise(text, matches) {
    if (!Pseudo) return { text, replaced: 0 };
    const key = Pseudo.conversationKey(tool, location.pathname);
    let store = pseudoMaps.get(key);
    if (!store) {
      store = Pseudo.emptyStore();
      pseudoMaps.set(key, store);
    }
    return Pseudo.apply(text, matches, store);
  }

  const lastSignature = new WeakMap();
  const acknowledged = new WeakMap();
  let inputDebounce = null;

  function clickSendButton() {
    const selectors = (profile && profile.send) || [];
    for (let i = 0; i < selectors.length; i++) {
      let btn = null;
      try { btn = Sites.queryDeep(document, selectors[i]); } catch (e) { btn = null; }
      if (btn && !btn.disabled && btn.offsetParent !== null) {
        btn.click();
        return true;
      }
    }
    return false;
  }

  function submitNow(target) {
    if (clickSendButton()) return;
    if (!target) return;
    try { target.focus(); } catch (e) { /* ignore */ }
    const opts = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
    target.dispatchEvent(new KeyboardEvent('keydown', opts));
    target.dispatchEvent(new KeyboardEvent('keyup', opts));
  }

  function interceptSubmit(event, editor, source) {
    if (!settings.enabled) return;
    refreshTool();
    const mode = effectiveMode();
    if (mode === 'off') return;
    const root = editorOf(editor);
    if (!root || !Sites.isPromptInput(root)) return;
    const text = readEditor(root);
    if (!text || text.length < 4) return;

    const result = scanText(text);
    if (!result.total) return;
    if (acknowledged.get(root) === hashText(text)) return;

    const sig = scanSignature(result);
    if (lastSignature.get(root) !== sig) {
      lastSignature.set(root, sig);
      reportDetection(result, source || 'submit', text.length);
    }

    if (!shouldAct(result)) return;
    if (bannerEl) {
      if (mode === 'warn' || mode === 'block') {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      return;
    }

    if (mode === 'monitor') return;

    if (mode === 'warn' || mode === 'block') {
      event.preventDefault();
      event.stopImmediatePropagation();
    }

    const clear = () => lastSignature.delete(root);
    if (mode === 'block') {
      showBanner(result, { dismiss: clear, dismissLabel: 'Sluiten' });
      return;
    }

    showBanner(result, {
      dismiss: clear,
      proceed: () => {
        if (readEditor(root) !== text) return;
        acknowledged.set(root, hashText(text));
        submitNow(root);
      },
      anonymise: canPseudonymise(result.matches) ? () => {
        if (readEditor(root) !== text) return;
        const next = pseudonymise(text, result.matches);
        writeEditor(root, next.text);
        const written = readEditor(root);
        if (next.replaced > 0 && written === next.text) {
          acknowledged.set(root, hashText(written));
          reportDetection(result, source || 'submit', written.length, 'anonymised');
          submitNow(root);
        }
      } : null,
    });
  }

  document.addEventListener('paste', (event) => {
    if (!settings.enabled) return;
    refreshTool();
    const mode = effectiveMode();
    if (mode === 'off') return;
    const target = event.target;
    if (!Sites.isPromptInput(target)) return;
    const data = event.clipboardData || window.clipboardData;
    if (!data) return;
    const pasted = data.getData('text/plain') || data.getData('text') || '';
    if (!pasted) return;

    const result = scanText(pasted);
    if (!result.total) return;
    reportDetection(result, 'paste', pasted.length);
    if (!shouldAct(result) || mode === 'monitor') return;

    event.preventDefault();
    event.stopPropagation();
    const root = editorOf(target);

    if (mode === 'block') {
      showBanner(result, { dismissLabel: 'Sluiten' });
      return;
    }

    const prior = readEditor(root);
    const review = Boolean(prior.trim());
    const combined = review ? prior + '\n' + pasted : pasted;
    const complete = review ? scanText(combined) : result;
    showBanner(complete, {
      editOnly: review,
      proceed: () => {
        if (readEditor(root) !== prior) return;
        writeEditor(root, combined);
        if (readEditor(root) !== combined || review) return;
        acknowledged.set(root, hashText(combined));
        submitNow(root);
      },
      anonymise: canPseudonymise(complete.matches) ? () => {
        if (readEditor(root) !== prior) return;
        const next = pseudonymise(combined, complete.matches);
        writeEditor(root, next.text);
        const written = readEditor(root);
        if (next.replaced > 0 && written === next.text) {
          reportDetection(complete, 'paste', written.length, 'anonymised');
          if (review) return;
          acknowledged.set(root, hashText(written));
          submitNow(root);
        }
      } : null,
    });
  }, true);

  document.addEventListener('input', (event) => {
    const target = event.target;
    if (!Sites.isPromptInput(target)) return;
    if (inputDebounce) clearTimeout(inputDebounce);
    inputDebounce = setTimeout(() => {
      inputDebounce = null;
      if (!settings.enabled || effectiveMode() === 'off') return;
      const root = editorOf(target);
      const text = readEditor(root);
      if (!text || text.length < 4) return;
      const result = scanText(text);
      if (!result.total) return;
      const sig = scanSignature(result);
      if (lastSignature.get(root) === sig) return;
      lastSignature.set(root, sig);
      reportDetection(result, 'submit', text.length);
      if (!shouldAct(result) || bannerEl) return;
      if (acknowledged.get(root) === hashText(text)) return;
      const mode = effectiveMode();
      if (mode === 'monitor') return;
      if (mode === 'block') {
        showBanner(result, { dismiss: () => lastSignature.delete(root), dismissLabel: 'Sluiten' });
        return;
      }
      if (mode === 'warn') {
        showBanner(result, {
          dismiss: () => lastSignature.delete(root),
          editOnly: true,
          proceed: () => { if (readEditor(root) === text) acknowledged.set(root, hashText(text)); },
          anonymise: canPseudonymise(result.matches) ? () => {
            if (readEditor(root) !== text) return;
            const next = pseudonymise(text, result.matches);
            writeEditor(root, next.text);
            const written = readEditor(root);
            if (next.replaced > 0 && written === next.text) {
              acknowledged.set(root, hashText(written));
              reportDetection(result, 'submit', written.length, 'anonymised');
            }
          } : null,
        });
      }
    }, 600);
  }, true);

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    if (event.shiftKey && !event.ctrlKey && !event.metaKey) return;
    const target = event.target;
    if (!Sites.isPromptInput(target)) return;
    if (inputDebounce) { clearTimeout(inputDebounce); inputDebounce = null; }
    interceptSubmit(event, target, 'submit');
  }, true);

  document.addEventListener('click', (event) => {
    const button = Sites.buttonFromEvent(event);
    if (!button || !Sites.isSendButton(button, profile)) return;
    const editor = Sites.findEditor(document, profile) || document.activeElement;
    if (!editor) return;
    interceptSubmit(event, editor, 'submit');
  }, true);

  let replayingFiles = false;

  function mergeResults(parts) {
    const counts = {};
    const severityCounts = { high: 0, medium: 0, low: 0 };
    let total = 0;
    let chars = 0;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      chars += part.characterCount || 0;
      const c = part.counts || {};
      for (const k of Object.keys(c)) {
        counts[k] = (counts[k] || 0) + c[k];
        total += c[k];
      }
      const s = part.severityCounts || {};
      severityCounts.high += s.high || 0;
      severityCounts.medium += s.medium || 0;
      severityCounts.low += s.low || 0;
    }
    let highest = null;
    if (severityCounts.high) highest = 'high';
    else if (severityCounts.medium) highest = 'medium';
    else if (severityCounts.low) highest = 'low';
    return { counts, severityCounts, total, highest, characterCount: chars, matches: [] };
  }

  async function inspectFiles(files) {
    const parts = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      let extracted = null;
      try {
        extracted = Extract ? await Extract.extractFile(file) : null;
      } catch (e) {
        extracted = null;
      }
      if (!extracted || !extracted.extracted) {
        parts.push({
          counts: { bestand: 1 },
          severityCounts: { high: 0, medium: 1, low: 0 },
          total: 1,
          highest: 'medium',
          characterCount: 0,
        });
        continue;
      }
      const text = extracted.text || '';
      const result = scanText(text);
      const chars = text.length;
      extracted.text = '';
      if (result.total) {
        parts.push({
          counts: result.counts,
          severityCounts: result.severityCounts,
          total: result.total,
          highest: result.highest,
          characterCount: chars,
        });
      }
    }
    return mergeResults(parts);
  }

  function replayFiles(target, files) {
    if (typeof DataTransfer === 'undefined') return;
    replayingFiles = true;
    try {
      const transfer = new DataTransfer();
      for (let i = 0; i < files.length; i++) transfer.items.add(files[i]);
      if (target && target.tagName === 'INPUT') {
        target.files = transfer.files;
        target.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (target) {
        const ev = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer });
        target.dispatchEvent(ev);
      }
    } catch (e) {
      /* replay is best-effort; the user can drop again */
    } finally {
      replayingFiles = false;
    }
  }

  async function onSensitiveFiles(event, files, targetInput) {
    const uploadMode = effectiveUploads();
    if (uploadMode === 'off') return;
    if (uploadMode === 'allow') {
      const result = await inspectFiles(files);
      if (result.total) reportDetection(result, 'upload', result.characterCount);
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    if (targetInput && targetInput.value !== undefined) {
      try { targetInput.value = ''; } catch (e) { /* ignore */ }
    }

    const result = await inspectFiles(files);
    if (!result.total) {
      replayFiles(targetInput || event.target, files);
      return;
    }
    reportDetection(result, 'upload', result.characterCount);
    if (!result.counts.bestand && !shouldAct(result)) {
      replayFiles(targetInput || event.target, files);
      return;
    }
    if (uploadMode === 'block') {
      showBanner(result, { dismissLabel: 'Sluiten' });
      return;
    }
    showBanner(result, {
      dismissLabel: 'Annuleren',
      proceed: () => replayFiles(targetInput || event.target, files),
    });
  }

  document.addEventListener('change', (event) => {
    if (replayingFiles || !settings.enabled || !Extract) return;
    const input = event.target;
    if (!input || input.tagName !== 'INPUT' || input.type !== 'file') return;
    const files = Extract.sensitiveFiles(input.files);
    if (!files.length) return;
    onSensitiveFiles(event, files, input);
  }, true);

  document.addEventListener('drop', (event) => {
    if (replayingFiles || !settings.enabled || !Extract) return;
    const dt = event.dataTransfer;
    if (!dt || !dt.files || !dt.files.length) return;
    const files = Extract.sensitiveFiles(dt.files);
    if (!files.length) return;
    onSensitiveFiles(event, files, null);
  }, true);

  function loadSettings(attempt) {
    const n = attempt || 0;
    try {
      api.runtime.sendMessage({ kind: 'getSettings' }, (resp) => {
        void (api.runtime.lastError);
        if (!resp || !resp.settings) {
          if (n < 8) setTimeout(() => loadSettings(n + 1), 250);
          return;
        }
        const s = resp.settings;
        if (s.mode) settings.mode = s.mode;
        if (typeof s.enabled === 'boolean') settings.enabled = s.enabled;
        if (s.minSeverity) settings.minSeverity = s.minSeverity;
        if (resp.policy && typeof resp.policy === 'object') {
          policy = {
            tools: resp.policy.tools && typeof resp.policy.tools === 'object' ? resp.policy.tools : {},
            rules: Array.isArray(resp.policy.rules) ? resp.policy.rules : [],
          };
        }
        refreshTool();
        publishState();
      });
    } catch (e) {
      if (n < 8) setTimeout(() => loadSettings(n + 1), 250);
    }
  }
  function publishState() {
    document.documentElement.dataset.pgMode = effectiveMode();
    document.documentElement.dataset.pgTool = tool;
    document.documentElement.classList.add('pg-ready');
  }
  loadSettings();
  try {
    api.storage.onChanged.addListener(() => loadSettings());
  } catch (e) { /* ignore */ }

  publishState();
  console.log('%c[PromptGuard] active on ' + tool + ' — mode=' + settings.mode, 'color:#7c3aed;font-weight:bold');
})();
