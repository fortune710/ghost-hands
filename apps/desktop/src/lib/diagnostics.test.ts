import { afterEach, expect, it, vi } from 'vitest';
import { desktopDiagnostics, DIAGNOSTIC_CHANNEL } from './diagnostics';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('sends a redacted event through the diagnostics bridge', () => {
  const postMessage = vi.fn();
  const close = vi.fn();
  const channel = vi.fn(function () { return { postMessage, close }; });
  vi.stubGlobal('BroadcastChannel', channel);
  vi.spyOn(console, 'info').mockImplementation(() => {});
  desktopDiagnostics('overlay')('ice_candidate_discarded', 'warn', 'candidate 10.0.0.1 secret');
  expect(channel).toHaveBeenCalledWith(DIAGNOSTIC_CHANNEL);
  expect(postMessage).toHaveBeenCalledWith({ type: 'event', entry: expect.objectContaining({
    component: 'overlay', event: 'ice_candidate_discarded', state: 'unknown',
  }) });
  expect(JSON.stringify(postMessage.mock.calls)).not.toContain('10.0.0.1');
  expect(close).toHaveBeenCalled();
});
