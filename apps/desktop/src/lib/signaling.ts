import { PROTO_VERSION, normalizeCode } from '@ghost-hands/protocol';
import { WS_BASE_URL } from './config';
import type { IceServerConfig } from './api';
import type { DiagnosticLog } from '@ghost-hands/protocol/diagnostics';

export type SignalingHandlers = {
  onReady?: (sessionId?: string) => void;
  onJoinRequest?: (msg: { peer: string; name: string; color: string }) => void;
  onPeerLeft?: (peer: string, reason: string) => void;
  onSdp?: (sdp: RTCSessionDescriptionInit, from: string) => void;
  onIce?: (candidate: RTCIceCandidateInit | null, from: string) => void;
  onSessionEnded?: (reason: string) => void;
  onError?: (code: string, msg?: string) => void;
};

/** Host-side signaling client for the desktop control/overlay windows. */
export class HostSignaling {
  private ws: WebSocket | null = null;
  private closed = false;

  constructor(private readonly handlers: SignalingHandlers, private readonly log?: DiagnosticLog) {}

  async connect(code: string): Promise<void> {
    const norm = normalizeCode(code);
    this.closed = false;
    const url = `${WS_BASE_URL}/ws/v1/sessions/${encodeURIComponent(norm)}`;
    this.log?.('signaling_connect_started');
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(url);
      this.ws = ws;
      ws.onopen = () => { this.log?.('signaling_open'); resolve(); };
      ws.onerror = () => { this.log?.('signaling_error', 'error'); reject(new Error('WebSocket failed')); };
      ws.onclose = () => {
        this.log?.('signaling_closed', 'warn');
        if (!this.closed) this.handlers.onError?.('DISCONNECTED');
      };
      ws.onmessage = (ev) => this.onMessage(ev);
    });
  }

  auth(hostToken: string): void {
    this.send({ t: 'auth', proto: PROTO_VERSION, host_token: hostToken });
  }

  approve(peer: string): void {
    this.send({ t: 'approve', peer });
  }

  deny(peer: string): void {
    this.send({ t: 'deny', peer });
  }

  sendSdp(sdp: RTCSessionDescriptionInit, to: string): void {
    this.send({ t: 'sdp', to, sdp });
  }

  sendIce(candidate: RTCIceCandidateInit | null, to: string): void {
    this.send({ t: 'ice', to, candidate });
  }

  end(): void {
    this.send({ t: 'end' });
    this.close();
  }

  close(): void {
    this.closed = true;
    try {
      this.ws?.close();
    } catch {
      /* ignore */
    }
    this.ws = null;
  }

  private send(payload: Record<string, unknown>): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      if (typeof payload.t === 'string' && ['auth', 'approve', 'deny', 'sdp', 'ice'].includes(payload.t)) this.log?.(`signaling_sent_${payload.t}`);
      this.ws.send(JSON.stringify(payload));
    } else this.log?.('signaling_send_not_open', 'warn');
  }

  private onMessage(ev: MessageEvent<string>): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(ev.data) as Record<string, unknown>;
    } catch {
      this.log?.('signaling_invalid_message', 'warn');
      return;
    }
    const t = msg.t;
    if (typeof t === 'string' && ['ready', 'join_request', 'peer_left', 'sdp', 'ice', 'session_ended', 'error'].includes(t)) this.log?.(`signaling_received_${t}`, t === 'error' ? 'warn' : 'info');
    if (t === 'ready') {
      this.handlers.onReady?.(msg.session_id as string | undefined);
      return;
    }
    if (t === 'join_request') {
      this.handlers.onJoinRequest?.({
        peer: String(msg.peer ?? ''),
        name: String(msg.name ?? ''),
        color: String(msg.color ?? '#4FC3F7'),
      });
      return;
    }
    if (t === 'peer_left') {
      this.handlers.onPeerLeft?.(String(msg.peer ?? ''), String(msg.reason ?? 'leave'));
      return;
    }
    if (t === 'sdp' && msg.sdp) {
      this.handlers.onSdp?.(msg.sdp as RTCSessionDescriptionInit, String(msg.from ?? ''));
      return;
    }
    if (t === 'ice') {
      const candidate =
        msg.candidate === null || msg.candidate === undefined
          ? null
          : (msg.candidate as RTCIceCandidateInit);
      this.handlers.onIce?.(candidate, String(msg.from ?? ''));
      return;
    }
    if (t === 'session_ended') {
      this.handlers.onSessionEnded?.(String(msg.reason ?? 'ended'));
      return;
    }
    if (t === 'error') {
      this.log?.('signaling_error_code', 'warn', msg.code);
      this.handlers.onError?.(String(msg.code ?? 'ERROR'), msg.msg as string | undefined);
      return;
    }
    if (t === 'ping') {
      this.send({ t: 'pong' });
    }
  }
}

export type { IceServerConfig };
