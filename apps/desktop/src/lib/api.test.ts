import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSession } from './api';
import { API_BASE_URL } from './config';

afterEach(() => vi.unstubAllGlobals());

describe('desktop Start Session', () => {
  it('sends the session request and returns the backend response', async () => {
    const session = {
      session_id: 'ses_test',
      code: 'ABC234',
      display_code: 'ABC-234',
      join_url: 'http://localhost:5173/join/ABC-234',
      host_token: 'test-only-token',
      expires_at: '2026-12-07T12:00:00Z',
      max_pointers: 1,
      ice_servers: [{ urls: ['stun:stun.cloudflare.com:3478'] }],
      ice_ttl_s: 3600,
    };
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(session), { status: 201 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(createSession({ host_name: 'Sharer', auto_admit: true })).resolves.toEqual(session);
    expect(fetchMock).toHaveBeenCalledWith(`${API_BASE_URL}/api/v1/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        host_name: 'Sharer',
        auto_admit: true,
        client: { app_version: '0.1.0', os: 'web' },
      }),
    });
  });

  it('surfaces a network load failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Load failed')));
    await expect(createSession({ host_name: 'Sharer', auto_admit: true })).rejects.toThrow(
      'Load failed',
    );
  });

  it('records the HTTP status without logging the response body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('secret body', { status: 503 })));
    const log = vi.fn();
    await expect(createSession({ host_name: 'Private Name' }, log)).rejects.toThrow('503');
    expect(log).toHaveBeenCalledWith('session_http_503', 'error');
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret');
    expect(JSON.stringify(log.mock.calls)).not.toContain('Private Name');
  });
});
