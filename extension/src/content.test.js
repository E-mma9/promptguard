/**
 * PromptGuard — content.js integration test (jsdom sandbox).
 *
 * Loads detector.js + content.js into a simulated AI-tool page and verifies
 * detection fires for the cases that matter in production:
 *  - paste into a ProseMirror contenteditable, where the paste event fires on
 *    an inner <p> (not the contenteditable root) — the ChatGPT/Claude case
 *    that previously slipped through undetected;
 *  - paste into a plain <textarea>;
 *  - clean text does NOT trigger;
 *  - paste outside any prompt input is ignored.
 *
 * Run: npm install (once) then `node src/content.test.js`.
 */
'use strict';

const fs = require('fs');
const path = require('path');

let JSDOM;
try {
  ({ JSDOM } = require('jsdom'));
} catch (e) {
  console.error('jsdom not installed — run `npm install` in extension/ first.');
  process.exit(1);
}

let passed = 0;
let failed = 0;
function assert(cond, msg) {
  if (cond) {
    passed++;
    console.log('  PASS  ' + msg);
  } else {
    failed++;
    console.log('  FAIL  ' + msg);
  }
}

const SRC = ['detector.js', 'sites.js', 'pseudonym.js', 'extract.js', 'payload.js', 'content.js']
  .map((name) => fs.readFileSync(path.join(__dirname, name), 'utf8'));

/** Build a fresh simulated AI-tool page with detector.js + content.js loaded. */
function makeEnv(hostname) {
  const dom = new JSDOM(
    '<!DOCTYPE html><html><body>' +
      '<nav data-testid="profile-button">ChatGPT</nav>' +
      '<div id="prompt-textarea" class="ProseMirror" contenteditable="true"><p id="pm-inner">typ hier</p></div>' +
      '<textarea id="ta"></textarea>' +
      '<button id="send" data-testid="send-button" aria-label="Send prompt" type="button">Send</button>' +
      '<input id="file" type="file" />' +
      '<div id="plain">geen invoerveld</div>' +
      '</body></html>',
    { url: 'https://' + hostname + '/', runScripts: 'outside-only' }
  );
  const { window } = dom;
  window.TextDecoder = TextDecoder;
  window.TextEncoder = TextEncoder;
  const sent = [];
  window.chrome = {
    runtime: {
      sendMessage: (msg, cb) => {
        sent.push(msg);
        if (typeof cb === 'function') {
          cb({ settings: { mode: 'warn', enabled: true, minSeverity: 'medium' } });
        }
      },
    },
    storage: { onChanged: { addListener: () => {} } },
  };
  for (const src of SRC) window.eval(src);
  return { window, sent };
}

/** Dispatch a paste event carrying `text`, targeting `el`. */
function paste(window, el, text) {
  const evt = new window.Event('paste', { bubbles: true, cancelable: true });
  evt.clipboardData = { getData: () => text };
  el.dispatchEvent(evt);
}

const SENSITIVE = 'Klant: Jan de Vries, BSN 111222333, IBAN NL91ABNA0417164300';

console.log('[ProseMirror — paste on inner <p> (ChatGPT/Claude case)]');
{
  const { window, sent } = makeEnv('chatgpt.com');
  assert(!!window.PromptGuardDetector, 'detector.js loaded into the page');
  const inner = window.document.getElementById('pm-inner');
  paste(window, inner, SENSITIVE);
  const det = sent.find((m) => m && m.kind === 'detection');
  assert(!!det, 'detection event sent after paste on inner <p>');
  assert(!!det && det.payload && det.payload.total >= 2, 'payload.total >= 2 (BSN + IBAN)');
  assert(!!det && det.payload.counts && det.payload.counts['bsn'] === 1, 'BSN counted in payload');
  assert(!!window.document.querySelector('.pg-banner'), 'warn banner rendered in the DOM');
}

console.log('[textarea — paste still detected]');
{
  const { window, sent } = makeEnv('claude.ai');
  paste(window, window.document.getElementById('ta'), SENSITIVE);
  assert(
    sent.some((m) => m && m.kind === 'detection'),
    'detection event sent from textarea paste'
  );
}

console.log('[clean text — no false positive]');
{
  const { window, sent } = makeEnv('chatgpt.com');
  paste(window, window.document.getElementById('pm-inner'), 'een gewone vraag over het weer morgen');
  assert(
    !sent.some((m) => m && m.kind === 'detection'),
    'no detection event for clean, non-sensitive text'
  );
}

console.log('[non-input target — paste ignored]');
{
  const { window, sent } = makeEnv('chatgpt.com');
  paste(window, window.document.getElementById('plain'), SENSITIVE);
  assert(
    !sent.some((m) => m && m.kind === 'detection'),
    'no detection when paste target is not a prompt input'
  );
}

console.log('[send button — click is intercepted]');
{
  const { window, sent } = makeEnv('chatgpt.com');
  const inner = window.document.getElementById('pm-inner');
  inner.textContent = SENSITIVE;
  const btn = window.document.getElementById('send');
  const evt = new window.MouseEvent('click', { bubbles: true, cancelable: true });
  btn.dispatchEvent(evt);
  assert(evt.defaultPrevented, 'send click defaultPrevented when sensitive text is in the composer');
  assert(!!window.document.querySelector('.pg-banner'), 'banner after send-button click');
  assert(sent.some((m) => m && m.kind === 'detection'), 'detection reported for send click');
  const det = sent.find((m) => m && m.kind === 'detection');
  assert(det && det.payload && !JSON.stringify(det.payload).includes('111222333'), 'payload does not contain the BSN');
  assert(det && det.payload && !JSON.stringify(det.payload).includes('NL91ABNA0417164300'), 'payload does not contain the IBAN');
}

console.log('[pseudonymise — consistent local tokens, then no raw value]');
{
  const { window, sent } = makeEnv('claude.ai');
  const inner = window.document.getElementById('pm-inner');
  paste(window, inner, SENSITIVE);
  const anon = window.document.querySelector('.pg-btn-anon');
  assert(!!anon, 'Anonimiseer en verstuur button is present');
  anon.click();
  const after = window.document.getElementById('prompt-textarea').textContent;
  assert(after.includes('[BSN-1]'), 'BSN replaced with [BSN-1]');
  assert(after.includes('[IBAN-1]'), 'IBAN replaced with [IBAN-1]');
  assert(!after.includes('111222333'), 'raw BSN gone from the composer');
  let stored = '';
  for (let i = 0; i < window.sessionStorage.length; i++) {
    const key = window.sessionStorage.key(i);
    stored += key + '=' + window.sessionStorage.getItem(key);
  }
  assert(!stored.includes('111222333'), 'raw BSN is not in page sessionStorage');
  assert(!after.includes('NL91ABNA0417164300'), 'raw IBAN gone from the composer');
  const leaked = sent.some((m) => m && m.kind === 'detection' && JSON.stringify(m.payload).includes('111222333'));
  assert(!leaked, 'no detection payload contains the BSN');
  paste(window, window.document.getElementById('prompt-textarea'), 'nog een keer BSN 111222333');
  const anon2 = window.document.querySelector('.pg-btn-anon');
  assert(!!anon2, 'banner returns for a second paste');
  anon2.click();
  const again = window.document.getElementById('prompt-textarea').textContent;
  assert(again.includes('[BSN-1]'), 'same BSN keeps the same token in this conversation');
}

async function uploadCase() {
  console.log('[upload — csv is scanned locally]');
  const { window, sent } = makeEnv('chatgpt.com');
  const input = window.document.getElementById('file');
  const file = new window.File(['naam,bsn\nJan,111222333\n'], 'klanten.csv', { type: 'text/csv' });
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  const evt = new window.Event('change', { bubbles: true, cancelable: true });
  input.dispatchEvent(evt);
  await new Promise((r) => setTimeout(r, 50));
  const det = sent.find((m) => m && m.kind === 'detection' && m.payload && m.payload.source === 'upload');
  assert(!!det, 'upload detection reported');
  assert(det && det.payload.counts && det.payload.counts.bsn === 1, 'BSN counted inside the csv');
  assert(det && !JSON.stringify(det.payload).includes('111222333'), 'csv contents are not in the payload');
  assert(det && !JSON.stringify(det.payload).includes('klanten.csv'), 'filename is not in the payload');
  assert(!!window.document.querySelector('.pg-banner'), 'banner for a sensitive csv');
}

console.log('[work variant — header chrome, not the chat transcript]');
{
  const dom = new JSDOM(
    '<!DOCTYPE html><html><body>' +
      '<nav data-testid="workspace-switcher">ChatGPT Enterprise</nav>' +
      '<div id="prompt-textarea" contenteditable="true"><p id="pm-inner">typ</p></div>' +
      '<button data-testid="send-button" aria-label="Send prompt" type="button">Send</button>' +
      '</body></html>',
    { url: 'https://chatgpt.com/', runScripts: 'outside-only' }
  );
  const { window } = dom;
  window.TextDecoder = TextDecoder;
  window.TextEncoder = TextEncoder;
  window.chrome = {
    runtime: { sendMessage: (_m, cb) => { if (cb) cb({ settings: { mode: 'warn', enabled: true, minSeverity: 'medium' } }); } },
    storage: { onChanged: { addListener: () => {} } },
  };
  for (const src of SRC) window.eval(src);
  const tool = window.PromptGuardSites.resolveTool('chatgpt.com', window.document).tool;
  assert(tool === 'chatgpt-work', 'workspace switcher resolves ChatGPT Team/Enterprise');
}

uploadCase().then(() => {
  console.log('\nResult: ' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
