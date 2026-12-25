// Only in the isolated network namespace. The native app starts in restricted mode.
import { setTimeout as pause } from 'node:timers/promises';
if (process.cwd() !== '/work' || process.env.HOME !== '/tmp/home') throw Error('Run inside the pilot sandbox only');
let page;
for (let i = 0; i < 250 && !page; i++) {
  await pause(100);
  try {
    const pages = await (await fetch('http://127.0.0.1:9297/json/list')).json();
    page = pages.find(p => p.url.startsWith('app://obsidian.md/'));
  } catch { /* still starting */ }
}
if (!page) throw Error('Obsidian startup');
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let id = 0;
function evaluate(expression) {
  return new Promise(resolve => {
    socket.onmessage = event => {
      const response = JSON.parse(event.data);
      if (response.id === id) resolve(response);
    };
    socket.send(JSON.stringify({ id: ++id, method: 'Runtime.evaluate', params: {
      awaitPromise: true, returnByValue: true, expression,
    } }));
  });
}
try {
  // Electron can replace the initial document. Poll only the read-only readiness probe.
  for (let i = 0; ; i++) {
    const ready = await evaluate('Boolean(window.app?.workspace?.layoutReady)');
    if (ready.result?.result?.value === true) break;
    if (i >= 200) throw Error('layout readiness');
    await pause(100);
  }
  const { result, error } = await evaluate(`(async () => {
    if (app.vault.adapter.basePath !== '/tmp/vault') throw Error('wrong vault');
    if (!app.plugins.isEnabled()) await app.plugins.setEnable(true);
    for (const id of ['ai-knowledge-hub', 'observer']) {
      if (!app.plugins.plugins[id]) await app.plugins.enablePlugin(id);
      if (!app.plugins.plugins[id]) throw Error('missing plugin ' + id);
    }
    return true;
  })()`);
  if (result?.result?.value !== true) throw Error(error?.message || result?.exceptionDetails?.exception?.description || 'enablement');
} finally { socket.close(); }
