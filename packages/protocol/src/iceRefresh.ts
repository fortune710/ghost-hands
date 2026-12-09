/** Refresh credentials before expiry. Stop the timer when the session ends. */
export function scheduleIceRefresh(options: {
  apiBase: string;
  token: string;
  ttlSeconds: number;
  onRefresh: (servers: RTCIceServer[]) => void | Promise<void>;
  onError: () => void;
}): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  const schedule = (delay: number) => { timer = setTimeout(() => void refresh(), delay); };
  const refresh = async () => {
    try {
      const response = await fetch(`${options.apiBase}/api/v1/ice-servers`, {
        headers: { Authorization: `Bearer ${options.token}` },
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('ICE refresh failed');
      const body = await response.json() as { ice_servers: RTCIceServer[]; ice_ttl_s: number };
      if (!Array.isArray(body.ice_servers) || !Number.isFinite(body.ice_ttl_s) || body.ice_ttl_s < 1) throw new Error('Invalid ICE response');
      if (stopped) return;
      await options.onRefresh(body.ice_servers);
      if (!stopped) schedule(Math.max(1000, body.ice_ttl_s * 750));
    } catch {
      if (!stopped) { options.onError(); schedule(10000); }
    }
  };
  schedule(Math.max(1000, options.ttlSeconds * 750));
  return () => { stopped = true; clearTimeout(timer); };
}
