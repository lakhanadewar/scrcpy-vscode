'use strict';
// Generates media/icon.png (a phone outline, inspired by the Lucide "smartphone" icon, ISC) with no dependencies.
const fs = require('fs');
const zlib = require('zlib');
const N = 256, SS = 4;
const BG = [31, 41, 55], FG = [61, 220, 132];

const sdRoundRect = (px, py, cx, cy, hw, hh, r) => {
  const qx = Math.abs(px - cx) - hw + r, qy = Math.abs(py - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function shade(x, y) {
  // work in a 24-unit grid like Lucide: phone rect x 5..19, y 2..22, rx 2, stroke 2
  const u = N / 24 * 0.78, ox = (N - 24 * u) / 2, oy = (N - 24 * u) / 2;
  const gx = (x - ox) / u, gy = (y - oy) / u;
  let col = BG, a = 1;
  const bg = sdRoundRect(x, y, N / 2, N / 2, N / 2, N / 2, 56);
  if (bg > 0) return [0, 0, 0, 0];
  const body = sdRoundRect(gx, gy, 12, 12, 7, 10, 2);
  const ring = Math.abs(body) - 1;                       // stroke width 2
  if (body < -1) col = mix(col, FG, 0.12);               // faint screen tint
  const cover = (d) => Math.min(1, Math.max(0, 0.5 - d * u));
  col = mix(col, FG, cover(ring));
  col = mix(col, FG, cover(Math.hypot(gx - 12, gy - 18) - 1)); // home dot
  return [...col, a];
}

const raw = Buffer.alloc((N * 4 + 1) * N);
for (let y = 0; y < N; y++) {
  raw[y * (N * 4 + 1)] = 0;
  for (let x = 0; x < N; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const s = shade(x + (sx + 0.5) / SS, y + (sy + 0.5) / SS);
      const w = s[3] === undefined ? 1 : s[3];
      r += s[0] * w; g += s[1] * w; b += s[2] * w; a += w;
    }
    const o = y * (N * 4 + 1) + 1 + x * 4;
    raw[o] = a ? r / a : 0; raw[o + 1] = a ? g / a : 0; raw[o + 2] = a ? b / a : 0; raw[o + 3] = (a / (SS * SS)) * 255;
  }
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const t = Buffer.from(type), len = Buffer.alloc(4), c = Buffer.alloc(4);
  len.writeUInt32BE(data.length); c.writeUInt32BE(crc(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, c]);
};
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4); ihdr[8] = 8; ihdr[9] = 6;
fs.writeFileSync(require('path').join(__dirname, '..', 'media', 'icon.png'),
  Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
console.log('wrote media/icon.png');
