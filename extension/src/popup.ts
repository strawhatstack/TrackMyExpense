const status = document.querySelector('p')!,
  button = document.querySelector('button')!;
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const send = async (action: string) =>
  tab?.id ? chrome.tabs.sendMessage(tab.id, action).catch(() => null) : null;
async function update() {
  const info = await send('status');
  if (!info) {
    status.textContent = 'Open the local workspace and use this companion from its tab.';
    button.textContent = 'Open workspace';
    button.onclick = () => {
      void chrome.runtime.sendMessage('open');
      window.close();
    };
    return;
  }
  if (!info.paired) {
    status.textContent = 'Enter this code in Settings on this tab within two minutes.';
    button.textContent = info.pin;
    button.disabled = true;
    return;
  }
  status.textContent = info.summary;
  button.disabled = false;
  button.textContent = info.running ? 'Cancel import' : 'Sync Zepto';
  button.onclick = async () => {
    await send(info.running ? 'cancel' : 'sync');
    window.close();
  };
  if (info.running) setTimeout(update, 1200);
}
void update();
export {};
