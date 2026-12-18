/**
 * PromptGuard — per-site composer profiles.
 *
 * Selectors track the composer DOM as of December 2026. Each product uses a
 * contenteditable / ProseMirror / Quill / Lexical surface, not only a textarea.
 * Profiles are best-effort: a generic fallback still treats textarea,
 * contenteditable and role=textbox as a prompt field, and send buttons are
 * recognised by data-testid and accessible name in Dutch and English.
 *
 * Work/team variants are inferred from chrome in the page header (workspace
 * switcher, plan name). They are not an account lookup and they do not read
 * cookies. A chat message that merely contains the word "team" is ignored,
 * because only nav/header chrome is inspected.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PromptGuardSites = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PROFILES = {
    chatgpt: {
      hosts: ['chatgpt.com', 'chat.openai.com'],
      workTool: 'chatgpt-work',
      editors: [
        '#prompt-textarea',
        'div.ProseMirror#prompt-textarea',
        'form div.ProseMirror[contenteditable="true"]',
        'div[contenteditable="true"][id="prompt-textarea"]',
      ],
      send: [
        'button[data-testid="send-button"]',
        'button[data-testid="composer-send-button"]',
        'button[aria-label="Send prompt"]',
        'button[aria-label="Send message"]',
        'button[aria-label="Prompt verzenden"]',
        'button[aria-label="Bericht verzenden"]',
      ],
      workSelector: '[data-testid="workspace-switcher"], [data-testid*="workspace"]',
      workText: /\b(chatgpt\s+(team|enterprise|business)|enterprise\s+workspace)\b/i,
    },
    claude: {
      hosts: ['claude.ai'],
      workTool: 'claude-team',
      editors: [
        'div[data-testid="chat-input"] [contenteditable="true"]',
        'fieldset div.ProseMirror[contenteditable="true"]',
        'div.ProseMirror[contenteditable="true"]',
        'div[contenteditable="true"][role="textbox"]',
      ],
      send: [
        'button[aria-label="Send message"]',
        'button[aria-label="Send Message"]',
        'button[aria-label="Bericht verzenden"]',
        'button[data-testid="send-button"]',
      ],
      workSelector: '[data-testid="team-menu"], [data-testid*="org-switcher"]',
      workText: /\b(claude\s+team|team\s+plan|enterprise\s+plan)\b/i,
    },
    gemini: {
      hosts: ['gemini.google.com'],
      workTool: 'gemini-workspace',
      editors: [
        'rich-textarea .ql-editor',
        'div.ql-editor[contenteditable="true"]',
        'rich-textarea [contenteditable="true"]',
        'div[aria-label*="prompt" i][contenteditable="true"]',
        'div[contenteditable="true"][role="textbox"]',
      ],
      send: [
        'button[aria-label*="Send" i]',
        'button[aria-label*="Verzend" i]',
        'button[aria-label*="Verstuur" i]',
        'button.send-button',
        'button[data-test-id="send-button"]',
      ],
      workSelector: '[data-testid="workspace-switcher"]',
      workText: /\bgoogle\s+workspace\b/i,
    },
    copilot: {
      hosts: ['copilot.microsoft.com', 'bing.com', 'm365.cloud.microsoft', 'copilot.cloud.microsoft'],
      workTool: 'copilot-m365',
      editors: [
        '#userInput',
        'textarea#userInput',
        '[data-testid="composer-input"]',
        'div[role="textbox"][contenteditable="true"]',
        'textarea[data-testid="composer-input"]',
      ],
      send: [
        'button[data-testid="submit-button"]',
        'button[aria-label*="Submit" i]',
        'button[aria-label*="Send" i]',
        'button[aria-label*="Verzend" i]',
        'button[aria-label*="Verstuur" i]',
      ],
      workSelector: '[data-testid="m365-badge"]',
      workText: /\bmicrosoft\s+365\b/i,
      workHost: /(^|\.)m365\.cloud\.microsoft$|(^|\.)copilot\.cloud\.microsoft$/,
    },
    mistral: {
      hosts: ['chat.mistral.ai', 'mistral.ai'],
      workTool: 'mistral-team',
      editors: [
        'textarea[placeholder]',
        'form textarea',
        'div[contenteditable="true"][role="textbox"]',
      ],
      send: [
        'button[type="submit"]',
        'button[aria-label*="Send" i]',
        'button[aria-label*="Envoyer" i]',
        'button[aria-label*="Verzend" i]',
      ],
      workSelector: '[data-testid="team-menu"]',
      workText: /\b(le\s+chat\s+team|team\s+plan)\b/i,
    },
    perplexity: {
      hosts: ['perplexity.ai', 'www.perplexity.ai'],
      workTool: 'perplexity-enterprise',
      editors: [
        'textarea[placeholder]',
        'div[contenteditable="true"][role="textbox"]',
        'div[contenteditable="true"].ProseMirror',
      ],
      send: [
        'button[aria-label*="Submit" i]',
        'button[aria-label*="Send" i]',
        'button[data-testid="submit-button"]',
        'button[type="submit"]',
      ],
      workSelector: '[data-testid="org-switcher"]',
      workText: /\benterprise\b/i,
    },
    you: {
      hosts: ['you.com'],
      workTool: null,
      editors: ['textarea', 'div[contenteditable="true"]'],
      send: ['button[type="submit"]', 'button[aria-label*="Send" i]'],
      workSelector: null,
      workText: null,
    },
  };

  const SEND_LABEL = /^(send(\s+(message|prompt))?|submit|verzend(en)?|verstuur|versturen|bericht verzenden|prompt verzenden|indienen)\b/i;

  function baseTool(hostname) {
    const h = String(hostname || '').toLowerCase();
    for (const [id, profile] of Object.entries(PROFILES)) {
      if (profile.hosts.some((host) => h === host || h.endsWith('.' + host))) return id;
    }
    return 'unknown';
  }

  function chromeText(doc) {
    if (!doc || !doc.querySelectorAll) return '';
    const nodes = doc.querySelectorAll('nav, header, [data-testid*="profile"], [data-testid*="workspace"], [data-testid*="team"], [data-testid*="org"]');
    let text = '';
    for (let i = 0; i < nodes.length && text.length < 4000; i++) {
      const chunk = nodes[i].innerText || nodes[i].textContent || '';
      text += ' ' + chunk.slice(0, 400);
    }
    return text;
  }

  function resolveTool(hostname, doc) {
    const base = baseTool(hostname);
    if (base === 'unknown') return { base, tool: 'unknown', profile: null };
    const profile = PROFILES[base];
    let work = false;
    if (profile.workHost && profile.workHost.test(String(hostname || '').toLowerCase())) work = true;
    if (!work && profile.workSelector && doc && doc.querySelector && doc.querySelector(profile.workSelector)) work = true;
    if (!work && profile.workText && profile.workText.test(chromeText(doc))) work = true;
    const tool = work && profile.workTool ? profile.workTool : base;
    return { base, tool, profile };
  }

  function editorRoot(el) {
    if (!el || !el.closest) return el;
    const root = el.closest('[contenteditable="true"], [contenteditable=""]');
    return root || el;
  }

  function isPromptInput(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.closest && el.closest('.pg-banner, .pg-banner-inner')) return false;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName === 'INPUT' && (el.type === 'text' || el.type === 'search' || el.type === '')) return true;
    if (el.isContentEditable) return true;
    if (el.getAttribute && (el.getAttribute('contenteditable') === 'true' || el.getAttribute('contenteditable') === '')) return true;
    if (el.closest && el.closest('[contenteditable="true"], [contenteditable=""]')) return true;
    if (el.getAttribute && el.getAttribute('role') === 'textbox') return true;
    return false;
  }

  function queryDeep(root, selector) {
    if (!root || !root.querySelectorAll) return null;
    try {
      const direct = root.querySelector(selector);
      if (direct) return direct;
    } catch (e) {
      return null;
    }
    const all = root.querySelectorAll('*');
    for (let i = 0; i < all.length; i++) {
      const shadow = all[i].shadowRoot;
      if (shadow) {
        const found = queryDeep(shadow, selector);
        if (found) return found;
      }
    }
    return null;
  }

  function findEditor(doc, profile) {
    const selectors = (profile && profile.editors) || [];
    for (let i = 0; i < selectors.length; i++) {
      const el = queryDeep(doc, selectors[i]);
      if (el && isPromptInput(el)) return editorRoot(el);
    }
    const fallback = queryDeep(doc, 'textarea, [contenteditable="true"], [contenteditable=""], [role="textbox"]');
    if (fallback && isPromptInput(fallback)) return editorRoot(fallback);
    return null;
  }

  function labelOf(btn) {
    if (!btn) return '';
    return (
      btn.getAttribute('aria-label') ||
      btn.getAttribute('title') ||
      btn.getAttribute('data-testid') ||
      ''
    ).trim();
  }

  function isSendButton(btn, profile) {
    if (!btn || btn.nodeType !== 1) return false;
    const button = btn.closest ? (btn.closest('button, [role="button"]') || btn) : btn;
    if (!button || button.nodeType !== 1) return false;
    if (button.closest && button.closest('.pg-banner')) return false;
    if (button.disabled || button.getAttribute('aria-disabled') === 'true') return false;
    const selectors = (profile && profile.send) || [];
    for (let i = 0; i < selectors.length; i++) {
      try {
        if (button.matches(selectors[i])) return true;
      } catch (e) { /* invalid selector for this element */ }
    }
    const testid = button.getAttribute && (button.getAttribute('data-testid') || '');
    if (testid && /send|submit/i.test(testid)) return true;
    const label = labelOf(button);
    if (SEND_LABEL.test(label)) return true;
    return false;
  }

  function buttonFromEvent(event) {
    const path = event.composedPath ? event.composedPath() : [event.target];
    for (let i = 0; i < path.length; i++) {
      const n = path[i];
      if (!n || n.nodeType !== 1) continue;
      if (n.tagName === 'BUTTON' || (n.getAttribute && n.getAttribute('role') === 'button')) return n;
    }
    return null;
  }

  return {
    PROFILES,
    baseTool,
    resolveTool,
    editorRoot,
    isPromptInput,
    findEditor,
    isSendButton,
    buttonFromEvent,
    queryDeep,
  };
});
