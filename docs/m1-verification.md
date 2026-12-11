# M1 verification

Status: **not signed off**. Automated tests do not replace real-camera evidence.

## Recorded gesture regression

Capture and label real landmark traces using the instructions in
`apps/pointer/test/traces/README.md`. Run the pointer test suite and record the
number of correct recordings and false strokes in a one-minute pointing trace.
Targets: at least three recordings per gesture, at least 95% correct, and no
more than one false stroke per minute. No real recordings are supplied yet.

## Camera and usability

Run `just harness` and open `/dev/pointer` and `/dev/receiver`. Select Camera,
start streaming, and confirm the video and skeleton follow a real hand. Record
the computer, browser, lighting, observed fps (target at least 25), and any
failures. With default mapping and no calibration, have a tester attempt to
underline a chosen line ten times; record each result and require 9/10.

| Date / tester | Hardware / browser | Tracking fps | Underlines / 10 | Notes |
|---|---|---:|---:|---|
| Pending | Pending | — | — | Requires real camera and tester |

## Deployment

After VPS and Cloudflare configuration, verify model and WASM requests from the
pointer origin, correct CORS and MIME types, and a Cloudflare cache HIT. Record
the date and evidence here. Status: pending deployment.
