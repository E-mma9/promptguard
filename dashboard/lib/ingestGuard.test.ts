import assert from 'node:assert/strict';
import { eventCarriesPrompt } from './ingestGuard';

const clean = {
  installId: 'a'.repeat(64),
  tool: 'chatgpt',
  source: 'paste',
  action: 'warned',
  counts: { bsn: 1, 'iban-nl': 1 },
  severityCounts: { high: 2, medium: 0, low: 0 },
  total: 2,
  highest: 'high',
  characterCount: 80,
  detectorVersion: '1.1.0',
  url: 'https://chatgpt.com',
  team: 'e2e',
  detectedAt: '2026-12-17T22:00:00.000Z',
};

assert.equal(eventCarriesPrompt(clean), false, 'metadata event is accepted');
assert.equal(eventCarriesPrompt({ ...clean, prompt: 'BSN 111222333' }), true, 'prompt field rejected');
assert.equal(eventCarriesPrompt({ ...clean, extra: { filename: 'klanten.csv' } }), true, 'nested filename rejected');
assert.equal(eventCarriesPrompt({ ...clean, note: 'x'.repeat(301) }), true, 'long string rejected');
assert.equal(eventCarriesPrompt({ ...clean, counts: { bsn: 1, snippet: 'NL91ABNA0417164300' } }), true, 'secret nested in counts rejected');

console.log('ingest guard checks passed');
