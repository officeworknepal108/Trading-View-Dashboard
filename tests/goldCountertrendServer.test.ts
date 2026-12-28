import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { seedDashboardSession } from './helpers/dashboardSession';
import { countertrendFeedPreload } from './helpers/countertrendFeed';
import { GOLD_COUNTERTREND_WAIT } from '../src/services/goldCountertrend';

test('server enqueue and bridge claim block the countertrend BUY without modifying an existing position', async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'gold-countertrend-test-'));
  const port = await new Promise<number>((resolve, reject) => {
    const listener = createServer(); listener.on('error', reject);
    listener.listen(0, '127.0.0.1', () => {
      const address = listener.address(); assert.ok(address && typeof address !== 'string');
      listener.close(() => resolve(address.port));
    });
  });
  const dataPath = path.join(workspace, 'data'); await mkdir(dataPath);
  const cookie = await seedDashboardSession(workspace);
  const now = Math.floor(Date.now() / 1000);
  const account = { bridgeId: 'test-bridge', account: '123', server: 'Test-Broker', brokerSymbol: 'GOLD' };
  const candidate = { id: 'countertrend-buy', symbol: 'XAUUSD', source: 'ENGULFING', tradeStyle: 'INTRADAY',
    zoneName: 'Internal QML', zoneTimeframe: 'M15', signalTimeframe: 'M15', direction: 'BUY', orderType: 'LIMIT',
    engulfingType: 'T4', signalAt: now - 900, calculatedAt: now,
    entry: 3597.1495, stopLoss: 3579.675, takeProfit: 3633.9, riskFree: 3633.9,
    riskPips: 174.745, rewardRisk: (3633.9 - 3597.1495) / (3597.1495 - 3579.675),
    expiresAt: now + 600 };
  let output = '';
  const child = spawn(process.execPath, ['--import', new URL('../node_modules/tsx/dist/loader.mjs', import.meta.url).href,
    '--import', countertrendFeedPreload('bearish'), fileURLToPath(new URL('../server.ts', import.meta.url))], {
    cwd: workspace, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), NODE_ENV: 'production', MT5_BRIDGE_TOKEN: 'isolated-countertrend-token',
      AUTH_PUBLIC_URL: `http://127.0.0.1:${port}` },
  });
  child.stdout.on('data', chunk => { output += chunk.toString(); });
  child.stderr.on('data', chunk => { output += chunk.toString(); });
  const base = `http://127.0.0.1:${port}`;
  const request = (route: string, body?: unknown) => fetch(`${base}${route}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer isolated-countertrend-token', Cookie: cookie, Origin: base },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) {
      try { ready = (await request('/api/mt5/status')).ok; } catch { /* Wait for isolated server. */ }
      if (ready) break;
      if (child.exitCode !== null) throw new Error(output);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready, output);
    const risk = { available: true, date: '2026-12-28', startingBalance: 10000, limitPercent: 2,
      limitMoney: 200, realizedLossMoney: 0, floatingLossMoney: 0, usedMoney: 0, usedPercent: 0,
      remainingMoney: 200, remainingPercent: 2, reservedRiskMoney: 0, availableRiskMoney: 200,
      availableRiskPercent: 2, limitReached: false, riskUnbounded: false };
    assert.equal((await request('/api/mt5/heartbeat', { ...account, terminalConnected: true, symbolResolved: true,
      balance: 10000, equity: 10000, positions: [], dailyRisk: risk })).status, 200);
    const status = await (await request('/api/mt5/status')).json();
    await writeFile(path.join(dataPath, 'mt5-automation.json'), JSON.stringify({ ...status.config,
      enabled: true, dryRun: true, tradingTimeEnabled: false, signalMaxAgeSeconds: 3600 }));
    assert.equal((await request('/api/mt5/market-data', { ...account, symbol: account.brokerSymbol, timeframe: 'M1',
      candles: Array.from({ length: 10 }, (_, i) => ({ time: now - (9 - i) * 60, open: 3590,
        high: 3591, low: 3589, close: 3590, volume: 1000, complete: i < 9 })) })).status, 202);
    const response = await request('/api/mt5/signals', candidate);
    assert.equal(response.ok, false);
    assert.equal((await response.json()).error, GOLD_COUNTERTREND_WAIT);

    const active = { ...candidate, ...account, id: 'existing-position', status: 'ACTIVE', openedAt: now - 10,
      createdAt: now, updatedAt: now, brokerTicket: 77 };
    const queued = { ...candidate, ...account, status: 'QUEUED', createdAt: now, updatedAt: now };
    const trendSell = { ...queued, id: 'trend-sell', direction: 'SELL', entry: 3590,
      stopLoss: 3600, takeProfit: 3570, riskFree: 3580, zoneId: 'other-zone' };
    const signalsFile = path.join(dataPath, 'mt5-signals.json');
    await writeFile(signalsFile, JSON.stringify({ signals: [queued, active, trendSell] }));
    const claim = await (await request('/api/mt5/signals/claim', account)).json();
    assert.equal(claim.signal?.direction, 'SELL', JSON.stringify(claim));
    assert.equal(claim.signal?.zoneId, trendSell.zoneId);
    const saved = JSON.parse(await readFile(signalsFile, 'utf8')).signals;
    const rejected = saved.find((s: { direction: string; status: string }) => s.direction === 'BUY' && s.status === 'REJECTED');
    assert.ok(rejected);
    assert.equal(rejected.message, GOLD_COUNTERTREND_WAIT);
    assert.deepEqual(saved.find((s: { id: string }) => s.id === active.id), active);
  } finally {
    const exited = new Promise<void>(resolve => child.once('exit', () => resolve()));
    child.kill();
    if (child.exitCode === null) await exited;
    const cleanupPath = path.resolve(workspace);
    assert.ok(cleanupPath.startsWith(`${path.resolve(tmpdir())}${path.sep}`)
      && path.basename(cleanupPath).startsWith('gold-countertrend-test-'));
    await rm(cleanupPath, { recursive: true, force: true });
  }
});
