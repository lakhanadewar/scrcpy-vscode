'use strict';
// One scrcpy mirroring session: pushes the server to the device, opens the video and control
// sockets through `adb forward`, and parses the video stream. No VS Code dependency.
const { spawn } = require('child_process');
const net = require('net');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { run } = require('./tools');

const REMOTE_PATH = '/data/local/tmp/scrcpy-server.jar';

// Android constants
const ACTION_DOWN = 0, ACTION_UP = 1, ACTION_MOVE = 2;
const POINTER_ID_FINGER = 0xfffffffffffffffen;

const MSG = {
  KEYCODE: 0, TEXT: 1, TOUCH: 2, SCROLL: 3, BACK_OR_SCREEN_ON: 4, EXPAND_NOTIFICATIONS: 5,
  EXPAND_SETTINGS: 6, COLLAPSE_PANELS: 7, SET_CLIPBOARD: 9, ROTATE: 11,
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

class Session extends EventEmitter {
  /**
   * @param {{adb:string, serverPath:string, version:string, serial?:string,
   *          maxSize?:number, bitRate?:number, maxFps?:number, stayAwake?:boolean, showTouches?:boolean}} o
   */
  constructor(o) {
    super();
    this.o = o;
    this.closed = false;
    this.buf = Buffer.alloc(0);
    this.state = 'header'; // header -> packets
    this.clipSeq = 1n;
    this.serverLog = [];
  }

  adbArgs(...a) { return this.o.serial ? ['-s', this.o.serial, ...a] : a; }

  async start() {
    const { adb, serverPath, version } = this.o;
    const scid = crypto.randomInt(0, 0x7fffffff).toString(16).padStart(8, '0');
    this.scid = scid;
    this.emit('status', 'Pushing scrcpy server…');
    await run(adb, this.adbArgs('push', serverPath, REMOTE_PATH), { timeout: 60000 });

    this.port = await freePort();
    await run(adb, this.adbArgs('forward', `tcp:${this.port}`, `localabstract:scrcpy_${scid}`));
    this.forwarded = true;

    const opts = [
      `scid=${scid}`, 'log_level=info', 'audio=false', 'video=true', 'control=true',
      'tunnel_forward=true', 'send_dummy_byte=true', 'send_device_meta=true', 'send_frame_meta=true',
      'raw_stream=false', 'cleanup=true', 'video_codec=h264',
      `max_size=${this.o.maxSize || 0}`, `video_bit_rate=${this.o.bitRate || 8000000}`,
      `max_fps=${this.o.maxFps || 60}`,
    ];
    if (this.o.stayAwake) opts.push('stay_awake=true');
    if (this.o.showTouches) opts.push('show_touches=true');

    this.emit('status', 'Starting scrcpy server…');
    this.proc = spawn(adb, this.adbArgs('shell',
      `CLASSPATH=${REMOTE_PATH}`, 'app_process', '/', 'com.genymobile.scrcpy.Server', version, ...opts),
    { windowsHide: true });
    const onLog = (d) => {
      for (const line of String(d).split(/\r?\n/).filter(Boolean)) {
        this.serverLog.push(line);
        if (this.serverLog.length > 50) this.serverLog.shift();
        this.emit('log', line);
      }
    };
    this.proc.stdout.on('data', onLog);
    this.proc.stderr.on('data', onLog);
    this.proc.on('exit', (code) => this.close(code ? new Error(this.serverError(code)) : undefined));
    this.proc.on('error', (e) => this.close(e));

    this.video = await this.connect(true);
    if (this.closed) return;
    this.video.on('data', (d) => this.onVideo(d));
    this.video.resume();
    this.video.on('close', () => this.close());
    this.video.on('error', (e) => this.close(e));

    this.control = await this.connect(false);
    if (this.closed) return;
    this.control.setNoDelay(true);
    this.control.on('data', () => { /* device messages (clipboard) are ignored */ });
    this.control.on('close', () => this.close());
    this.control.on('error', () => { /* handled by close */ });
  }

  serverError(code) {
    const tail = this.serverLog.filter((l) => /ERROR|Exception|WARN/.test(l)).slice(-3).join(' | ');
    return `scrcpy server exited (code ${code})${tail ? `: ${tail}` : ''}`;
  }

  /** Connect to the forwarded port. The first socket must receive the dummy byte, which proves the
   *  server is really listening (adb accepts the TCP connection before that). */
  async connect(first) {
    const deadline = Date.now() + 15000;
    let lastErr;
    while (!this.closed && Date.now() < deadline) {
      try {
        const sock = await new Promise((resolve, reject) => {
          const s = net.connect(this.port, '127.0.0.1');
          s.once('error', reject);
          if (first) {
            s.once('data', (d) => { s.removeListener('error', reject); s.pause(); if (d.length > 1) s.unshift(d.subarray(1)); resolve(s); });
            s.once('close', () => reject(new Error('closed before dummy byte')));
          } else {
            s.once('connect', () => { s.removeListener('error', reject); resolve(s); });
          }
        });
        return sock;
      } catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 150)); }
    }
    if (this.closed) return undefined;
    throw new Error(`Could not connect to the scrcpy server: ${lastErr ? lastErr.message : 'timeout'}`);
  }

  // Stream layout: [device name 64][codec id 4] then packets of 12-byte header + payload.
  // Header: if bit 63 set -> "session" packet: u32 flags, u32 width, u32 height (no payload).
  //         else u64 (bit62 config, bit61 key frame, low bits pts µs) + u32 size, then payload.
  onVideo(data) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, data]) : data;
    try {
      for (;;) {
        if (this.state === 'header') {
          if (this.buf.length < 68) return;
          const name = this.buf.subarray(0, 64).toString('utf8').replace(/\0+$/, '');
          const codec = this.buf.subarray(64, 68).toString('latin1');
          this.buf = this.buf.subarray(68);
          this.state = 'packets';
          this.emit('meta', { name, codec });
          continue;
        }
        if (this.buf.length < 12) return;
        if (this.buf[0] & 0x80) {
          const width = this.buf.readUInt32BE(4), height = this.buf.readUInt32BE(8);
          this.buf = this.buf.subarray(12);
          this.emit('size', { width, height });
          continue;
        }
        const hi = this.buf.readUInt32BE(0);
        const size = this.buf.readUInt32BE(8);
        if (this.buf.length < 12 + size) return;
        const payload = this.buf.subarray(12, 12 + size);
        this.buf = this.buf.subarray(12 + size);
        this.emit('packet', { config: !!(hi & 0x40000000), key: !!(hi & 0x20000000), data: payload });
      }
    } catch (e) { this.close(e); }
  }

  send(b) { if (this.control && !this.control.destroyed) this.control.write(b); }

  touch(action, x, y, w, h) {
    const b = Buffer.alloc(32);
    b.writeUInt8(MSG.TOUCH, 0);
    b.writeUInt8(action, 1);
    b.writeBigUInt64BE(POINTER_ID_FINGER, 2);
    b.writeInt32BE(Math.round(x), 10);
    b.writeInt32BE(Math.round(y), 14);
    b.writeUInt16BE(w, 18);
    b.writeUInt16BE(h, 20);
    b.writeUInt16BE(action === ACTION_UP ? 0 : 0xffff, 22);
    b.writeInt32BE(1, 24);                         // action button: primary
    b.writeInt32BE(action === ACTION_UP ? 0 : 1, 28); // buttons held
    this.send(b);
  }

  key(action, keycode, meta = 0) {
    const b = Buffer.alloc(14);
    b.writeUInt8(MSG.KEYCODE, 0);
    b.writeUInt8(action, 1);
    b.writeInt32BE(keycode, 2);
    b.writeInt32BE(0, 6);
    b.writeInt32BE(meta, 10);
    this.send(b);
  }

  /** Press and release a key. */
  tapKey(keycode, meta = 0) { this.key(ACTION_DOWN, keycode, meta); this.key(ACTION_UP, keycode, meta); }

  text(str) {
    const data = Buffer.from(str, 'utf8').subarray(0, 300);
    // do not cut a UTF-8 sequence in half
    let len = data.length;
    if (str && Buffer.byteLength(str) > 300) while (len > 0 && (data[len - 1] & 0xc0) === 0x80) len--;
    const b = Buffer.alloc(5 + len);
    b.writeUInt8(MSG.TEXT, 0);
    b.writeUInt32BE(len, 1);
    data.copy(b, 5, 0, len);
    this.send(b);
  }

  /** hscroll/vscroll in [-1, 1]; vscroll > 0 scrolls up (like a wheel turned away from you). */
  scroll(x, y, w, h, hs, vs) {
    const b = Buffer.alloc(21);
    b.writeUInt8(MSG.SCROLL, 0);
    b.writeInt32BE(Math.round(x), 1);
    b.writeInt32BE(Math.round(y), 5);
    b.writeUInt16BE(w, 9);
    b.writeUInt16BE(h, 11);
    b.writeInt16BE(clamp(Math.round(hs * 0x8000), -0x8000, 0x7fff), 13);
    b.writeInt16BE(clamp(Math.round(vs * 0x8000), -0x8000, 0x7fff), 15);
    b.writeInt32BE(0, 17);
    this.send(b);
  }

  simple(type, arg) {
    const b = arg === undefined ? Buffer.from([type]) : Buffer.from([type, arg]);
    this.send(b);
  }

  backOrScreenOn() { this.simple(MSG.BACK_OR_SCREEN_ON, ACTION_DOWN); this.simple(MSG.BACK_OR_SCREEN_ON, ACTION_UP); }
  expandNotifications() { this.simple(MSG.EXPAND_NOTIFICATIONS); }
  expandSettings() { this.simple(MSG.EXPAND_SETTINGS); }
  collapsePanels() { this.simple(MSG.COLLAPSE_PANELS); }
  rotate() { this.simple(MSG.ROTATE); }

  setClipboard(str, paste) {
    const data = Buffer.from(str, 'utf8');
    const b = Buffer.alloc(14 + data.length);
    b.writeUInt8(MSG.SET_CLIPBOARD, 0);
    b.writeBigUInt64BE(this.clipSeq++, 1);
    b.writeUInt8(paste ? 1 : 0, 9);
    b.writeUInt32BE(data.length, 10);
    data.copy(b, 14);
    this.send(b);
  }

  close(err) {
    if (this.closed) return;
    this.closed = true;
    for (const s of [this.video, this.control]) { try { s && s.destroy(); } catch { /* ignore */ } }
    try { this.proc && this.proc.kill(); } catch { /* ignore */ }
    if (this.forwarded) {
      run(this.o.adb, this.adbArgs('forward', '--remove', `tcp:${this.port}`)).catch(() => {});
    }
    this.emit('close', err);
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

module.exports = { Session, ACTION_DOWN, ACTION_UP, ACTION_MOVE };
