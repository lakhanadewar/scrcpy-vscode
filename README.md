# Android Screen (scrcpy) for VS Code

See and control your Android phone **inside VS Code**, in an editor panel next to your code.
It uses the [scrcpy](https://github.com/Genymobile/scrcpy) server that you already have installed.

> Unofficial. This project is not affiliated with or endorsed by the scrcpy project or Genymobile.
> It bundles only the unmodified `scrcpy-server` file from the official scrcpy release (see `server/`); it does not need scrcpy installed.

## Requirements
- An Android device with **USB debugging** (or wireless debugging) turned on.
- Nothing else to install. The extension bundles the small `scrcpy-server` file (scrcpy v5.0.1, Apache-2.0).
- `adb` is needed to talk to the phone. The extension uses the one on your `PATH` or in the Android SDK. If it finds none, it asks once and downloads Google's official [platform-tools](https://developer.android.com/tools/releases/platform-tools) (about 7 MB) into its own storage folder.
- A VS Code version with WebCodecs (any recent release).

## Connect your phone

**With a USB cable (simplest)**
1. On the phone: **Settings → About phone**, tap **Build number** 7 times to unlock Developer options.
2. **Settings → Developer options → USB debugging** on.
3. Plug the phone in, unlock it, and accept **Allow USB debugging?**.

**Wirelessly (Android 11 or newer)**
You need the phone and the PC on the same Wi-Fi network (not a guest network with device isolation).
1. Unlock Developer options as above, then open **Developer options → Wireless debugging** and turn it on.
2. Tap **Pair device with pairing code**. The phone shows an address like `192.168.1.20:37215` and a 6-digit code. Keep this screen open.
3. On the PC, in a terminal, pair once (use the code and the *pairing* address from step 2):
   ```
   adb pair 192.168.1.20:37215
   ```
   Type the 6-digit code when asked. You only do this once per PC.
4. Go back to the main **Wireless debugging** screen. It shows **IP address & Port**, a *different* port such as `192.168.1.20:41233`. Connect to it:
   ```
   adb connect 192.168.1.20:41233
   ```
5. Run `adb devices`. The phone should show as `device`. Now click the Android Screen icon.

Tips:
- `adb` is the same tool the extension uses. If you have no `adb` on your PATH, the extension downloads one; you can run it from its storage folder:
  - Windows: `%APPDATA%\Code\User\globalStorage\lakhanadewar.scrcpy-screen\platform-tools\adb.exe`
  - macOS: `~/Library/Application Support/Code/User/globalStorage/lakhanadewar.scrcpy-screen/platform-tools/adb`
  - Linux: `~/.config/Code/User/globalStorage/lakhanadewar.scrcpy-screen/platform-tools/adb`
- The connect port changes whenever Wireless debugging is switched off and on, or the phone restarts. Repeat step 4 with the new port. Pairing (steps 2-3) is not needed again. Often `adb` reconnects by itself on the same network.
- Wireless is a little slower than USB. If it lags, lower `scrcpyScreen.maxSize` and `scrcpyScreen.maxFps`.
- **Android 10 or older**: connect by USB once, run `adb tcpip 5555`, unplug, then `adb connect <phone-ip>:5555` (find the IP in Settings → About phone → Status).
- With several devices connected, use the gear button in the toolbar to choose one.

## Use
1. Click the phone icon in the Activity Bar (left). The phone appears in the sidebar. Drag the icon to the right-hand sidebar to keep it beside your code.
   Or run **Android Screen: Open Android Screen** from the Command Palette (or click the status bar item) to open it as an editor tab.
2. Pick a device if more than one is connected.

| Action | How |
|---|---|
| Tap / swipe | Left mouse button |
| Back | Right click, or the back button, or `Esc` |
| Home | Middle click, or the home button, or `Ctrl+H` |
| Recent apps | Square button, or `Ctrl+S` |
| Scroll | Mouse wheel |
| Type | Click the screen, then type |
| Paste | `Ctrl+V` (sets the phone clipboard and pastes) |
| Screenshot | Camera button |
| Choose another device | Gear button (lists devices; also links to settings) |
| Reconnect | Refresh button |

## Troubleshooting
Something not working? See the [troubleshooting guide](https://github.com/lakhanadewar/scrcpy-vscode/blob/main/TROUBLESHOOTING.md): no device, adb missing, black screen, taps not working (Xiaomi), lag and more.

## Settings
Open Settings and search for "Android Screen".

- `scrcpyScreen.scrcpyPath` – optional: use your own scrcpy install instead of the bundled server. Also used by *Open in scrcpy Window*.
- `scrcpyScreen.adbPath` – path to adb. Empty = `PATH`, the Android SDK, or the downloaded copy.
- `scrcpyScreen.serverPath` / `scrcpyScreen.serverVersion` – override the server file or version.
- `scrcpyScreen.maxSize`, `bitRate`, `maxFps` – quality and latency.
- `scrcpyScreen.stayAwake`, `showTouches`.

## How it works
The extension pushes `scrcpy-server` to the phone, starts it over `adb shell`, and reads the H.264 video
and sends control events over two sockets created with `adb forward`. Video is decoded in the panel with
the browser `VideoDecoder` (WebCodecs) and drawn on a canvas.

scrcpy's wire protocol is not a stable public API and changes between versions. Tested with **scrcpy 5.0.1**.
If a future version breaks it, please open an issue with the output of `Android Screen` in the Output panel.

## Not supported (yet)
Audio, file drag-and-drop, multi-touch, clipboard sync from phone to PC, several devices at once.

## Develop
```
git clone <this repo>
code .          # press F5 to start an Extension Development Host
npm test        # offline unit tests
node test/session.test.js <scrcpy folder>   # needs a connected device
npx @vscode/vsce package                    # build the .vsix
```

## Licence
MIT. The bundled `server/scrcpy-server` is part of scrcpy (Apache-2.0, copyright Genymobile and contributors); its licence is in `server/LICENSE-scrcpy.txt`. Toolbar icons are from [Lucide](https://lucide.dev) (ISC licence); the extension icon is generated by `scripts/make-icon.js`.
