import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDiagnostics, observeChannel, observePeer, pushBounded, safeState, watchNegotiation } from './diagnostics';

afterEach(() => vi.restoreAllMocks());

describe('connection diagnostics', () => {
  it('rejects arbitrary event and state text and emits structured events', () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const sink = vi.fn();
    const log = createDiagnostics('pointer', sink);
    log('https://secret.example/token', 'error', 'candidate 192.168.0.1');
    expect(sink).toHaveBeenCalledWith(expect.objectContaining({
      component: 'pointer', event: 'invalid_event', level: 'error', state: 'unknown',
      timestamp: expect.any(String), attempt: expect.any(String),
    }));
    expect(JSON.stringify(sink.mock.calls)).not.toContain('192.168');
    expect(safeState('connected')).toBe('connected');
    expect(safeState('gathering')).toBe('gathering');
    expect(safeState('complete')).toBe('complete');
    expect(safeState('TURN_UNAVAILABLE')).toBe('TURN_UNAVAILABLE');
  });

  it('bounds history', () => {
    const history: number[] = [];
    for (let i = 0; i < 503; i++) pushBounded(history, i);
    expect(history).toHaveLength(500);
    expect(history[0]).toBe(3);
  });

  it('records peer and channel failures without event payloads', () => {
    const log = vi.fn();
    const peer = new EventTarget() as RTCPeerConnection;
    Object.defineProperty(peer, 'connectionState', { value: 'failed' });
    observePeer(peer, log);
    peer.dispatchEvent(new Event('connectionstatechange'));
    const channel = new EventTarget() as RTCDataChannel;
    Object.defineProperty(channel, 'label', { value: 'pose' });
    observeChannel(channel, log);
    channel.dispatchEvent(new Event('error'));
    expect(log).toHaveBeenCalledWith('connection_state', 'info', 'failed');
    expect(log).toHaveBeenCalledWith('channel_error', 'error', 'pose');
  });

  it('reports a stalled negotiation after 15 seconds and supports cancellation', () => {
    vi.useFakeTimers();
    try {
      const log = vi.fn();
      watchNegotiation(log, () => ({ complete: false, connectionState: 'connecting' }));
      const cancel = watchNegotiation(log, () => ({ complete: false, connectionState: 'new' }));
      cancel();
      vi.advanceTimersByTime(15_000);
      expect(log).toHaveBeenCalledTimes(1);
      expect(log).toHaveBeenCalledWith('negotiation_stalled', 'warn', 'connecting');
    } finally { vi.useRealTimers(); }
  });
});
