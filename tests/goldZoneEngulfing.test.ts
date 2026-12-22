import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { seedDashboardSession } from './helpers/dashboardSession';
import { analyzeMarketStructure, type StructureCandle as Bar, type StructureZone } from '../src/services/marketStructure';
import { findGoldScalpingCandleSignal, goldScalpingRiskAllocation, goldScalpingEntryLevels,
  goldScalpingH1TrendAt, selectGoldScalpingPortfolio, resolveGoldScalpingTrade } from '../src/services/goldScalping';

const SESSION = Date.UTC(2026, 11, 23) / 1000;
const bar = (offset: number, open: number, high: number, low: number, close: number): Bar =>
  ({ time: SESSION + offset, open, high, low, close, complete: true });
const zone = (updates: Partial<StructureZone> = {}): StructureZone => ({
  id: 'zone-a', name: 'TJL2', category: 'mg', isBuy: true, startTime: 0,
  activeFromTime: 0, endTime: 90000, bottom: 100, top: 103, active: true, status: 'valid', ...updates,
});
// Confirmation does not sweep the first low. Type 1 must still qualify.
const t1 = [bar(60, 102, 102.2, 100.5, 101), bar(120, 100.9, 103.1, 100.7, 102.9)];
const mirror = (bars: Bar[]) => bars.map(b => ({ ...b,
  open: 203 - b.open, close: 203 - b.close, high: 203 - b.low, low: 203 - b.high }));

test('preferred zones use full risk; DB/DT and liquidity labels alone do not count as Fib', () => {
  for (const name of ['TJL2', 'QML', 'QML A+', 'QML A++'] as const)
    assert.equal(goldScalpingRiskAllocation(zone({ name })), 1);
  for (const name of ['TJL1', 'DB', 'DT', 'SUPPLY', 'DEMAND', 'SBR', 'RBS'] as const) {
    assert.equal(goldScalpingRiskAllocation(zone({ name })), .5, name);
    assert.equal(goldScalpingRiskAllocation(zone({ name, fibStatus: 'a-plus', fibBand: 'deep' })), 1, name);
  }
  assert.equal(goldScalpingRiskAllocation(zone({ name: 'DBD', majorLiquidity: true })), .5);
  assert.equal(goldScalpingRiskAllocation(zone({ name: 'TJL1', fibStatus: 'a-plus',
    fibBand: 'deep', fibZeroTime: 600 }), 180), .5);
  for (const metadata of [
    { swingFibStatus: 'a-plus', swingFibBand: '0.5-0.618' },
    { dayFibStatus: 'a-plus', dayFibBand: '0.71-0.79' },
    { h1SwingFibStatus: 'aligned', h1SwingFibBand: '0.5-0.618' },
  ] as const) assert.equal(goldScalpingRiskAllocation(zone({ name: 'TJL1', ...metadata })), 1);
});

test('first T1 can qualify without a sweep; inactive or untradeable zones cannot', () => {
  assert.equal(findGoldScalpingCandleSignal(zone(), 'M15', t1)?.time, SESSION + 120);
  assert.equal(findGoldScalpingCandleSignal(zone({ isBuy: false }), 'M15', mirror(t1))?.type, 'T1');
  assert.equal(findGoldScalpingCandleSignal(zone({ tradeable: false }), 'M15', t1), undefined);
  assert.equal(findGoldScalpingCandleSignal(zone({ active: false }), 'M15', t1), undefined);
  const later = [...t1, bar(180, 103, 103.2, 102, 102.2), bar(240, 102, 104, 102, 103.8)];
  assert.equal(findGoldScalpingCandleSignal(zone(), 'M15', later)?.time, SESSION + 120);
});

test('60-pip zones require midpoint or deeper on both routes and sides', () => {
  const wide = zone({ bottom: 97, top: 103 });
  assert.equal(findGoldScalpingCandleSignal(wide, 'M15', t1), undefined);
  const deep = [{ ...t1[0], low: 100 }, t1[1]];
  assert.equal(findGoldScalpingCandleSignal(wide, 'M15', deep)?.type, 'T1');
  assert.equal(findGoldScalpingCandleSignal(wide, 'H1', deep.map(b => ({ ...b, time: SESSION + (b.time - SESSION) * 5 })))?.timeframe, 'M5');
  assert.equal(findGoldScalpingCandleSignal(zone({ bottom: 100, top: 106, isBuy: false }),
    'M15', mirror(deep))?.type, 'T1');
});

test('T2 and T3 retain their existing pattern definitions', () => {
  const t2 = [bar(60, 112, 113, 109, 110), bar(120, 110, 112, 108, 111),
    bar(180, 109, 114, 108.5, 113.5)];
  const t3 = [...t2.slice(0, 2), bar(180, 111, 113, 110, 112.8)];
  const source = zone({ bottom: 108, top: 113 });
  assert.equal(findGoldScalpingCandleSignal(source, 'M15', t2)?.type, 'T2');
  assert.equal(findGoldScalpingCandleSignal(source, 'M15', t3)?.type, 'T3');
});

test('weak, forming, noncontiguous, pre-activation and outside-session confirmations are rejected', () => {
  assert.equal(findGoldScalpingCandleSignal(zone(), 'M15', [t1[0],
    { ...t1[1], open: 102, low: 101, high: 103.4 }]), undefined);
  assert.equal(findGoldScalpingCandleSignal(zone(), 'M15', [t1[0], { ...t1[1], complete: false }]), undefined);
  assert.equal(findGoldScalpingCandleSignal(zone(), 'M15', [t1[0], { ...t1[1], time: SESSION + 180 }]), undefined);
  assert.equal(findGoldScalpingCandleSignal(zone({ activeFromTime: SESSION + 180 }), 'M15', t1), undefined);
  assert.equal(findGoldScalpingCandleSignal(zone(), 'M15', t1.map(b => ({ ...b, time: b.time + 3 * 3600 }))), undefined);
});

test('whole-pattern stop uses 5/8 pips and next open is never replaced by a capped limit', () => {
  for (const [tf, seconds, buffer] of [['M15', 60, .5], ['H1', 300, .8]] as const) {
    const bars = [...t1.map((b, i) => ({ ...b, time: SESSION + (i + 1) * seconds })),
      bar(3 * seconds, 110, 110, 110, 110)];
    const signal = findGoldScalpingCandleSignal(zone(), tf, bars)!;
    assert.ok(signal);
    const trade = goldScalpingEntryLevels(zone(), tf, bars, signal)!;
    assert.equal(trade.entry, 110);
    assert.equal(trade.stopLoss, 100.5 - buffer);
    assert.equal(trade.takeProfit, 110 + 3 * (110 - trade.stopLoss));
    assert.equal(trade.pendingAtCreation, false);
    assert.equal(trade.zoneRiskMultiplier, 1);
    assert.equal(goldScalpingEntryLevels(zone(), tf, bars.slice(0, 2), signal), undefined);
    assert.equal(goldScalpingEntryLevels(zone(), tf, [...bars.slice(0, 2),
      { ...bars[2], time: bars[2].time + seconds }], signal), undefined);
    const sell = goldScalpingEntryLevels(zone({ isBuy: false }), tf, mirror(bars),
      { ...signal, direction: 'bearish' })!;
    assert.equal(sell.stopLoss, 102.5 + buffer);
  }
});

test('H1 direction excludes the unfinished H1 and future prices', () => {
  const h1 = Array.from({ length: 30 }, (_, i) => bar(i * 3600,
    100 + i % 6, 102 + i % 6, 99 + i % 6, 101 + i % 6));
  const expected = analyzeMarketStructure(h1, { allowSupplyDemand: true,
    sourceBarSeconds: 3600, confirmationBarSeconds: 14400, zoneVisualBars: 30 }).trend;
  assert.equal(goldScalpingH1TrendAt([...h1, bar(30 * 3600, 100, 10000, 1, 9999)], SESSION + 30 * 3600 + 60), expected);
  assert.equal(findGoldScalpingCandleSignal(zone(), 'M15', t1, []), undefined);
  assert.equal(findGoldScalpingCandleSignal(zone(), 'M15', t1, () => 'bearish'), undefined);
  const later = [...t1, ...t1.map(b => ({ ...b, time: b.time + 180 }))];
  assert.equal(findGoldScalpingCandleSignal(zone(), 'M15', later,
    at => at >= SESSION + 360 ? 'bullish' : 'bearish')?.time, SESSION + 300);
});

test('one position across both routes; a used zone cannot enter again after closing', () => {
  const signal = findGoldScalpingCandleSignal(zone(), 'M15', t1)!;
  const trade = goldScalpingEntryLevels(zone(), 'M15', [...t1, bar(180, 103, 103, 103, 103)], signal)!;
  const row = (id: string, at: number, end: number | undefined, tf: 'M15' | 'H1' = 'M15') => ({
    zone: zone({ id }), zoneTimeframe: tf, trade: { ...trade, calculatedAt: at, resolvedAt: end },
  });
  const selected = selectGoldScalpingPortfolio([row('a', 100, 200), row('b', 150, 210, 'H1'),
    row('a', 300, 400), row('c', 300, undefined, 'H1'), row('d', 600, 700)]);
  assert.deepEqual(selected.map(r => r.zone.id), ['a', 'c']);
});

test('explicit exit choices produce correct whole-position R and preserve uncertain ordering', () => {
  const signal = findGoldScalpingCandleSignal(zone(), 'M15', t1)!;
  const source = goldScalpingEntryLevels(zone(), 'M15', [...t1, bar(180, 103, 103, 103, 103)], signal)!;
  const base = { ...source, entry: 100, stopLoss: 99, takeProfit: 103, riskFree: 101,
    riskPips: 10, filledAt: SESSION + 180, result: undefined, resolvedAt: undefined };
  const reachedOneR = [bar(180, 100, 100, 100, 100), bar(240, 101, 101.2, 101, 101.1)];
  for (const [mode, expected] of [['FULL_3R', 3], ['HALF_1R_BE', 2]] as const) {
    const tp = resolveGoldScalpingTrade({ ...base, zoneExitMode: mode },
      [...reachedOneR, bar(300, 103, 103, 103, 103)]);
    assert.equal(tp.result, 'tp'); assert.equal(tp.realizedReturnR, expected);
  }
  const be = resolveGoldScalpingTrade({ ...base, zoneExitMode: 'HALF_1R_BE' },
    [...reachedOneR, bar(300, 100, 100, 100, 100)]);
  assert.equal(be.result, 'rf'); assert.equal(be.realizedReturnR, .5);
  const sl = resolveGoldScalpingTrade({ ...base, zoneExitMode: 'FULL_3R' },
    [...reachedOneR, bar(300, 99, 99, 99, 99)]);
  assert.equal(sl.result, 'sl'); assert.equal(sl.realizedReturnR, -1);
  const ambiguous = resolveGoldScalpingTrade({ ...base, zoneExitMode: 'HALF_1R_BE' },
    [bar(180, 100, 103, 99, 100)]);
  assert.equal(ambiguous.result, undefined); assert.equal(ambiguous.zoneOutcomeUncertain, true);
  const gap = resolveGoldScalpingTrade({ ...base, zoneExitMode: 'FULL_3R' },
    [bar(180, 100, 100, 100, 100), bar(300, 103, 103, 103, 103)]);
  assert.equal(gap.result, undefined);
  const sell = resolveGoldScalpingTrade({ ...base, entry: 103, stopLoss: 104, takeProfit: 100,
    riskFree: 102, signal: { ...signal, direction: 'bearish' }, zoneExitMode: 'HALF_1R_BE' },
    mirror([...reachedOneR, bar(300, 103, 103, 103, 103)]));
  assert.equal(sell.result, 'tp'); assert.equal(sell.realizedReturnR, 2);
});

test('exit selection starts unset, persists through the API and is shared across terminal profiles', async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'gold-zone-test-'));
  const cookie = await seedDashboardSession(workspace);
  const port = await new Promise<number>((resolve, reject) => {
    const listener = createServer(); listener.on('error', reject);
    listener.listen(0, '127.0.0.1', () => {
      const address = listener.address(); assert.ok(address && typeof address !== 'string');
      listener.close(() => resolve(address.port));
    });
  });
  const base = `http://127.0.0.1:${port}`;
  const noNetwork = `data:text/javascript,${encodeURIComponent(`globalThis.fetch = () => Promise.reject(new Error('External network disabled in zone test'));`)}`;
  const child = spawn(process.execPath, ['--import', new URL('../node_modules/tsx/dist/loader.mjs', import.meta.url).href,
    '--import', noNetwork, fileURLToPath(new URL('../server.ts', import.meta.url))], {
    cwd: workspace, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port), NODE_ENV: 'production', AUTH_PUBLIC_URL: base,
      MT5_BRIDGE_TOKEN: 'isolated-zone-test-token' },
  });
  let output = ''; child.stdout.on('data', c => { output += c; }); child.stderr.on('data', c => { output += c; });
  const request = (route: string, body?: unknown) => fetch(base + route, {
    method: body === undefined ? 'GET' : 'PUT',
    headers: { Cookie: cookie, Origin: base, 'Content-Type': 'application/json', Authorization: 'Bearer isolated-zone-test-token' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  try {
    let status: any;
    for (let attempt = 0; attempt < 100; attempt++) {
      if (child.exitCode !== null) assert.fail(output);
      try { const response = await request('/api/mt5/status'); if (response.ok) { status = await response.json(); break; } } catch {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(status, output);
    assert.equal(status.config.zoneEngulfingExitMode, undefined);
    for (const mode of ['FULL_3R', 'HALF_1R_BE']) {
      const response = await request('/api/mt5/config', { zoneEngulfingExitMode: mode });
      assert.equal(response.status, 200, await response.clone().text());
      const primary = await (await request('/api/mt5/status')).json();
      assert.equal(primary.config.zoneEngulfingExitMode, mode);
      const secondary = await (await request('/api/mt5/status?terminal=secondary')).json();
      assert.equal(secondary.config.zoneEngulfingExitMode, mode);
    }
  } finally {
    const stopped = new Promise<void>(resolve => { if (child.exitCode !== null) resolve(); else child.once('exit', () => resolve()); });
    child.kill(); await stopped;
    assert.ok(path.resolve(workspace).startsWith(path.resolve(tmpdir()) + path.sep + 'gold-zone-test-'));
    await rm(workspace, { recursive: true, force: true });
  }
});
