'use strict';
// Manual integration test: needs a connected device. Usage: node test/session.test.js <scrcpy folder>
const path = require('path');
const { resolveTools, listDevices, run } = require('../src/tools');
const { Session, ACTION_DOWN, ACTION_UP, ACTION_MOVE } = require('../src/session');

(async () => {
  const dir = process.argv[2];
  const tools = await resolveTools({ scrcpyPath: dir });
  console.log('tools', tools);
  const devs = await listDevices(tools.adb);
  console.log('devices', devs);
  const s = new Session({ ...tools, serial: devs[0] && devs[0].serial, maxSize: 800 });
  let packets = 0, keys = 0, bytes = 0;
  s.on('status', (m) => console.log('status', m));
  s.on('log', (m) => console.log('server:', m));
  s.on('meta', (m) => console.log('meta', m));
  s.on('size', (m) => console.log('size', m));
  s.on('packet', (p) => { packets++; bytes += p.data.length; if (p.key) keys++; if (p.config) console.log('config packet', p.data.subarray(0, 12).toString('hex')); });
  s.on('close', (e) => console.log('closed', e && e.message));
  await s.start();
  await new Promise((r) => setTimeout(r, 2000));
  const focus = async () => (await run(tools.adb, ['-s', devs[0].serial, 'shell', 'dumpsys activity activities | grep -m1 topResumedActivity'])).stdout.trim();
  s.tapKey(3); // HOME
  await new Promise((r) => setTimeout(r, 1500));
  console.log('after HOME:', await focus());
  s.tapKey(187); // recents
  await new Promise((r) => setTimeout(r, 1500));
  console.log('after RECENTS:', await focus());
  s.tapKey(3);
  await new Promise((r) => setTimeout(r, 1000));
  s.touch(ACTION_DOWN, 100, 300, 368, 800); s.touch(ACTION_MOVE, 100, 200, 368, 800); s.touch(ACTION_UP, 100, 200, 368, 800);
  s.scroll(184, 400, 368, 800, 0, -0.5);
  await new Promise((r) => setTimeout(r, 1500));
  console.log(`packets=${packets} keyframes=${keys} bytes=${bytes}`);
  s.close();
  setTimeout(() => process.exit(0), 500);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
