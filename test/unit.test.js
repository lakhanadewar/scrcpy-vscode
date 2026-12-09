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

// zip extraction (stored + deflated entries, path traversal rejected)
{
  const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
  const { unzip } = require('../src/adbDownload');
  const crc = (b) => { let c, t = [], r = 0xffffffff; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
  const mkzip = (files) => {
    const locals = [], cds = []; let off = 0;
    for (const [name, data, method] of files) {
      const raw = method === 8 ? zlib.deflateRawSync(data) : data, nb = Buffer.from(name);
      const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(method, 8); l.writeUInt32LE(crc(data), 14); l.writeUInt32LE(raw.length, 18); l.writeUInt32LE(data.length, 22); l.writeUInt16LE(nb.length, 26);
      const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(method, 10); c.writeUInt32LE(crc(data), 16); c.writeUInt32LE(raw.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(0o100755 << 16 >>> 0, 38); c.writeUInt32LE(off, 42);
      locals.push(l, nb, raw); cds.push(c, nb); off += 30 + nb.length + raw.length;
    }
    const cd = Buffer.concat(cds), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
    return Buffer.concat([...locals, cd, e]);
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zt-'));
  unzip(mkzip([['a/one.txt', Buffer.from('hello'), 0], ['a/two.txt', Buffer.from('world '.repeat(50)), 8]]), dir);
  assert.strictEqual(fs.readFileSync(path.join(dir, 'a/one.txt'), 'utf8'), 'hello');
  assert.strictEqual(fs.readFileSync(path.join(dir, 'a/two.txt'), 'utf8'), 'world '.repeat(50));
  assert.throws(() => unzip(mkzip([['../evil.txt', Buffer.from('x'), 0]]), dir), /Unsafe path/);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('zip tests passed');
}
