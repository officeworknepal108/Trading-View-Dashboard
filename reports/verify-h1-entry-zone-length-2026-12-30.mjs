import { analyzeMarketStructure } from '../src/services/marketStructure.ts';
import { h1ZoneNoEntryExpired } from '../src/services/h1ZoneTouchVisibility.ts';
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

  const zones = analyzeMarketStructure(candles.H1, { allowSupplyDemand: true,
    sourceBarSeconds: 3600, confirmationBarSeconds: 14400, zoneVisualBars: 30 }).zones;
  const zone = zones.filter(zone => zone.active && zone.status === 'valid' && !zone.isBuy
    && h1ZoneNoEntryExpired(zone, candles.M15, 900, now))
    .sort((a, b) => b.startTime - a.startTime)[0];
  assert.ok(zone, 'Captured fixture needs a touched H1 SELL zone older than five chart candles');
  const entry = candles.M15.at(-1).close;
  const record = { id: 'MT5:isolated-h1-zone', brokerTicket: 987654, mt5Managed: true,
    symbol: 'XAUUSD', zoneId: zone.id, zoneName: zone.name, zoneTimeframe: 'H1',
    source: 'ENGULFING', tradeStyle: 'SCALPING', signalTimeframe: 'M5', signalAt: now - 600,
    openedAt: now - 300, completedAt: now, result: 'open', direction: 'bearish', engulfingType: 'T1',
    entry, stopLoss: entry + 5, takeProfit: entry - 25, riskPips: 50, rewardRisk: 5,
    zoneExitMode: 'STAGED_1R_3R_ZONE',
    zoneEntry: { id: zone.id, name: zone.name, timeframe: 'H1', bottom: zone.bottom,
      top: zone.top, startTime: zone.startTime, knownAt: now - 300 } };
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `
    const journalRecord = ${JSON.stringify(record)};
    const baseFetch = window.fetch;
    window.fetch = async (input, options) => {
      const url = new URL(typeof input === 'string' ? input : input.url, location.href);
      if (url.pathname.includes('/journal/trades')) return Response.json({ ok: true, trades: [journalRecord] });
      const response = await baseFetch(input, options);
      if (url.pathname === '/api/mt5/status') {
        const payload = await response.json();
        payload.config.scalpingEnabled = true; payload.config.abhi15OneEnabled = true;
        return Response.json(payload);
      }
      return response;
    };
  ` });
  await call('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  await waitFor(`!!document.querySelector('[data-testid="active-h1-entry-zone"]')`, 'Active H1 entry zone');
  await evaluate(`(() => {
    const container = document.getElementById('root');
    const rootKey = Object.keys(container).find(key => key.startsWith('__reactContainer$'));
    const stack = [container[rootKey].stateNode.current];
    while (stack.length) {
      const fiber = stack.pop();
      if (fiber.child) stack.push(fiber.child);
      if (fiber.sibling) stack.push(fiber.sibling);
      let hook = fiber.memoizedState;
      while (hook && typeof hook === 'object') {
        const value = hook.memoizedState?.current;
        if (value && typeof value.timeScale === 'function') window.__zoneTestChart = value;
        if (value && typeof value.data === 'function' && value.seriesType?.() === 'Candlestick') window.__zoneTestSeries = value;
        hook = hook.next;
      }
    }
    if (!window.__zoneTestChart || !window.__zoneTestSeries) throw Error('Chart API not found in isolated test');
  })()`);
  const results = [];
  for (const futureBars of [100, 160]) {
    await evaluate(`(() => {
      const length = window.__zoneTestSeries.data().length;
      window.__zoneTestChart.timeScale().setVisibleLogicalRange({ from: length - 120, to: length + ${futureBars} });
    })()`);
    await pause(500);
    const view = await evaluate(`(() => {
      const box = document.querySelector('[data-testid="active-h1-entry-zone"]');
      const chart = window.__zoneTestChart;
      const lastIndex = window.__zoneTestSeries.data().length - 1;
      const expected = chart.timeScale().logicalToCoordinate(lastIndex + 30);
      return { futureBars: ${futureBars}, actualRight: parseFloat(box.style.left) + parseFloat(box.style.width),
        expectedRight: expected, chartRight: chart.options().width - 72, label: box.textContent };
    })()`);
    assert.ok(Math.abs(view.actualRight - view.expectedRight) < 1, JSON.stringify(view));
    assert.ok(view.actualRight < view.chartRight - 40, 'Zone must stop before the viewport edge: ' + JSON.stringify(view));
    results.push(view);
  }
  assert.equal(errors.length, 0, JSON.stringify(errors));
  const output = { passed: true, extensionBars: 30, views: results, browserErrors: errors };
  fs.writeFileSync('reports/h1-entry-zone-length-2026-12-30.json', JSON.stringify(output, null, 2));
  const shot = await call('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('reports/h1-entry-zone-length-2026-12-30.png', Buffer.from(shot.data, 'base64'));
  console.log(JSON.stringify(output));
  await Promise.race([call('Browser.close'), pause(1000)]);
} finally { ws?.close(); browser.kill(); server.close(); }
