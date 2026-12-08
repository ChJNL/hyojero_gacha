import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const port = 10000 + Math.floor(Math.random() * 10000);
const artifacts = resolve('artifacts');
await mkdir(artifacts, { recursive: true });
const browser = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
  '--headless=new', '--disable-gpu', '--disable-extensions', '--disable-background-networking', '--no-first-run', '--no-default-browser-check', '--no-sandbox',
  `--remote-debugging-port=${port}`, `--user-data-dir=${resolve('.browser-profile', String(port))}`, 'about:blank',
], { stdio: 'ignore', windowsHide: true });
let socket;
try {
  let endpoint;
  for (let attempt = 0; attempt < 50; attempt++) {
    try { endpoint = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; }
    catch { await new Promise(resolve => setTimeout(resolve, 200)); }
  }
  assert.ok(endpoint, 'Chrome 디버깅 연결 실패');
  socket = new WebSocket(endpoint.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let counter = 0;
  const pending = new Map();
  const errors = [];
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
    if (message.id && pending.has(message.id)) {
      const entry = pending.get(message.id); pending.delete(message.id); clearTimeout(entry.timer);
      message.error ? entry.reject(Error(JSON.stringify(message.error))) : entry.resolve(message.result);
    }
  };
  function send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      const id = ++counter;
      const timer = setTimeout(() => { pending.delete(id); reject(Error(`시간 초과: ${method}`)); }, 30000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const command = (method, params = {}) => send(method, params, sessionId);
  await command('Page.enable'); await command('Runtime.enable');
  const evaluate = async expression => {
    const result = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const ready = async () => {
    for (let i = 0; i < 60; i++) {
      if (await evaluate("document.getElementById('save-status')?.textContent === '자동 저장 완료'")) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw Error('게임 초기화 실패');
  };
  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
  await command('Page.navigate', { url: 'http://127.0.0.1:4173/' });
  await ready();
  await evaluate("localStorage.clear(); location.reload()"); await ready();
  assert.equal(await evaluate("document.querySelectorAll('#collection-grid .character-card').length"), 20);
  assert.equal(await evaluate("document.getElementById('coins').textContent"), '1,000');
  await evaluate("document.getElementById('collect-button').click()");
  assert.equal(await evaluate("document.getElementById('coins').textContent"), '1,010');
  await evaluate("Math.random = () => 0; document.getElementById('draw-button').click()");
  assert.equal(await evaluate("document.getElementById('result-dialog').open"), true);
  assert.equal(await evaluate("document.querySelector('#result-cards h3').textContent"), '감자탕효제로');
  assert.equal(await evaluate("document.getElementById('coins').textContent"), '910');
  await evaluate("document.getElementById('close-result').click(); document.getElementById('owned-only').click()");
  assert.equal(await evaluate("document.querySelectorAll('#collection-grid .character-card').length"), 1);
  await evaluate("document.querySelector('[data-rarity=legend]').click()");
  assert.equal(await evaluate("document.querySelectorAll('.empty-collection').length"), 1);
  await evaluate("document.querySelector('[data-rarity=all]').click(); document.getElementById('owned-only').click(); document.getElementById('reduced-motion').click(); location.reload()");
  await ready();
  assert.equal(await evaluate("document.getElementById('coins').textContent"), '910');
  assert.equal(await evaluate("document.body.classList.contains('reduce-motion')"), true);
  await evaluate("document.getElementById('reduced-motion').click()");
  async function screenshot(name, fullPage = true) {
    await evaluate('new Promise(resolve => setTimeout(resolve, 550))');
    const { data } = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: fullPage });
    await writeFile(resolve(artifacts, name), Buffer.from(data, 'base64'));
  }
  await screenshot('desktop.png');
  for (const width of [375, 320]) {
    await command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: true });
    assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, `${width}px 가로 넘침`);
    await screenshot(`mobile-${width}.png`);
  }
  await evaluate("Math.random = () => 0.99; document.getElementById('draw-button').click()");
  assert.equal(await evaluate("document.querySelector('#result-cards h3').textContent"), '사실효제로가아니었던효제로');
  await screenshot('result-mobile.png', false);
  await evaluate("document.getElementById('close-result').click(); const s = JSON.parse(localStorage.getItem('hyojero-gacha-v1')); s.coins = 0; localStorage.setItem('hyojero-gacha-v1', JSON.stringify(s)); location.reload()");
  await ready();
  assert.equal(await evaluate("document.getElementById('draw-button').disabled"), true);
  await evaluate("for(let i=0;i<10;i++) document.getElementById('collect-button').click()");
  assert.equal(await evaluate("document.getElementById('draw-button').disabled"), false);
  await evaluate("localStorage.setItem('hyojero-gacha-v1', '{'); location.reload()");
  for (let i = 0; i < 30; i++) {
    if (await evaluate("document.getElementById('storage-warning')?.hidden === false")) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  await evaluate("document.getElementById('collect-button').click()");
  assert.equal(await evaluate("localStorage.getItem('hyojero-gacha-v1')"), '{');
  assert.equal(await evaluate("document.getElementById('save-status').textContent"), '자동 저장 중지');
  await evaluate("window.confirm = () => false; document.getElementById('reset-button').click()");
  assert.equal(await evaluate("localStorage.getItem('hyojero-gacha-v1')"), '{');
  await evaluate("window.confirm = () => true; document.getElementById('reset-button').click()");
  assert.equal(await evaluate("document.getElementById('coins').textContent"), '1,000');
  assert.equal(await evaluate("document.getElementById('storage-warning').hidden"), true);
  await evaluate(`(async () => {
    const { CHARACTERS } = await import('./js/characters.js');
    const s = JSON.parse(localStorage.getItem('hyojero-gacha-v1'));
    s.inventory = Object.fromEntries(CHARACTERS.map(c => [c.id, 1]));
    s.stats = { paidDraws: 20, totalDraws: 20 };
    localStorage.setItem('hyojero-gacha-v1', JSON.stringify(s));
    location.reload();
  })()`);
  await ready();
  assert.equal(await evaluate("document.getElementById('progress-percent').textContent"), '100%');
  assert.equal(await evaluate("document.getElementById('draw-cost').textContent"), '77 코인');
  assert.equal(await evaluate("document.querySelectorAll('.effect-row').length"), 7);
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
  await screenshot('complete-mobile.png');
  await evaluate("Math.random = () => 0; document.getElementById('draw-button').click()");
  assert.equal(await evaluate("document.querySelectorAll('#result-cards .character-card').length"), 2);
  assert.equal(await evaluate("document.getElementById('result-summary').textContent"), '77코인 사용 · 23코인 환급 · 무료 추가 뽑기 당첨!');
  assert.deepEqual(errors, [], '브라우저 실행 오류');
  console.log('브라우저 검증 통과: 클릭, 결과 창, 도감 필터, 저장 복원, 움직임 설정, 코인 부족, 손상 데이터 보존, 1440/375/320px 화면');
  await send('Browser.close');
} finally { if (socket) socket.close(); browser.kill(); }
