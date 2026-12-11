import { afterEach, expect, it, vi } from 'vitest';
import { createHandTracker } from './handTracker';

afterEach(() => vi.unstubAllGlobals());

it('reports missing tracking assets instead of starting a synthetic hand', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const tracker = createHandTracker();
  await expect(tracker.start()).rejects.toThrow('Hand tracking files could not be loaded');
  expect(tracker.getSource()).toBe('camera');
  tracker.stop();
});
