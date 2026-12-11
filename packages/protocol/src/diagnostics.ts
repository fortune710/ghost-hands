/** Connection diagnostics accept only known, non-sensitive state values. */
export type DiagnosticLevel = 'info' | 'warn' | 'error';
export interface DiagnosticEvent {
  timestamp: string;
  component: 'pointer' | 'desktop' | 'overlay';
  event: string;
  level: DiagnosticLevel;
  attempt: string;
  state?: string;
}

const SAFE_STATES = new Set([
  'new', 'connecting', 'connected', 'disconnected', 'failed', 'closed', 'checking',
  'completed', 'gathering', 'complete', 'open', 'closing', 'pending', 'approved', 'denied', 'ready', 'error',
  'local', 'remote', 'pose', 'ctrl', 'timeout', 'invalid', 'unavailable', 'rejected',
  'host', 'pointer', 'not_ready', 'stun_only', 'turn_available', 'unknown',
  'ROOM_NOT_FOUND', 'ROOM_EXPIRED', 'ROOM_FULL', 'RATE_LIMITED', 'UNAUTHORIZED',
  'PROTO_MISMATCH', 'BAD_MESSAGE', 'DISCONNECTED', 'TURN_UNAVAILABLE',
]);

export function safeState(value: unknown): string {
  return typeof value === 'string' && SAFE_STATES.has(value) ? value : 'unknown';
}

export function newAttemptId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `attempt-${Math.random().toString(36).slice(2)}`;
}

export function createDiagnostics(
  component: DiagnosticEvent['component'],
  sink?: (entry: DiagnosticEvent) => void,
) {
  const attempt = newAttemptId();
  return (event: string, level: DiagnosticLevel = 'info', state?: unknown): void => {
    const entry: DiagnosticEvent = {
      timestamp: new Date().toISOString(), component,
      event: /^[a-z][a-z0-9_]{0,63}$/.test(event) ? event : 'invalid_event',
      level, attempt,
      ...(state === undefined ? {} : { state: safeState(state) }),
    };
    console.info(JSON.stringify(entry));
    try { sink?.(entry); } catch { /* diagnostics must not interrupt a session */ }
  };
}

export function pushBounded<T>(items: T[], item: T, limit = 500): void {
  items.push(item);
  if (items.length > limit) items.splice(0, items.length - limit);
}

export type DiagnosticLog = ReturnType<typeof createDiagnostics>;

export function observePeer(pc: RTCPeerConnection, log: DiagnosticLog): void {
  pc.addEventListener('connectionstatechange', () => log('connection_state', 'info', pc.connectionState));
  pc.addEventListener('iceconnectionstatechange', () => log('ice_connection_state', 'info', pc.iceConnectionState));
  pc.addEventListener('icegatheringstatechange', () => log('ice_gathering_state', 'info', pc.iceGatheringState));
  pc.addEventListener('icecandidateerror', () => log('ice_candidate_error', 'warn'));
}

export function observeChannel(channel: RTCDataChannel, log: DiagnosticLog): void {
  const state = channel.label === 'pose' ? 'pose' : channel.label === 'ctrl' ? 'ctrl' : 'unknown';
  for (const type of ['open', 'close', 'error'] as const) {
    channel.addEventListener(type, () => log(`channel_${type}`, type === 'error' ? 'error' : 'info', state));
  }
}

export function watchNegotiation(
  log: DiagnosticLog,
  state: () => { complete: boolean; connectionState: string },
): () => void {
  const timer = setTimeout(() => {
    const current = state();
    if (!current.complete) log('negotiation_stalled', 'warn', current.connectionState);
  }, 15_000);
  return () => clearTimeout(timer);
}
