# E2E

The Playwright test starts the FastAPI service and Vite pointer app, connects a browser host and pointer over real signaling and WebRTC, checks pose frames arrive, and asserts that neither peer has media senders or audio/video SDP sections. A generated video stream replaces the camera; this does not verify physical camera access, real-hand tracking, or native webviews.

```sh
bun install --frozen-lockfile
(cd backend/api && uv sync)
cd e2e
npm install --no-package-lock
npx playwright install chromium
npm test
```

The test requires ports 8000 and 5173. It starts its own services in CI; locally it can reuse running services on those ports. See `docs/m0-verification.md` for the native hardware and capture checks and `docs/latency-and-network-tests.md` for M2 network tests.
