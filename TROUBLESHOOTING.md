# Troubleshooting

Start here: open **View → Output** and choose **Android Screen** in the dropdown. The log shows which `adb` and server file were used, the device, and any error from the phone side.

## "No Android device found"
Run `adb devices` in a terminal (use the same `adb` the log shows).
- **Empty list**: plug in the phone, unlock it, and turn on **Developer options → USB debugging**. Try another cable or port; some cables only charge.
- **`unauthorized`**: unlock the phone and accept the "Allow USB debugging?" prompt (tick "Always allow"). If no prompt appears, revoke USB debugging authorisations in Developer options and reconnect.
- **`offline`**: unplug and replug, or run `adb kill-server` then `adb devices`.
- **Wireless**: follow "Connect your phone" in the [README](README.md#connect-your-phone). The phone and PC must be on the same network, and the connect port changes after Wireless debugging is toggled or the phone restarts.
- Only devices in the `device` state are listed.

## "adb was not found" / the download prompt
The extension looks for `adb` in this order: the `scrcpyScreen.adbPath` setting, a copy it downloaded earlier, your `PATH`, then the Android SDK (`ANDROID_HOME`).
- Click **Download** to fetch Google's official platform-tools (about 7 MB) into the extension's storage.
- If the download fails (proxy, firewall, offline), install [platform-tools](https://developer.android.com/tools/releases/platform-tools) yourself and set `scrcpyScreen.adbPath` to the `adb` file or its folder.
- **"adb server version doesn't match"** in the log: another tool started a different `adb`. Run `adb kill-server`, then reconnect in the extension.

## Black screen, or stuck on "Waiting for video…"
- **The phone screen is off or locked**: wake it. The mirror shows what the phone shows.
- **A secure screen**: banking apps, password fields and some video apps block screen capture and appear black. This is an Android restriction.
- **Decoder error**: the video is decoded with the browser's WebCodecs. If you see "no WebCodecs support" or a decode error, update VS Code. Open **Developer: Open Webview Developer Tools** to see the console.
- Click the **refresh** button to reconnect.

## The server stops, or "Unknown server option" appears in the log
The extension bundles scrcpy-server **5.0.1** and is tested with that version. This usually happens when you use your own scrcpy via `scrcpyScreen.scrcpyPath`, `serverPath` or `serverVersion` and its version speaks a different protocol.
- Clear those three settings to use the bundled server.
- If a new scrcpy version breaks things, please open an issue (see below).

## Taps and typing do nothing
- **Click the screen once** so it has keyboard focus (it gets a coloured outline).
- **Xiaomi / Redmi / POCO**: turn on **USB debugging (Security settings)** in Developer options (needs a signed-in Mi account and SIM or Wi-Fi). Without it, touch input is blocked while video still works.
- **Other brands** can have a similar switch, such as "Disable permission monitoring".
- **Typing**: letters, digits and symbols are sent as text. Some characters (emoji, some non-Latin scripts) may not work in every app, because Android only accepts them if the keyboard allows. Use **Ctrl+V** to paste longer or non-Latin text; this sets the phone's clipboard and pastes.
- **Scrolling** uses the mouse wheel over the screen.

## Lag, low frame rate, or blurry video
- Lower `scrcpyScreen.maxSize` (try 800) and `maxFps` (try 30), or lower `bitRate`.
- Wireless debugging is slower than USB. Use a USB 3 cable and port when you can.
- The fps counter at the bottom of the panel shows what the PC is drawing.

## The mirror stops when I hide the sidebar
That is intended. Streaming pauses while no Android Screen view is visible (to save the phone's battery) and resumes when you show it again. It takes about a second to come back.

## Several devices connected
Click the **gear** button to pick the device. The extension remembers your last choice while VS Code is open.

## Linux notes
If `adb devices` shows `no permissions`, install your distro's Android udev rules (for example `android-udev-rules` or `android-sdk-platform-tools-common`) and replug the phone.

## Still stuck?
Open an issue at https://github.com/lakhanadewar/scrcpy-vscode/issues and include:
- your VS Code version, operating system, and phone model with Android version;
- the text from **Output → Android Screen**;
- any errors from **Developer: Open Webview Developer Tools → Console**.
