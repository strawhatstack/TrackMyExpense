if (location.origin === 'http://localhost:3000' && window === window.top) {
  const notify = (type: string, extra: object = {}) =>
    window.postMessage(
      { source: 'tme-extension', type, automatic: true, ...extra },
      location.origin,
    );
  const ready = 'Ready to sync orders from Zepto in this window.';
  let pin = '',
    expires = 0,
    attempts = 0,
    paired = false,
    summary = ready,
    running = false,
    popupUntil = 0,
    scan: chrome.runtime.Port | undefined;
  function status() {
    notify(paired ? 'paired' : 'available');
  }
  function stop() {
    const port = scan;
    scan = undefined;
    port?.disconnect();
  }
  function start() {
    if (!paired || running || scan) return;
    const port = chrome.runtime.connect({ name: 'zepto' });
    scan = port;
    port.onDisconnect.addListener(() => {
      if (scan !== port) return;
      scan = undefined;
      notify('scan-error', {
        text: 'Connection lost. Reload the extension and pair this tab again.',
      });
    });
    port.onMessage.addListener((message) => {
      if (!paired || scan !== port) return;
      if (message.type === 'scanning') {
        summary = message.text;
        notify('scanning', { text: summary });
      } else if (message.type === 'scan-result' || message.type === 'scan-error') {
        stop();
        summary =
          message.type === 'scan-result'
            ? 'Review the detected orders in TrackMyExpense.'
            : message.text;
        notify(message.type, {
          orders: message.orders,
          text: message.text,
          offerOrders: message.offerOrders === true,
        });
      }
    });
  }
  window.addEventListener('message', (event) => {
    if (
      event.origin !== location.origin ||
      event.source !== window ||
      event.data?.source !== 'tme-workspace'
    )
      return;
    const { type, code, text, active } = event.data;
    if (type === 'detect') status();
    if (type === 'disconnect') {
      stop();
      paired = false;
      pin = '';
      popupUntil = 0;
      summary = ready;
      running = false;
      status();
    }
    if (type === 'pair' && !paired) {
      paired = !!pin && Date.now() < expires && ++attempts <= 5 && pin === code;
      if (paired) pin = '';
      notify(paired ? 'paired' : 'invalid');
    }
    if (paired && type === 'scan') {
      if (navigator.userActivation.isActive || Date.now() < popupUntil) start();
      else notify('scan-error', { text: 'Click Sync Zepto in the paired workspace to start.' });
      popupUntil = 0;
    }
    if (paired && type === 'stop-scan' && scan) {
      stop();
      summary = ready;
    }
    if (paired && type === 'progress' && typeof text === 'string') {
      running = active === true;
      if (!scan) summary = text.slice(0, 200);
      if (running) stop();
    }
  });
  chrome.runtime.onMessage.addListener((action, sender, respond) => {
    if (sender.url !== chrome.runtime.getURL('popup.html')) return;
    if (!paired && (!pin || Date.now() >= expires || attempts >= 5)) {
      pin = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0]! % 900000));
      expires = Date.now() + 120000;
      attempts = 0;
    }
    if (paired && action === 'sync' && !running && !scan) {
      popupUntil = Date.now() + 2500;
      notify('scan-open');
    }
    if (paired && action === 'cancel' && (scan || running)) {
      stop();
      summary = ready;
      notify('cancel');
    }
    respond({ paired, pin, summary, running: running || !!scan });
  });
  status();
}
