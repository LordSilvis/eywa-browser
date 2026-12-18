# Third-party notices

## Chromium

`src/chromium.css` uses sizes, spacing and control styles from Chromium's WebUI
(`ui/webui/resources/cr_elements`, `chrome/browser/resources/settings`, `history`, `downloads`, `extensions`).
No Google or Chrome logos or brand assets are used; Eywa's own icons and logo are.

```
Copyright 2015 The Chromium Authors

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

   * Redistributions of source code must retain the above copyright
notice, this list of conditions and the following disclaimer.
   * Redistributions in binary form must reproduce the above
copyright notice, this list of conditions and the following disclaimer
in the documentation and/or other materials provided with the
distribution.
   * Neither the name of Google LLC nor the names of its
contributors may be used to endorse or promote products derived from
this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## Electron and the Chromium it ships

The Eywa installer includes Electron (MIT) and Chromium (BSD-style and others); their full notices ship with
the app as `LICENSES.chromium.html` and `LICENSE.electron.txt`.

## Eywa Chromium's native part (electron/native)

- **adblock-rust** (Brave Software) – Mozilla Public License 2.0, https://github.com/brave/adblock-rust. Used
  unmodified as a library (as in Eywa itself); its source is available at that address.
- **napi-rs** (napi, napi-derive, napi-build) – MIT License, https://github.com/napi-rs/napi-rs
- **adm-zip** – MIT License, https://github.com/cthackers/adm-zip (unpacking dropped extension packages)
- **electron-updater** – MIT License, https://github.com/electron-userland/electron-builder (Eywa Chromium updating itself)
- **@noble/ciphers** – MIT License, https://github.com/paulmillr/noble-ciphers (XChaCha20-Poly1305 for sync in Eywa Chromium)
- **Chromium media icons** (play_arrow, pause, skip_next, skip_previous, replay_10, forward_10, picture_in_picture_alt, volume_off) – Copyright The Chromium Authors, BSD-style license
- Chromium toolbar icons added this round (extension, tab search, media, translate, tune, cookie, …) come from
  Chromium's `components/vector_icons` and `chrome/app/vector_icons` under the Chromium license above.

## Tor (Eywa Chromium, Windows setup)

The official Tor expert bundle (tor.exe and its GeoIP files), downloaded from dist.torproject.org at build time and checked against the Tor Project's checksums. Tor is (c) The Tor Project, Inc., under the 3-clause BSD license: https://gitlab.torproject.org/tpo/core/tor/-/blob/main/LICENSE

## jsQR (Eywa Chromium, "read QR code in image")

jsQR 1.4.0 by Cosmo Wolfe, Apache License 2.0: https://github.com/cozmo/jsQR/blob/master/LICENSE
