import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from 'node:net';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { seedDashboardSession } from './helpers/dashboardSession';
import { tradeToMt5Signal, applySignalOppositePositionTarget } from '../src/services/mt5Automation';
import { analyzeMarketStructure, type StructureCandle as Bar, type StructureZone } from '../src/services/marketStructure';
import { findGoldScalpingCandleSignal, goldScalpingRiskAllocation, goldScalpingEntryLevels,
  goldScalpingH1TrendAt, goldScalpingSetupWick, selectGoldScalpingPortfolio, resolveGoldScalpingTrade } from '../src/services/goldScalping';

const SESSION = Date.UTC(2026, 11, 23) / 1000;
const bar = (offset: number, open: number, high: number, low: number, close: number): Bar =>
  ({ time: SESSION + offset, open, high, low, close, complete: true });
const zone = (updates: Partial<StructureZone> = {}): StructureZone => ({
  id: 'zone-a', name: 'TJL2', category: 'mg', isBuy: true, startTime: 0,
  activeFromTime: SESSION + 60, endTime: 90000, bottom: 100, top: 103, active: true, status: 'valid', ...updates,
});
// Confirmation does not sweep the first low. Type 1 must still qualify.
const t1 = [bar(60, 102, 102.2, 100.5, 101), bar(120, 100.9, 103.1, 100.7, 102.9)];
const mirror = (bars: Bar[]) => bars.map(b => ({ ...b,
  open: 203 - b.open, close: 203 - b.close, high: 203 - b.low, low: 203 - b.high }));

const visitSellZone = () => zone({ isBuy: false, bottom: 100, top: 105, activeFromTime: SESSION });
const visitCandles = () => [bar(0, 104, 110, 100, 105), bar(60, 108, 118, 106, 109),
  bar(120, 105, 111, 104, 110), bar(180, 110, 110.5, 100, 101), bar(240, 101, 101, 101, 101)];
const visitSignal = () => ({ time: SESSION + 180, timeframe: 'M1' as const,
  type: 'T1' as const, candleCount: 2, direction: 'bearish' as const });

test('Abhi 15/1 uses an arbitrary earlier wick including stop-side overshoot, with buffer inside the 50-pip cap', () => {
  const candles = visitCandles(), source = visitSellZone(), signal = visitSignal();
  assert.equal(findGoldScalpingCandleSignal(source, 'M15', candles)?.time, signal.time);
  const wick = goldScalpingSetupWick(source, candles, signal)!;
  assert.equal(wick.price, 118);
  assert.equal(wick.time, SESSION + 60, 'the extreme belongs to a non-engulfing candle without a structure label');
  assert.equal(wick.rangeStartTime, SESSION);
  assert.equal(wick.rangeEndTime, signal.time);
  assert.equal(wick.candleCount, 4);
  const sell = goldScalpingEntryLevels(source, 'M15', candles, signal)!;
  assert.equal(sell.stopLoss, 118.5);
  assert.equal(sell.entry, 113.5);
  assert.equal(sell.riskPips, 50);
  assert.equal(sell.pendingAtCreation, true);
  const buyZone = zone({ isBuy: true, bottom: 98, top: 103, activeFromTime: SESSION });
  const buySignal = { ...signal, direction: 'bullish' as const };
  const buy = goldScalpingEntryLevels(buyZone, 'M15', mirror(candles), buySignal)!;
  assert.equal(buy.stopLoss, 84.5);
  assert.equal(buy.entry, 89.5);
  assert.equal(buy.riskPips, 50);
  assert.equal(buy.pendingAtCreation, true);
});

test('Abhi 15/1 resets a finished visit but never cuts the engulfing formation or reads future candles', () => {
  const source = visitSellZone(), signal = visitSignal();
  const candles = [bar(0, 104, 118, 102, 106), bar(60, 98, 99, 96, 97),
    bar(120, 102, 108, 101, 107), bar(180, 107, 107, 98, 99)];
  const fresh = goldScalpingSetupWick(source, candles, signal)!;
  assert.equal(fresh.price, 108);
  assert.equal(fresh.visitStartTime, SESSION + 120);
  assert.deepEqual(goldScalpingSetupWick(source, [...candles, bar(240, 999, 1000, 1, 2)], signal), fresh);
  const formation = goldScalpingSetupWick(source, candles, { ...signal, type: 'T3', candleCount: 3 })!;
  assert.equal(formation.price, 118, 'an away candle inside the complete formation does not reset its range');
  assert.equal(formation.candleCount, 4);
});

test('Abhi 15/1 rejects unknown, gapped and forming ranges and recovers after a known fresh visit', () => {
  const source = visitSellZone(), candles = visitCandles(), signal = visitSignal();
  const oldZone = { ...source, activeFromTime: SESSION - 600 };
  assert.equal(goldScalpingSetupWick(oldZone, candles, signal), undefined);
  assert.equal(goldScalpingEntryLevels(oldZone, 'M15', candles, signal), undefined);
  const observed = [bar(-60, 98, 99, 97, 98), ...candles];
  assert.equal(goldScalpingSetupWick(oldZone, observed, signal)?.price, 118);
  const gapped = [candles[0], { ...candles[1], time: SESSION + 120 },
    { ...candles[2], time: SESSION + 180 }, { ...candles[3], time: SESSION + 240 }];
  assert.equal(goldScalpingSetupWick(source, gapped, { ...signal, time: SESSION + 240 }), undefined,
    'a missing minute before the valid two-candle pattern can hide the setup extreme');
  assert.equal(goldScalpingSetupWick(source,
    candles.map((c, i) => i === 1 ? { ...c, complete: false } : c), signal), undefined);
  assert.equal(goldScalpingSetupWick(source, candles, { ...signal, time: SESSION + 999 }), undefined);
});

test('H1/M5 keeps its existing pattern-only wick stop', () => {
  const candles = visitCandles().map(c => ({ ...c, time: SESSION + (c.time - SESSION) * 5 }));
  const trade = goldScalpingEntryLevels(visitSellZone(), 'H1', candles,
    { ...visitSignal(), time: SESSION + 900, timeframe: 'M5' })!;
  assert.equal(trade.stopLoss, 111.8);
  assert.ok(Math.abs(trade.entry - 106.8) < 1e-8);
  assert.equal(trade.riskPips, 50);
});

test('Abhi 15/1 reproduces the audited October SELL and November BUY wick-range plans', () => {
  const cases = JSON.parse(readFileSync(new URL('./fixtures/abhi-15-1-wick-sl.json', import.meta.url), 'utf8'));
  for (const sample of cases) {
    const { expected } = sample;
    const wick = goldScalpingSetupWick(sample.zone, sample.candles, sample.signal)!;
    assert.ok(wick, sample.name);
    assert.equal(wick.price, expected.wickPrice);
    assert.equal(wick.time, expected.wickTime);
    assert.equal(wick.rangeStartTime, expected.rangeStartTime);
    assert.equal(wick.candleCount, expected.rangeCandleCount);
    const trade = goldScalpingEntryLevels(sample.zone, 'M15', sample.candles, sample.signal,
      'STAGED_1R_3R_ZONE', { opposingZones: [sample.target], h1Zones: [] })!;
    assert.ok(trade, sample.name);
    for (const key of ['entry', 'stopLoss', 'takeProfit', 'riskPips'] as const)
      assert.ok(Math.abs(trade[key] - expected[key]) < 1e-7, `${sample.name}: ${key}`);
    assert.equal(trade.pendingAtCreation, expected.pendingAtCreation);
    assert.equal(trade.zoneRiskMultiplier, expected.zoneRiskMultiplier);
  }
});

test('preferred zones use full risk; DB/DT and liquidity labels alone do not count as Fib', () => {
  for (const name of ['TJL2', 'QML', 'QML A+', 'QML A++', 'ISS L4'] as const)
    assert.equal(goldScalpingRiskAllocation(zone({ name })), 1);
  for (const name of ['TJL1', 'DB', 'DT', 'SUPPLY', 'DEMAND', 'SBR', 'RBS', 'ISS L3'] as const) {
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

test('zone engulfing selects extreme BUY/SELL TJL2 and excludes Internal DB/DT entries', () => {
  const lower = zone({ id: 'lower', bottom: 92, top: 95 });
  const higher = zone({ id: 'higher' });
  const internal = zone({ id: 'higher-db', name: 'Internal DB', category: 'internal' });
  const peers = [higher, internal, lower];
  for (const [tf, scale] of [['M15', 1], ['H1', 5]] as const) {
    const bars = t1.map(b => ({ ...b, time: SESSION + (b.time - SESSION) * scale }));
    const lowerBars = bars.map(b => ({ ...b, open: b.open - 8, high: b.high - 8,
      low: b.low - 8, close: b.close - 8 }));
    assert.equal(findGoldScalpingCandleSignal(higher, tf, bars, () => 'bullish')?.type, 'T1');
    assert.equal(findGoldScalpingCandleSignal(higher, tf, bars, () => 'bullish', peers), undefined);
    assert.equal(findGoldScalpingCandleSignal(internal, tf, bars, () => 'bullish', peers), undefined);
    assert.equal(findGoldScalpingCandleSignal(lower, tf, lowerBars, () => 'bullish', peers)?.type, 'T1');
    // Selecting the extreme zone does not bypass the H1 direction requirement.
    assert.equal(findGoldScalpingCandleSignal(lower, tf, lowerBars, () => 'bearish', peers), undefined);
    const distant = { ...lower, top: 94.9 };
    assert.equal(findGoldScalpingCandleSignal(higher, tf, bars, () => 'bullish', [higher, distant])?.type, 'T1');
    assert.equal(findGoldScalpingCandleSignal(higher, tf, bars, () => 'bullish',
      [higher, { ...lower, active: false }])?.type, 'T1');
    const lowerSell = zone({ id: 'lower-sell', isBuy: false });
    const higherSell = zone({ id: 'higher-sell', isBuy: false, bottom: 108, top: 111 });
    const internalDt = zone({ ...lowerSell, id: 'lower-dt', name: 'Internal DT', category: 'internal' });
    const sells = [lowerSell, higherSell, internalDt];
    assert.equal(findGoldScalpingCandleSignal(lowerSell, tf, mirror(bars), () => 'bearish', sells), undefined);
    assert.equal(findGoldScalpingCandleSignal(higherSell, tf, mirror(lowerBars), () => 'bearish', sells)?.type, 'T1');
    assert.equal(findGoldScalpingCandleSignal(internalDt, tf, mirror(bars), () => 'bearish', sells), undefined);
    assert.equal(findGoldScalpingCandleSignal(higherSell, tf, mirror(lowerBars), () => 'bullish', sells), undefined);
  }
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

test('approved Internal zones retain midpoint depth and their existing Fib-based risk allocation', () => {
  for (const name of ['Internal TJL2', 'Internal QML', 'Internal QML A+', 'Internal QML A++'] as const) {
    for (const [higher, scale] of [['M15', 1], ['H1', 5]] as const) for (const sell of [false, true]) {
      const source = zone({ name, category: 'internal', bottom: sell ? 100 : 97, top: sell ? 106 : 103, isBuy: !sell });
      const bars = (sell ? mirror(t1) : t1).map(b => ({ ...b, time: SESSION + (b.time - SESSION) * scale }));
      const trend = () => sell ? 'bearish' as const : 'bullish' as const;
      assert.equal(findGoldScalpingCandleSignal(source, higher, bars, trend), undefined, 'shallow contact stays blocked');
      const deep = bars.map((b, i) => i === 0 ? sell ? { ...b, high: 103 } : { ...b, low: 100 } : b);
      assert.equal(findGoldScalpingCandleSignal(source, higher, deep, trend)?.type, 'T1');
      assert.equal(findGoldScalpingCandleSignal({ ...source, active: false }, higher, deep, trend), undefined);
    }
    assert.equal(goldScalpingRiskAllocation(zone({ name, category: 'internal' })), .5);
    assert.equal(goldScalpingRiskAllocation(zone({ name, category: 'internal', fibStatus: 'a-plus', fibBand: 'deep' })), 1);
  }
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

test('whole-pattern stop uses 5/8 pips and both routes cap limit risk at 50 pips', () => {
  for (const [tf, seconds, buffer] of [['M15', 60, .5], ['H1', 300, .8]] as const) {
    const bars = [...t1.map((b, i) => ({ ...b, time: SESSION + (i + 1) * seconds })),
      bar(3 * seconds, 110, 110, 110, 110)];
    const signal = findGoldScalpingCandleSignal(zone(), tf, bars)!;
    assert.ok(signal);
    const trade = goldScalpingEntryLevels(zone(), tf, bars, signal)!;
    assert.equal(trade.entry, 100.5 - buffer + 5);
    assert.equal(trade.stopLoss, 100.5 - buffer);
    assert.equal(trade.takeProfit, trade.entry + 15);
    assert.equal(trade.pendingAtCreation, true);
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

test('zone exits use the agreed 3R/opposing-zone rule across terminal profiles', async () => {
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
    assert.equal(status.config.zoneEngulfingExitMode, 'STAGED_1R_3R_ZONE');
    for (const mode of ['FULL_3R', 'HALF_1R_BE']) {
      const response = await request('/api/mt5/config', { zoneEngulfingExitMode: mode });
      assert.equal(response.status, 200, await response.clone().text());
      const primary = await (await request('/api/mt5/status')).json();
      assert.equal(primary.config.zoneEngulfingExitMode, 'STAGED_1R_3R_ZONE');
      const secondary = await (await request('/api/mt5/status?terminal=secondary')).json();
      assert.equal(secondary.config.zoneEngulfingExitMode, 'STAGED_1R_3R_ZONE');
    }
  } finally {
    const stopped = new Promise<void>(resolve => { if (child.exitCode !== null) resolve(); else child.once('exit', () => resolve()); });
    child.kill(); await stopped;
    assert.ok(path.resolve(workspace).startsWith(path.resolve(tmpdir()) + path.sep + 'gold-zone-test-'));
    await rm(workspace, { recursive: true, force: true });
  }
});


test('same-timeframe opposing target is mandatory, nearest, and must leave at least 3R', () => {
  const signal = findGoldScalpingCandleSignal(zone(), 'M15', t1)!;
  const bars = [...t1, bar(180, 103, 103, 103, 103)];
  const target = zone({ id: 'target', isBuy: false, bottom: 115, top: 117 });
  const plan = (zones: StructureZone[], h1Zones: StructureZone[] = []) => goldScalpingEntryLevels(
    zone(), 'M15', bars, signal, 'HALF_3R_ZONE', { opposingZones: zones, h1Zones });
  assert.equal(plan([]), undefined);
  assert.equal(plan([{ ...target, bottom: 111 }, target]), undefined);
  assert.equal(plan([{ ...target, activeFromTime: SESSION + 240 }]), undefined);
  const trade = plan([target])!;
  assert.equal(trade.takeProfit, 115);
  assert.equal(trade.riskFree, 112);
  assert.equal(trade.rewardRisk, 4);
  assert.equal(trade.riskFreeEnabled, false);
  assert.equal(trade.zoneTarget?.timeframe, 'M15');
  assert.equal(trade.zoneEntry?.timeframe, 'M15');
  assert.equal(trade.zoneEntry?.bottom, 100);
  assert.equal(trade.zoneEntry?.top, 103);
  assert.equal(plan([target], [zone({ id: 'h1' })]), undefined);
  assert.ok(plan([target], [zone({ id: 'h1', bottom: 80, top: 90 })]));
  assert.ok(plan([target], [zone({ id: 'h1', active: false })]));
  const internalTarget = { ...target, category: 'internal' as const, name: 'Internal QML' as const };
  const farther = { ...target, id: 'farther', bottom: 130, top: 132 };
  assert.equal(plan([internalTarget, farther])?.takeProfit, 115, 'nearest valid Internal zone is still the target');
  assert.equal(plan([{ ...internalTarget, bottom: 111 }, farther]), undefined,
    'a nearby Internal opposing zone still blocks a setup with less than 3R space');
  assert.equal(plan([{ ...internalTarget, active: false }, farther])?.takeProfit, 130,
    'invalid Internal zones still do not count as targets');
});

test('50-pip limits fill on retracement or cancel at target; both routes and directions agree', () => {
  for (const [tf, step, buffer] of [['M15', 60, .5], ['H1', 300, .8]] as const) {
    const pattern = t1.map((b, i) => ({ ...b, time: SESSION + (i + 1) * step }));
    const signal = findGoldScalpingCandleSignal(zone(), tf, pattern)!;
    const stop = 100.5 - buffer, entry = stop + 5, targetPrice = entry + 25;
    const target = zone({ id: 'target', isBuy: false, bottom: targetPrice, top: targetPrice + 2 });
    const pending = [...pattern, bar(3 * step, 110, 110, 110, 110)];
    const make = (bars: Bar[], sell = false) => goldScalpingEntryLevels(zone({ isBuy: !sell }), tf,
      sell ? mirror(bars) : bars, { ...signal, direction: sell ? 'bearish' : 'bullish' }, 'HALF_3R_ZONE',
      { opposingZones: [sell ? { ...target, isBuy: true, bottom: 203 - target.top, top: 203 - target.bottom } : target], h1Zones: [] });
    for (const sell of [false, true]) {
      const unfilled = make(pending, sell)!;
      assert.equal(unfilled.pendingAtCreation, true);
      assert.equal(unfilled.status, 'pending');
      assert.equal(unfilled.riskPips, 50);
      const broker = tradeToMt5Signal({ source: 'ENGULFING', zoneName: 'TJL2', zoneTimeframe: tf,
        trade: { ...unfilled, status: 'active' }, now: unfilled.calculatedAt, pendingExpiryMinutes: 240 });
      assert.equal(broker.orderType, 'LIMIT');
      assert.equal(broker.expiresAt, SESSION + 9060);
      assert.equal(broker.zoneTarget?.timeframe, tf);
      assert.deepEqual(broker.zoneEntry, unfilled.zoneEntry);
      assert.equal(applySignalOppositePositionTarget({ ...broker, tradeStyle: 'SCALPING' }, [{ direction: 'SELL' }]).takeProfit,
        broker.takeProfit);
      const fill = [...pending, bar(4 * step, entry, entry, entry, entry)];
      assert.equal(make(fill, sell)?.filledAt, SESSION + 4 * step);
      const partial = [...fill, bar(5 * step, entry + 15, entry + 15, entry + 15, entry + 15)];
      const stopped = make([...partial, bar(6 * step, stop, stop, stop, stop)], sell)!;
      assert.equal(stopped.result, 'sl');
      assert.equal(stopped.realizedReturnR, 1);
      assert.equal(stopped.riskFreeEnabled, false);
      const full = make([...partial, bar(6 * step, targetPrice, targetPrice, targetPrice, targetPrice)], sell)!;
      assert.equal(full.result, 'tp');
      assert.ok(Math.abs(full.realizedReturnR! - 4) < 1e-8);
      const cancelled = make([...pending, bar(4 * step, targetPrice, targetPrice, targetPrice, targetPrice)], sell)!;
      assert.equal(cancelled.status, 'closed');
      assert.equal(cancelled.filledAt, undefined);
      assert.equal(cancelled.result, undefined);
      assert.equal(cancelled.realizedReturnR, undefined);
    }
    const atCap = goldScalpingEntryLevels(zone(), tf, [...pattern, bar(3 * step, entry, entry, entry, entry)], signal,
      'HALF_3R_ZONE', { opposingZones: [target], h1Zones: [] })!;
    assert.equal(atCap.pendingAtCreation, false);
  }
});

test('exact 3R opposing target closes fully; uncertain pending fill/target order is not a chart win', () => {
  const signal = findGoldScalpingCandleSignal(zone(), 'M15', t1)!;
  const plan = (bars: Bar[], price: number) => goldScalpingEntryLevels(zone(), 'M15', bars, signal,
    'HALF_3R_ZONE', { opposingZones: [zone({ id: 'target', isBuy: false, bottom: price, top: price + 1 })], h1Zones: [] });
  const immediate = [...t1, bar(180, 103, 103, 103, 103), bar(240, 112, 112, 112, 112)];
  assert.equal(plan(immediate, 112)?.realizedReturnR, 3);
  const ambiguous = plan([...t1, bar(180, 110, 130, 105, 110)], 130)!;
  assert.equal(ambiguous.zoneOutcomeUncertain, true);
  assert.equal(ambiguous.result, undefined);
});


test('staged exits close 50% at 1R, another 30% at 3R and final 20% at zone, for both sides', () => {
  for (const sell of [false, true]) {
    const sign = sell ? -1 : 1;
    const price = (p: number) => sell ? 200 - p : p;
    const bars = (items: Bar[]) => sell ? items.map(b => ({ ...b, open: price(b.open), close: price(b.close),
      high: price(b.low), low: price(b.high) })) : items;
    const signal = { type: 'T1' as const, direction: sell ? 'bearish' as const : 'bullish' as const,
      time: SESSION + 120, candleCount: 2, timeframe: 'M1' as const };
    const base = { entry: 100, stopLoss: price(99), takeProfit: price(106), riskFree: price(101),
      riskPips: 10, rewardRisk: 6, riskFreeEnabled: true, zoneExitMode: 'STAGED_1R_3R_ZONE' as const,
      pendingAtCreation: false, calculatedAt: SESSION + 180, filledAt: SESSION + 180, status: 'active' as const, signal };
    const start = [bar(180, 100, 100.5, 99.5, 100), bar(240, 100.5, 101.2, 100.2, 101.1)];
    const three = bar(300, 101.1, 103.2, 101, 103.1);
    const resolve = (items: Bar[], target = 106) => resolveGoldScalpingTrade({ ...base, takeProfit: price(target) }, bars(items));
    const tp = resolve([...start, three, bar(360, 103.1, 106.1, 103, 106)]);
    assert.equal(tp.result, 'tp'); assert.ok(Math.abs(tp.realizedReturnR! - 2.6) < 1e-8);
    const be1 = resolve([...start, bar(300, 101.1, 101.2, 99.8, 100.4)]);
    assert.equal(be1.result, 'rf'); assert.equal(be1.realizedReturnR, .5);
    assert.equal(be1.zoneExitStage, 'RF');
    const be3 = resolve([...start, three, bar(360, 103.1, 103.2, 99.8, 100.4)]);
    assert.equal(be3.result, 'rf'); assert.ok(Math.abs(be3.realizedReturnR! - 1.4) < 1e-8);
    assert.equal(be3.zoneExitStage, 'TP1');
    const sl = resolve([bar(180, 100, 100.8, 98.9, 99)]);
    assert.equal(sl.result, 'sl'); assert.equal(sl.realizedReturnR, -1);
    const gap = resolve([...start, bar(300, 99.7, 99.8, 99.5, 99.6)]);
    assert.equal(gap.result, 'rf'); assert.ok(Math.abs(gap.realizedReturnR! - .35) < 1e-8);
    const exact = resolve([...start, three], 103);
    assert.equal(exact.result, 'tp'); assert.ok(Math.abs(exact.realizedReturnR! - 2) < 1e-8);
    const uncertain = resolve([bar(180, 100, 101.2, 99.5, 101.1)]);
    assert.equal(uncertain.zoneOutcomeUncertain, true); assert.equal(uncertain.result, undefined);
    assert.equal(tp.stopLoss, 100 - sign, 'initial risk reference remains frozen after protection');
  }
});
