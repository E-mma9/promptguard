/**
 * Records a short live demo of the real extension against local harnesses
 * served on the real AI hostnames, then the real dashboard.
 * Not part of CI. Run: node scripts/record-demo.mjs
 */
import { chromium, request } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXT = path.join(root, 'extension');
const DASH = process.env.DASHBOARD_URL || 'http://127.0.0.1:8080';
const outDir = path.join(root, 'docs/demo');
const videoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-demo-'));

const pages = {
  'chatgpt.com': fs.readFileSync(path.join(root, 'e2e/mocks/demo-chatgpt.html'), 'utf8'),
  'claude.ai': fs.readFileSync(path.join(root, 'e2e/mocks/demo-claude.html'), 'utf8'),
  'gemini.google.com': fs.readFileSync(path.join(root, 'e2e/mocks/demo-gemini.html'), 'utf8'),
};

const CHATGPT = `Naam: Jan de Vries
BSN: 111222333
IBAN: NL91ABNA0417164300
E-mail: jan@voorbeeld.nl`;
const CLAUDE = `Telefoon: 06-12345678
E-mail: jan@voorbeeld.nl`;

async function signup() {
  const api = await request.newContext({ baseURL: DASH });
  const email = `demo-${Date.now()}@example.com`;
  const password = 'Demo-wachtwoord-1!';
  const res = await api.post('/api/auth/signup', {
    data: { organizationName: 'Demo Org', email, password, name: 'Demo', acceptedTerms: true },
  });
  if (!res.ok()) throw new Error(await res.text());
  const raw = res.headersArray().filter((h) => h.name.toLowerCase() === 'set-cookie').map((h) => h.value).join('\n');
  const match = /pg_session=([^;]+)/.exec(raw);
  if (!match) throw new Error('no session cookie');
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: 'pg_session', value: decodeURIComponent(match[1]), url: DASH, httpOnly: true, sameSite: 'Strict' }]);
  const page = await ctx.newPage();
  await page.goto(DASH + '/dashboard/settings');
  await page.getByRole('button', { name: 'Tonen' }).click();
  const apiKey = (await page.locator('code').first().innerText()).trim();
  await browser.close();
  return { cookie: decodeURIComponent(match[1]), apiKey };
}

async function paste(page, origin, text) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  await page.evaluate(async (value) => { await navigator.clipboard.writeText(value); }, text);
  await page.keyboard.press('Control+V');
}

async function main() {
  const { cookie, apiKey } = await signup();
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-demo-profile-'));
  const context = await chromium.launchPersistentContext(userData, {
    headless: false,
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: videoDir, size: { width: 1280, height: 720 } },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 20000 });
  await worker.evaluate(async ({ apiBase, key }) => {
    const cfg = { apiBase, apiKey: key, mode: 'warn', enabled: true, minSeverity: 'low', team: 'demo' };
    const apply = () => chrome.storage.local.set(cfg);
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.apiKey && changes.apiKey.newValue !== key) apply();
    });
    await apply();
    await new Promise((r) => setTimeout(r, 200));
    await apply();
  }, { apiBase: DASH, key: apiKey });
  await context.addCookies([{ name: 'pg_session', value: cookie, url: DASH, httpOnly: true, sameSite: 'Strict' }]);
  await context.route(/https:\/\/(chatgpt\.com|claude\.ai|gemini\.google\.com)\/.*/, async (route) => {
    if (route.request().resourceType() !== 'document') {
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    const host = new URL(route.request().url()).hostname.replace(/^www\./, '');
    const body = pages[host] || pages['chatgpt.com'];
    await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
  });

  const page = context.pages()[0] || await context.newPage();
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.goto('https://chatgpt.com/');
  await page.waitForSelector('html.pg-ready');
  await page.locator('#prompt-textarea').click();
  await paste(page, 'https://chatgpt.com', CHATGPT);
  await page.locator('.pg-banner').waitFor();
  await page.waitForTimeout(3200);
  await page.getByRole('button', { name: 'Anonimiseer en verstuur' }).click();
  await page.locator('#prompt-textarea').getByText('[BSN-1]').waitFor();
  await page.waitForTimeout(3200);

  await page.goto('https://claude.ai/');
  await page.waitForSelector('html.pg-ready');
  await page.waitForTimeout(600);
  await page.locator('.ProseMirror').click();
  await paste(page, 'https://claude.ai', CLAUDE);
  await page.locator('.pg-banner').waitFor();
  await page.waitForTimeout(3000);
  await page.getByRole('button', { name: 'Anonimiseer en verstuur' }).click();
  await page.locator('.ProseMirror').getByText('[EMAIL-1]').waitFor();
  await page.waitForTimeout(2800);

  await page.goto('https://gemini.google.com/');
  await page.waitForSelector('html.pg-ready');
  await page.waitForTimeout(600);
  await page.setInputFiles('input[type="file"]', {
    name: 'klanten.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('naam,bsn\nJan,111222333\n'),
  });
  await page.locator('.pg-banner').waitFor();
  await page.waitForTimeout(3200);

  await page.goto(DASH + '/dashboard/detections');
  await page.getByText('1× BSN').first().waitFor();
  await page.waitForTimeout(5500);

  const video = page.video();
  await page.close();
  await context.close();
  const webm = await video.path();
  fs.mkdirSync(outDir, { recursive: true });
  const target = path.join(outDir, 'source.webm');
  fs.copyFileSync(webm, target);
  console.log(target);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
