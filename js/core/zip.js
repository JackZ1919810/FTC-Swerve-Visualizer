/* Writes .zip files without compression: enough for a few text files, and no library needed. */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};

  const CRC = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let bit = 0; bit < 8; bit++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });

  function crc32(bytes) {
    let c = 0xffffffff;
    for (const byte of bytes) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  /** UTF-8. */
  function encode(text) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text);
    const raw = unescape(encodeURIComponent(text));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  }

  /** fields: [[bytes, value], ...], little endian */
  function record(fields) {
    const out = [];
    for (const [size, value] of fields) for (let i = 0; i < size; i++) out.push(Math.floor(value / 2 ** (8 * i)) & 0xff);
    return Uint8Array.from(out);
  }

  function join(parts) {
    const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }

  const UTF8_NAMES = 0x0800;

  /** zip([{path, text}], date) -> Uint8Array */
  function zip(files, date) {
    const d = date || new Date();
    const time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1;
    const day = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate();
    const body = [];
    const directory = [];
    let offset = 0;
    for (const file of files) {
      const name = encode(file.path);
      const data = encode(file.text);
      const shared = [[2, 20], [2, UTF8_NAMES], [2, 0], [2, time], [2, day], [4, crc32(data)], [4, data.length], [4, data.length], [2, name.length], [2, 0]];
      const local = [record([[4, 0x04034b50], ...shared]), name, data];
      directory.push(record([[4, 0x02014b50], [2, 20], ...shared, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), name);
      body.push(...local);
      offset += local.reduce((sum, p) => sum + p.length, 0);
    }
    const list = join(directory);
    const end = record([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, list.length], [4, offset], [2, 0]]);
    return join([...body, list, end]);
  }

  SV.zip = zip;
})(typeof window !== 'undefined' ? window : globalThis);
