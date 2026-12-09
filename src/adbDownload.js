'use strict';
// Downloads Google's official Android platform-tools (adb) into a folder, with no dependencies.
const https = require('https');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PLATFORM = { win32: 'windows', darwin: 'darwin', linux: 'linux' }[process.platform];
const URL = PLATFORM && `https://dl.google.com/android/repository/platform-tools-latest-${PLATFORM}.zip`;

function download(url, onProgress, redirects = 5) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
        res.resume();
        resolve(download(new globalThis.URL(res.headers.location, url).toString(), onProgress, redirects - 1));
        return;
      }
      if (res.statusCode !== 200) { res.resume(); reject(new Error(`Download failed: HTTP ${res.statusCode}`)); return; }
      const total = Number(res.headers['content-length']) || 0;
      const chunks = []; let got = 0;
      res.on('data', (c) => { chunks.push(c); got += c.length; if (onProgress && total) onProgress(got / total); });
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    }).on('error', reject);
  });
}

/** Minimal zip reader (stored + deflate), enough for platform-tools. Guards against path traversal. */
function unzip(buf, destDir) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Not a valid zip file');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const root = path.resolve(destDir);
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('Corrupt zip directory');
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const mode = buf.readUInt32LE(p + 38) >>> 16;
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    p += 46 + nameLen + extraLen + commentLen;

    const target = path.resolve(root, name);
    if (target !== root && !target.startsWith(root + path.sep)) throw new Error(`Unsafe path in zip: ${name}`);
    if (name.endsWith('/')) { fs.mkdirSync(target, { recursive: true }); continue; }
    const dataStart = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(dataStart, dataStart + csize);
    const data = method === 0 ? raw : method === 8 ? zlib.inflateRawSync(raw) : null;
    if (!data) throw new Error(`Unsupported zip method ${method}`);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data, { mode: (mode & 0o111) ? 0o755 : 0o644 });
  }
}

/** Downloads platform-tools into `storageDir/platform-tools`; returns the adb path. */
async function downloadAdb(storageDir, onProgress) {
  if (!URL) throw new Error(`Automatic adb download is not available for ${process.platform}. Install adb and set "scrcpyScreen.adbPath".`);
  const zip = await download(URL, onProgress);
  fs.mkdirSync(storageDir, { recursive: true });
  const tmp = path.join(storageDir, 'platform-tools.partial');
  fs.rmSync(tmp, { recursive: true, force: true });
  unzip(zip, tmp);
  const dest = path.join(storageDir, 'platform-tools');
  fs.rmSync(dest, { recursive: true, force: true });
  fs.renameSync(path.join(tmp, 'platform-tools'), dest);
  fs.rmSync(tmp, { recursive: true, force: true });
  return path.join(dest, process.platform === 'win32' ? 'adb.exe' : 'adb');
}

module.exports = { downloadAdb, unzip };
