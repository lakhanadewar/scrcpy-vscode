# Android Screen (scrcpy): project notes for Claude

VS Code extension (MIT, unofficial) that mirrors and controls an Android phone in a webview, using the scrcpy server over adb. Marketplace id `lakhanadewar.scrcpy-screen`; repo `lakhanadewar/scrcpy-vscode`.

## Layout
- `src/session.js` scrcpy session: pushes server, `adb forward`, parses video stream, builds control messages. No VS Code dependency.
- `src/tools.js` finds adb and the server file (setting > bundled `server/` > user scrcpy install). `src/adbDownload.js` downloads Google platform-tools (own zip reader).
- `src/extension.js` activation, sidebar view + editor panel (share one session), device picker, message handling.
- `media/` webview: `index.html`, `main.js` (WebCodecs decode, input), `main.css`, `icon.png`, `activity.svg`. `scripts/make-icon.js` regenerates `icon.png`.
- `server/scrcpy-server` bundled, version in `server/VERSION` (5.0.1). Replace both together and re-check the protocol.
- `test/unit.test.js` (offline, `npm test`), `test/session.test.js` (needs a phone: `node test/session.test.js <scrcpy folder>`).

## Protocol facts for scrcpy 5.0.1 (verified on a real phone)
Video socket: dummy byte, 64-byte device name, 4-byte codec, then 12-byte packet headers. Bit 63 set = session packet (u32 flags, u32 width, u32 height). Otherwise u64 (bit 62 config, bit 61 key frame, pts) + u32 size. Unknown server option `send_codec_meta` is gone. Control messages follow the scrcpy 3.x layout; keys and touch confirmed working.

## Release flow
1. Bump `version` in `package.json` and add a `CHANGELOG.md` entry (patch = fix or docs, minor = feature).
2. `npm test`, then `npx @vscode/vsce package --no-dependencies`.
3. Commit; push only when the user asks.
4. `gh release create vX.Y.Z scrcpy-screen-X.Y.Z.vsix --repo lakhanadewar/scrcpy-vscode`.
5. The user uploads the `.vsix` by hand at https://marketplace.visualstudio.com/manage (no Azure token: their account has no DevOps organisation). The Marketplace README only updates with a new uploaded version.

## Gotchas
- Scripted edits on Windows: use Python `open(p, encoding='utf-8', newline='\n')`. The default encoding is cp1252 and wrote a bad byte once; default newline wrote CRLF.
- After any scripted find/replace, grep to confirm it applied. A silent no-op once shipped a button with no handler (`chooseDevice` missing).
- Use ESLint `no-undef` (one-off config) to catch undefined names; `node --check` does not.
- Do not run tests that send touch or key input to the user's real phone, or that download and run binaries; the permission classifier blocks them. The user tests in VS Code with F5 and reports back.
- Do not commit `.vsix` files (gitignored).
