import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';

// Interactive local browser preview. Commands are supplied one at a time by the operator.
const port = 10000 + Math.floor(Math.random() * 10000);
await mkdir('artifacts', { recursive: true });
const browser = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-extensions', '--no-first-run',
  `--remote-debugging-port=${port}`, `--user-data-dir=${resolve('.browser-profile', `manual-${Date.now()}`)}`,
], { stdio: 'ignore', windowsHide: true });
let endpoint;
for (let i = 0; i < 50; i++) {
  try { endpoint = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; }
  catch { await new Promise(resolve => setTimeout(resolve, 150)); }
}
if (!endpoint) { browser.kill(); throw Error('미리보기 브라우저 연결 실패'); }
const socket = new WebSocket(endpoint.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
const pending = new Map(); let next = 0;
socket.onmessage = event => {
  const message = JSON.parse(event.data);
  if (message.method === 'Runtime.exceptionThrown') console.log(JSON.stringify({ browserError: message.params.exceptionDetails }));
  if (pending.has(message.id)) {
    const item = pending.get(message.id); pending.delete(message.id); clearTimeout(item.timer);
    message.error ? item.reject(Error(JSON.stringify(message.error))) : item.resolve(message.result);
  }
};
function send(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const id = ++next;
    const timer = setTimeout(() => { pending.delete(id); reject(Error(`시간 초과: ${method}`)); }, 15000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
}
const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
let { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const tabs = [{ targetId, sessionId }];
const command = (method, params) => send(method, params, sessionId);
await command('Runtime.enable'); await command('Page.enable');
async function evaluate(expression) {
  const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}
await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
await command('Page.navigate', { url: 'http://127.0.0.1:4173/' });
console.log('수동 미리보기 준비 완료');
const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of lines) {
  if (!line.trim()) continue;
  try {
    const request = JSON.parse(line);
    if (request.action === 'evaluate') console.log(JSON.stringify(await evaluate(request.expression)));
    else if (request.action === 'click') {
      const point = await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(request.selector)}); e.scrollIntoView({block:'center'}); const r = e.getBoundingClientRect(); return { x: r.x+r.width/2, y:r.y+r.height/2 }; })()`);
      await command('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await command('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
      console.log('누르기 완료');
    } else if (request.action === 'size') {
      await command('Emulation.setDeviceMetricsOverride', { width: request.width, height: request.height, deviceScaleFactor: 1, mobile: request.width < 700 });
      console.log('화면 크기 변경 완료');
    } else if (request.action === 'screenshot') {
      const { data } = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: request.fullPage ?? false });
      const path = resolve('artifacts', request.name || 'manual-preview.png');
      await writeFile(path, Buffer.from(data, 'base64')); console.log(path);
    } else if (request.action === 'newTab') {
      const target = await send('Target.createTarget', { url: 'http://127.0.0.1:4173/' });
      const attached = await send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
      tabs.push({ targetId: target.targetId, sessionId: attached.sessionId }); sessionId = attached.sessionId;
      await command('Runtime.enable'); await command('Page.enable');
      console.log(`탭 ${tabs.length - 1} 선택`);
    } else if (request.action === 'switchTab') {
      const tab = tabs[request.index]; sessionId = tab.sessionId;
      await send('Target.activateTarget', { targetId: tab.targetId }); console.log(`탭 ${request.index} 선택`);
    } else if (request.action === 'closeTab') {
      await send('Target.closeTarget', { targetId: tabs[request.index].targetId });
      tabs.splice(request.index, 1); sessionId = tabs[0].sessionId; console.log('탭 닫기 완료');
    } else if (request.action === 'command') { console.log(JSON.stringify(await command(request.method, request.params || {}))); }
    else if (request.action === 'reload') { await command('Page.reload'); console.log('새로고침 완료'); }
    else if (request.action === 'close') { await send('Browser.close'); break; }
  } catch (error) { console.log(JSON.stringify({ error: error.message })); }
}
socket.close(); browser.kill(); process.exit(0);
