import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// Placeholder icons: solid Memoirly brand colour. Replace with real art later.
const out = path.resolve('src-tauri/icons');
mkdirSync(out, { recursive: true });

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y += 1) {
    const row = y * (1 + size * 4);
    for (let x = 0; x < size; x += 1) {
      const p = row + 1 + x * 4;
      raw[p] = 0x7a; raw[p + 1] = 0x6b; raw[p + 2] = 0xa8; raw[p + 3] = 0xff;
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}
const sizes = { '32x32.png': 32, '128x128.png': 128, '128x128@2x.png': 256, 'icon.png': 512 };
for (const [name, size] of Object.entries(sizes)) writeFileSync(path.join(out, name), png(size));

const icon = png(256);
const ico = Buffer.alloc(6 + 16);
ico.writeUInt16LE(0, 0); ico.writeUInt16LE(1, 2); ico.writeUInt16LE(1, 4);
ico[6] = 0; ico[7] = 0; ico.writeUInt16LE(1, 8); ico.writeUInt16LE(32, 10);
ico.writeUInt32LE(icon.length, 14); ico.writeUInt32LE(22, 18);
writeFileSync(path.join(out, 'icon.ico'), Buffer.concat([ico, icon]));

const icnsHeader = Buffer.alloc(8);
icnsHeader.write('icns', 0, 'ascii');
icnsHeader.writeUInt32BE(8 + 8 + icon.length, 4);
const icnsType = Buffer.from('ic07', 'ascii');
const icnsLen = Buffer.alloc(4); icnsLen.writeUInt32BE(8 + icon.length);
writeFileSync(path.join(out, 'icon.icns'), Buffer.concat([icnsHeader, icnsType, icnsLen, icon]));

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="110" fill="#7A6BA8"/><text x="50%" y="55%" text-anchor="middle" font-family="sans-serif" font-size="120" fill="white">M</text></svg>`;
writeFileSync(path.join(out, 'icon.svg'), svg);
console.log('PLACEHOLDER icons written to ' + out);
