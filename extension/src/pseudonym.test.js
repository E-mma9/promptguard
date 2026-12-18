'use strict';

const Pseudo = require('./pseudonym.js');

let passed = 0;
let failed = 0;
function assert(cond, msg) {
  if (cond) { passed++; console.log('  PASS  ' + msg); }
  else { failed++; console.log('  FAIL  ' + msg); }
}

const memory = new Map();
const storage = {
  getItem: (k) => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, v),
};

const text = 'Naam: Jan de Vries, BSN 111222333 en nog eens 111222333, IBAN NL91 ABNA 0417 1643 00';
function span(type, raw, from) {
  const start = text.indexOf(raw, from || 0);
  return { type, start, end: start + raw.length };
}
const firstBsn = span('bsn', '111222333');
const matches = [
  span('naam', 'Jan de Vries'),
  firstBsn,
  span('bsn', '111222333', firstBsn.end),
  span('iban-nl', 'NL91 ABNA 0417 1643 00'),
];

const key = Pseudo.conversationKey('chatgpt', '/c/abc');
const store = Pseudo.loadStore(storage, key);
const first = Pseudo.apply(text, matches, store);
Pseudo.saveStore(storage, key, store);

assert(first.text.includes('[NAAM-1]'), 'name becomes [NAAM-1]');
assert(first.text.includes('[BSN-1]'), 'both BSNs share [BSN-1]');
assert(!first.text.includes('[BSN-2]'), 'identical BSN does not get a second token');
assert(first.text.includes('[IBAN-1]'), 'IBAN becomes [IBAN-1]');
assert(!first.text.includes('111222333'), 'raw BSN removed');
assert(first.replaced === 4, 'four spans replaced');

const again = Pseudo.apply('BSN 111222333', [{ type: 'bsn', start: 4, end: 13 }], Pseudo.loadStore(storage, key));
assert(again.text === 'BSN [BSN-1]', 'token is stable across calls in the same conversation');

const other = Pseudo.apply('BSN 111222333', [{ type: 'bsn', start: 4, end: 13 }], Pseudo.emptyStore());
assert(other.text === 'BSN [BSN-1]', 'a fresh conversation starts again at 1');

const slip = 'bruto loon en loonheffing staan hier';
const skipped = Pseudo.apply(slip, [{ type: 'loonstrook', start: 0, end: 10 }], Pseudo.emptyStore());
assert(skipped.text === slip, 'payslip heuristic is not rewritten');
assert(skipped.replaced === 0, 'no replacement counted');

console.log('\nResult: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
