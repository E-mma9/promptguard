/**
 * PromptGuard — local text extraction for uploads.
 *
 * CSV and plain text are decoded as UTF-8. DOCX and XLSX are ZIP packages;
 * only the known XML parts are inflated (deflate-raw via DecompressionStream,
 * or stored entries). PDF text is taken from Tj/TJ operators, inflating
 * FlateDecode streams when the header says so.
 *
 * Nothing extracted here is returned to the network layer. Callers must scan
 * and then drop the string. If extraction fails, callers treat the file as an
 * opaque document and warn or block according to policy.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PromptGuardExtract = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_FILE = 8 * 1024 * 1024;
  const MAX_TEXT = 150000;
  const MAX_INFLATE = 2 * 1024 * 1024;

  function kindOf(name, mime) {
    const n = String(name || '').toLowerCase();
    const m = String(mime || '').toLowerCase();
    if (n.endsWith('.csv') || m === 'text/csv') return 'csv';
    if (n.endsWith('.txt') || m === 'text/plain') return 'txt';
    if (n.endsWith('.docx') || m.indexOf('wordprocessingml') !== -1) return 'docx';
    if (n.endsWith('.xlsx') || m.indexOf('spreadsheetml') !== -1) return 'xlsx';
    if (n.endsWith('.pdf') || m === 'application/pdf') return 'pdf';
    return null;
  }

  function clamp(text) {
    const s = String(text || '').replace(/^\uFEFF/, '');
    return s.length > MAX_TEXT ? s.slice(0, MAX_TEXT) : s;
  }

  async function inflateRaw(bytes, format = 'deflate-raw') {
    if (!bytes || bytes.length === 0) return new Uint8Array();
    if (typeof DecompressionStream !== 'function') {
      throw new Error('no-inflate');
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format));
    const buf = await new Response(stream).arrayBuffer();
    if (buf.byteLength > MAX_INFLATE) throw new Error('inflate-cap');
    return new Uint8Array(buf);
  }

  function latin1(bytes) {
    let s = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return s;
  }

  function bytesFromLatin1(str) {
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
    return out;
  }

  /**
   * Read ZIP local headers. Ignores names other than `keep` when that set is
   * passed. Caps output so a zip bomb cannot expand without bound.
   */
  async function unzip(buf, keep) {
    const view = new DataView(buf);
    const bytes = new Uint8Array(buf);
    const files = {};
    let offset = 0;
    let produced = 0;
    while (offset + 30 <= bytes.length) {
      if (view.getUint32(offset, true) !== 0x04034b50) break;
      const flags = view.getUint16(offset + 6, true);
      const method = view.getUint16(offset + 8, true);
      const compSize = view.getUint32(offset + 18, true);
      const nameLen = view.getUint16(offset + 26, true);
      const extraLen = view.getUint16(offset + 28, true);
      const nameStart = offset + 30;
      const dataStart = nameStart + nameLen + extraLen;
      if (dataStart + compSize > bytes.length) break;
      const name = new TextDecoder('utf-8').decode(bytes.subarray(nameStart, nameStart + nameLen));
      const next = dataStart + compSize;
      const wanted = !keep || keep.test(name);
      // Data-descriptor flag means the size in the header is unreliable.
      if (wanted && (flags & 0x8) === 0 && method === 0) {
        const slice = bytes.subarray(dataStart, dataStart + compSize);
        produced += slice.length;
        if (produced > MAX_INFLATE) throw new Error('inflate-cap');
        files[name] = slice;
      } else if (wanted && (flags & 0x8) === 0 && method === 8) {
        const inflated = await inflateRaw(bytes.subarray(dataStart, dataStart + compSize));
        produced += inflated.length;
        if (produced > MAX_INFLATE) throw new Error('inflate-cap');
        files[name] = inflated;
      }
      offset = next;
    }
    return files;
  }

  function xmlText(xml) {
    return String(xml || '')
      .replace(/<w:tab\/>/g, ' ')
      .replace(/<w:br\/>/g, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#(\d+);/g, function (_, n) {
        const code = Number(n);
        return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
      })
      .replace(/\s+/g, ' ')
      .trim();
  }

  async function docxText(buf) {
    const files = await unzip(buf, /^word\/document\.xml$/);
    const xml = files['word/document.xml'];
    if (!xml) return '';
    return clamp(xmlText(new TextDecoder('utf-8').decode(xml)));
  }

  async function xlsxText(buf) {
    const files = await unzip(buf, /^xl\/(sharedStrings\.xml|worksheets\/sheet[1-5]\.xml)$/);
    const parts = [];
    if (files['xl/sharedStrings.xml']) {
      parts.push(xmlText(new TextDecoder('utf-8').decode(files['xl/sharedStrings.xml'])));
    }
    for (let i = 1; i <= 5; i++) {
      const sheet = files['xl/worksheets/sheet' + i + '.xml'];
      if (sheet) parts.push(xmlText(new TextDecoder('utf-8').decode(sheet)));
    }
    return clamp(parts.join('\n'));
  }

  function unescapePdf(body) {
    return body
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '')
      .replace(/\\t/g, '\t')
      .replace(/\\([0-7]{1,3})/g, function (_, oct) { return String.fromCharCode(parseInt(oct, 8)); })
      .replace(/\\(.)/g, '$1');
  }

  function operatorsToText(s) {
    const out = [];
    const tj = /\(((?:\\.|[^\\)])*)\)\s*Tj/g;
    let m;
    while ((m = tj.exec(s)) !== null) out.push(unescapePdf(m[1]));
    const arr = /\[([\s\S]*?)\]\s*TJ/g;
    while ((m = arr.exec(s)) !== null) {
      const inner = m[1];
      const strs = /\(((?:\\.|[^\\)])*)\)/g;
      let s2;
      while ((s2 = strs.exec(inner)) !== null) out.push(unescapePdf(s2[1]));
    }
    return out.join(' ');
  }

  function ascii85(source) {
    const data = source.replace(/\s/g, '').replace(/^<~/, '');
    if (!data.endsWith('~>')) throw new Error('incomplete-ascii85');
    const out = new Uint8Array(Math.min(MAX_INFLATE, data.length * 4));
    let n = 0, acc = 0, used = 0;
    function write(count) {
      if (acc > 0xffffffff || n + count > out.length) throw new Error('ascii85-range');
      for (let j = 0; j < count; j++) out[n++] = acc >>> (24 - 8 * j);
      used = acc = 0;
    }
    for (const c of data.slice(0, -2)) {
      if (c === 'z' && !used) { write(4); continue; }
      const d = c.charCodeAt(0) - 33;
      if (d < 0 || d > 84) throw new Error('invalid-ascii85');
      acc = acc * 85 + d;
      if (++used === 5) write(4);
    }
    if (used === 1) throw new Error('invalid-ascii85');
    if (used) {
      for (let i = used; i < 5; i++) acc = acc * 85 + 84;
      write(used - 1);
    }
    return out.subarray(0, n);
  }

  async function pdfText(buf) {
    const bytes = new Uint8Array(buf);
    const raw = latin1(bytes);
    const pieces = raw.split('endstream');
    const out = [];
    for (let i = 0; i < pieces.length; i++) {
      const part = pieces[i];
      const idx = part.lastIndexOf('stream');
      if (idx < 0) continue;
      const header = part.slice(Math.max(0, idx - 300), idx);
      let data = part.slice(idx + 'stream'.length).replace(/^\r?\n/, '');
      if (/FlateDecode/.test(header)) {
        try {
          const encoded = /ASCII85Decode/.test(header);
          const compressed = encoded ? ascii85(data) : bytesFromLatin1(data);
          try {
            data = latin1(await inflateRaw(compressed, 'deflate'));
          } catch (error) {
            if (encoded || !/[\r\n]$/.test(data)) throw error;
            const trimmed = data.replace(/(?:\r\n|\r|\n)$/, '');
            data = latin1(await inflateRaw(bytesFromLatin1(trimmed), 'deflate'));
          }
        } catch (e) {
          throw new Error('unreadable-stream');
        }
      }
      const text = operatorsToText(data);
      if (text) out.push(text);
    }
    return clamp(out.join('\n'));
  }

  function readBuffer(file) {
    if (file && typeof file.arrayBuffer === 'function') return file.arrayBuffer();
    return new Promise((resolve, reject) => {
      if (typeof FileReader !== 'function') {
        reject(new Error('no-read'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error('read-failed'));
      reader.readAsArrayBuffer(file);
    });
  }

  async function extractFile(file) {
    const kind = kindOf(file && file.name, file && file.type);
    if (!kind) return { kind: null, text: '', extracted: false };
    const size = file.size || 0;
    if (size > MAX_FILE) return { kind, text: '', extracted: false, reason: 'too-large' };
    try {
      if (kind === 'csv' || kind === 'txt') {
        const buf = await readBuffer(file);
        const text = new TextDecoder('utf-8', { fatal: false }).decode(buf);
        return { kind, text: clamp(text), extracted: true };
      }
      const buf = await readBuffer(file);
      let text = '';
      if (kind === 'docx') text = await docxText(buf);
      else if (kind === 'xlsx') text = await xlsxText(buf);
      else if (kind === 'pdf') {
        text = await pdfText(buf);
        if (!text.trim()) return { kind, text: '', extracted: false, reason: 'no-readable-text' };
      }
      return { kind, text, extracted: true };
    } catch (e) {
      return { kind, text: '', extracted: false, reason: 'extract-failed' };
    }
  }

  function sensitiveFiles(fileList) {
    const out = [];
    const list = fileList ? Array.from(fileList) : [];
    for (let i = 0; i < list.length; i++) {
      if (kindOf(list[i].name, list[i].type)) out.push(list[i]);
    }
    return out;
  }

  return { extractFile, sensitiveFiles, kindOf, MAX_FILE, MAX_TEXT };
});

