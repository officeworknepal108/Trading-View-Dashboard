import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { isTradeStyleEnabled, mt5SignalDisabledReason, mt5StrategyRiskPercent } from '../src/services/mt5Automation';
import { isAbhi15OneTrade } from '../src/services/scalpingControls';
import { seedDashboardSession } from './helpers/dashboardSession';

const abhi = { symbol: 'XAUUSD', tradeStyle: 'SCALPING', source: 'ENGULFING',
  zoneTimeframe: 'M15', signalTimeframe: 'M1' } as const;
const abhiH1M5 = { ...abhi, zoneTimeframe: 'H1', signalTimeframe: 'M5' } as const;

test('Abhi 15/1 selection is independent of Scalping, while global timeframe restrictions still apply', () => {
  for (const scalpingEnabled of [false, true]) for (const abhi15OneEnabled of [false, true]) {
    const config = { scalpingEnabled, abhi15OneEnabled, intradayEnabled: false,
      scalpingEngulfingTimeframes: [] as const, enabledTimeframes: ['M1', 'M15', 'M5', 'H1'] as const };
    assert.equal(isTradeStyleEnabled(config, abhi), abhi15OneEnabled);
    assert.equal(mt5SignalDisabledReason(config, abhi), abhi15OneEnabled ? undefined : 'Abhi 15/1 Strategy automatic trading is disabled.');
    assert.match(mt5SignalDisabledReason({ ...config, enabledTimeframes: ['M15'] }, abhi)!, /M1 entry automatic trading is disabled/);
    assert.equal(isTradeStyleEnabled(config, abhiH1M5), abhi15OneEnabled);
    assert.equal(mt5SignalDisabledReason({ ...config, enabledTimeframes: ['H1'] }, abhiH1M5)?.includes('M5 entry'), true);
    assert.equal(isTradeStyleEnabled(config, { ...abhi, tradeStyle: 'SCALP_1_1' }), false);
  }
  assert.equal(isAbhi15OneTrade({ ...abhi, symbol: 'EURUSD' }), false);
  assert.equal(isAbhi15OneTrade({ ...abhi, source: 'MTF' }), false);
  assert.equal(isAbhi15OneTrade(abhiH1M5), true);
  assert.equal(isAbhi15OneTrade({ ...abhiH1M5, source: 'MTF' }), false);
  assert.equal(isTradeStyleEnabled({ scalpingEnabled: true, intradayEnabled: false }, abhi), true);
  assert.equal(isTradeStyleEnabled({ scalpingEnabled: false, intradayEnabled: false }, abhi), false);
});

test('Abhi 15/1 risk starts from legacy Scalping risk and then varies independently', () => {
  assert.equal(mt5StrategyRiskPercent({ scalpingRiskPercent: .5 }, 'ABHI_15_1'), .5);
  const config = { riskPercent: .25, scalpingRiskPercent: 2, abhi15OneRiskPercent: .5,
    intradayRiskPercent: 1, scalpOneToOneRiskPercent: .75 };
  assert.equal(mt5StrategyRiskPercent(config, 'ABHI_15_1'), .5);
  assert.equal(mt5StrategyRiskPercent({ ...config, scalpingRiskPercent: 5 }, 'ABHI_15_1'), .5);
  assert.equal(mt5StrategyRiskPercent(config, 'SCALPING'), 2);
  assert.equal(mt5StrategyRiskPercent(config, 'INTRADAY'), 1);
  assert.equal(mt5StrategyRiskPercent(config, 'SCALP_1_1'), .75);
});

test('Abhi 15/1 controls migrate, save, remain independent, and survive a server restart', async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'abhi-controls-'));
  const port = await new Promise<number>((resolve, reject) => {
    const listener = createServer(); listener.on('error', reject);
    listener.listen(0, '127.0.0.1', () => {
      const address = listener.address(); assert.ok(address && typeof address !== 'string');
      listener.close(() => resolve(address.port));
    });
  });
  await mkdir(path.join(workspace, 'data'));
  await writeFile(path.join(workspace, 'data/mt5-automation.json'), JSON.stringify({
    enabled: false, dryRun: true, scalpingEnabled: false, scalpingRiskPercent: .5,
  }));
  const cookie = await seedDashboardSession(workspace);
  let output = '';
  const base = `http://127.0.0.1:${port}`;
  const launch = () => {
    const child = spawn(process.execPath, ['--import', new URL('../node_modules/tsx/dist/loader.mjs', import.meta.url).href,
      fileURLToPath(new URL('../server.ts', import.meta.url))], { cwd: workspace, windowsHide: true,
      env: { ...process.env, PORT: String(port), NODE_ENV: 'production', MT5_BRIDGE_TOKEN: 'abhi-controls-test', AUTH_PUBLIC_URL: base },
      stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', chunk => { output += chunk; }); child.stderr.on('data', chunk => { output += chunk; });
    return child;
  };
  let child = launch();
  const request = async (route: string, body?: unknown) => {
    const response = await fetch(base + route, { method: body === undefined ? 'GET' : 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer abhi-controls-test', Cookie: cookie, Origin: base },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    assert.equal(response.status, 200, await response.clone().text()); return response.json();
  };
  const ready = async () => {
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw new Error(output);
      try { if ((await fetch(base + '/api/health')).ok) return; } catch { /* starting */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(output || 'Server failed to start');
  };
  const stop = async () => {
    if (child.exitCode !== null) return;
    const exit = new Promise<void>(resolve => child.once('exit', () => resolve())); child.kill(); await exit;
  };
  try {
    await ready();
    let config = (await request('/api/mt5/status')).config;
    assert.equal(config.abhi15OneEnabled, false); assert.equal(config.abhi15OneRiskPercent, .5);
    await request('/api/mt5/config', { abhi15OneEnabled: true, abhi15OneRiskPercent: 1.5 });
    await request('/api/mt5/config', { scalpingEnabled: false, scalpingRiskPercent: 3 });
    config = (await request('/api/mt5/status')).config;
    assert.equal(config.abhi15OneEnabled, true); assert.equal(config.abhi15OneRiskPercent, 1.5);
    assert.equal(config.scalpingEnabled, false); assert.equal(config.scalpingRiskPercent, 3);
    await request('/api/mt5/config?terminal=secondary', { abhi15OneRiskPercent: .25 });
    assert.equal((await request('/api/mt5/status')).config.abhi15OneRiskPercent, 1.5);
    assert.equal((await request('/api/mt5/status?terminal=secondary')).config.abhi15OneRiskPercent, .25);
    await request('/api/mt5/config', { abhi15OneEnabled: false });
    assert.equal((await request('/api/mt5/status')).config.scalpingEnabled, false);
    const persisted = JSON.parse(await readFile(path.join(workspace, 'data/mt5-automation.json'), 'utf8'));
    assert.equal(persisted.abhi15OneRiskPercent, 1.5); assert.equal(persisted.abhi15OneEnabled, false);
    await stop(); child = launch(); await ready();
    config = (await request('/api/mt5/status')).config;
    assert.equal(config.abhi15OneEnabled, false); assert.equal(config.abhi15OneRiskPercent, 1.5);
    assert.equal(config.scalpingRiskPercent, 3);
    assert.equal((await request('/api/mt5/status?terminal=secondary')).config.abhi15OneRiskPercent, .25);
    const accounts = (await request('/api/mt5/accounts')).accounts;
    assert.equal(accounts.find((a: { id: string }) => a.id === 'primary').abhi15OneRiskPercent, 1.5);
  } finally {
    await stop();
    const resolved = path.resolve(workspace);
    assert.equal(path.dirname(resolved), path.resolve(tmpdir()));
    assert.ok(path.basename(resolved).startsWith('abhi-controls-'));
    await rm(resolved, { recursive: true, force: true });
  }
});
