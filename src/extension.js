'use strict';
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { resolveTools, listDevices } = require('./tools');
const { Session } = require('./session');
const { downloadAdb } = require('./adbDownload');

/** The editor panel and/or the sidebar view; all of them show the same session. */
const views = new Set();
/** @type {vscode.WebviewPanel | undefined} */
let panel;
let hiddenStop = false;
let session;
let generation = 0;
let output;
let lastSerial;
let extCtx;

const debugFile = process.env.SCRCPY_SCREEN_DEBUG_LOG;
function log(msg) {
  output.appendLine(msg);
  if (debugFile) { try { fs.appendFileSync(debugFile, `${new Date().toISOString()} ${msg}\n`); } catch { /* ignore */ } }
}

const cfg = () => {
  const c = vscode.workspace.getConfiguration('scrcpyScreen');
  return {
    scrcpyPath: c.get('scrcpyPath'), adbPath: c.get('adbPath'), serverPath: c.get('serverPath'),
    serverVersion: c.get('serverVersion'), maxSize: c.get('maxSize'), bitRate: c.get('bitRate'),
    maxFps: c.get('maxFps'), stayAwake: c.get('stayAwake'), showTouches: c.get('showTouches'),
  };
};

function activate(context) {
  extCtx = context;
  output = vscode.window.createOutputChannel('Android Screen');
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 0);
  status.text = '$(device-mobile) Android';
  status.tooltip = 'Open Android Screen';
  status.command = 'scrcpyScreen.open';
  status.show();

  context.subscriptions.push(
    output, status,
    vscode.window.registerWebviewViewProvider('scrcpyScreen.view', {
      resolveWebviewView(view) { setupWebview(context, view); },
    }, { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.commands.registerCommand('scrcpyScreen.open', () => open(context)),
    vscode.commands.registerCommand('scrcpyScreen.stop', () => stopMirroring()),
    vscode.commands.registerCommand('scrcpyScreen.openExternal', () => openExternal()),
  );
  if (process.env.SCRCPY_SCREEN_AUTOOPEN) setTimeout(() => open(context), 1500); // for automated testing
}

/** Finds server + adb. If adb is missing, offers (once per request) to download Google's platform-tools. */
async function getTools() {
  const env = { bundledDir: path.join(extCtx.extensionPath, 'server'), storageDir: extCtx.globalStorageUri.fsPath };
  try {
    return await resolveTools(cfg(), env);
  } catch (e) {
    if (e.code !== 'NO_ADB') throw e;
    const choice = await vscode.window.showInformationMessage(
      'Android Screen needs adb to talk to your phone. Download Google\'s official Android platform-tools (about 7 MB, from dl.google.com) now? It is saved inside this extension\'s storage.',
      { modal: false }, 'Download', 'I have adb: open settings');
    if (choice === 'I have adb: open settings') vscode.commands.executeCommand('workbench.action.openSettings', 'scrcpyScreen.adbPath');
    if (choice !== 'Download') throw new Error('adb was not found. Install it, set "scrcpyScreen.adbPath", or allow the download.');
    post({ type: 'status', text: 'Downloading adb…' });
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Downloading Android platform-tools' },
      async (progress) => {
        let last = 0;
        await downloadAdb(env.storageDir, (f) => { const pct = Math.round(f * 100); progress.report({ increment: pct - last }); last = pct; });
      });
    return resolveTools(cfg(), env);
  }
}

function post(msg) { for (const v of views) v.webview.postMessage(msg); }

function stopSession() {
  generation++;
  if (session) { const s = session; session = undefined; s.removeAllListeners('close'); s.close(); }
}

function stopMirroring() {
  hiddenStop = false;
  stopSession();
  post({ type: 'status', text: 'Stopped.', reconnect: true });
}

const SETTINGS_ITEM = '$(gear) Open extension settings…';

async function pickDevice(adb, forcePick) {
  const devices = await listDevices(adb);
  if (!devices.length) throw new Error('No Android device found. Connect a phone with USB debugging on (or use adb pair / adb connect), then try again.');
  if (!forcePick) {
    if (devices.length === 1) return devices[0].serial;
    const remembered = devices.find((d) => d.serial === lastSerial);
    if (remembered) return remembered.serial;
  }
  const items = devices.map((d) => ({
    label: d.model || d.serial,
    description: d.serial + (d.serial === lastSerial ? ' (current)' : ''),
    serial: d.serial,
  }));
  items.push({ label: SETTINGS_ITEM, description: 'scrcpy path, quality, …', settings: true });
  const pick = await vscode.window.showQuickPick(items, { placeHolder: 'Choose the device to mirror' });
  if (!pick) throw new Error('No device selected.');
  if (pick.settings) {
    vscode.commands.executeCommand('workbench.action.openSettings', 'scrcpyScreen');
    throw new Error('Set what you need in Settings, then click the gear button again.');
  }
  return pick.serial;
}

async function chooseDevice() {
  const previous = session;
  try {
    const tools = await getTools();
    const serial = await pickDevice(tools.adb, true);
    if (previous && serial === lastSerial) return; // same device: keep the running session
    lastSerial = serial;
    await connect(false);
  } catch (e) {
    if (e.message === 'No device selected.') return;
    if (previous) vscode.window.showWarningMessage(e.message);
    else post({ type: 'status', text: e.message, reconnect: true, error: true });
  }
}

async function open(context) {
  if (panel) { panel.reveal(undefined, false); await connect(false); return; }
  panel = vscode.window.createWebviewPanel('scrcpyScreen', 'Android Screen', vscode.ViewColumn.Beside,
    { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [mediaUri(context)] });
  panel.onDidDispose(() => { panel = undefined; });
  setupWebview(context, panel);
}

const mediaUri = (context) => vscode.Uri.joinPath(context.extensionUri, 'media');

/** Wire up a WebviewPanel or WebviewView. The session starts when the page says it is ready. */
function setupWebview(context, owner) {
  const media = mediaUri(context);
  const w = owner.webview;
  w.options = { enableScripts: true, localResourceRoots: [media] };
  const nonce = Buffer.from(String(Math.random())).toString('base64').replace(/=/g, '');
  w.html = fs.readFileSync(path.join(context.extensionPath, 'media', 'index.html'), 'utf8')
    .replace(/{{cspSource}}/g, w.cspSource).replace(/{{nonce}}/g, nonce)
    .replace('{{script}}', w.asWebviewUri(vscode.Uri.joinPath(media, 'main.js')).toString())
    .replace('{{style}}', w.asWebviewUri(vscode.Uri.joinPath(media, 'main.css')).toString());
  views.add(owner);
  w.onDidReceiveMessage((m) => onWebviewMessage(context, m));
  const changed = owner.onDidChangeViewState || owner.onDidChangeVisibility;
  changed.call(owner, activityChanged);
  owner.onDidDispose(() => { views.delete(owner); if (views.size) activityChanged(); else stopSession(); });
}

/** Stop streaming while nothing is visible (saves the phone's battery); resume when shown again. */
function activityChanged() {
  const anyVisible = [...views].some((v) => v.visible);
  if (!anyVisible && session) { stopSession(); hiddenStop = true; }
  else if (anyVisible && hiddenStop && !session) { hiddenStop = false; connect(false); }
}

async function connect(forcePick) {
  hiddenStop = false;
  stopSession();
  const gen = generation;
  const stale = () => gen !== generation;
  try {
    post({ type: 'status', text: 'Looking for scrcpy and adb…' });
    const tools = await getTools();
    if (stale()) return;
    const serial = await pickDevice(tools.adb, forcePick);
    if (stale()) return;
    lastSerial = serial;
    log(`adb: ${tools.adb}\nserver: ${tools.serverPath} (${tools.version})\ndevice: ${serial}`);

    const c = cfg();
    const s = new Session({ ...tools, serial, maxSize: c.maxSize, bitRate: c.bitRate, maxFps: c.maxFps,
      stayAwake: c.stayAwake, showTouches: c.showTouches });
    session = s;
    let frames = 0;
    s.on('status', (t) => post({ type: 'status', text: t }));
    s.on('log', (l) => log(`[server] ${l}`));
    s.on('meta', (m) => { post({ type: 'meta', name: m.name, codec: m.codec }); log(`meta ${JSON.stringify(m)}`); });
    s.on('size', (m) => { post({ type: 'size', width: m.width, height: m.height }); log(`size ${m.width}x${m.height}`); });
    s.on('packet', (p) => {
      if (++frames === 1) log('first video packet');
      post({ type: 'packet', config: p.config, key: p.key, data: new Uint8Array(p.data) });
    });
    s.on('close', (err) => {
      if (session === s) session = undefined;
      log(`session closed${err ? `: ${err.message}` : ''}`);
      post({ type: 'status', text: err ? `Disconnected: ${err.message}` : 'Disconnected.', reconnect: true });
    });
    await s.start();
  } catch (e) {
    if (stale()) return;
    log(`error: ${e.message}`);
    post({ type: 'status', text: e.message, reconnect: true, error: true });
    if (e.code === 'NO_SCRCPY') {
      const choice = await vscode.window.showErrorMessage(e.message, 'Open Settings');
      if (choice === 'Open Settings') vscode.commands.executeCommand('workbench.action.openSettings', 'scrcpyScreen');
    }
  }
}

async function onWebviewMessage(context, m) {
  const s = session;
  switch (m.type) {
    case 'ready': await connect(false); break;
    case 'reconnect': await connect(m.pick); break;
    case 'stop': stopMirroring(); break;
    case 'chooseDevice': await chooseDevice(); break;
    case 'decoded': log(`webview decoded ${m.count} frames (${m.width}x${m.height})`); break;
    case 'webviewError': log(`webview error: ${m.message}`); break;
    case 'screenshot': await saveScreenshot(m.dataUrl); break;
    default: break;
  }
  if (!s) return;
  switch (m.type) {
    case 'touch': s.touch(m.action, m.x, m.y, m.w, m.h); break;
    case 'scroll': s.scroll(m.x, m.y, m.w, m.h, m.hs, m.vs); break;
    case 'key': s.key(m.action, m.keycode, m.meta || 0); break;
    case 'tapKey': s.tapKey(m.keycode); break;
    case 'text': s.text(m.text); break;
    case 'paste': s.setClipboard(m.text, true); break;
    case 'back': s.backOrScreenOn(); break;
    case 'notifications': s.expandNotifications(); break;
    case 'rotate': s.rotate(); break;
    default: break;
  }
}

async function saveScreenshot(dataUrl) {
  const m = /^data:image\/png;base64,(.+)$/.exec(dataUrl || '');
  if (!m) return;
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0].uri.fsPath;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.file(path.join(folder || require('os').homedir(), `android-${stamp}.png`)),
    filters: { PNG: ['png'] },
  });
  if (!target) return;
  await vscode.workspace.fs.writeFile(target, Buffer.from(m[1], 'base64'));
  vscode.window.showInformationMessage(`Saved ${path.basename(target.fsPath)}`);
}

async function openExternal() {
  try {
    const tools = await getTools();
    if (!tools.scrcpyExe) throw new Error('"Open in scrcpy Window" needs scrcpy installed (on PATH, or set "scrcpyScreen.scrcpyPath"). The in-editor view does not need it.');
    const serial = await pickDevice(tools.adb, false);
    spawn(tools.scrcpyExe, ['-s', serial], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
  } catch (e) { vscode.window.showErrorMessage(e.message); }
}

function deactivate() { stopSession(); }

module.exports = { activate, deactivate };
