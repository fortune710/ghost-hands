import { afterEach, describe, expect, it, vi } from 'vitest';
import { scheduleIceRefresh } from './iceRefresh';

describe('ICE credential renewal', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('refreshes with the peer token and stops after cleanup', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ice_servers: [{ urls: 'turns:example:443' }], ice_ttl_s: 60 }) });
    vi.stubGlobal('fetch', fetcher);
    const onRefresh = vi.fn();
    const stop = scheduleIceRefresh({ apiBase: 'https://api.example', token: 'peer-token', ttlSeconds: 60, onRefresh, onError: vi.fn() });
    await vi.advanceTimersByTimeAsync(45000);
    expect(fetcher).toHaveBeenCalledWith('https://api.example/api/v1/ice-servers', expect.objectContaining({ headers: { Authorization: 'Bearer peer-token' } }));
    expect(onRefresh).toHaveBeenCalledWith([{ urls: 'turns:example:443' }]);
    stop();
    await vi.advanceTimersByTimeAsync(60000);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
