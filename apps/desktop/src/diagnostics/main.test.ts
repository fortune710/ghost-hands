import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

it('receives events, copies diagnostics, and clears the local view', async () => {
  const handlers: Record<string, () => void | Promise<void>> = {};
  const output = { value: '', scrollTop: 0, scrollHeight: 10, focus: vi.fn(), select: vi.fn() };
  const status = { textContent: '' };
  const button = (name: string) => ({ addEventListener: (_: string, fn: () => void) => { handlers[name] = fn; } });
  const elements: Record<string, unknown> = { '#events': output, '#status': status, '#copy': button('copy'), '#clear': button('clear') };
  let receive: ((event: { data: unknown }) => void) | undefined;
  class FakeChannel {
    set onmessage(handler: (event: { data: unknown }) => void) { receive = handler; }
    close() {}
  }
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('BroadcastChannel', FakeChannel);
  vi.stubGlobal('document', { querySelector: (selector: string) => elements[selector] });
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  vi.stubGlobal('window', { addEventListener: vi.fn() });
  await import('./main.js');
  receive?.({ data: { type: 'event', entry: { event: 'signaling_open' } } });
  expect(output.value).toContain('signaling_open');
  await handlers.copy?.();
  expect(writeText).toHaveBeenCalledWith(output.value);
  expect(status.textContent).toBe('Diagnostics copied.');
  writeText.mockRejectedValueOnce(new Error('clipboard unavailable'));
  await handlers.copy?.();
  expect(output.focus).toHaveBeenCalled();
  expect(output.select).toHaveBeenCalled();
  expect(status.textContent).toContain('Select and copy');
  handlers.clear?.();
  expect(output.value).toBe('');
  expect(status.textContent).toBe('Diagnostics cleared.');
});
