/**
 * Detection quality: Dutch names, contact details, dates of birth, custom
 * rules, ordinary Dutch prose (false positives) and a scan-time budget.
 */
'use strict';

const PG = require('./detector.js');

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

console.log('[naam, telefoon, e-mail, geboortedatum]');
{
  const text = [
    'Naam: Jan de Vries',
    'Patiënt: Marie Janssen',
    'Telefoon: 06-12345678',
    'E-mail: jan@voorbeeld.nl',
    'Geboortedatum: 14-03-1985',
  ].join('\n');
  const r = PG.scan(text);
  assert(r.counts.naam >= 2, 'two labelled names (' + r.counts.naam + ')');
  assert(r.counts['phone-nl'] === 1, 'one Dutch mobile');
  assert(r.counts.email === 1, 'one email');
  assert(r.counts.geboortedatum === 1, 'one date of birth');
  const iban = PG.scan('IBAN NL91ABNA0417164300');
  assert(iban.counts['iban-nl'] === 1 && !iban.counts['phone-nl'], 'IBAN tail is not a phone number');
  assert(r.highest === 'medium' || r.highest === 'high', 'severity at least medium');
}

console.log('[naam en datum zonder label blijven stil]');
{
  const text = 'De Vries won de etappe. De factuur van 14-03-1985 is betaald. Het bedrijf is geboren uit een fusie.';
  const r = PG.scan(text);
  assert(!r.counts.naam, 'unlabelled surname is not a name hit');
  assert(!r.counts.geboortedatum, 'invoice date is not a date of birth');
}

console.log('[ongeldige geboortedatum]');
{
  const r = PG.scan('Geboortedatum: 31-02-1990');
  assert(!r.counts.geboortedatum, '31 februari is rejected');
}

console.log('[eigen regels]');
{
  const rules = [
    { id: 'r_aa11bb22cc33', kind: 'wordlist', pattern: 'Zandvoortklant\nklantmap-noord', severity: 'high', enabled: true },
    { id: 'r_bb22cc33dd44', kind: 'regex', pattern: 'KV-\\d{6}', severity: 'medium', enabled: true },
    { id: 'r_cc33dd44ee55', kind: 'regex', pattern: '(a+)+$', severity: 'high', enabled: true },
  ];
  const r = PG.scan('Dossier Zandvoortklant met kenmerk KV-123456.', { rules });
  assert(r.counts.r_aa11bb22cc33 === 1, 'word list hit counted under its rule id');
  assert(r.counts.r_bb22cc33dd44 === 1, 'regex hit counted under its rule id');
  assert(!r.counts.r_cc33dd44ee55, 'nested quantifier is refused');
  assert(!JSON.stringify(r.counts).includes('Zandvoortklant'), 'the matched word is not a count key');
}

console.log('[gewone Nederlandse tekst — geen treffers]');
{
  const prose = `
De herfst was zacht dit jaar. In de krant stond een stuk over de verbouwing van het station
en over hoe de trein vaker op tijd rijdt. De wethouder legde uit dat de werkzaamheden tot
het voorjaar duren. Scholen in de buurt organiseren een voorleesmiddag. Ouders nemen cake
mee en de kinderen lezen voor uit hun lievelingsboek.

Op de markt lagen appels, peren en een krat mandarijnen. De bakker had nog volkorenbrood
en de visboer was al weg. Iemand vroeg hoe laat de bibliotheek sluit. Tot zes uur, zei de
baliemedewerker, en op donderdag tot acht.

Het debat in de raad ging over een nieuw fietspad langs het kanaal. Voorstanders wezen op
de veiligheid van schoolkinderen. Tegenstanders vreesden dat de bomen gekapt zouden worden.
Uiteindelijk werd het voorstel aangehouden tot de volgende vergadering.

Een recept voor erwtensoep: spliterwten, selderij, prei, rookworst en een flinke scheut water.
Laat het een uur zachtjes pruttelen. Serveer met roggebrood. Dit is een gewone zondag in de keuken,
zonder dossier, zonder administratie en zonder nummers die ergens bij horen.
`.trim();
  const r = PG.scan(prose);
  assert(r.total === 0, 'ordinary Dutch prose has zero hits (got ' + JSON.stringify(r.counts) + ')');
}

console.log('[snelheid]');
{
  const prose = 'De trein rijdt vandaag op tijd en de markt is open tot laat in de middag. '.repeat(80);
  const sensitive = 'Naam: Jan de Vries, BSN 111222333, IBAN NL91ABNA0417164300, mail jan@voorbeeld.nl. ';
  const sample = (sensitive + prose).slice(0, 12000);
  for (let i = 0; i < 5; i++) PG.scan(sample);
  const times = [];
  for (let i = 0; i < 30; i++) {
    const t = process.hrtime.bigint();
    const r = PG.scan(sample);
    times.push(Number(process.hrtime.bigint() - t) / 1e6);
    if (i === 0) assert(r.counts.bsn === 1, 'budget sample still detects the BSN');
  }
  times.sort((a, b) => a - b);
  const median = times[Math.floor(times.length / 2)];
  assert(median < 10, 'median scan under 10 ms (median ' + median.toFixed(2) + ' ms, n=30, ~12k chars)');
}

console.log('\nResult: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
