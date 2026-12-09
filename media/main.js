/* global acquireVsCodeApi, VideoDecoder, EncodedVideoChunk */
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const canvas = document.getElementById('screen');
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
  const overlay = document.getElementById('overlay');
  const msg = document.getElementById('msg');
  const retry = document.getElementById('retry');
  const nameEl = document.getElementById('name');
  const infoEl = document.getElementById('info');

  const KEY = {
    HOME: 3, BACK: 4, DPAD_UP: 19, DPAD_DOWN: 20, DPAD_LEFT: 21, DPAD_RIGHT: 22, VOLUME_UP: 24, VOLUME_DOWN: 25,
    POWER: 26, TAB: 61, ENTER: 66, DEL: 67, MENU: 82, PAGE_UP: 92, PAGE_DOWN: 93, ESCAPE: 111, FORWARD_DEL: 112,
    MOVE_HOME: 122, MOVE_END: 123, APP_SWITCH: 187,
  };
  const SPECIAL = {
    Enter: KEY.ENTER, Backspace: KEY.DEL, Delete: KEY.FORWARD_DEL, Tab: KEY.TAB, Escape: KEY.BACK,
    ArrowUp: KEY.DPAD_UP, ArrowDown: KEY.DPAD_DOWN, ArrowLeft: KEY.DPAD_LEFT, ArrowRight: KEY.DPAD_RIGHT,
    PageUp: KEY.PAGE_UP, PageDown: KEY.PAGE_DOWN, Home: KEY.MOVE_HOME, End: KEY.MOVE_END,
  };

  let decoder = null;
  let config = null;        // latest SPS/PPS (Annex B)
  let codecString = null;
  let ts = 0;
  let pending = null;       // newest decoded frame waiting for the next animation frame
  let decodedCount = 0;
  let fpsCount = 0;
  let live = false;

  function showMessage(text, opts = {}) {
    overlay.classList.remove('hidden');
    msg.textContent = text;
    msg.classList.toggle('error', !!opts.error);
    retry.hidden = !opts.reconnect;
  }
  function hideMessage() { overlay.classList.add('hidden'); }

  // ---- video ----
  function codecFromConfig(data) {
    for (let i = 0; i + 4 < data.length; i++) {
      if (data[i] === 0 && data[i + 1] === 0 && (data[i + 2] === 1 || (data[i + 2] === 0 && data[i + 3] === 1))) {
        const n = i + (data[i + 2] === 1 ? 3 : 4);
        if ((data[n] & 0x1f) === 7 && n + 3 < data.length) {
          const h = (b) => b.toString(16).padStart(2, '0');
          return `avc1.${h(data[n + 1])}${h(data[n + 2])}${h(data[n + 3])}`;
        }
      }
    }
    return null;
  }

  function resetDecoder() {
    if (decoder && decoder.state !== 'closed') { try { decoder.close(); } catch (e) { /* ignore */ } }
    decoder = new VideoDecoder({
      output: (frame) => { if (pending) pending.close(); pending = frame; requestDraw(); },
      error: (e) => {
        vscode.postMessage({ type: 'webviewError', message: `decoder: ${e.message}` });
        live = false;
        showMessage(`Video decode error: ${e.message}`, { error: true, reconnect: true });
      },
    });
    decoder.configure({ codec: codecString, optimizeForLatency: true });
  }

  function onPacket(m) {
    if (!('VideoDecoder' in window)) {
      showMessage('This VS Code build has no WebCodecs support, so video cannot be decoded.', { error: true });
      return;
    }
    const data = m.data instanceof Uint8Array ? m.data : new Uint8Array(m.data);
    if (m.config) {
      config = data;
      const c = codecFromConfig(data);
      if (c && c !== codecString) { codecString = c; resetDecoder(); }
      else if (!decoder) { codecString = c || 'avc1.640028'; resetDecoder(); }
      return;
    }
    if (!decoder || decoder.state !== 'configured') return;
    let chunk = data;
    if (m.key && config) { chunk = new Uint8Array(config.length + data.length); chunk.set(config); chunk.set(data, config.length); }
    try {
      decoder.decode(new EncodedVideoChunk({ type: m.key ? 'key' : 'delta', timestamp: (ts += 16667), data: chunk }));
    } catch (e) { vscode.postMessage({ type: 'webviewError', message: `decode(): ${e.message}` }); }
  }

  let drawQueued = false;
  function requestDraw() {
    if (drawQueued) return;
    drawQueued = true;
    requestAnimationFrame(() => {
      drawQueued = false;
      const f = pending; pending = null;
      if (!f) return;
      if (canvas.width !== f.displayWidth || canvas.height !== f.displayHeight) {
        canvas.width = f.displayWidth; canvas.height = f.displayHeight;
      }
      ctx.drawImage(f, 0, 0);
      f.close();
      fpsCount++;
      if (!live) { live = true; hideMessage(); canvas.focus(); }
      if (++decodedCount === 1 || decodedCount % 300 === 0) {
        vscode.postMessage({ type: 'decoded', count: decodedCount, width: canvas.width, height: canvas.height });
      }
    });
  }
  setInterval(() => { infoEl.textContent = live ? `${canvas.width}×${canvas.height} · ${fpsCount} fps` : ''; fpsCount = 0; }, 1000);

  // ---- messages from the extension ----
  window.addEventListener('message', (e) => {
    const m = e.data;
    switch (m.type) {
      case 'status': live = false; showMessage(m.text, { error: m.error, reconnect: m.reconnect }); break;
      case 'meta': nameEl.textContent = m.name; showMessage('Waiting for video…'); break;
      case 'size': if (m.width && m.height) { canvas.width = m.width; canvas.height = m.height; } break;
      case 'packet': onPacket(m); break;
      default: break;
    }
  });

  // ---- input ----
  const send = (o) => vscode.postMessage(o);
  function pos(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: Math.min(canvas.width - 1, Math.max(0, ((e.clientX - r.left) / r.width) * canvas.width)),
      y: Math.min(canvas.height - 1, Math.max(0, ((e.clientY - r.top) / r.height) * canvas.height)),
      w: canvas.width, h: canvas.height,
    };
  }
  let down = false;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.focus();
    if (!live) return;
    e.preventDefault();
    if (e.button === 2) { send({ type: 'back' }); return; }
    if (e.button === 1) { send({ type: 'tapKey', keycode: KEY.HOME }); return; }
    if (e.button !== 0) return;
    down = true;
    canvas.setPointerCapture(e.pointerId);
    send({ type: 'touch', action: 0, ...pos(e) });
  });
  canvas.addEventListener('pointermove', (e) => { if (down) send({ type: 'touch', action: 2, ...pos(e) }); });
  const up = (e) => { if (!down) return; down = false; send({ type: 'touch', action: 1, ...pos(e) }); };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('auxclick', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => {
    if (!live) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : 1;
    send({ type: 'scroll', ...pos(e), hs: (-e.deltaX * unit) / 120, vs: (-e.deltaY * unit) / 120 });
  }, { passive: false });

  canvas.addEventListener('keydown', (e) => {
    if (!live || e.isComposing) return;
    if (e.ctrlKey || e.metaKey) {
      // let the browser fire "paste" for Ctrl+V; handle a few shortcuts
      if (e.code === 'KeyH') { e.preventDefault(); send({ type: 'tapKey', keycode: KEY.HOME }); }
      if (e.code === 'KeyB') { e.preventDefault(); send({ type: 'back' }); }
      if (e.code === 'KeyS') { e.preventDefault(); send({ type: 'tapKey', keycode: KEY.APP_SWITCH }); }
      return;
    }
    if (e.key in SPECIAL) { e.preventDefault(); send({ type: 'tapKey', keycode: SPECIAL[e.key] }); return; }
    if (e.key.length === 1 && !e.altKey) { e.preventDefault(); send({ type: 'text', text: e.key }); }
  });
  canvas.addEventListener('paste', (e) => {
    const text = e.clipboardData && e.clipboardData.getData('text');
    if (text) { e.preventDefault(); send({ type: 'paste', text }); }
  });

  function screenshot() {
    if (!live) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const r = new FileReader();
      r.onload = () => send({ type: 'screenshot', dataUrl: r.result });
      r.readAsDataURL(blob);
    }, 'image/png');
  }

  const ACTIONS = {
    back: () => send({ type: 'back' }),
    home: () => send({ type: 'tapKey', keycode: KEY.HOME }),
    recents: () => send({ type: 'tapKey', keycode: KEY.APP_SWITCH }),
    volDown: () => send({ type: 'tapKey', keycode: KEY.VOLUME_DOWN }),
    volUp: () => send({ type: 'tapKey', keycode: KEY.VOLUME_UP }),
    power: () => send({ type: 'tapKey', keycode: KEY.POWER }),
    rotate: () => send({ type: 'rotate' }),
    notifications: () => send({ type: 'notifications' }),
    screenshot,
  };
  document.getElementById('bar').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.act === 'device') { send({ type: 'chooseDevice' }); return; }
    if (b.dataset.act === 'stop') { send({ type: 'stop' }); return; }
    if (b.dataset.act === 'reconnect') { showMessage('Reconnecting…'); send({ type: 'reconnect', pick: e.shiftKey }); return; }
    const f = ACTIONS[b.dataset.act];
    if (f) f();
    canvas.focus();
  });
  retry.addEventListener('click', () => { showMessage('Reconnecting…'); send({ type: 'reconnect' }); });

  showMessage('Starting…');
  send({ type: 'ready' });
})();
