const { test, expect } = require('@playwright/test');

test('pointer sends pose over real signaling without media tracks', async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: 'http://127.0.0.1:5173',
    permissions: ['camera'],
  });
  try {
    await context.addInitScript(() => {
      // A generated camera stream is deterministic on headless Linux, where
      // Chromium's fake capture device is not always available.
      navigator.mediaDevices.getUserMedia = async () => {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 480;
        const ctx = canvas.getContext('2d');
        let frame = 0;
        const timer = window.setInterval(() => {
          ctx.fillStyle = frame++ % 2 ? '#252525' : '#303030';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }, 33);
        const stream = canvas.captureStream(30);
        stream.getVideoTracks()[0].addEventListener('ended', () => clearInterval(timer));
        return stream;
      };
      const Original = window.RTCPeerConnection;
      window.__peers = [];
      window.__poseFrames = 0;
      window.RTCPeerConnection = class extends Original {
        constructor(...args) {
          super(...args);
          window.__peers.push(this);
          this.addEventListener('datachannel', ({ channel }) => {
            if (channel.label === 'pose')
              channel.addEventListener('message', () => window.__poseFrames++);
          });
        }
      };
    });
    const host = await context.newPage();
    await host.goto('/dev/host');
    const join = host.getByRole('link', { name: /\/join\// });
    await expect(join).toHaveAttribute('href', /\/join\/[A-Z0-9]{3}-[A-Z0-9]{3}/);
    const href = await join.getAttribute('href');
    const pointer = await context.newPage();
    await pointer.goto(href);
    await pointer.getByLabel('Display name').fill('Test pointer');
    await pointer.getByRole('button', { name: 'Continue' }).click();
    await expect(pointer.getByText('Live', { exact: false }).first()).toBeVisible();
    await expect.poll(() => host.evaluate(() => window.__poseFrames), { timeout: 20_000 }).toBeGreaterThan(0);
    for (const page of [host, pointer]) {
      const peers = await page.evaluate(() =>
        window.__peers.map((pc) => ({
          senders: pc.getSenders().length,
          localSdp: pc.localDescription?.sdp ?? '',
          remoteSdp: pc.remoteDescription?.sdp ?? '',
        })),
      );
      expect(peers.length).toBeGreaterThan(0);
      for (const pc of peers) {
        expect(pc.senders).toBe(0);
        expect(pc.localSdp).not.toMatch(/^m=(audio|video)\b/m);
        expect(pc.remoteSdp).not.toMatch(/^m=(audio|video)\b/m);
      }
    }
  } finally {
    await context.close();
  }
});
