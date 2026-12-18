import { test, expect, chromium, request, type BrowserContext } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';

const EXT = path.resolve(__dirname, '../extension');
const DASH = process.env.DASHBOARD_URL || 'http://127.0.0.1:8080';
const SECRET = 'Naam: Jan de Vries\nBSN: 111222333\nIBAN: NL91ABNA0417164300';

const MOCKS: Record<string, string> = {
  'https://chatgpt.com/': fs.readFileSync(path.join(__dirname, 'mocks/chatgpt.html'), 'utf8'),
  'https://chatgpt.com/work': fs.readFileSync(path.join(__dirname, 'mocks/chatgpt-work.html'), 'utf8'),
  'https://claude.ai/': fs.readFileSync(path.join(__dirname, 'mocks/claude.html'), 'utf8'),
};

async function signup() {
  const api = await request.newContext({ baseURL: DASH });
  const email = `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  const password = 'E2e-test-wachtwoord-1!';
  const res = await api.post('/api/auth/signup', {
    data: {
      organizationName: 'E2E Org',
      email,
      password,
      name: 'E2E',
      acceptedTerms: true,
    },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  const page = await chromium.launch();
  const ctx = await page.newContext();
  const cookies = (await res.headersArray()).filter((h) => h.name.toLowerCase() === 'set-cookie');
  const raw = cookies.map((h) => h.value).join('\n');
  const match = /pg_session=([^;]+)/.exec(raw);
  expect(match, 'session cookie').toBeTruthy();
  await ctx.addCookies([{
    name: 'pg_session',
    value: decodeURIComponent(match![1]),
    url: DASH,
    httpOnly: true,
    sameSite: 'Strict',
  }]);
  const settings = await ctx.newPage();
  await settings.goto(DASH + '/dashboard/settings');
  await settings.getByRole('button', { name: 'Tonen' }).click();
  const apiKey = (await settings.locator('code').first().innerText()).trim();
  expect(apiKey.startsWith('pg_live_')).toBeTruthy();
  await page.close();
  return { api, apiKey, email, password };
}

async function launchExtension(apiKey: string): Promise<BrowserContext> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-ext-'));
  const context = await chromium.launchPersistentContext(dir, {
    headless: false,
    args: [
      `--disable-extensions-except=${EXT}`,
      `--load-extension=${EXT}`,
    ],
  });
  const swLogs: string[] = [];
  const watch = (worker: import('@playwright/test').Worker) => {
    worker.on('console', (msg) => swLogs.push(msg.type() + ' ' + msg.text()));
  };
  context.serviceWorkers().forEach(watch);
  context.on('serviceworker', watch);
  (context as BrowserContext & { swLogs?: string[] }).swLogs = swLogs;
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 15000 });
  await worker.evaluate(async ({ apiBase, key }) => {
    const cfg = {
      apiBase,
      apiKey: key,
      mode: 'warn',
      enabled: true,
      minSeverity: 'low',
      team: 'e2e',
    };
    // onInstalled writes defaults in the same moment. Re-apply if it clobbers the key.
    const apply = () => chrome.storage.local.set(cfg);
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.apiKey && changes.apiKey.newValue !== key) apply();
    });
    await apply();
    await new Promise((r) => setTimeout(r, 200));
    await apply();
  }, { apiBase: DASH, key: apiKey });
  await context.route(/https:\/\/(chatgpt\.com|claude\.ai)\/.*/, async (route) => {
    const url = new URL(route.request().url());
    const body = url.hostname === 'claude.ai'
      ? MOCKS['https://claude.ai/']
      : url.pathname.startsWith('/work')
        ? MOCKS['https://chatgpt.com/work']
        : MOCKS['https://chatgpt.com/'];
    if (route.request().resourceType() === 'document') {
      await route.fulfill({ status: 200, contentType: 'text/html', body });
    } else {
      await route.fulfill({ status: 204, body: '' });
    }
  });
  return context;
}

test.describe.configure({ mode: 'serial' });

test('paste, pseudonymise, and ingest carry no prompt text', async () => {
  const { api, apiKey } = await signup();
  const rule = await api.put('/api/policy', {
    data: {
      retentionDays: 365,
      tools: [],
      rules: [{ name: 'Testwoord', kind: 'wordlist', pattern: 'Zandvoortklant', severity: 'medium', enabled: true }],
    },
  });
  expect(rule.ok(), await rule.text()).toBeTruthy();

  const context = await launchExtension(apiKey);
  const bodies: string[] = [];
  context.on('request', (req) => {
    if (req.url().includes('/api/ingest') && req.method() === 'POST') bodies.push(req.postData() || '');
  });
  const page = await context.newPage();
  await page.goto('https://chatgpt.com/');
  await page.waitForSelector('html.pg-ready');
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://chatgpt.com' });
  const composer = page.locator('#prompt-textarea');
  await composer.fill('');
  await expect(composer).toHaveText('');
  await composer.click();
  await page.evaluate(async (text) => { await navigator.clipboard.writeText(text); }, SECRET + '\nKenmerk Zandvoortklant');
  await page.keyboard.press('Control+V');

  await expect(page.locator('.pg-banner')).toBeVisible();
  const send = page.getByRole('button', { name: 'Anonimiseer en verstuur', exact: true });
  await expect(send).toBeVisible();
  await send.click();
  await expect(page.locator('#prompt-textarea')).toContainText('[BSN-1]');
  await expect(page.locator('#prompt-textarea')).not.toContainText('111222333');
  await expect(page.locator('#prompt-textarea')).not.toContainText('NL91ABNA0417164300');

  const started = Date.now();
  while (!bodies.length && Date.now() - started < 8000) await page.waitForTimeout(250);
  if (!bodies.length) {
    const w = context.serviceWorkers()[0];
    const debug = w ? await w.evaluate(async () => {
      const d = await chrome.storage.local.get(['pg_queue', 'apiKey', 'apiBase']);
      return JSON.stringify({ n: (d.pg_queue || []).length, base: d.apiBase, key: Boolean(d.apiKey) });
    }) : 'no-worker';
    throw new Error('no ingest ' + debug);
  }
  const raw = bodies.join('\n');
  expect(raw).not.toContain('111222333');
  expect(raw).not.toContain('NL91ABNA0417164300');
  expect(raw).not.toContain('Jan de Vries');
  expect(raw).not.toContain('Zandvoortklant');
  expect(raw).not.toContain('voorbeeld');
  const parsed = JSON.parse(bodies[0]);
  expect(parsed.events[0].counts.bsn).toBeGreaterThan(0);
  expect(parsed.events[0].tool).toBe('chatgpt');
  expect(parsed.events[0].url).toBe('https://chatgpt.com');
  expect(JSON.stringify(parsed).includes('prompt')).toBeFalsy();

  const detections = await api.get('/dashboard/detections');
  expect(detections.ok()).toBeTruthy();
  const html = await detections.text();
  expect(html).toContain('BSN');
  expect(html).not.toContain('111222333');
  expect(html).not.toContain('NL91ABNA0417164300');
  expect(html).not.toContain('Zandvoortklant');

  await composer.fill('Concept behouden');
  await page.evaluate(async (text) => navigator.clipboard.writeText(text), SECRET);
  await page.keyboard.press('Control+V');
  await expect(page.getByRole('button', {name: 'Anonimiseer', exact: true})).toBeVisible();
  await expect(send).toHaveCount(0);
  await page.getByRole('button', {name: 'Anonimiseer', exact: true}).click();
  await expect(composer).toContainText('Concept behouden');
  await expect(composer).toContainText('[BSN-1]');
  await expect(composer).not.toContainText('111222333');

  await context.close();
  await api.dispose();
});

test('csv upload is warned and the file body stays in the browser', async () => {
  const { api, apiKey } = await signup();
  const context = await launchExtension(apiKey);
  const bodies: string[] = [];
  context.on('request', (req) => {
    if (req.url().includes('/api/ingest') && req.method() === 'POST') bodies.push(req.postData() || '');
  });
  const page = await context.newPage();
  await page.goto('https://chatgpt.com/');
  await page.waitForSelector('html.pg-ready');
  await page.setInputFiles('input[type="file"]', {
    name: 'klanten.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('naam,bsn\nJan,111222333\n'),
  });
  await expect(page.locator('.pg-banner')).toBeVisible();
  await expect.poll(() => bodies.length, { timeout: 25000 }).toBeGreaterThan(0);
  const raw = bodies.join('\n');
  expect(raw).toContain('"source":"upload"');
  expect(raw).not.toContain('111222333');
  expect(raw).not.toContain('klanten.csv');
  await context.close();
  await api.dispose();
});

test('send click on a ProseMirror composer is intercepted', async () => {
  const { api, apiKey } = await signup();
  const context = await launchExtension(apiKey);
  const page = await context.newPage();
  await page.goto('https://claude.ai/');
  await page.waitForSelector('html.pg-ready');
  await page.locator('.ProseMirror').click();
  await page.keyboard.type('BSN 111222333');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.locator('.pg-banner')).toBeVisible();
  await context.close();
  await api.dispose();
});

test('ChatGPT Enterprise can be switched off without touching ChatGPT Free', async () => {
  const { api, apiKey } = await signup();
  const saved = await api.put('/api/policy', {
    data: {
      retentionDays: 365,
      tools: [
        { tool: 'chatgpt', mode: 'off', uploads: 'allow' },
        { tool: 'chatgpt-work', mode: 'block', uploads: 'block' },
      ],
      rules: [],
    },
  });
  expect(saved.ok(), await saved.text()).toBeTruthy();

  const context = await launchExtension(apiKey);
  const page = await context.newPage();
  await page.goto('https://chatgpt.com/');
  await page.waitForSelector('html[data-pg-mode="off"]', { timeout: 10000 });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://chatgpt.com' });
  await page.locator('#prompt-textarea').click();
  await page.evaluate(async (text) => { await navigator.clipboard.writeText(text); }, SECRET);
  await page.keyboard.press('Control+V');
  await page.waitForTimeout(500);
  await expect(page.locator('.pg-banner')).toHaveCount(0);

  await page.goto('https://chatgpt.com/work');
  await page.waitForSelector('html[data-pg-tool="chatgpt-work"][data-pg-mode="block"]');
  await page.locator('#prompt-textarea').click();
  await page.evaluate(async (text) => { await navigator.clipboard.writeText(text); }, SECRET);
  await page.keyboard.press('Control+V');
  await expect(page.locator('.pg-banner')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Toch versturen' })).toHaveCount(0);

  await context.close();
  await api.dispose();
});
