import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

// Isolated browser fixture: no live account, credentials, trading, or external data.
const captured = JSON.parse(fs.readFileSync('tests/fixtures/abhi-m15-fib-path-2026-11-25.json', 'utf8')).candles;
const now = captured.M15.at(-1).time + 900;
const aggregate = (bars, seconds) => {
  const result = new Map();
  for (const bar of bars) {
    const time = Math.floor(bar.time / seconds) * seconds;
    const prior = result.get(time);
    if (prior) {
      prior.high = Math.max(prior.high, bar.high); prior.low = Math.min(prior.low, bar.low);
      prior.close = bar.close; prior.volume += bar.volume ?? 0;
    } else result.set(time, { ...bar, time, volume: bar.volume ?? 0 });
  }
  return [...result.values()];
};
const candles = { M15: captured.M15.slice(-200), H1: captured.H1, H4: captured.H4,
  M30: aggregate(captured.M15.slice(-400), 1800), D: aggregate(captured.H4, 86400) };
candles.W = aggregate(candles.D, 604800);
const root = path.resolve('dist');
const server = http.createServer((req, res) => {
  const file = path.resolve(root, '.' + new URL(req.url, 'http://localhost').pathname.replace(/\/$/, '/index.html'));
  if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
  try {
    res.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' })[path.extname(file)] ?? 'application/octet-stream');
    res.end(fs.readFileSync(file));
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'abhi-refresh-check-'));
const browser = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
  `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore', windowsHide: true });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let ws;
try {
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; !fs.existsSync(portFile) && i < 100; i++) await pause(100);
  assert.ok(fs.existsSync(portFile), 'Headless browser unavailable');
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let sequence = 0;
  const pending = new Map(), errors = [];
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const waiter = pending.get(message.id); pending.delete(message.id);
      message.error ? waiter.reject(Error(JSON.stringify(message.error))) : waiter.resolve(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
  };
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const response = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (response.exceptionDetails) throw Error(JSON.stringify(response.exceptionDetails));
    return response.result.value;
  };
  await call('Runtime.enable'); await call('Page.enable');
  await call('Emulation.setDeviceMetricsOverride', { width: 1900, height: 1100, deviceScaleFactor: 1, mobile: false });
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `
    const fixture = ${JSON.stringify(candles)}, clock = ${now * 1000};
    const NativeDate = Date;
    window.Date = class extends NativeDate { constructor(...args) { super(...(args.length ? args : [clock])); } static now() { return clock; } };
    window.__scans = [];
    window.__scalpStarts = 0;
    window.__failScalpStartup = new URLSearchParams(location.search).has('failWorker');
    window.__injectedFailures = 0;
    const NativeWorker = Worker;
    window.Worker = class extends NativeWorker {
      constructor(url, options) {
        super(url, options);
        this.__scalp = String(url).includes('scalpOneToOne.worker');
        if (this.__scalp) window.__scalpStarts++;
        if (this.__scalp) this.addEventListener('message', ({ data }) => {
          window.__scans.push({ taskId: data.taskId, done: data.done, progress: data.progress,
            fills: data.fills?.length, records: data.records?.length, error: data.error });
        });
      }
      postMessage(message, ...args) {
        if (this.__scalp && window.__failScalpStartup) {
          window.__failScalpStartup = false;
          window.__injectedFailures++;
          setTimeout(() => this.onerror?.(new ErrorEvent('error', { message: 'Isolated startup failure' })), 0);
          return;
        }
        return super.postMessage(message, ...args);
      }
    };
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, options) => {
      const url = new URL(typeof input === 'string' ? input : input.url, location.href);
      if (url.origin !== location.origin) throw Error('External access blocked in refresh fixture');
      if (!url.pathname.startsWith('/api/')) return originalFetch(input, options);
      if (url.pathname === '/api/auth/me') return Response.json({ user: {
        id: 'isolated-refresh-test', username: 'Refresh fixture', role: 'admin', status: 'approved', verified: true, canAccess: true, createdAt: 1 } });
      if (url.pathname.includes('market-data')) {
        const tf = url.searchParams.get('granularity') || url.searchParams.get('timeframe') || 'M15';
        if (tf === 'H4') await new Promise(resolve => setTimeout(resolve, 600));
        return Response.json({ ok: true, symbol: 'XAUUSD', candles: fixture[tf] || [], source: 'Captured refresh fixture' });
      }
      if (url.pathname.includes('/journal/trades')) return Response.json({ ok: true, trades: [] });
      if (url.pathname === '/api/mt5/status') return Response.json({ ok: true, bridge: { connected: false }, positions: [],
        recentSignals: [], counts: {}, config: { enabled: false, dryRun: true, scalpingEnabled: false, abhi15OneEnabled: false,
          intradayEnabled: false, scalpOneToOneEnabled: false, bollingerM5Enabled: false, telegramMessagesEnabled: false,
          enabledTimeframes: ['M15'], pendingExpiryMinutes: 240, mtfLtfFibRequired: false } });
      return Response.json({ ok: false, error: 'Unused isolated fixture endpoint' });
    };
  ` });
  const waitFor = async (expression, label) => {
    const deadline = Date.now() + 90000;
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return;
      await pause(200);
    }
    throw Error(`${label}: ${JSON.stringify(await evaluate('({scans:window.__scans, text:document.body.innerText.slice(-3000)})'))}`);
  };
  const clickPrefix = prefix => evaluate(`(() => {
    const button = [...document.querySelectorAll('button')].find(element => element.textContent.trim().startsWith(${JSON.stringify(prefix)}));
    if (!button) throw Error('Missing button ' + ${JSON.stringify(prefix)}); button.click();
  })()`);
  await call('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  await waitFor(`window.__scans?.some(scan => scan.done) && window.__scans.some(scan => scan.fills > 0)`, 'Automatic initial history scan');
  await clickPrefix('INDICATORS'); await clickPrefix('ACCURACY TABLE OFF');
  await waitFor(`document.querySelector('.accuracy-panel')?.innerText.includes('CHART ARROWS')`, 'Arrow accuracy view');
  const counts = () => evaluate(`(() => {
    const text = document.querySelector('.accuracy-panel').innerText;
    const match = text.match(/trade accuracy · ([0-9]+) setups? · ([0-9]+) arrows?/i);
    return { setups: Number(match?.[1]), arrows: Number(match?.[2]) };
  })()`);
  await waitFor(`Number(document.querySelector('.accuracy-panel')?.innerText.match(/trade accuracy · ([0-9]+)/i)?.[1]) > 0`, 'Automatic arrows');
  const initial = await counts();
  assert.ok(initial.arrows > 0, JSON.stringify(initial));
  assert.equal(initial.setups, initial.arrows);
  await clickPrefix('ACCURACY TABLE ON');
  await evaluate(`document.querySelector('summary[aria-label="Entry arrow options"]').click()`);
  const toggle = () => evaluate(`(() => {
    const fieldset = document.querySelector('fieldset[aria-label="Shared history strategies"]');
    const label = [...fieldset.querySelectorAll('label')].find(element => element.textContent.includes('Abhi Scalp Logic'));
    label.querySelector('input').click();
  })()`);
  const beforeToggle = await evaluate('window.__scans.length');
  await toggle(); await pause(250); await toggle();
  await waitFor(`window.__scans.slice(${beforeToggle}).some(scan => scan.done)`, 'Toggled comparison scan');
  await clickPrefix('ACCURACY TABLE OFF');
  await pause(600);
  const afterToggle = await counts();
  assert.deepEqual(afterToggle, initial, 'Toggling must not reveal additional arrows after automatic refresh');
  const openAccuracyAfterLoad = async () => {
    await waitFor(`window.__scans?.some(scan => scan.done) && window.__scans.some(scan => scan.fills > 0)`, 'Reload history');
    await clickPrefix('INDICATORS'); await clickPrefix('ACCURACY TABLE OFF');
    await waitFor(`Number(document.querySelector('.accuracy-panel')?.innerText.match(/trade accuracy · ([0-9]+)/i)?.[1]) > 0`, 'Reload arrows');
    return counts();
  };
  await call('Page.reload', { ignoreCache: true });
  await pause(300);
  const afterRefresh = await openAccuracyAfterLoad();
  assert.deepEqual(afterRefresh, initial, 'Refreshing must automatically restore the same arrows');
  await call('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/?failWorker` });
  await pause(300);
  const afterRecovery = await openAccuracyAfterLoad();
  assert.deepEqual(afterRecovery, initial, 'A failed startup must recover without toggling');
  assert.equal(await evaluate('window.__injectedFailures'), 1);
  assert.equal(await evaluate('window.__scalpStarts'), 2);
  assert.equal(errors.length, 0, JSON.stringify(errors));
  const output = { passed: true, initial, afterToggle, afterRefresh, afterRecovery,
    recoveredStartupFailures: await evaluate('window.__injectedFailures'),
    workerErrors: await evaluate('window.__scans.filter(scan => scan.error)'), browserErrors: errors };
  fs.writeFileSync('reports/abhi-refresh-verification-2026-12-30.json', JSON.stringify(output, null, 2));
  console.log(JSON.stringify(output));
  await Promise.race([call('Browser.close'), pause(1000)]);
} finally {
  ws?.close(); browser.kill(); server.close();
}
