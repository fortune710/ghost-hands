# M0 platform verification

The checks below require real hardware and a second viewer for capture. Do not mark an item passed based only on compilation or a browser-to-browser test. Record OS version, device architecture, browser/app versions, display configuration, date, results, and evidence for each run.

## Overlay and screen capture

1. Run `just dev` on macOS or Windows. In the Ghost Hands control window select **Show overlay**. The status pill at the top right is the capture marker. Select **Hide overlay** to remove it.
2. With the overlay visible, focus an editor or browser underneath. Click, type, scroll and drag across the overlay, including the pill. Confirm the frontmost app retains focus and receives every action.
3. Repeat over normal windows and a full-screen application. On macOS switch Spaces and use a native full-screen app. Repeat after changing display configuration or resolution, and record any loss of position or topmost status.
4. Share the entire display in each of Zoom, Meet in Chrome, and OBS. Have a second viewer or an independent recording confirm the pill is visible. Confirm it also stays visible over the full-screen application. Do not assume a window-only share captures other windows.
5. Test on both macOS and Windows and record each outcome below. A failure is not a pass just because the marker is visible locally.

| Platform / version | App / version | Normal / full-screen | Capture visible | Click / keyboard / scroll / drag | Focus retained | Notes / evidence |
|---|---|---|---|---|---|---|
| Not yet tested | — | — | — | — | — | — |

## Webview DataChannels with Chrome

1. Start the desktop app with `just dev`. Open **WebRTC compatibility probe** in the control window. On the same machine, open `http://localhost:1420/index.spike.html` in Chrome. The default Vite server listens on localhost; if using a second machine, explicitly bind it to a LAN interface and allow access through the local firewall.
2. On one side select **Create offer**. Copy the full local SDP text and paste it into the other side's remote text box. Select **Create answer**. Copy the answer back to the first side and select **Apply answer**.
3. Wait for both `pose` and `ctrl` channels to open. Use **Send on both channels** on each side; verify both messages arrive at the other side. The probe displays the media-sender count; it must be zero. SDP must contain no `m=audio` or `m=video` sections.
4. Close one side and confirm the other reports disconnection. Repeat the whole handshake several times, recording failures and environment details.
5. Repeat in macOS WKWebView and Windows WebView2. This is a local-network compatibility test; M2's separate two-network and TURN tests remain necessary.

| Webview / OS version | Chrome version | Channels open and bidirectional | No media | Repeated runs / failures | Decision / evidence |
|---|---|---|---|---|---|
| WKWebView | — | Not yet tested | Not yet tested | — | Pending |
| WebView2 | — | Not yet tested | Not yet tested | — | Pending |

If either webview fails reliably after investigation, document the cause and evaluate the PRD's approved `webrtc-rs` fallback. Do not declare the fallback necessary or the M0 exit criteria met without test evidence.
