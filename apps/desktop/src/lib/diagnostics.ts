import { createDiagnostics, type DiagnosticEvent } from '@ghost-hands/protocol/diagnostics';

export const DIAGNOSTIC_CHANNEL = 'gh-desktop-diagnostics';

export function desktopDiagnostics(component: 'desktop' | 'overlay') {
  return createDiagnostics(component, (entry: DiagnosticEvent) => {
    const channel = new BroadcastChannel(DIAGNOSTIC_CHANNEL);
    channel.postMessage({ type: 'event', entry });
    channel.close();
  });
}
