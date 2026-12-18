import assert from 'node:assert/strict';
import { dangerousRegex, parsePolicyBody } from './policy';

let failed = 0;
function check(cond: boolean, msg: string) {
  if (cond) console.log('  PASS  ' + msg);
  else {
    failed++;
    console.log('  FAIL  ' + msg);
  }
}

check(dangerousRegex('(a+)+') === true, 'nested quantifier rejected');
check(dangerousRegex('KV-\\d{6}') === false, 'ordinary regex accepted');

const ok = parsePolicyBody({
  retentionDays: 365,
  tools: [{ tool: 'chatgpt', mode: 'off', uploads: 'block' }, { tool: 'claude', mode: 'inherit', uploads: 'inherit' }],
  rules: [{ name: 'Klantmap', kind: 'wordlist', pattern: 'Zandvoortklant', severity: 'high', enabled: true }],
}, 365);
check(ok.ok === true, 'valid policy parses');
if (ok.ok) {
  check(ok.value.tools.length === 1, 'inherit rows are not stored');
  check(ok.value.rules[0].name === 'Klantmap', 'rule kept');
}

const bad = parsePolicyBody({
  retentionDays: 1,
  tools: [],
  rules: [],
}, 365);
check(bad.ok === false, 'retention under 30 days rejected');

const redo = parsePolicyBody({
  tools: [],
  rules: [{ name: 'Boom', kind: 'regex', pattern: '(a+)+$', severity: 'high' }],
}, 365);
check(redo.ok === false, 'ReDoS regex rejected at the API boundary');

console.log(failed ? `\n${failed} failed` : '\npolicy checks passed');
process.exit(failed ? 1 : 0);
