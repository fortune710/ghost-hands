import './style.css';
import { pushBounded } from '@ghost-hands/protocol/diagnostics';
import { DIAGNOSTIC_CHANNEL } from '../lib/diagnostics';

const entries = [];
const output = document.querySelector('#events');
const status = document.querySelector('#status');
const channel = new BroadcastChannel(DIAGNOSTIC_CHANNEL);
channel.onmessage = ({ data }) => {
  if (data?.type !== 'event' || !data.entry) return;
  pushBounded(entries, data.entry);
  output.value = entries.map((entry) => JSON.stringify(entry)).join('\n');
  output.scrollTop = output.scrollHeight;
};
document.querySelector('#clear').addEventListener('click', () => {
  entries.length = 0;
  output.value = '';
  status.textContent = 'Diagnostics cleared.';
});
document.querySelector('#copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(output.value);
    status.textContent = 'Diagnostics copied.';
  } catch {
    output.focus();
    output.select();
    status.textContent = 'Select and copy the diagnostics below.';
  }
});
window.addEventListener('unload', () => channel.close());
