import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles.css';

// Copy complete SDP between this page in the Tauri webview and Chrome.
// No signaling service or media tracks are involved in this probe.
function SpikeApp() {
  const peer = useRef<RTCPeerConnection | null>(null);
  const channels = useRef<Record<string, RTCDataChannel>>({});
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const append = (line: string) => setLog((prev) => [...prev.slice(-60), line]);

  useEffect(() => () => peer.current?.close(), []);

  function setupChannel(channel: RTCDataChannel) {
    channels.current[channel.label] = channel;
    channel.onopen = () => append(`${channel.label} open`);
    channel.onclose = () => append(`${channel.label} closed`);
    channel.onmessage = (event) => append(`${channel.label} received: ${event.data}`);
  }

  function newPeer() {
    peer.current?.close();
    channels.current = {};
    setOutput('');
    const pc = new RTCPeerConnection({ iceServers: [] });
    peer.current = pc;
    pc.ondatachannel = (event) => setupChannel(event.channel);
    pc.onconnectionstatechange = () => append(`connection: ${pc.connectionState}`);
    return pc;
  }

  async function gather(pc: RTCPeerConnection) {
    if (pc.iceGatheringState === 'complete') return;
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        cleanup();
        reject(new Error('ICE gathering timed out'));
      }, 15000);
      const check = () => {
        if (pc.iceGatheringState === 'complete') {
          cleanup();
          resolve();
        }
      };
      const cleanup = () => {
        window.clearTimeout(timeout);
        pc.removeEventListener('icegatheringstatechange', check);
      };
      pc.addEventListener('icegatheringstatechange', check);
      check();
    });
  }

  async function run(action: () => Promise<void>) {
    try {
      await action();
    } catch (error) {
      append(`Error: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async function createOffer() {
    const pc = newPeer();
    setupChannel(pc.createDataChannel('pose', { ordered: false, maxRetransmits: 0 }));
    setupChannel(pc.createDataChannel('ctrl', { ordered: true }));
    await pc.setLocalDescription(await pc.createOffer());
    await gather(pc);
    setOutput(JSON.stringify(pc.localDescription));
    append(`Offer ready; media senders: ${pc.getSenders().length}`);
  }

  async function createAnswer() {
    const offer = JSON.parse(input) as RTCSessionDescriptionInit;
    if (offer.type !== 'offer') throw new Error('Paste an offer first');
    const pc = newPeer();
    await pc.setRemoteDescription(offer);
    await pc.setLocalDescription(await pc.createAnswer());
    await gather(pc);
    setOutput(JSON.stringify(pc.localDescription));
    append(`Answer ready; media senders: ${pc.getSenders().length}`);
  }

  async function applyAnswer() {
    if (!peer.current) throw new Error('Create an offer first');
    const answer = JSON.parse(input) as RTCSessionDescriptionInit;
    if (answer.type !== 'answer') throw new Error('Paste an answer first');
    await peer.current.setRemoteDescription(answer);
    append('Answer applied');
  }

  function send() {
    for (const label of ['pose', 'ctrl']) {
      const channel = channels.current[label];
      if (channel?.readyState === 'open') channel.send(`probe from ${label}`);
      else append(`${label} is not open`);
    }
  }

  return (
    <main className="control">
      <h1>WebRTC DataChannel Spike</h1>
      <p>
        Open this page in the Tauri webview and Chrome on the same network. Create an offer on one
        side, paste it into the other, create an answer, then paste that back and apply it.
      </p>
      <div className="row">
        <button onClick={() => void run(createOffer)}>Create offer</button>
        <button onClick={() => void run(createAnswer)}>Create answer</button>
        <button onClick={() => void run(applyAnswer)}>Apply answer</button>
        <button onClick={send}>Send on both channels</button>
      </div>
      <p>Paste remote offer or answer:</p>
      <textarea
        aria-label="Remote SDP"
        value={input}
        onChange={(event) => setInput(event.target.value)}
        rows={5}
        style={{ width: '100%' }}
      />
      <p>Copy local offer or answer:</p>
      <textarea
        aria-label="Local SDP"
        value={output}
        readOnly
        rows={5}
        style={{ width: '100%' }}
        onFocus={(event) => event.target.select()}
      />
      <pre className="log">{log.join('\n') || 'idle'}</pre>
      <a href="./index.control.html">Back to control</a>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SpikeApp />
  </StrictMode>,
);
