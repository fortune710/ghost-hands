import type { IceServerConfig } from './api';
import { observeChannel, observePeer, type DiagnosticLog } from '@ghost-hands/protocol/diagnostics';

export interface AnswererHandle {
  pc: RTCPeerConnection;
  handleOffer: (sdp: RTCSessionDescriptionInit) => Promise<RTCSessionDescriptionInit>;
  addIce: (candidate: RTCIceCandidateInit | null) => Promise<void>;
  close: () => void;
}

export interface CreateAnswererOptions {
  log?: DiagnosticLog;
  iceServers: IceServerConfig[];
  onLocalIce: (candidate: RTCIceCandidateInit | null) => void;
  onPose: (data: ArrayBuffer) => void;
  onCtrl: (data: string) => void;
}

/** WebRTC answerer for the sharer overlay — receives pose/ctrl DataChannels from the pointer. */
export function createAnswerer(opts: CreateAnswererOptions): AnswererHandle {
  const pc = new RTCPeerConnection({ iceServers: opts.iceServers as RTCIceServer[] });
  if (opts.log) observePeer(pc, opts.log);

  pc.ondatachannel = (ev) => {
    const ch = ev.channel;
    if (opts.log) observeChannel(ch, opts.log);
    if (ch.label === 'pose') {
      ch.binaryType = 'arraybuffer';
      ch.onmessage = (msg) => {
        opts.onPose(msg.data as ArrayBuffer);
      };
    }
    if (ch.label === 'ctrl') {
      ch.onmessage = (msg) => {
        opts.onCtrl(String(msg.data));
      };
    }
  };

  pc.onicecandidate = (ev) => {
    opts.log?.(ev.candidate ? 'ice_candidate_generated' : 'ice_gathering_complete');
    opts.onLocalIce(ev.candidate ? ev.candidate.toJSON() : null);
  };

  return {
    pc,
    async handleOffer(sdp) {
      try {
        opts.log?.('offer_apply_started');
        await pc.setRemoteDescription(sdp);
        opts.log?.('offer_applied');
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        opts.log?.('answer_created');
        return pc.localDescription ?? answer;
      } catch (error) { opts.log?.('answer_setup_failed', 'error'); throw error; }
    },
    async addIce(candidate) {
      if (candidate?.candidate) {
        try { await pc.addIceCandidate(candidate); opts.log?.('ice_candidate_applied'); }
        catch (error) { opts.log?.('ice_candidate_apply_failed', 'error'); throw error; }
      }
    },
    close() {
      try {
        pc.close();
      } catch {
        /* ignore */
      }
    },
  };
}
