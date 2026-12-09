`scrcpy-server` is the unmodified server file from the official scrcpy v5.0.1 release
(https://github.com/Genymobile/scrcpy/releases/tag/v5.0.1, file `scrcpy-server` inside the release archive).
scrcpy is Apache-2.0, see `LICENSE-scrcpy.txt`. SHA-256: 764eb6f79811d5211fe9df341120882ba9994c7a61b897d7bf3fb662e53bc536

To update: replace `scrcpy-server` and `VERSION` together, then check that the stream protocol in `src/session.js` still matches.
