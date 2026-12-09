# Changelog

## 0.4.5
- Toolbar Stop button ends mirroring and shuts down the server on the phone; Reconnect starts it again.

## 0.4.4
- README: USB and wireless debugging setup guide and a link to the new troubleshooting guide.

## 0.4.3
- Publisher set to lakhanadewar for the Marketplace.

## 0.4.2
- Toolbar is now a vertical column beside the phone, so the screen gets the full height of the sidebar.

## 0.4.1
- Activity Bar and extension icons now use Lucide's monitor-smartphone icon.

## 0.4.0
- Activity Bar icon: click it to see the phone in the sidebar. The editor-panel command still works; both can be open at once.
- Streaming pauses while nothing is visible and resumes when shown again.

## 0.3.1
- Fix: the device (gear) button did nothing because the device picker function was missing.

## 0.3.0
- Bundles scrcpy-server 5.0.1: no scrcpy install needed.
- Downloads Google's platform-tools (adb) on first use if none is found (asks first).

## 0.2.0
- Settings (gear) button in the toolbar to choose the device; the list also links to the extension settings.

## 0.1.1
- Toolbar uses Lucide icons.

## 0.1.0
- First version: mirror and control an Android device in a VS Code panel (video only).
- Touch, scroll, keyboard, paste, back/home/recents, volume, power, rotate, notifications, screenshot.
- Finds scrcpy and adb from settings, `PATH`, or the Android SDK; reads the server version from `scrcpy --version`.
