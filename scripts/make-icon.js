'use strict';
// Generates media/icon.png (the Lucide "monitor-smartphone" icon (ISC)) with no dependencies.
const fs = require('fs');
const zlib = require('zlib');
const N = 256, SS = 4;
const BG = [31, 41, 55], FG = [61, 220, 132];

const sdRoundRect = (px, py, cx, cy, hw, hh, r) => {
  const qx = Math.abs(px - cx) - hw + r, qy = Math.abs(py - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// Lucide "monitor-smartphone" (ISC) as polylines on a 24-unit grid, stroke width 2, round caps.
const arc = (cx, cy, r, from, to, n = 12) => Array.from({ length: n + 1 }, (_, i) => {
  const t = ((from + (to - from) * (i / n)) * Math.PI) / 180;
  return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
});
const LINES = [
  [[10, 14], [10, 18]],
  [[7, 18], [11, 18]],
  [[18, 5], ...arc(16, 5, 2, 0, -90), [4, 3], ...arc(4, 5, 2, -90, -180), [2, 12], ...arc(4, 12, 2, 180, 90), [11, 14]],
];
const distSeg = (px, py, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};

function shade(x, y) {
  const u = N / 24 * 0.66, ox = (N - 24 * u) / 2, oy = (N - 24 * u) / 2;
  const gx = (x - ox) / u, gy = (y - oy) / u;
  const bg = sdRoundRect(x, y, N / 2, N / 2, N / 2, N / 2, 56);
  if (bg > 0) return [0, 0, 0, 0];
  let d = Math.abs(sdRoundRect(gx, gy, 18.5, 15, 3.5, 6, 2));      // phone: rect x15 y9 w7 h12 rx2
  for (const line of LINES) for (let i = 0; i + 1 < line.length; i++) d = Math.min(d, distSeg(gx, gy, line[i], line[i + 1]));
  const cover = Math.min(1, Math.max(0, 0.5 - (d - 1) * u));
  return [...mix(BG, FG, cover), 1];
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
