# Android Screen (scrcpy) for VS Code

See and control your Android phone **inside VS Code**, in an editor panel next to your code.
It uses the [scrcpy](https://github.com/Genymobile/scrcpy) server that you already have installed.

> Unofficial. This project is not affiliated with or endorsed by the scrcpy project or Genymobile.
> It does not bundle scrcpy; it talks to the `scrcpy-server` file from your own scrcpy install.

## Requirements
- [scrcpy](https://github.com/Genymobile/scrcpy/releases) installed (the folder with `scrcpy` and `scrcpy-server`). On Windows, unzip the release anywhere. On macOS/Linux, `brew install scrcpy` / your package manager.
- `adb` (comes inside the scrcpy download for Windows).
- An Android device with **USB debugging** (or wireless debugging) on, showing in `adb devices`.
- A VS Code version with WebCodecs (any recent release).

## Use
1. Run **Android Screen: Open Android Screen** from the Command Palette, or click the phone icon in the status bar.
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

## Settings
Open Settings and search for "Android Screen".

- `scrcpyScreen.scrcpyPath` – folder containing scrcpy (or the exe). Empty = use `PATH`.
- `scrcpyScreen.adbPath` – path to adb. Empty = next to scrcpy, `PATH`, or the Android SDK.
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
MIT. scrcpy itself is Apache-2.0. Toolbar icons are from [Lucide](https://lucide.dev) (ISC licence).
