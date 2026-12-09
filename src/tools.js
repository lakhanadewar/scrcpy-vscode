'use strict';
// Locates adb, scrcpy and the scrcpy-server file on the user's machine.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const isWin = process.platform === 'win32';
const exe = (name) => (isWin ? `${name}.exe` : name);

function run(file, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { windowsHide: true, timeout: 15000, ...opts }, (err, stdout, stderr) => {
      if (err) { err.stderr = stderr; reject(err); } else resolve({ stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

async function onPath(name) {
  try {
    const { stdout } = await run(isWin ? 'where' : 'which', [exe(name)]);
    const first = stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
    return first && fs.existsSync(first) ? first : undefined;
  } catch { return undefined; }
}

const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

/** `setting` may be a folder or a file path. Returns the executable path or undefined. */
function fromSetting(setting, name) {
  if (!setting) return undefined;
  if (isDir(setting)) { const p = path.join(setting, exe(name)); return isFile(p) ? p : undefined; }
  return isFile(setting) ? setting : undefined;
}

async function findScrcpy(setting) {
  return fromSetting(setting, 'scrcpy') || (await onPath('scrcpy'));
}

async function findAdb(setting, scrcpyExe) {
  const s = fromSetting(setting, 'adb');
  if (s) return s;
  if (scrcpyExe) {
    const beside = path.join(path.dirname(scrcpyExe), exe('adb'));
    if (isFile(beside)) return beside;
  }
  const p = await onPath('adb');
  if (p) return p;
  for (const root of [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT,
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk')]) {
    if (!root) continue;
    const c = path.join(root, 'platform-tools', exe('adb'));
    if (isFile(c)) return c;
  }
  return undefined;
}

function findServer(setting, scrcpyExe) {
  if (setting && isFile(setting)) return setting;
  if (!scrcpyExe) return undefined;
  let real = scrcpyExe;
  try { real = fs.realpathSync(scrcpyExe); } catch { /* keep */ }
  const candidates = [];
  for (const base of new Set([path.dirname(scrcpyExe), path.dirname(real)])) {
    candidates.push(
      path.join(base, 'scrcpy-server'),
      path.join(base, 'scrcpy-server.jar'),
      path.join(base, '..', 'share', 'scrcpy', 'scrcpy-server'),
    );
  }
  return candidates.find(isFile);
}

async function scrcpyVersion(scrcpyExe) {
  const { stdout } = await run(scrcpyExe, ['--version']);
  const m = /scrcpy\s+(\d+(?:\.\d+)+\S*)/.exec(stdout);
  if (!m) throw new Error(`Could not read the version from "${scrcpyExe} --version"`);
  return m[1];
}

/** Resolve everything the session needs. Throws an Error with a user-readable message. */
async function resolveTools(cfg) {
  const scrcpyExe = await findScrcpy(cfg.scrcpyPath);
  const serverPath = findServer(cfg.serverPath, scrcpyExe);
  if (!serverPath) {
    const e = new Error('Could not find scrcpy (and its scrcpy-server file). Install scrcpy, add it to PATH, or set "scrcpyScreen.scrcpyPath".');
    e.code = 'NO_SCRCPY';
    throw e;
  }
  const adb = await findAdb(cfg.adbPath, scrcpyExe);
  if (!adb) {
    const e = new Error('Could not find adb. Install Android platform-tools, add adb to PATH, or set "scrcpyScreen.adbPath".');
    e.code = 'NO_ADB';
    throw e;
  }
  const version = cfg.serverVersion || (scrcpyExe ? await scrcpyVersion(scrcpyExe) : undefined);
  if (!version) {
    const e = new Error('Could not work out the scrcpy server version. Set "scrcpyScreen.serverVersion".');
    e.code = 'NO_VERSION';
    throw e;
  }
  return { adb, scrcpyExe, serverPath, version };
}

async function listDevices(adb) {
  const { stdout } = await run(adb, ['devices', '-l']);
  return stdout.split(/\r?\n/).slice(1).map((l) => l.trim()).filter(Boolean).map((l) => {
    const [serial, state, ...rest] = l.split(/\s+/);
    const model = (rest.find((x) => x.startsWith('model:')) || '').slice(6);
    return { serial, state, model };
  }).filter((d) => d.state === 'device');
}

module.exports = { resolveTools, listDevices, run };
