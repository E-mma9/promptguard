'use strict';

const zlib = require('zlib');
const Extract = require('./extract.js');

let passed = 0;
let failed = 0;
function assert(cond, msg) {
  if (cond) { passed++; console.log('  PASS  ' + msg); }
  else { failed++; console.log('  FAIL  ' + msg); }
}

function zip(entries, method) {
  const chunks = [];
  for (const [name, text] of entries) {
    const raw = Buffer.from(text);
    const data = method === 8 ? zlib.deflateRawSync(raw) : raw;
    const nameBuf = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    chunks.push(local, nameBuf, data);
  }
  return Buffer.concat(chunks);
}

function file(buf, name, type) {
  return new File([buf], name, { type });
}

async function main() {
  const csv = await Extract.extractFile(file(Buffer.from('naam,bsn\nJan,111222333\n'), 'klanten.csv', 'text/csv'));
  assert(csv.extracted && csv.text.includes('111222333'), 'csv text extracted');

  const docx = zip([['word/document.xml', '<w:t>BSN 111222333</w:t><w:t>IBAN NL91ABNA0417164300</w:t>']], 0);
  const fromDoc = await Extract.extractFile(file(docx, 'brief.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'));
  assert(fromDoc.extracted && fromDoc.text.includes('111222333'), 'docx stored entry extracted');

  const xlsx = zip([['xl/sharedStrings.xml', '<t>06-12345678</t>']], 8);
  const fromSheet = await Extract.extractFile(file(xlsx, 'lijst.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'));
  assert(fromSheet.extracted && fromSheet.text.includes('06-12345678'), 'xlsx deflate entry extracted');

  const pdf = Buffer.from(
    '%PDF-1.1\n1 0 obj << /Length 48 >> stream\nBT (BSN 111222333) Tj ET\nendstream\nendobj\n%%EOF\n'
  );
  const fromPdf = await Extract.extractFile(file(pdf, 'scan.pdf', 'application/pdf'));
  assert(fromPdf.extracted && fromPdf.text.includes('111222333'), 'pdf literal string extracted');

  const compressed = zlib.deflateSync(Buffer.from('BT (BSN 111222333) Tj ET'));
  const pdfStream = Buffer.concat([
    Buffer.from('%PDF-1.4\n1 0 obj << /Filter /FlateDecode >> stream\n'),
    compressed,
    Buffer.from('\nendstream\nendobj\n%%EOF'),
  ]);
  const zipped = await Extract.extractFile(file(pdfStream, 'compressed.pdf', 'application/pdf'));
  assert(zipped.extracted && zipped.text.includes('111222333'), 'reads PDF zlib stream with header and trailer');

  for (const [label, body] of [
    ['no readable text', '%PDF-1.4\n%%EOF'],
    ['broken compressed data', '<< /Filter /FlateDecode >> stream\ninvalid\nendstream'],
    ['unsupported page', '<< /Length 8 >> stream\nBT ET\nendstream'],
  ]) {
    const result = await Extract.extractFile(file(Buffer.from(body), 'input.pdf', 'application/pdf'));
    assert(!result.extracted && !result.text, label + ' triggers document policy');
  }

  const png = await Extract.extractFile(file(Buffer.from('not a document'), 'foto.png', 'image/png'));
  assert(png.kind === null && png.extracted === false, 'images are ignored');

  console.log('\nResult: ' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
