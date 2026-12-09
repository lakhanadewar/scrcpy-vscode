'use strict';
// Offline tests (no device needed): stream parsing and control message encoding.
const assert = require('assert');
const { Session } = require('../src/session');

function header(pts, size) { const b = Buffer.alloc(12); b.writeBigUInt64BE(pts); b.writeUInt32BE(size, 8); return b; }

const s = new Session({ adb: 'adb', serverPath: 'x', version: '0' });
const events = [];
s.on('meta', (m) => events.push(['meta', m]));
s.on('size', (m) => events.push(['size', m]));
s.on('packet', (p) => events.push(['packet', p.config, p.key, p.data.length]));

const name = Buffer.alloc(64); name.write('Pixel 9');
const session = Buffer.alloc(12); session.writeUInt32BE(0x80000000, 0); session.writeUInt32BE(368, 4); session.writeUInt32BE(800, 8);
const cfg = Buffer.concat([header(1n << 62n, 5), Buffer.from([0, 0, 0, 1, 0x67])]);
const key = Buffer.concat([header((1n << 61n) | 33n, 3), Buffer.from([1, 2, 3])]);
const delta = Buffer.concat([header(66n, 2), Buffer.from([9, 9])]);
const all = Buffer.concat([name, Buffer.from('h264'), session, cfg, key, delta]);
for (let i = 0; i < all.length; i += 7) s.onVideo(all.subarray(i, i + 7)); // awkward chunking

assert.deepStrictEqual(events, [
  ['meta', { name: 'Pixel 9', codec: 'h264' }],
  ['size', { width: 368, height: 800 }],
  ['packet', true, false, 5],
  ['packet', false, true, 3],
  ['packet', false, false, 2],
]);

const sent = [];
s.control = { destroyed: false, write: (b) => sent.push(b) };
s.touch(0, 10, 20, 368, 800); s.key(0, 3); s.text('héllo'); s.scroll(1, 2, 3, 4, 0, -1);
s.backOrScreenOn(); s.rotate(); s.setClipboard('abc', true);
assert.deepStrictEqual(sent.map((b) => b.length), [32, 14, 5 + 6, 21, 2, 2, 1, 14 + 3]);
assert.strictEqual(sent[3].readInt16BE(15), -0x8000);
assert.strictEqual(sent[0].readUInt16BE(22), 0xffff);
console.log('unit tests passed');
