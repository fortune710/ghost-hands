# MediaPipe model

The committed `hand_landmarker.task` is used by the pointer app. The model and
matching WASM runtime are hosted through the API origin in production; see
`docs/deploy-m2.md` for VPS and Cloudflare configuration. Vite serves the assets
locally from the installed package in development. `just serve` stages them into
the single-origin build for LAN demos.

The camera is processed locally. Synthetic tracking is available explicitly in
the development harness; camera and model errors are surfaced to the user.
