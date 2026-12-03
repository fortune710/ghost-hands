# Ghost Hands: Product Requirements Document (PRD)

| | |
|---|---|
| **Product** | Ghost Hands (Remote Pointer Edition) |
| **Doc version** | PRD v1.1.1 (domain update 2026-11-27; supersedes PRD v1.1, v1.0, and Design Doc v0.1, `/project ideas/ghost-hands-design-doc.md`) |
| **Author** | Laura (Product Manager) |
| **Approver** | Fortune Alebiosu |
| **Engineering owner** | Mark |
| **Status** | Approved by Fortune Alebiosu on 2026-11-27 |
| **Last updated** | 2026-11-27 |

> **One line:** When someone shares their screen, a remote viewer raises a hand to their webcam and a see-through "ghost hand" shows up live on the sharer's desktop, over whatever they point at, along with ink that fades. The viewer installs nothing, and no video leaves their device.

### What changed from Design Doc v0.1 (required by Fortune)

| Area | Design Doc v0.1 | This PRD (binding) |
|---|---|---|
| Sharer desktop app | Electron (Tauri "later") | **Tauri v2 + React + Vite** (macOS + Windows) |
| Backend / signaling | Cloudflare Worker + Durable Object, or Node `ws` | **Python: FastAPI + WebSockets** (signaling, session lifecycle, TURN/STUN vending, health/metrics, optionally serves the pointer web app) |
| Repo | pnpm monorepo (JS only) | **A single monorepo** holding the Tauri app, the pointer web app, shared TS protocol/types, *and* the Python service |
| Calibration | 5 s corner calibration in the default join flow (skippable) | **Skipped by default.** The center ~70% of the camera frame maps automatically to the sharer's display. Optional ~5 s 2-point / 4-corner calibration |
| Pose payload | 21 × (x, y, z) landmarks, 138 B | **21 × normalized (x, y) landmarks + gesture state only**, 96 B (z dropped; see §8.3) |
| Chrome extension fallback | Stretch goal in v1 | Moved to post-MVP |

Everything else useful in v0.1 (demo script, gesture thresholds, One-Euro tuning, latency budget, privacy and security safeguards, edge cases, risks) is kept and made specific below.

### Fortune's approval decisions (2026-11-27)

| Area | Decision (binding) |
|---|---|
| Session admission | Keep **one-click Allow**. **Auto-admit is on by default**: the first pointer with the session code is admitted without a prompt. The sharer can turn auto-admit off in Settings; then every pointer requires one-click Allow / Deny. |
| Source control | Mark creates the monorepo in **Fortune's GitHub** account. |
| Domain | **`ghosthands.fortunealebiosu.dev`**. Pointer join links are `https://ghosthands.fortunealebiosu.dev/join/<code>`. |
| Hosting | **Pointer web app on Vercel** at `ghosthands.fortunealebiosu.dev`. **FastAPI backend on Fortune's VPS**, reusing the **shared ingress** already used by the Trace and Keepsafe projects, with a **new nginx forwarding rule** for Ghost Hands (intended API host `api.ghosthands.fortunealebiosu.dev`, or a path/subdomain under `fortunealebiosu.dev` as Mark configures on the shared ingress). `just serve` remains supported for LAN demos and self-hosting. |

---

## 1. Problem, insight, and goals

### 1.1 Problem
In a screen-shared call (pair programming, design reviews, live demos), the people **watching** have no good way to point. They end up saying "no, the other line… up… the third `if`… scroll down." Zoom's annotate tool is mouse-driven, clunky, and often turned off by org policy. Google Meet's normal share has no annotation at all. Presenter modes (Loom, Keynote, Meet) only add a face bubble. No tool links a **remote viewer's hand** to **a spot on someone else's screen**.

### 1.2 Insight
- In-browser hand tracking is now good enough. `@mediapipe/tasks-vision` Hand Landmarker runs at 30–60 fps on a typical laptop.
- A hand pose is **tiny**: 21 normalized (x, y) points quantized to 16 bits is 84 bytes. At 30 Hz that is under 3 KB/s, so **video never has to leave the pointer's device**.
- A transparent, always-on-top, click-through desktop window can draw over **any** app. Every call app (Zoom, Meet, Teams, Discord, OBS) simply captures the screen with the overlay on it, so **no Zoom or Meet integration is needed**, and everyone on the call sees the ghost hand.

### 1.3 Roles

| Role | Runs | Installs | Does |
|---|---|---|---|
| **Sharer** (shares their screen) | Ghost Hands desktop app (Tauri v2) | Yes, one time (~10–15 MB) | Starts a session, admits pointers (auto-admit on by default; otherwise one-click Allow), and renders the ghost hand + ink on a click-through overlay over the shared display |
| **Pointer** (remote viewer) | Browser tab at `https://ghosthands.fortunealebiosu.dev/join/<code>` | **Nothing** | Tracks their hand locally, detects gestures, and streams landmarks + gesture state over a WebRTC DataChannel |
| **Audience** (everyone else on the call) | Their normal call app | Nothing | Sees the ghost hand through the existing screen share |

### 1.4 Goals (MVP)
- **G1 (Latency):** From the pointer's hand moving to the ghost hand moving on the sharer's local screen: **p50 < 120 ms, p95 < 200 ms** within the same continent.
- **G2 (Gestures):** Three gestures that work reliably: **point**, **pinch-draw** (highlight or arrow), and **open-palm clear**.
- **G3 (Zero-friction pairing):** From the sharer clicking *Start Session* to a ghost hand appearing on screen takes **< 15 s**. The pointer installs nothing and calibrates nothing.
- **G4 (Privacy):** **No video or images leave the pointer's device.** Only landmarks and gesture state do.
- **G5 (Non-intrusive):** The overlay **never** takes clicks, keystrokes, or focus from the sharer.

### 1.5 Non-goals (MVP)
- Remote control of the sharer's machine (no mouse or keyboard injection). Ghost Hands only points.
- Native Zoom, Meet, or Teams SDK integrations or add-ons.
- Mobile pointers (phone or tablet browsers) and mobile sharers.
- Recording or replay, accounts, teams, billing.
- Linux sharer support (post-MVP, X11 only).

### 1.6 Success metrics (MVP)
| Metric | Target |
|---|---|
| Pairing success: a pointer who opens the link and is approved goes live | ≥ 95% |
| Median time from Start Session to first pose frame rendered | ≤ 15 s |
| p50 / p95 local glass-to-glass latency | < 120 ms / < 200 ms |
| Sessions that need TURN and still connect | ≥ 98% |
| Crash-free 20-minute sessions (desktop app) | ≥ 99% |
| Pointers who open the optional calibration | Track only (tells us whether auto-mapping is good enough) |

---

## 2. Reference demo (the 60-second story the MVP must deliver)

**Setup:** Laptop A (Sharer) runs the Ghost Hands desktop app and shares its whole screen in a Google Meet call. Laptop B (Pointer) is in the same Meet call.

| t | Action | What the audience sees |
|---|---|---|
| 0:00 | Sharer: "I'm sharing VS Code. My teammate is remote and wants to show me a bug." | Normal Meet share of VS Code |
| 0:07 | Sharer: tray icon → **Start Session**. The app shows code `KX4-92P` and a **Copy link** button (`https://ghosthands.fortunealebiosu.dev/join/KX4-92P`) and pastes the link into Meet chat | Small pill in the corner: "Waiting for pointer… KX4-92P" |
| 0:12 | Pointer clicks the link, types a name, and grants camera access. **No install, no calibration** | — |
| 0:14 | Sharer clicks **Allow** on the "Ada wants to point" prompt | Pill turns green: "Ada is pointing" |
| 0:18 | Pointer raises a hand with the index finger out | A see-through blue **ghost hand** fades in over VS Code and follows the real hand |
| 0:25 | Pointer points at line 42: "This null check is backwards." | The fingertip glows on line 42 |
| 0:32 | Pointer pinches and drags under the line | A highlighter stroke appears under line 42 and fades after 3 s |
| 0:38 | Pointer pinches, flicks toward `utils.ts` in the sidebar, and releases | A clean **arrow** from line 42 to the file tree |
| 0:45 | Sharer keeps typing and clicking the whole time | Shows the overlay is fully click-through |
| 0:50 | Pointer shows an **open palm** | Ink clears with a soft wipe |
| 0:55 | "No plugin, no video sent, works over any app." | The ghost hand waves goodbye |

**Backup plan for live demos:** both laptops on the same LAN, backend running locally (`just dev`), WebRTC connects host-to-host without TURN.

---

## 3. User flows

### 3.1 Sharer flow (desktop app)
1. **Install** the Ghost Hands desktop app (signed `.dmg` for macOS, signed `.msi`/NSIS installer for Windows). It launches into the **system tray / menu bar** and has no Dock or taskbar presence while idle.
2. **Start Session** (tray menu or the small control window):
   - The app calls `POST /api/v1/sessions` and gets back a **6-character code** (shown as `KX4-92P`), a **join URL** (`https://ghosthands.fortunealebiosu.dev/join/KX4-92P`), a host token, and ICE servers.
   - The app opens the signaling WebSocket and shows the **status pill** in the overlay ("Waiting for pointer… KX4-92P"). The control window has **Copy link** and **Copy code** buttons.
3. **Display selection:** the overlay covers one display. By default this is the **primary display** (or the display the cursor is on when the session starts). The sharer can change it under tray → *Display ▸*. The rule: overlay the display you are sharing.
4. **Pointer joins:** by default, **auto-admit is on**, so the first pointer with a valid code is admitted without a prompt and can start pointing immediately. If auto-admit is off, or a further pointer tries to join, a small, focusable **approval prompt** appears in the control window, always on top: "**Ada** wants to point. [Allow] [Deny]". It also appears as a tray badge. No pose frames are rendered until the pointer is admitted (via auto-admit or Allow).
5. **During a session:** the tray has **Pause pointers** (hides the overlay immediately), **Clear all ink**, **Remove pointer ▸ Ada**, **Calibrate overlay display**, and **End Session**. A global hotkey, **`Ctrl/Cmd+Shift+H`**, toggles pause. **`Ctrl/Cmd+Shift+D`** toggles the debug HUD.
6. **End Session:** the app closes DataChannels and the WebSocket, the backend marks the session ended, the overlay is cleared and hidden, and the code stops working.

### 3.2 Pointer flow (zero install, browser)
1. **Open the link** `https://ghosthands.fortunealebiosu.dev/join/KX4-92P`, **or** go to `https://ghosthands.fortunealebiosu.dev/join` and type the code (input is case-insensitive, the hyphen is optional, and confusable characters are rejected as the user types).
   - If the code is invalid, expired, or full, the page shows a clear error and a re-enter field.
2. **Enter a display name** (max 24 chars, saved in `localStorage`). A color is assigned automatically and can be changed.
3. **Grant webcam access** (browser permission prompt). A **local preview** shows the camera with the landmark skeleton drawn on top. A persistent banner says: *"Your video stays on this device. Only hand positions are sent."*
4. **Calibration is skipped.** The center ~70% of the camera frame maps straight to the sharer's display (§6.4). A small secondary link, *"Pointing feels off? Calibrate (5 s)"*, is always visible.
5. **Waiting for approval:** if auto-admit is off, or this is not the first pointer, the page shows "Waiting for the sharer to let you in…". Hand tracking and the preview already run locally, so the pointer can get comfortable. If auto-admit is on and this is the first pointer, this step is skipped and the session goes live immediately.
6. **Live:** a "Live" badge appears, and the pointer starts pointing right away. A **mini-map** (a thumbnail rectangle matching the sharer's display aspect ratio) shows where the fingertip lands, so the pointer can correct by eye even if their view of the call is small or delayed.
7. **Pointer hotkeys:** `Space` (hold) = hide my hand ("mute hand"), `C` = clear my ink, `K` = open calibration, `Esc` = leave session.
8. **Leave:** `Esc` or the Leave button sends `bye`, closes the connection, and stops the camera (the camera light goes off).

**Supported pointer browsers (MVP):** Chrome/Edge ≥ 120 and Safari ≥ 17 on desktop. Firefox is best-effort (MediaPipe GPU delegate support varies; it falls back to CPU).

### 3.3 Session states (as shown to users)

| State | Sharer pill | Pointer page |
|---|---|---|
| `waiting` | "Waiting for pointer… KX4-92P" | — |
| `pending_approval` | Approval prompt shown | "Waiting for the sharer to let you in…" |
| `live` | "Ada is pointing" (green) | "Live" badge |
| `paused` | "Paused" (grey) | "The sharer paused pointers" (tracking keeps running, nothing is shown on the sharer side) |
| `reconnecting` | "Reconnecting…" | "Reconnecting…" (up to 30 s) |
| `ended` | Pill disappears | "Session ended" + a link to `/join` |

---

## 4. Gestures and interaction model

All gesture detection runs **on the pointer side**, after smoothing. The sharer only renders the gesture state it receives, so both sides always agree.

### 4.1 Gesture vocabulary (MVP)

| Gesture | Detection (per frame, after smoothing) | Effect on overlay | Hysteresis |
|---|---|---|---|
| **No hand** | No hand detected for > 300 ms | Ghost hand fades out over 400 ms. An open stroke gets `stroke_end` | — |
| **Point** | Index extended; middle, ring, and pinky curled | Ghost hand + bright fingertip "laser" dot with a 6-sample trail | enter 4 frames / exit 4 frames |
| **Pinch-draw** | `pinch_ratio < 0.25` to enter, `> 0.35` to exit | Ink follows the pinch midpoint (highlighter by default). On release, the stroke may snap to an **arrow** (§4.2) | Schmitt trigger |
| **Open palm (clear)** | All 5 fingers extended, palm facing camera, held ≥ 500 ms | Clears **this pointer's** ink with a 250 ms radial wipe | hold timer |

Post-MVP gestures: **open palm held 1.5 s** → "focus" spotlight circle for 3 s; **fist** → hide my hand (6 frames).

Signals (normalized camera space, landmark indices per MediaPipe):
```
palm_size   = dist(L0 wrist, L9 middle_mcp)
extended(f) = dist(tip_f, L0) > dist(pip_f, L0) * 1.15
pinch_ratio = dist(L4 thumb_tip, L8 index_tip) / palm_size
palm_facing = handedness-aware sign of cross(L5 - L0, L17 - L0)   // computed locally from MediaPipe's z / handedness; not transmitted
```

FSM:
```
NONE ──hand──▶ POINT ◀──▶ PINCH (stroke_start on enter / stroke_end on exit)
                POINT ──palm held 500ms──▶ CLEAR event ──▶ POINT | NONE
any ──no hand 300ms──▶ NONE
```

### 4.2 Ink rules
- **Arrow snapping:** when a stroke ends, if `path_length < 1.3 × straight_line_distance` **and** `duration < 600 ms` **and** `straight_line_distance ≥ 40 px`, it is redrawn as a clean arrow from start to end. Otherwise it stays freehand. (This settles the 400 ms vs. 600 ms inconsistency in v0.1. The 600 ms value wins.)
- **Minimum stroke:** strokes shorter than 12 px are discarded (stops stray ink from accidental pinches).
- **Lifetime:** fully visible for **3.0 s**, then fades linearly to 0 over **1.5 s**.
- **Limits:** 2,000 points per stroke, 50 live strokes per pointer. The oldest strokes are dropped first.
- **Clear scope:** open palm or `C` clears the pointer's own ink. The sharer's *Clear all ink* clears everyone's.

### 4.3 Calibration (minimal, optional)
- **Default (no calibration):** active zone `Z = {x0: 0.15, y0: 0.15, x1: 0.85, y1: 0.85}` in normalized, un-mirrored camera space. That is the center ~70%, mapped to the full sharer display. Pointing works right away.
- **Optional quick calibration (~5 s)**, opened from the pointer page link or the `K` key:
  - **2-point (default option):** "Point at the top-left glow… now the bottom-right glow." Each target needs a stable fingertip for 1.0 s (movement < 0.01 normalized). This gives an axis-aligned zone `Z`.
  - **4-corner (advanced toggle):** point at all four corners. This gives a **perspective homography** that handles off-center or tilted webcams.
  - Targets are drawn **both** on the pointer page (mini-map) **and** as glowing dots on the sharer's overlay (sent as `calib_target` ctrl messages), so the pointer can aim at what they see in the call.
  - The result is saved in `localStorage` per pointer device and can be reset with "Reset to auto".
  - Sanity check: if the calibrated zone is smaller than 20% or larger than 100% of the frame on either axis, reject it, keep the previous mapping, and show "Let's try that again."

---

## 5. Functional requirements and acceptance criteria

Priority: **P0** = MVP must-have, **P1** = MVP should-have (can slip one milestone), **P2** = post-MVP.

### 5.1 Sharer desktop app (Tauri v2 + React + Vite)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| D-1 | Runs as a tray / menu-bar app on **macOS 13+ (Apple Silicon + Intel)** and **Windows 10 22H2+ / 11** | P0 | Launches to the tray. No Dock or taskbar icon while idle. Quit from the tray menu works |
| D-2 | **Start Session** creates a session through the backend and shows the 6-char code + join URL with Copy buttons | P0 | Code and URL appear in < 2 s on a normal network. Copy puts the exact URL on the clipboard |
| D-3 | **Overlay window**: transparent, frameless, no shadow, non-focusable, not in the taskbar, covers one display, **always on top**, visible on all workspaces / over full-screen apps, **OS-level cursor passthrough** (click-through) | P0 | With the overlay active, the sharer can click, type, scroll, and drag in VS Code, a browser, and Finder/Explorer under the ghost hand with no missed events. The overlay never takes focus (`document.hasFocus()` stays false in the overlay; the frontmost app doesn't change) |
| D-4 | The overlay **shows up in screen capture**: it is captured by Zoom, Google Meet (Chrome), Microsoft Teams, and OBS full-screen shares | P0 | Verified on the test matrix (§10.3). Content protection is **never** enabled on the overlay |
| D-5 | Display picker for multi-monitor setups. The overlay moves to the chosen display and handles mixed DPI | P0 | Switching display moves the overlay in < 500 ms. Fingertip lands within ±10 px of the expected point on 1x and 2x displays |
| D-6 | **One-click approval** (Allow / Deny) in a focusable control window, plus a tray badge. **Auto-admit is on by default** for the first pointer with the session code; the sharer can turn it off in Settings. When auto-admit is off, or for any additional pointer, the sharer must click Allow or Deny | P0 | With auto-admit on, the first valid pointer is admitted with no prompt and pose frames may render immediately after join. When a prompt is shown, no pose frames are rendered before Allow. Deny sends `deny`, and the pointer sees "The sharer declined" |
| D-7 | Tray menu: Pause pointers, Clear all ink, Remove pointer, Display ▸, End Session, Quit | P0 | Each action takes effect in < 100 ms. Pause hides the overlay right away and tells pointers (`paused`) |
| D-8 | Global hotkeys `Ctrl/Cmd+Shift+H` (pause toggle) and `Ctrl/Cmd+Shift+D` (debug HUD) | P0 | Work while another app is focused. They can be rebound in Settings (P1) |
| D-9 | Renders the ghost hand + ink + status pill per §7 at display refresh rate | P0 | Steady ≥ 55 fps rendering on a 60 Hz display with one pointer. 0% GPU/CPU rendering when no pointer is live (render loop stopped) |
| D-10 | Debug HUD: RTT, frames/s received, % dropped, pointer inference ms, jitter-buffer depth, ICE candidate type (host/srflx/relay) | P0 | Values update at least every 2 s |
| D-11 | Reconnect: on DataChannel/ICE failure, keep ink until it fades, fade the hand, and renegotiate through signaling for up to 30 s | P1 | Pulling the network for 10 s and restoring it brings the session back without user action |
| D-12 | Signed + notarized macOS build. Code-signed Windows build. Auto-update through the Tauri updater (GitHub Releases) | P0 (signing) / P1 (auto-update) | Gatekeeper and SmartScreen open the app without "unidentified developer" warnings |
| D-13 | Settings: hand size (default 140 px tall), ghost opacity (default 35%), launch at login, **auto-admit (on by default)** | P0 (auto-admit) / P1 (the rest) | Auto-admit default is on for new sessions. Changes apply to the current session |

### 5.2 Pointer web app (React + Vite, zero install)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| P-1 | Routes: `/join` (code entry) and `/join/:code` (direct join). Code input is case-insensitive, the hyphen is optional, and only alphabet characters are accepted | P0 | `/join/kx492p`, `/join/KX4-92P`, and typing `kx4 92p` into `/join` all resolve to the same session. Invalid, expired, and full codes each show their own error message |
| P-2 | Name + auto color, saved in `localStorage` | P0 | Returning pointers have the name prefilled |
| P-3 | Webcam via `getUserMedia` (ask for 1280×720 @ 30 fps, accept 640×480). Mirrored preview with skeleton drawn on it | P0 | Skeleton tracks the hand at ≥ 25 fps on the reference hardware (§9) |
| P-4 | Runs `@mediapipe/tasks-vision` **Hand Landmarker** locally (§6.1). Model and WASM are served from our own origin (no third-party CDN at runtime) | P0 | No network requests to third-party hosts while a session is live (checked in DevTools) |
| P-5 | **No video leaves the device**: the RTCPeerConnection has **zero media tracks**, only the `pose` and `ctrl` DataChannels | P0 | Automated test checks that `pc.getSenders().length === 0` and that SDP has no `m=audio`/`m=video` sections |
| P-6 | One-Euro smoothing, gesture FSM, and coordinate mapping (§6.2–6.4) run locally | P0 | Gesture regression tests pass on recorded traces (§10.2) |
| P-7 | Default auto-mapping (center 70%) with **no calibration step** in the join flow | P0 | A first-time pointer reaches "Live" without seeing a calibration screen |
| P-8 | Optional 2-point / 4-corner calibration (~5 s) | P0 (2-point) / P1 (4-corner) | Calibration finishes in ≤ 8 s for a cooperative user. The result is saved and can be reset |
| P-9 | Mini-map showing where the fingertip lands on the sharer's display | P0 | Mini-map aspect ratio matches the sharer display from `welcome.display` |
| P-10 | Hotkeys: Space (hold to hide), C (clear mine), K (calibrate), Esc (leave) | P0 | Holding Space sends `hand_present=0` frames within 1 frame |
| P-11 | Privacy banner always visible while the camera is on. Leaving or closing the tab stops all camera tracks | P0 | Camera indicator turns off within 1 s of leaving |
| P-12 | "Tracking weak" warning when hand presence confidence < 0.6 for 2 s (low light, backlit) | P1 | Warning appears and clears automatically |
| P-13 | Tuning panel (dev flag `?debug=1`): One-Euro `min_cutoff`/`beta` sliders, live jitter readout | P1 | Jitter readout = std-dev of tip position over 1 s, in sharer pixels |

### 5.3 Python backend (FastAPI + WebSockets)

| ID | Requirement | Pri | Acceptance criteria |
|---|---|---|---|
| B-1 | `POST /api/v1/sessions` creates a session: code, join URL, host token, ICE servers, expiry | P0 | p95 < 100 ms server-side. Codes are unique among active sessions |
| B-2 | `GET /api/v1/sessions/{code}`: public status lookup for the pointer page (`waiting`/`live`/`ended`/`not_found`) | P0 | Reveals no host info except the optional host display name |
| B-3 | WebSocket signaling at `/ws/v1/sessions/{code}` for host and pointers (§8.1). It relays SDP/ICE and approval messages and never sees pose data | P0 | Contract tests for every message type pass. Unknown or invalid messages get an `error` reply, not a crash |
| B-4 | Session lifecycle: unused sessions expire after **10 min**; any session ends after **2 h**; if the host disconnects there is a **30 s** grace period before ending; pointers are capped per session (MVP: 1) | P0 | Lifecycle unit tests with a fake clock |
| B-5 | **TURN/STUN vending**: short-lived TURN credentials (TTL 1 h) returned on session create and on approval. Also `GET /api/v1/ice-servers` (needs a host token or an approved pointer token) | P0 | Credentials expire as configured. TURN over UDP, TCP, and TLS/443 is listed |
| B-6 | Rate limiting: **5 join attempts / min / IP** per session, **10 session creates / min / IP**; a code locks after 20 failed lookups | P0 | Exceeding a limit returns `RATE_LIMITED` (WS) / HTTP 429 |
| B-7 | `GET /healthz` (liveness), `GET /readyz` (readiness), `GET /metrics` (Prometheus: active sessions, WS connections, joins, approvals, denials, errors by code, session duration histogram) | P0 | Prometheus scrape works. Metrics contain no PII |
| B-8 | Logging: structured JSON logs **without** names, IPs, SDP, or ICE candidates. Only session IDs (not codes), event types, and error codes | P0 | Log review checklist passes |
| B-9 | Optionally serves the built pointer web app (`apps/pointer/dist`) at `/` and `/join/*` with SPA fallback, so the whole thing can run from one origin | P1 | `just serve` runs the API + pointer app from one process on one port |
| B-10 | State store behind an interface: in-memory for MVP (single instance), Redis-backed later for horizontal scale | P0 (interface + in-memory) / P2 (Redis) | Swapping the store needs no changes to handler code |

---

## 6. Pointer-side pipeline (detailed spec)

### 6.1 Hand tracking
- Library: `@mediapipe/tasks-vision` `HandLandmarker`, model `hand_landmarker.task` (float16), `runningMode: "VIDEO"`, `numHands: 1`, `delegate: "GPU"`, falling back to `"CPU"` if GPU init fails.
- Confidence: `minHandDetectionConfidence 0.6`, `minHandPresenceConfidence 0.6`, `minTrackingConfidence 0.5`.
- Loop: `requestVideoFrameCallback` (fall back to `requestAnimationFrame`), `detectForVideo(video, performance.now())`. **Skip a frame** if the previous inference hasn't finished.
- Mirroring: **only the preview is mirrored**. Landmarks are un-mirrored before mapping, so "point right" means right on the sharer's screen.
- Handedness is kept (it is sent as a flag so the sharer can draw a left or right ghost hand).
- Two hands in frame: track the hand with the highest confidence that is closest to the previous position.

### 6.2 Smoothing (One-Euro filter)
- Applied per landmark, per axis (21 × 2 = 42 filters for transmitted x/y, plus local-only z for palm-facing), **before** gesture detection.
- Defaults: `min_cutoff = 1.0 Hz, beta = 0.007, d_cutoff = 1.0 Hz`. Index fingertip (L8) used for pointing: `min_cutoff = 1.7, beta = 0.02`.
- **Dead zone:** 0.002 normalized units on the tip while gesture = point (stops micro-drift on lines of code).
- Tuning target: resting jitter **< 2 px** on a 1920-px-wide display, lag on fast moves **< 1 frame**.

### 6.3 Gesture FSM
As in §4.1. Gesture enter/exit needs N consecutive frames. Pinch uses Schmitt thresholds 0.25 / 0.35. Discrete events (`stroke_start`, `stroke_end`, `clear`) go on the reliable `ctrl` channel. Continuous pose goes on the unreliable `pose` channel.

### 6.4 Coordinate mapping (camera → sharer display)
- Active zone `Z` (default `0.15, 0.15, 0.85, 0.85`, or calibrated, §4.3).
- **Tip position:** `p = clamp((tip − Z.min) / (Z.max − Z.min), 0, 1)` → normalized display space `[0,1]²`. With 4-corner calibration, `p = clamp(H · tip)` using the homography `H`.
- **Aspect correction:** if the sharer's display aspect (from `welcome.display`) differs from the camera's, the zone is letterboxed to match, so circles drawn by hand stay round.
- Mapping happens **on the pointer side**. The sharer receives the tip already in display space plus the raw normalized landmarks to draw the hand shape (§8.3).

---

## 7. Sharer-side rendering (detailed spec)

### 7.1 Tauri overlay window
Created from Rust at session start (one overlay window per session on the chosen monitor):

| Property | Setting |
|---|---|
| Window config | `transparent: true`, `decorations: false`, `shadow: false`, `focus: false` / non-focusable, `skipTaskbar: true`, `resizable: false`, `alwaysOnTop: true`, `visibleOnAllWorkspaces: true` |
| Click-through | `window.set_ignore_cursor_events(true)` (Tauri v2). Windows: results in `WS_EX_TRANSPARENT \| WS_EX_LAYERED`. macOS: `ignoresMouseEvents = YES` |
| macOS window level | A small Rust platform shim (`objc2`) raises the NSWindow level to the **screen-saver level** and sets `collectionBehavior = canJoinAllSpaces \| fullScreenAuxiliary \| stationary \| ignoresCycle`, so it stays above full-screen apps (e.g., full-screen Keynote). `tauri.conf.json` → `macOSPrivateApi: true` (needed for transparent windows). The app sets `ActivationPolicy::Accessory` (no Dock icon) |
| Windows topmost | `HWND_TOPMOST` + `WS_EX_TOOLWINDOW` + `WS_EX_NOACTIVATE`; re-asserted when the display changes |
| Capture | **Never** call `set_content_protected(true)` or set `WDA_EXCLUDEFROMCAPTURE`; the overlay must be capturable |
| Bounds | Monitor bounds in logical (DIP) pixels from Tauri's `available_monitors()`. Canvas backing store = bounds × `scaleFactor` |
| Content | Bundled assets only (no remote content). Strict CSP (§9.2) |

**Windows in the app:** (1) **Overlay** (click-through, rendering + WebRTC). (2) **Control** (small, normal, focusable: session code, Copy link, approval prompt, settings). (3) **Tray** menu (native). The overlay can't host buttons because it is click-through, so all interactive UI lives in the control window or the tray.

**WebRTC placement:** the RTCPeerConnection runs **in the overlay webview** (WebView2 on Windows, WKWebView on macOS), so pose frames never cross the IPC boundary. Tray and control actions reach it through Tauri events. *Risk:* WebRTC DataChannel support in macOS WKWebView must be confirmed in Milestone M0. The fallback is `webrtc-rs` in the Rust core, which forwards decoded frames to the overlay over a Tauri `Channel` (see R3, Q3).

### 7.2 Jitter buffer and interpolation
- 2-frame ring buffer per pointer, keyed by `seq` and `t_capture_ms`. Older/out-of-order `seq` (with wrap handling) is dropped.
- Render at display refresh (60–120 Hz) by **interpolating** between the last two frames on a clock aligned to `t_capture`. The pointer clock offset is estimated from `ping/pong`.
- If a frame is late by > 50 ms, **extrapolate** the tip for up to 50 ms using velocity, then hold.
- Adaptive delay of 0–33 ms based on measured jitter.

### 7.3 Visuals
- **Ghost hand:** drawn from the 21 landmarks, anchored so landmark 8 (index tip) sits exactly at the mapped tip position. The hand is scaled to a constant **~140 px tall** (setting) using `palm_size`, whatever the pointer's distance from the camera. Bones are rounded capsules (width ∝ palm size), **35% opacity fill** in the pointer's color, 1.5 px lighter outline, and a soft outer glow. Mirrored for left vs. right hand.
- **Fingertip laser:** 10 px bright dot + 6-sample trail while in POINT.
- **Name label:** 12 px under the wrist. Drawn as canvas text, never HTML.
- **Ink:** polylines of `{x, y, t}`, Catmull-Rom smoothing, `lineCap: round`. Highlighter: 14 px, 40% alpha, `multiply` compositing on light backgrounds, `screen` on dark (uses the OS dark-mode setting as the heuristic). Arrow: 4 px line + 14 px head.
- **Fade:** alpha 1.0 for 3 s → linear to 0 over 1.5 s. **Clear:** 250 ms radial wipe.
- **Status pill:** top-right, 28 px tall, click-through: code / pointer name(s) / paused / reconnecting.
- **Calibration targets:** glowing dots at the target corners while the pointer calibrates.
- **Renderer:** Canvas2D for MVP (PixiJS/WebGL post-MVP if there are more than 4 pointers). The render loop **stops completely** when no pointer is live and the ink is gone.

---

## 8. WebRTC, DataChannel, and signaling contract

**Source of truth:** JSON Schema files in `packages/protocol/schema/`. These generate TypeScript types (`json-schema-to-typescript`) for both frontends and Pydantic v2 models (`datamodel-code-generator`) for the backend. The binary pose codec is hand-written in TS (`packages/protocol/src/pose.ts`) with golden-vector tests. Every message has `"t"` (type) and the protocol version is `proto: 1`.

### 8.1 REST API (FastAPI, `https://api.ghosthands.fortunealebiosu.dev` on Fortune's VPS behind the shared ingress, or a path/subdomain under `fortunealebiosu.dev` as Mark configures; same-origin `/api` only in `just serve` LAN / self-host mode)

```http
POST /api/v1/sessions
  body: { "host_name"?: string(≤24), "client": { "app_version": "0.1.0", "os": "macos" } }
  201:  { "session_id": "ses_01J…",            // opaque, used in logs
          "code": "KX492P", "display_code": "KX4-92P",
          "join_url": "https://ghosthands.fortunealebiosu.dev/join/KX4-92P",
          "host_token": "<opaque, 256-bit>",    // required on the host WS
          "expires_at": "2026-11-27T08:10:00Z", // unused-session expiry
          "max_pointers": 1,
          "ice_servers": [ { "urls": ["stun:stun.cloudflare.com:3478"] },
                           { "urls": ["turn:…:3478?transport=udp","turn:…:3478?transport=tcp","turns:…:443"],
                             "username": "…", "credential": "…" } ],
          "ice_ttl_s": 3600 }

GET  /api/v1/sessions/{code}          → 200 { "status": "waiting"|"live"|"ended", "host_name"?: "Fortune" } | 404 { "error": "ROOM_NOT_FOUND" }
GET  /api/v1/ice-servers              → 200 { "ice_servers": [...], "ice_ttl_s": 3600 }   (Authorization: Bearer <host_token|pointer_token>)
DELETE /api/v1/sessions/{code}        → 204   (Authorization: Bearer <host_token>; same as WS "end")
GET  /healthz · /readyz · /metrics
```

**Join codes:** 6 chars from a 31-character alphabet with no confusable characters, `23456789ABCDEFGHJKMNPQRSTUVWXYZ` (no `0 O 1 I L`), which gives ~887M combinations. Shown as `XXX-XXX`. Codes are single-session, unique among active sessions, never reused within 24 h, and expire after **10 min** if unused or **2 h** at most.

### 8.2 Signaling WebSocket

`wss://api.ghosthands.fortunealebiosu.dev/ws/v1/sessions/{code}`. The first message must be `auth` (host) or `join` (pointer) within 5 s, or the server closes the socket with code `4401`. Keepalive: the server sends `ping` every 20 s; the client replies `pong`. No pong for 45 s = disconnect. The server stamps `from` on every relayed message and only relays `sdp`/`ice` between the host and an **approved** pointer.

```jsonc
// ── Host → Server
{ "t": "auth", "host_token": "…", "proto": 1 }
{ "t": "approve", "peer": "p_7f3a" }
{ "t": "deny",    "peer": "p_7f3a" }
{ "t": "kick",    "peer": "p_7f3a" }
{ "t": "sdp", "to": "p_7f3a", "sdp": { "type": "answer", "sdp": "…" } }
{ "t": "ice", "to": "p_7f3a", "candidate": { … } | null }   // null = end-of-candidates
{ "t": "end" }

// ── Pointer → Server
{ "t": "join", "name": "Ada", "color": "#4FC3F7", "proto": 1 }
{ "t": "sdp", "to": "host", "sdp": { "type": "offer", "sdp": "…" } }
{ "t": "ice", "to": "host", "candidate": { … } | null }
{ "t": "leave" }

// ── Server → Host
{ "t": "ready", "session_id": "ses_…", "expires_at": "…" }
{ "t": "join_request", "peer": "p_7f3a", "name": "Ada", "color": "#4FC3F7" }
{ "t": "peer_left", "peer": "p_7f3a", "reason": "leave"|"timeout"|"kicked" }

// ── Server → Pointer
{ "t": "pending" }                                       // waiting for approval
{ "t": "approved", "peer": "p_7f3a", "pointer_token": "…", "ice_servers": [ … ], "ice_ttl_s": 3600 }
{ "t": "denied" }
{ "t": "kicked" }
{ "t": "host_reconnecting" }                             // host WS dropped; 30 s grace period

// ── Server → Either
{ "t": "sdp" | "ice", "from": "host"|"p_7f3a", … }
{ "t": "session_ended", "reason": "host_ended"|"expired"|"host_timeout" }
{ "t": "error", "code": "ROOM_NOT_FOUND"|"ROOM_EXPIRED"|"ROOM_FULL"|"RATE_LIMITED"|"PROTO_MISMATCH"|"BAD_MESSAGE"|"UNAUTHORIZED", "msg": "…" }
{ "t": "ping" } / { "t": "pong" }
```

**Negotiation:** after `approved`, the **pointer is the offerer**. It creates both DataChannels, then `createOffer` → `sdp` → host `answer`, with trickle ICE both ways. ICE restart is triggered by whichever side sees `iceConnectionState = failed`, using the same signaling path (D-11).

**Limits enforced by the server:** WS message ≤ 64 KB, ≤ 50 msgs/s per socket, name ≤ 24 chars (Unicode-sanitized, control characters removed), color must match `^#[0-9A-Fa-f]{6}$`.

### 8.3 DataChannels (pointer ↔ sharer, peer-to-peer, DTLS-encrypted)

| Label | Options | Direction | Content |
|---|---|---|---|
| `pose` | `ordered: false, maxRetransmits: 0` | pointer → sharer | Binary pose frames, 30 Hz |
| `ctrl` | reliable, ordered | both | JSON control messages |

**Pose frame v1, binary, little-endian, 96 bytes:**

| Offset | Type | Field |
|---|---|---|
| 0 | u8 | `version` (= 1) |
| 1 | u8 | `flags`: bit0 `hand_present`, bit1 `left_hand`, bits2–4 `gesture` (0 none, 1 point, 2 pinch, 3 palm, 4 fist [reserved]), bits5–7 reserved (0) |
| 2 | u16 | `seq` (wraps at 65535) |
| 4 | u32 | `t_capture_ms` (pointer clock, ms since the pointer joined) |
| 8 | u16 × 2 | `tip_x`, `tip_y`: mapped fingertip / pinch midpoint in **display space** [0,1], quantized 0..65535 |
| 12 | 21 × (u16 x, u16 y) = 84 B | the 21 smoothed landmarks in **normalized, un-mirrored camera space** [0,1], quantized 0..65535 |
| 96 | — | end |

Bandwidth ≈ 2.9 KB/s per pointer at 30 Hz. When `hand_present = 0` the landmark block is zeroed and the sender drops to 5 Hz heartbeats. A **debug JSON encoding** (`{v,seq,t,g,tip:[x,y],lm:[[x,y],…]}`) can be enabled with `?debug=1` and is negotiated in `hello.caps`.

*Why z was dropped:* Fortune's requirement is to send only 21 normalized (x, y) landmarks + gesture state. z is only needed to detect palm-facing (done locally) and is not needed to draw the ghost hand.

**Control messages (JSON over `ctrl`):**
```jsonc
// pointer → sharer
{ "t": "hello", "name": "Ada", "color": "#4FC3F7", "proto": 1, "caps": ["pinch","palm","calib4"], "enc": "bin1" }
{ "t": "stroke_start", "id": "s17", "x": 0.412, "y": 0.311, "tool": "highlight" }
{ "t": "stroke_end",   "id": "s17", "kind": "arrow" | "free" | "discard" }
{ "t": "clear", "scope": "mine" }
{ "t": "calib_target", "corner": "tl"|"tr"|"br"|"bl"|null }    // show/hide the target on the overlay
{ "t": "stats", "fps": 29.7, "infer_ms": 11.2, "delegate": "GPU" }   // every 2 s
{ "t": "pong", "ts": 123456 }
{ "t": "bye" }

// sharer → pointer
{ "t": "welcome", "pointerId": "p_7f3a", "color": "#4FC3F7",
  "display": { "w": 1728, "h": 1117, "scale": 2 } }                    // logical px of the overlay display
{ "t": "display_changed", "display": { "w": 1920, "h": 1080, "scale": 1 } }
{ "t": "paused", "value": true }
{ "t": "cleared", "scope": "all" }
{ "t": "kicked" }
{ "t": "ping", "ts": 123456 }
```

**Validation on the sharer side (mandatory):** drop frames with an unknown `version`, wrong length, or more than 60 fps per pointer. Clamp all coordinates to [0,1]. Cap strokes at 2,000 points and 50 live strokes. Ignore unknown `ctrl` types. The DataChannel can **only** cause drawing.

---

## 9. Non-functional requirements

### 9.1 Performance

| ID | Requirement | Target |
|---|---|---|
| N-1 | Local glass-to-glass latency (pointer's hand → sharer's overlay), same continent | p50 < 120 ms, p95 < 200 ms |
| N-2 | Pointer inference rate on reference hardware (Apple M1 / Intel i5-1135G7 class, Chrome) | ≥ 25 fps sustained, inference ≤ 15 ms (GPU) |
| N-3 | Pose send rate | 30 Hz (5 Hz heartbeat when no hand) |
| N-4 | Overlay render rate | Display refresh (≥ 55 fps on 60 Hz) while live; **0 fps when idle** |
| N-5 | Sharer resource use (1 pointer live) | CPU < 10% of one core, RAM < 200 MB, no measurable impact on the call app's encoder |
| N-6 | Sharer idle (tray, no session) | CPU < 0.5%, RAM < 80 MB |
| N-7 | Installer size | < 15 MB (Tauri) |
| N-8 | Bandwidth per pointer | < 5 KB/s |
| N-9 | Pairing time (Start Session → first rendered frame; auto-admit is on by default, so no approval click in the typical path. Includes the Allow click when auto-admit is off) | < 15 s median |
| N-10 | Backend capacity (single 1 vCPU / 512 MB instance) | ≥ 1,000 concurrent sessions, signaling relay p95 < 50 ms |
| N-11 | Backend availability (MVP) | 99.5% monthly. The client shows a clear "Can't reach Ghost Hands servers" error |

Latency budget (from v0.1, kept):

| Stage | Target |
|---|---|
| Camera exposure + capture | ~33 ms (30 fps) |
| Hand Landmarker inference (GPU) | 8–15 ms |
| Filter + gesture + encode | < 1 ms |
| DataChannel transit (P2P same region) | 15–40 ms |
| Sharer jitter buffer | 0–33 ms (adaptive) |
| Render to overlay (next vsync) | 8–16 ms |
| **Overlay visible locally** | **~70–130 ms** |
| + call app capture/encode → remote viewers | +150–400 ms (outside our control) |

### 9.2 Privacy and security

| ID | Requirement |
|---|---|
| S-1 | **No video or images leave the pointer's device.** No media tracks on the peer connection (P-5). The UI says so, and anyone can check in DevTools. |
| S-2 | Pose data goes **peer-to-peer** (or through a TURN relay, still DTLS-encrypted end to end). The **backend never sees pose or ctrl data**. |
| S-3 | **Sharer consent is required** for every pointer (D-6). Codes are single-session, expire, and are rate-limited. |
| S-4 | The overlay **only draws**: no input injection, no OS automation, no Accessibility or Screen Recording permission requested. The only pointer-supplied free text is the name (≤ 24 chars, sanitized, drawn as canvas text) so the overlay can't be used for phishing UI. |
| S-5 | Pointer privacy controls: hold Space to hide the hand; the hand auto-hides when not detected; leaving stops the camera. |
| S-6 | No accounts in MVP. The backend stores sessions **in memory only**. Rate-limit counters have a 10-min TTL. Logs follow B-8 (no names, IPs, SDP, or ICE candidates). |
| S-7 | Transport: HTTPS/WSS only (HSTS), WebRTC DTLS-SRTP, TURN credentials short-lived (1 h, HMAC-based). Host and pointer tokens are 256-bit random values, compared in constant time. |
| S-8 | Tauri hardening: minimal **capabilities/permissions ACL** (only window, tray, global-shortcut, clipboard-write, updater, and an http allow-list); strict CSP `default-src 'self'; connect-src 'self' https://api.ghosthands.fortunealebiosu.dev wss://api.ghosthands.fortunealebiosu.dev; img-src 'self' data:; script-src 'self' 'wasm-unsafe-eval'`; no remote URLs loaded in any webview; custom Rust commands allow-listed; signed + notarized (macOS) and code-signed (Windows) builds; updater payloads signed. |
| S-9 | Pointer web app: strict CSP, MediaPipe model + WASM self-hosted, `Permissions-Policy: camera=(self)`, no third-party analytics in MVP. |

### 9.3 OS permissions

| Platform | Role | Permission | Needed? |
|---|---|---|---|
| macOS | Sharer | Screen Recording | **No** (we don't capture the screen; the call app does) |
| macOS | Sharer | Accessibility / Input Monitoring | **No** (no input injection; global shortcuts use `RegisterEventHotKey`, which doesn't require it) |
| macOS | Sharer | Notifications | Optional (only if native notifications are used for approval, P1) |
| Windows | Sharer | None special | No admin needed; per-user install |
| Any browser | Pointer | Camera | **Yes**: the only permission in the product |

### 9.4 Compatibility
- Sharer: macOS 13+ (arm64 + x64), Windows 10 22H2+ / 11 (x64; arm64 is P2). Linux X11 is P2; Wayland is not supported.
- Call apps verified (D-4): Zoom, Google Meet (Chrome), Microsoft Teams, OBS. Full-screen share is the supported mode in MVP. Single-window shares show a warning (§11).
- Pointer: Chrome/Edge ≥ 120, Safari ≥ 17 (desktop). Firefox best-effort.

### 9.5 Accessibility and i18n
- Control window and pointer pages: keyboard-navigable, WCAG AA contrast, screen-reader labels on all controls.
- Ghost hand colors come from a palette that can be told apart under common color-vision deficiencies.
- English only in MVP. Strings are kept in a single file per app to prepare for i18n.

---

## 10. Architecture, monorepo, and dev workflow

### 10.1 System architecture

```mermaid
flowchart LR
  subgraph P["Pointer · browser tab (apps/pointer)"]
    CAM[getUserMedia] --> HL["MediaPipe HandLandmarker<br/>(GPU → CPU fallback)"]
    HL --> SM[One-Euro smoothing]
    SM --> GD[Gesture FSM]
    SM --> MAP["Zone mapping<br/>(auto 70% / calibrated)"]
    GD --> ENC["Pose encoder (96 B @ 30 Hz)"]
    MAP --> ENC
  end

  subgraph B["Backend · Python FastAPI (services/api)"]
    REST["REST /api/v1/sessions<br/>/ice-servers"]
    WS["WS /ws/v1/sessions/{code}<br/>signaling + approval"]
    TURNV[TURN credential vending]
    OBS["/healthz /readyz /metrics"]
    STATIC["(optional) static pointer app"]
  end

  subgraph H["Sharer · Tauri v2 desktop (apps/desktop)"]
    RUST["Rust core: tray, global hotkeys,<br/>monitor info, overlay window shim,<br/>updater"]
    CTRL["Control window (React)<br/>code, copy link, approve/deny"]
    OVL["Overlay window (React + Canvas2D)<br/>RTCPeerConnection, jitter buffer,<br/>ghost hand + ink renderer"]
    RUST --- CTRL
    RUST --- OVL
  end

  ENC -- "WebRTC DataChannels pose + ctrl (DTLS, P2P or TURN)" --> OVL
  P <-- "HTTPS + WSS" --> B
  H <-- "HTTPS + WSS" --> B
  OVL -. "captured by Zoom / Meet / Teams / OBS" .-> CALL[(Everyone on the call)]
```

**Key decisions (kept from v0.1):**
- **P2P DataChannel, not a server relay**: unordered with no retransmits, so stale frames are dropped instead of blocking new ones (no head-of-line blocking). Lower latency, and the backend never handles pose data.
- **Smoothing and gestures run on the pointer side**: the sharer only renders, and gesture state is explicit.
- **The overlay is a separate OS window**: it works with any call app because the call app just captures the screen.

### 10.2 Monorepo layout (single repository)

```
ghost-hands/
├── apps/
│   ├── desktop/                    # Sharer app: Tauri v2 + React + Vite + TS
│   │   ├── src/
│   │   │   ├── overlay/            # overlay window entry: RTC, jitter buffer, renderer mount
│   │   │   ├── control/            # control window entry: session UI, approval prompt, settings
│   │   │   └── lib/                # signaling client, tauri event bridge
│   │   ├── index.overlay.html
│   │   ├── index.control.html
│   │   ├── vite.config.ts          # multi-page build (overlay + control)
│   │   └── src-tauri/
│   │       ├── Cargo.toml
│   │       ├── tauri.conf.json     # macOSPrivateApi, windows, bundle, updater
│   │       ├── capabilities/       # least-privilege ACLs per window
│   │       └── src/
│   │           ├── main.rs
│   │           ├── tray.rs
│   │           ├── overlay.rs      # create/move overlay, click-through, topmost
│   │           ├── platform/macos.rs   # NSWindow level + collectionBehavior (objc2)
│   │           ├── platform/windows.rs # WS_EX_* flags, HWND_TOPMOST
│   │           └── shortcuts.rs
│   └── pointer/                    # Zero-install pointer web app: React + Vite + TS
│       ├── src/
│       │   ├── routes/Join.tsx, JoinCode.tsx, Live.tsx, Calibrate.tsx
│       │   ├── tracking/           # HandLandmarker worker/loop
│       │   └── rtc/                # offerer, DataChannels, stats
│       └── public/models/          # hand_landmarker.task + WASM (self-hosted)
├── packages/
│   ├── protocol/                   # SOURCE OF TRUTH for all wire formats
│   │   ├── schema/*.json           # JSON Schema: REST, signaling, ctrl messages
│   │   ├── src/pose.ts             # binary pose codec (encode/decode) + golden vectors
│   │   ├── src/generated/          # TS types (generated, committed)
│   │   └── scripts/codegen.ts      # → TS types + Pydantic models
│   ├── gestures/                   # One-Euro filter, gesture FSM, mapping/homography (pure TS)
│   ├── renderer/                   # ghost hand + ink + fade Canvas2D renderer (pure TS)
│   └── config/                     # shared tsconfig, eslint, prettier presets
├── backend/
│   └── api/                        # Python backend (FastAPI)
│       ├── pyproject.toml          # managed with uv; Python 3.12
│       ├── app/
│       │   ├── main.py             # FastAPI app factory, routers, static mount (optional)
│       │   ├── routes/sessions.py, ice.py, health.py
│       │   ├── ws/signaling.py     # WebSocket handler + message router
│       │   ├── domain/session.py   # lifecycle state machine, code generator
│       │   ├── store/base.py, memory.py   # (redis.py post-MVP)
│       │   ├── turn.py             # HMAC TURN credential minting / provider client
│       │   ├── ratelimit.py
│       │   ├── protocol_gen/       # Pydantic models (generated from packages/protocol)
│       │   └── settings.py         # pydantic-settings, env-driven
│       ├── tests/                  # pytest + httpx + websockets contract tests
│       └── Dockerfile
├── tools/
│   ├── traces/                     # recorded landmark traces (JSON) for gesture regression tests
│   └── dev-harness/                # /dev/pointer + /dev/receiver two-tab harness (BroadcastChannel)
├── e2e/                            # Playwright: pointer ↔ headless receiver over real signaling
├── .github/workflows/              # ci.yml (path-filtered), release-desktop.yml, deploy-api.yml
├── package.json  pnpm-workspace.yaml  turbo.json
├── justfile                        # one-command dev tasks spanning JS, Rust, Python
├── .env.example
└── README.md
```

**Tooling:** bun + Turborepo (JS/TS), Cargo (Tauri core), **uv** (Python), Ruff + mypy (Python), ESLint + Prettier + `tsc --noEmit` (TS), `cargo clippy` (Rust).

### 10.3 Dev workflow

| Command | Does |
|---|---|
| `just setup` | `bun install`, `uv sync` (services/api), `rustup` target check, installs pre-commit hooks |
| `just dev` | Runs in parallel: `uvicorn app.main:app --reload --port 8000`, pointer Vite dev server `:5173` (proxies `/api` + `/ws` to `:8000`), and `pnpm --filter desktop tauri dev` pointed at `http://localhost:8000` |
| `just harness` | Two-tab dev harness (`/dev/pointer` + `/dev/receiver` over BroadcastChannel) drawing onto a VS Code screenshot. No Tauri or backend needed |
| `just codegen` | Regenerates TS types + Pydantic models from `packages/protocol/schema`. CI fails if generated files are stale |
| `just test` | Vitest (protocol, gestures, renderer), pytest (api), `cargo test` (desktop core), Playwright e2e |
| `just serve` | Builds the pointer app and runs FastAPI serving it plus the API on one port (LAN demo / single-origin mode) |
| `just build-desktop` | `tauri build` for the current OS (signed in CI) |

**Source control:** Mark creates the monorepo in **Fortune's GitHub** account. Desktop auto-updates use GitHub Releases (D-12).

**Environments:** `local` (everything on localhost, STUN only), `staging` (`staging.ghosthands.fortunealebiosu.dev`), `prod` (`ghosthands.fortunealebiosu.dev` / `api.ghosthands.fortunealebiosu.dev`, or a path/subdomain under `fortunealebiosu.dev` as Mark configures on the shared ingress). Desktop builds take the API base URL from build-time config, with a hidden dev override.

**Hosting:** the pointer web app is deployed as static assets on **Vercel** at `ghosthands.fortunealebiosu.dev`. The FastAPI backend runs on **Fortune's VPS**, behind the **shared ingress** already used by the Trace and Keepsafe projects, with a **new nginx forwarding rule** for Ghost Hands (intended API host `api.ghosthands.fortunealebiosu.dev`, or a path/subdomain under `fortunealebiosu.dev` as Mark configures). `just serve` remains supported for LAN demos and self-hosting (FastAPI can still serve the pointer app from the same origin).

**CI (GitHub Actions):** path-filtered jobs: `js` (lint, typecheck, Vitest), `python` (ruff, mypy, pytest), `rust` (clippy, test), `codegen-drift`, `e2e` (Playwright against a uvicorn instance), and `desktop-build` matrix (`macos-14` arm64 + x64, `windows-latest`) with signing on tags. API deploys as a container to the VPS through the shared ingress / nginx rule above. The pointer app deploys to Vercel.

**Testing strategy:**
- **Unit:** pose codec golden vectors (TS encode ↔ Python decode test fixture for parity), One-Euro filter, FSM transitions, mapping/homography, session lifecycle with a fake clock, code generator alphabet/uniqueness, rate limiter.
- **Gesture regression:** at least 3 recorded landmark traces per gesture (point, pinch-draw, arrow flick, palm clear, plus negatives like pointing while talking) replayed through the FSM. Target **≥ 95% correct, ≤ 1 false stroke per minute** of the "just pointing" trace.
- **Contract:** every signaling message type from the schema exercised against the FastAPI WS handler.
- **E2E:** Playwright pointer (fake camera fed with a recorded video) ↔ headless receiver page over real signaling + WebRTC. Checks that frames arrive and that there are no media tracks.
- **Manual capture matrix (each release):** {macOS 14, macOS 15, Windows 11} × {Zoom, Meet in Chrome, Teams, OBS} × {full-screen app, normal window, multi-monitor, mixed DPI}. Checks: overlay visible in capture, click-through, no focus theft.

---

## 11. Edge cases

| Case | Required handling |
|---|---|
| Pointer's hand leaves the frame | Fade out after 300 ms. An open stroke gets `stroke_end` |
| Two hands in frame | Track the highest-confidence hand nearest the previous position |
| Low light / backlit | "Tracking weak" warning (P-12) |
| Off-center or angled webcam | Auto-map still works roughly. A "Pointing feels off? Calibrate" nudge appears if the tip stays pinned to an edge for > 3 s |
| Pointer's call window is tiny or in a different place | Mapping is absolute to the camera zone, not the call window. The mini-map shows where the tip lands |
| Sharer has multiple monitors | Display picker (D-5). The overlay covers one display |
| Sharer shares a single window, not the whole screen | Overlay still draws over the display. The control window shows a one-time tip: "For best results share your entire screen." Region/window mode is post-MVP |
| macOS Spaces / full-screen apps (Keynote) | Screen-saver window level + `canJoinAllSpaces \| fullScreenAuxiliary`. Tested with full-screen Keynote |
| Call app or OS excludes the overlay from capture | Never set content protection. Test matrix in §10.3. Document known exceptions |
| Windows full-screen exclusive apps (games) | Not supported. Documented |
| HiDPI / mixed DPI | Logical bounds per monitor. Canvas = bounds × scaleFactor. Re-layout on `display_changed` |
| Network drop | Fade hand, keep ink until it fades, ICE restart / re-signal for 30 s (D-11) |
| Latency spike | Extrapolate ≤ 50 ms then hold. HUD shows a yellow dot when RTT > 200 ms |
| Strict NAT / corporate firewall blocks UDP | TURN over TCP and TLS/443 (B-5) |
| Sharer's app quits or crashes mid-session | Backend sees the WS drop → 30 s grace → `session_ended(host_timeout)` to pointers |
| Pointer opens an expired or used code | `ROOM_EXPIRED` / `ROOM_NOT_FOUND` with re-entry field |
| Second pointer joins (MVP max = 1) | `ROOM_FULL`: "This session already has a pointer." |
| Camera permission denied | A clear page explaining how to re-enable the camera per browser. No dead end |

---

## 12. Phased milestones

Estimates are rough engineering days for one engineer and are **for Mark to confirm** during planning.

### MVP

| Milestone | Scope | Exit criteria (must pass to move on) | Est. |
|---|---|---|---|
| **M0: Spikes and risk burn-down** | (a) Tauri v2 overlay on macOS + Windows: transparent, click-through, always on top over full-screen apps, **visible in Zoom/Meet/OBS capture**. (b) **WebRTC DataChannel inside WKWebView (macOS) and WebView2 (Windows)** talking to Chrome. (c) Monorepo scaffold + `just dev` + CI skeleton | Click-through + capture verified on both OSes. DataChannel works in both webviews, **or** a decision is made to fall back to `webrtc-rs` (Q3) | 2–3 d |
| **M1: Pointer tracking + gestures** | `packages/protocol` (schema, codegen, pose codec), `packages/gestures` (One-Euro, FSM, mapping), `packages/renderer`, pointer preview with skeleton, two-tab dev harness | Skeleton ≥ 25 fps. A tester can underline a chosen line of code in the harness **9/10 tries** with no calibration. Gesture regression suite green | 3–4 d |
| **M2: Python backend + real network** | FastAPI sessions REST, WS signaling + approval / auto-admit, lifecycle, rate limits, TURN vending, health/metrics, Dockerfile, staging deploy onto Fortune's VPS via the shared ingress (new nginx forwarding rule). Pointer `/join` + `/join/:code` flow, offerer, `pose`/`ctrl` channels. Pointer app staging on Vercel | Two laptops on **different networks** connect through staging. p50 local latency < 130 ms. Contract tests green. A TURN-only test (UDP blocked) connects | 3–4 d |
| **M3: Desktop sharer app end to end** | Tray, Start/End Session, control window with code/link/approval, overlay with jitter buffer + interpolation + renderer, display picker, hotkeys, debug HUD | The **60-second demo (§2) runs end to end** on macOS and Windows. The sharer types in VS Code under the ghost hand with zero missed input | 4–5 d |
| **M4: MVP hardening and release** | Optional 2-point calibration (4-corner if time allows), mini-map, reconnect, edge-case UX copy, security review (§9.2), signing/notarization, auto-update, capture test matrix, README + demo video | **Definition of done** below is met. Fortune signs off on the demo | 3–4 d |

**MVP definition of done:** a first-time sharer installs the app, sends the link to a friend, and is being pointed at **within 60 s**, with **no install and no calibration** on the pointer side, **no crashes over a 20-minute session**, latency and privacy NFRs met (N-1, S-1, S-2), and the capture matrix passing on macOS and Windows.

### Post-MVP (prioritized backlog)

| Pri | Item |
|---|---|
| P1 | 4-corner homography calibration (if not in M4). Rebindable hotkeys. Native notifications for approvals |
| P2 | **Multi-pointer** (up to 4 per session, per-pointer colors and labels, per-pointer ink; sharer "Clear all") with a PixiJS/WebGL renderer if needed |
| P2 | **Region / window-share mode**: limit the overlay to the shared window's bounds |
| P2 | Focus spotlight (palm hold 1.5 s), fist = hide, pin ink (`P`) |
| P2 | **Relative ("trackpad") mode** with a clutch gesture, as an A/B against absolute mapping (R1) |
| P2 | Redis-backed session store + horizontal scaling. Persistent rooms |
| P2 | Chrome MV3 extension fallback for browser-tab-only shares |
| P3 | Linux X11 sharer. Windows arm64 |
| P3 | Hand silhouette via segmentation (64×64 1-bit mask at 10 Hz) after a "creepy or not" user test |
| P3 | Pointer-side share capture (`getDisplayMedia`) for exact aiming at the live video |
| P3 | Meet Add-ons / Zoom Apps "accept pointer" entry points. Accounts, teams, billing (free 1:1, paid multi-pointer / persistent rooms) |

---

## 13. Risks

| # | Risk | Likelihood / impact | Mitigation |
|---|---|---|---|
| R1 | **Absolute mapping feels wrong**: pointers watch a small, delayed video of the share, not their own camera, so with auto-mapping (no calibration) their hand may not line up with what they're looking at | High / High | Strong fingertip glow + mini-map so they correct by eye. One-click optional calibration. Edge-pinned nudge. Relative-mode A/B post-MVP. **Measure in M1 usability testing (9/10 underline target)** |
| R2 | The overlay gets excluded from capture by some call apps or OS settings (window-only shares, some Teams modes) | Medium / High | M0 spike + release test matrix. Recommend full-screen share. Region mode post-MVP |
| R3 | **WebRTC in macOS WKWebView** is missing or unreliable for DataChannels in the Tauri webview | Medium / High | M0 spike. Fallback: `webrtc-rs` in the Rust core with frames forwarded to the overlay over a Tauri `Channel` (adds ~1–2 d) |
| R4 | Tauri transparency/click-through quirks (macOS private API, Windows topmost getting reset by other topmost apps) | Medium / Medium | Platform shims in `src-tauri/src/platform/*`. Re-assert topmost on focus/display events. Pin Tauri versions |
| R5 | Screen-share delay to other viewers (150–400 ms) makes the pointer see their own ghost hand lagging in the call | High / Medium | Local predicted cursor on the mini-map. The on-share ghost hand is for the audience |
| R6 | Gesture false positives (pinch while pointing) cause stray ink | Medium / Medium | Schmitt thresholds, frame counts, 12 px minimum stroke, `C` to clear, regression traces |
| R7 | Arm fatigue in long sessions | Medium / Low | Small active zone (elbow can rest on the desk), auto-hide. Pointing comes in short bursts by design |
| R8 | TURN cost / corporate firewalls | Low / Medium | TURN TCP/TLS 443. Pose bandwidth is tiny (< 3 KB/s), so TURN cost is negligible |
| R9 | Mac App Store / notarization of `macOSPrivateApi` | Medium / Low | Distribute directly (DMG, notarized). The App Store is a non-goal |
| R10 | Linux Wayland / exclusive full-screen apps break always-on-top | Known | Out of MVP scope. Documented |

---

## 14. Open questions and decisions for Fortune

### 14.1 Decisions (approved by Fortune on 2026-11-27)

| # | Question | Decision |
|---|---|---|
| **Q1** | **Approval vs. "start pointing immediately."** The brief says the pointer starts pointing right away. v0.1 required the sharer to click Allow for every pointer (no silent joins). | **Approved:** keep **one-click Allow**, with **auto-admit on by default** for the first pointer with the session code. The sharer can turn auto-admit off in Settings; then every join requires Allow / Deny. |
| **Q2** | **Where does the pointer web app live?** (a) FastAPI serves it from the same origin, or (b) static hosting for the pointer app with the API on a separate host. | **Approved:** pointer web app on **Vercel** at `ghosthands.fortunealebiosu.dev`. FastAPI backend on **Fortune's VPS**, reusing the **shared ingress** already used by Trace and Keepsafe, with a **new nginx forwarding rule** for Ghost Hands (intended API host `api.ghosthands.fortunealebiosu.dev`, or a path/subdomain under `fortunealebiosu.dev` as Mark configures). `just serve` remains supported for LAN demos and self-hosting. |
| — | **Source control.** Where should the monorepo live? | **Approved:** Mark creates the repo in **Fortune's GitHub** account. |
| **Q4 (domain)** | What domain should Ghost Hands use? | **Approved:** `ghosthands.fortunealebiosu.dev`. Join links are `https://ghosthands.fortunealebiosu.dev/join/<code>`. |

### 14.2 Still open

The remaining items were not explicitly answered in the 2026-11-27 approval (the domain half of Q4 was decided later the same day). The recommendation stands as the default unless Fortune objects.

| # | Question | Recommendation (default if no answer) |
|---|---|---|
| Q3 | If the M0 spike shows WKWebView can't do DataChannels reliably, is moving WebRTC into the Rust core (`webrtc-rs`) OK? It adds ~1–2 days | Yes. Auto-approve this fallback unless Fortune objects |
| Q4 (TURN) | Which TURN provider: Cloudflare Realtime TURN, Twilio NTS, or self-hosted coturn? (Domain is decided: `ghosthands.fortunealebiosu.dev`.) | Cloudflare TURN (cheap, global, REST-minted credentials) |
| Q5 | MVP platform scope: macOS + Windows only (Linux, mobile, and the Chrome extension post-MVP)? | Yes, as written |
| Q6 | Should we collect any product analytics in MVP (e.g., anonymous pairing-funnel counts in PostHog)? | Server-side, anonymous, aggregate counters only (no names/IPs), so we can measure §1.6. No client-side analytics on the pointer page |

---

## Appendix A: Glossary
- **Sharer / host:** the person sharing their screen. Runs the desktop app.
- **Pointer:** a remote viewer who points with their hand. Uses only a browser.
- **Active zone:** the part of the pointer's camera frame that maps to the full sharer display (default: center 70%).
- **Glass-to-glass latency:** time from the hand moving in front of the pointer's camera to the pixels changing on the sharer's display.
- **One-Euro filter:** an adaptive low-pass filter that smooths jitter at low speed and reduces lag at high speed.

## Appendix B: Traceability to Fortune's requirements

| Requirement | Where covered |
|---|---|
| Remote screen-share pointing concept + fading annotations | §1, §2, §4, §7.3 |
| Tauri v2 + React + Vite overlay (transparent, always-on-top, click-through, tray, macOS & Windows) | §5.1, §7.1, §9.4 |
| Python backend (FastAPI + WebSockets: signaling, lifecycle, TURN/STUN, health/metrics, optional pointer hosting) | §5.3, §8.1–8.2 |
| Domain `ghosthands.fortunealebiosu.dev`; pointer web app on Vercel; FastAPI on Fortune's VPS via the shared Trace/Keepsafe ingress + new nginx rule | §8.1, §10.3, §14.1 |
| Monorepo in Fortune's GitHub (created by Mark) + dev workflow | §10.2, §10.3, §14.1 |
| One-click Allow with auto-admit on by default | §3.1–3.2, D-6, D-13, §14.1 |
| Zero-install pointer, 6-char code + `/join` link | §3.2, §5.2, §8.1 |
| MediaPipe local, only 21 normalized (x, y) landmarks + gesture state over a DataChannel, no video | §6.1, §8.3, S-1, P-5 |
| Calibration skipped by default (center ~70%), optional ~5 s 2-point / 4-corner | §4.3, P-7, P-8 |
| Engineering-ready: FRs, acceptance criteria, NFRs, contract, milestones, approved decisions and remaining open questions | §5, §8, §9, §12, §14 |

