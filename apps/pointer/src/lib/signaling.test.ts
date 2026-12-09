import { afterEach, expect, it, vi } from 'vitest';
import { SignalingClient } from './signaling';

afterEach(() => vi.unstubAllGlobals());

it('reports WebSocket failure without recording the session code', async () => {
  const log = vi.fn();
  let socket: { onerror?: () => void } = {};
  vi.stubGlobal('WebSocket', vi.fn(function () { return socket; }));
  const client = new SignalingClient({}, log);
  const connection = client.connect('ABC234');
  socket.onerror?.();
  await expect(connection).rejects.toThrow('WebSocket failed');
  expect(log).toHaveBeenCalledWith('signaling_error', 'error');
  expect(JSON.stringify(log.mock.calls)).not.toContain('ABC234');
});
