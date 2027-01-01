import type { ScanEvent } from '@trackmyexpense/shared';
import { send } from './api';

export async function scanBrowser(signal: AbortSignal, progress: (message: string) => void) {
  const response = await fetch('/api/imports/zepto/scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-TrackMyExpense': '1' },
    body: '{}',
    redirect: 'error',
    signal,
  });
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error?.message ?? 'Unable to start the local browser scan.');
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) throw new Error('Browser scan ended before review. No orders were saved.');
      buffer += value;
      let end = buffer.indexOf('\n');
      while (end !== -1) {
        const event: ScanEvent = JSON.parse(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
        if (event.kind === 'preview') return event;
        if (event.kind === 'error') throw new Error(event.message);
        progress(event.message);
        end = buffer.indexOf('\n');
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export class ScanError extends Error {
  constructor(
    message: string,
    readonly offerOrders: boolean,
  ) {
    super(message);
  }
}

export function scanPages(signal: AbortSignal, progress: (text: string) => void) {
  return new Promise<{ files: File[]; notice: string }>((resolve, reject) => {
    let timer = 0;
    function cleanup() {
      window.clearTimeout(timer);
      window.removeEventListener('message', receive);
      signal.removeEventListener('abort', abort);
    }
    function fail(message: string, offerOrders = false) {
      cleanup();
      send('stop-scan');
      reject(new ScanError(message, offerOrders));
    }
    function abort() {
      fail('Scan cancelled.');
    }
    function watch() {
      window.clearTimeout(timer);
      timer = window.setTimeout(
        () => fail('No response from the companion. Reload the extension and pair this tab again.'),
        25000,
      );
    }
    function receive(e: MessageEvent) {
      if (e.origin !== location.origin || e.source !== window || e.data?.source !== 'tme-extension')
        return;
      const { type, text, orders } = e.data;
      if (type === 'cancel' || type === 'available') return abort();
      if (type === 'scan-error')
        return fail(
          typeof text === 'string' ? text : 'Zepto scan failed.',
          e.data.offerOrders === true,
        );
      if (type === 'scanning' && typeof text === 'string') {
        progress(text);
        watch();
      }
      if (type !== 'scan-result') return;
      if (!Array.isArray(orders) || !orders.length || orders.length > 30)
        return fail('No readable orders found.');
      try {
        // Use the same bounded, local preview and confirmation path as document imports.
        const files = orders.map((order) => new File([JSON.stringify(order)], 'order.zepto-view'));
        cleanup();
        resolve({ files, notice: typeof text === 'string' ? text : '' });
      } catch {
        fail('Unrecognised order format.');
      }
    }
    if (signal.aborted) return abort();
    signal.addEventListener('abort', abort);
    window.addEventListener('message', receive);
    watch();
    send('scan');
  });
}
