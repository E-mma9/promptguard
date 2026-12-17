'use strict';

const Payload = require('./payload.js');

let passed = 0;
let failed = 0;
function assert(cond, msg) {
  if (cond) { passed++; console.log('  PASS  ' + msg); }
  else { failed++; console.log('  FAIL  ' + msg); }
}

const secret = 'BSN 111222333 en IBAN NL91ABNA0417164300';
const safe = Payload.sanitize({
  tool: 'chatgpt',
  source: 'paste',
  counts: { bsn: 1, 'iban-nl': 1, 'not a type': 4, r_aa11bb22cc33: 2 },
  severityCounts: { high: 2, medium: 0, low: 0 },
  total: 3,
  highest: 'high',
  characterCount: secret.length,
  detectorVersion: '1.1.0',
  action: 'warned',
  url: 'https://chatgpt.com/c/private-chat?q=' + encodeURIComponent(secret),
  text: secret,
  prompt: secret,
  matches: [{ value: secret }],
  filename: 'klanten.csv',
});

const raw = JSON.stringify(safe);
assert(safe && safe.counts.bsn === 1, 'bsn count kept');
assert(safe.counts.r_aa11bb22cc33 === 2, 'custom rule id kept');
assert(!safe.counts['not a type'], 'illegal count key dropped');
assert(safe.url === 'https://chatgpt.com', 'url reduced to origin');
assert(!raw.includes('111222333'), 'BSN absent from sanitised payload');
assert(!raw.includes('NL91ABNA0417164300'), 'IBAN absent from sanitised payload');
assert(!raw.includes('klanten'), 'filename absent');
assert(!safe.text && !safe.prompt && !safe.matches, 'forbidden fields dropped');
assert(Payload.sanitize({ total: 0, counts: {} }) === null || Payload.sanitize(null) === null, 'null payload rejected');
assert(Payload.sanitize(null) === null, 'null rejected');

console.log('\nResult: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
