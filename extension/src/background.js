/**
 * PromptGuard — Background service worker
 *
 * Responsibilities:
 *  - Receive detection events from content scripts
 *  - Store them locally (chrome.storage.local) for the popup
 *  - Batch and POST to the configured dashboard API every 60s
 *
 * Never sees raw prompt content; only metadata.
 */

try { importScripts('payload.js'); } catch (e) { /* payload.js missing in an old package */ }
const Payload = self.PromptGuardPayload;

const QUEUE_KEY = 'pg_queue';
const RECENT_KEY = 'pg_recent';     // last 50 events for popup
const STATS_KEY = 'pg_stats';       // aggregate counters for popup
const INSTALL_ID_KEY = 'pg_install_id';
const POLICY_KEY = 'pg_policy';
const POLICY_AT = 'pg_policy_at';
const FLUSH_ALARM = 'pg_flush';

const SETTING_KEYS = ['apiBase', 'apiKey', 'team', 'mode', 'enabled', 'minSeverity'];

const TRUSTED_HOSTS = [
  'chatgpt.com', 'chat.openai.com', 'claude.ai', 'gemini.google.com',
  'copilot.microsoft.com', 'bing.com', 'm365.cloud.microsoft', 'copilot.cloud.microsoft',
  'chat.mistral.ai', 'mistral.ai',
  'www.perplexity.ai', 'perplexity.ai', 'you.com'
];

const DEFAULT_SETTINGS = {
  apiBase: 'http://localhost:3000', // dashboard URL
  apiKey: '',                        // org API key (set in options)
  team: '',                          // optional team tag
  mode: 'warn',                      // monitor | warn | block
  enabled: true,
  minSeverity: 'medium',
};

/**
 * A dashboard URL is acceptable if it uses HTTPS, or HTTP to localhost or an
 * RFC1918 private LAN address (or an mDNS .local host). Self-hosted PoC/LAN
 * dashboards run on plain HTTP; public HTTP endpoints stay rejected so
 * metadata is never sent in the clear across the internet.
 */
function isAcceptableDashboardUrl(url) {
  if (typeof url !== 'string' || url === '') return false;
  if (url.startsWith('https://')) return true;
  return /^http:\/\/(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|[a-z0-9-]+\.local)(:\d+)?(\/|$)/i.test(url);
}

/**
 * Read effective settings = managed (forced by IT) overrides local (user-set).
 * Returns { settings, managed: { apiBase: true, ... } } so callers know which
 * keys are locked.
 */
async function getEffectiveSettings() {
  let managedRaw = {};
  try {
    if (chrome.storage.managed) {
      managedRaw = await chrome.storage.managed.get(SETTING_KEYS);
    }
  } catch (e) {
    // managed not available on this browser/platform — fine
  }
  // Validate managed policy values before using them
  if (managedRaw.apiBase !== undefined && !isAcceptableDashboardUrl(managedRaw.apiBase)) {
    console.warn('[PromptGuard] Managed policy: rejected insecure apiBase');
    delete managedRaw.apiBase;
  }
  if (managedRaw.apiKey !== undefined && !/^pg_live_/.test(managedRaw.apiKey)) {
    console.warn('[PromptGuard] Managed policy: rejected invalid apiKey format');
    delete managedRaw.apiKey;
  }
  if (managedRaw.mode !== undefined && !['monitor', 'warn', 'block'].includes(managedRaw.mode)) {
    console.warn('[PromptGuard] Managed policy: rejected invalid mode');
    delete managedRaw.mode;
  }

  const localRaw = await chrome.storage.local.get(SETTING_KEYS);
  const settings = { ...DEFAULT_SETTINGS };
  const managed = {};
  for (const key of SETTING_KEYS) {
    if (managedRaw[key] !== undefined && managedRaw[key] !== '') {
      settings[key] = managedRaw[key];
      managed[key] = true;
    } else if (localRaw[key] !== undefined) {
      settings[key] = localRaw[key];
    }
  }
  return { settings, managed };
}

// ---------- Install: set defaults, generate install id ----------
chrome.runtime.onInstalled.addListener(async () => {
  const cur = await chrome.storage.local.get(Object.keys(DEFAULT_SETTINGS));
  const toSet = {};
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    if (cur[k] === undefined) toSet[k] = v;
  }
  if (Object.keys(toSet).length) await chrome.storage.local.set(toSet);

  const installId = (await chrome.storage.local.get(INSTALL_ID_KEY))[INSTALL_ID_KEY];
  if (!installId) {
    const id = await sha256(crypto.randomUUID());
    await chrome.storage.local.set({ [INSTALL_ID_KEY]: id });
  }

  await chrome.alarms.create(FLUSH_ALARM, { periodInMinutes: 1 });
});

chrome.runtime.onStartup.addListener(async () => {
  await chrome.alarms.create(FLUSH_ALARM, { periodInMinutes: 1 });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === FLUSH_ALARM) {
    flushQueue().catch(() => {});
    refreshPolicy(false).catch(() => {});
  }
});

// ---------- Receive events from content scripts ----------
chrome.runtime.onConnect.addListener((port) => {
  if (!port || port.name !== 'pg') return;
  const senderUrl = port.sender && port.sender.url;
  if (senderUrl) {
    try {
      const hostname = new URL(senderUrl).hostname;
      if (!TRUSTED_HOSTS.some((h) => hostname === h || hostname.endsWith('.' + h))) return;
    } catch (e) {
      return;
    }
  }
  port.onMessage.addListener((msg) => {
    if (msg && msg.kind === 'detection') handleDetection(msg.payload).catch(() => {});
  });
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Allow messages from extension pages (popup, options) — no sender.tab means it's an extension page.
  // For content script messages, validate the sender URL against the trusted host list.
  if (sender.tab && sender.url) {
    try {
      const hostname = new URL(sender.url).hostname;
      if (!TRUSTED_HOSTS.some(h => hostname === h || hostname.endsWith('.' + h))) {
        return false; // Reject message from untrusted page
      }
    } catch {
      return false;
    }
  }

  if (!msg || !msg.kind) return;
  if (msg.kind === 'detection') {
    handleDetection(msg.payload).then(() => sendResponse({ ok: true }));
    return true; // async
  }
  if (msg.kind === 'flush') {
    flushQueue().then((r) => sendResponse(r));
    return true;
  }
  if (msg.kind === 'getRecent') {
    chrome.storage.local.get([RECENT_KEY, STATS_KEY]).then((d) => {
      sendResponse({ recent: d[RECENT_KEY] || [], stats: d[STATS_KEY] || emptyStats() });
    });
    return true;
  }
  if (msg.kind === 'getSettings') {
    refreshPolicy(false).then((policy) => getEffectiveSettings().then((data) => {
      sendResponse({ ...data, policy });
    }));
    return true;
  }
});

function emptyPolicy() {
  return { tools: {}, rules: [] };
}

function sanitisePolicy(input) {
  const modes = new Set(['inherit', 'monitor', 'warn', 'block', 'off']);
  const uploads = new Set(['inherit', 'allow', 'warn', 'block']);
  const toolIds = Payload ? Payload.TOOLS : new Set();
  const tools = {};
  const srcTools = input && input.tools && typeof input.tools === 'object' ? input.tools : {};
  for (const [id, cfg] of Object.entries(srcTools)) {
    if (!toolIds.has(id) || id === 'unknown') continue;
    if (!cfg || typeof cfg !== 'object') continue;
    tools[id] = {
      mode: modes.has(cfg.mode) ? cfg.mode : 'inherit',
      uploads: uploads.has(cfg.uploads) ? cfg.uploads : 'inherit',
    };
  }
  const rules = [];
  const list = Array.isArray(input && input.rules) ? input.rules.slice(0, 20) : [];
  for (const rule of list) {
    if (!rule || typeof rule !== 'object') continue;
    if (typeof rule.id !== 'string' || !/^r_[a-z0-9]{6,24}$/.test(rule.id)) continue;
    if (rule.kind !== 'regex' && rule.kind !== 'wordlist') continue;
    if (typeof rule.pattern !== 'string' || rule.pattern.length < 1 || rule.pattern.length > 4000) continue;
    rules.push({
      id: rule.id,
      kind: rule.kind,
      pattern: rule.pattern,
      severity: rule.severity === 'high' || rule.severity === 'low' ? rule.severity : 'medium',
      enabled: rule.enabled !== false,
    });
  }
  return { tools, rules };
}

async function applyManagedPolicy(policy) {
  let raw = {};
  try {
    if (chrome.storage.managed) raw = await chrome.storage.managed.get(['toolPolicy', 'customRules']);
  } catch (e) {
    raw = {};
  }
  let toolPolicy = raw.toolPolicy;
  if (typeof toolPolicy === 'string' && toolPolicy) {
    try { toolPolicy = JSON.parse(toolPolicy); } catch (e) { toolPolicy = null; }
  }
  if (toolPolicy && typeof toolPolicy === 'object') {
    const over = sanitisePolicy({ tools: toolPolicy, rules: [] });
    policy = { tools: { ...policy.tools, ...over.tools }, rules: policy.rules };
  }
  let custom = raw.customRules;
  if (typeof custom === 'string' && custom) {
    try { custom = JSON.parse(custom); } catch (e) { custom = null; }
  }
  if (Array.isArray(custom)) {
    policy = { tools: policy.tools, rules: sanitisePolicy({ tools: {}, rules: custom }).rules };
  }
  return policy;
}

async function refreshPolicy(force) {
  const { settings } = await getEffectiveSettings();
  const cached = await chrome.storage.local.get([POLICY_KEY, POLICY_AT]);
  let policy = cached[POLICY_KEY] && typeof cached[POLICY_KEY] === 'object' ? cached[POLICY_KEY] : emptyPolicy();
  const age = Date.now() - (cached[POLICY_AT] || 0);
  if (settings.apiKey && settings.apiBase && isAcceptableDashboardUrl(settings.apiBase) && (force || age > 60 * 1000)) {
    try {
      const res = await fetch(settings.apiBase.replace(/\/$/, '') + '/api/policy', {
        headers: { Authorization: 'Bearer ' + settings.apiKey },
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        policy = sanitisePolicy(await res.json());
        await chrome.storage.local.set({ [POLICY_KEY]: policy, [POLICY_AT]: Date.now() });
      }
    } catch (e) {
      /* keep the last good policy; detection still works offline */
    }
  }
  return applyManagedPolicy(sanitisePolicy(policy));
}

async function handleDetection(payload) {
  if (!Payload) return;
  const safe = Payload.sanitize(payload);
  if (!safe || !safe.total) return;
  const installId = (await chrome.storage.local.get(INSTALL_ID_KEY))[INSTALL_ID_KEY];
  const { settings } = await getEffectiveSettings();
  const event = {
    tool: safe.tool,
    source: safe.source,
    counts: safe.counts,
    severityCounts: safe.severityCounts,
    total: safe.total,
    highest: safe.highest,
    characterCount: safe.characterCount,
    detectorVersion: safe.detectorVersion,
    action: safe.action,
    url: safe.url,
    installId,
    team: settings.team || '',
    detectedAt: new Date().toISOString(),
  };

  // Append to queue, recent, and stats
  const cur = await chrome.storage.local.get([QUEUE_KEY, RECENT_KEY, STATS_KEY]);
  const queue = cur[QUEUE_KEY] || [];
  const recent = cur[RECENT_KEY] || [];
  const stats = cur[STATS_KEY] || emptyStats();

  queue.push(event);
  if (queue.length > 1000) queue.splice(0, queue.length - 1000);

  recent.unshift({
    tool: event.tool,
    counts: event.counts,
    total: event.total,
    highest: event.highest,
    action: event.action,
    detectedAt: event.detectedAt,
  });
  if (recent.length > 50) recent.length = 50;

  stats.totalEvents += 1;
  stats.totalItems += event.total || 0;
  stats.byTool[event.tool] = (stats.byTool[event.tool] || 0) + 1;
  for (const [k, v] of Object.entries(event.counts || {})) {
    stats.byType[k] = (stats.byType[k] || 0) + v;
  }
  stats.bySeverity[event.highest] = (stats.bySeverity[event.highest] || 0) + 1;
  stats.lastEventAt = event.detectedAt;

  await chrome.storage.local.set({ [QUEUE_KEY]: queue, [RECENT_KEY]: recent, [STATS_KEY]: stats });

  // Live badge on the toolbar
  chrome.action.setBadgeBackgroundColor({ color: '#dc2626' }).catch(() => {});
  chrome.action.setBadgeText({ text: String(Math.min(stats.totalEvents, 999)) }).catch(() => {});

  // Await the POST before this message handler returns. The service worker
  // is allowed to sleep as soon as the handler finishes, and a detached
  // timer or floating promise is then dropped — the event would sit in the
  // queue until the 1-minute alarm.
  await flushQueue();
}

// ---------- Flush queue to backend ----------
// Calls are chained so a second event waits for the in-flight POST and then
// drains whatever is still queued. The message handler awaits this, which
// keeps the service worker alive until the request has actually been sent.
let flushChain = Promise.resolve();
function flushQueue() {
  const run = flushChain.then(() => drainQueue());
  flushChain = run.then(() => {}, () => {});
  return run;
}

async function drainQueue() {
  let sent = 0;
  const { settings } = await getEffectiveSettings();
  if (!settings.apiKey || !settings.apiBase) {
    const queued = ((await chrome.storage.local.get([QUEUE_KEY]))[QUEUE_KEY] || []).length;
    return { ok: false, reason: 'no-api-config', queued };
  }
  if (!isAcceptableDashboardUrl(settings.apiBase)) {
    return { ok: false, reason: 'insecure-url' };
  }
  const url = settings.apiBase.replace(/\/$/, '') + '/api/ingest';

  for (let round = 0; round < 5; round++) {
    const queue = (await chrome.storage.local.get([QUEUE_KEY]))[QUEUE_KEY] || [];
    if (queue.length === 0) return { ok: true, sent };
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + settings.apiKey,
        },
        body: JSON.stringify({ events: queue }),
      });
    } catch (e) {
      return { ok: false, reason: 'network', queued: queue.length };
    }
    if (!res.ok) {
      // Queue stays on 401, 429 and 5xx. The alarm retries.
      return { ok: false, reason: 'http-' + res.status, queued: queue.length };
    }
    const latest = (await chrome.storage.local.get([QUEUE_KEY]))[QUEUE_KEY] || [];
    await chrome.storage.local.set({ [QUEUE_KEY]: latest.slice(queue.length) });
    sent += queue.length;
  }
  return { ok: true, sent };
}

// ---------- Helpers ----------
function emptyStats() {
  return {
    totalEvents: 0,
    totalItems: 0,
    byTool: {},
    byType: {},
    bySeverity: { high: 0, medium: 0, low: 0 },
    lastEventAt: null,
  };
}

async function sha256(s) {
  const buf = new TextEncoder().encode(s);
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
