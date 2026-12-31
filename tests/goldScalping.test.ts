import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findGoldScalpingCandleSignal,
  goldScalpingCandleTimeframe,
  goldScalpingChochTradeRule,
  goldScalpingConfirmationWickPasses,
  goldScalpingTradeRule,
  goldIntradayMtfTradeRule,
  isGoldIntradayCandleRoute,
  isGoldIntradayMtfRoute,
  isGoldScalpingChochZone,
  isGoldScalpingEngulfingType,
  isGoldScalpingZone,
  savedGoldScalpMatchesReversal,
  goldScalpingEntryLevels,
  isGoldScalpingEntryZoneAllowed,
} from '../src/services/goldScalping';
import { findGoldZoneEntrySignal } from '../src/services/mtf';
import { tradeToMt5Signal } from '../src/services/mt5Automation';
import { buildGoldZoneTradeDisplays } from '../src/services/goldZoneTradeDisplay';
import type { StructureCandle, StructureZone } from '../src/services/marketStructure';
const SESSION = Date.UTC(2026, 11, 23) / 1000;

function wideChochFixture(sell = false, higher: 'M15' | 'H1' = 'M15') {
  const step = higher === 'M15' ? 60 : 300;
  const price = (p: number) => sell ? 203 - p : p;
  const make = (i: number, open: number, high: number, low: number, close: number): StructureCandle => ({
    time: SESSION + i * step, open: price(open), close: price(close),
    high: price(sell ? low : high), low: price(sell ? high : low), complete: true,
  });
  const zone: StructureZone = {
    id: 'wide-parent', name: 'TJL2', category: 'mg', isBuy: !sell,
    bottom: price(sell ? 102 : 90), top: price(sell ? 90 : 102),
    startTime: 0, activeFromTime: SESSION + step, endTime: SESSION + 10000, active: true, status: 'valid',
  };
  const qml: StructureZone = { ...zone, id: 'choch-qml', name: 'QML',
    bottom: price(sell ? 103 : 101), top: price(sell ? 101 : 103),
    startTime: SESSION + step, activeFromTime: SESSION + 3 * step,
    chochTime: SESSION + 3 * step, tjlPairTime: SESSION + step / 2,
  };
  const pair: StructureZone = { ...qml, id: 'choch-pair', name: sell ? 'SBR' : 'RBS',
    bottom: price(sell ? 100 : 99), top: price(sell ? 99 : 100) };
  const candles = [make(1, 99, 101, 95, 100), make(2, 100, 101, 99, 100.5),
    make(3, 100.5, 106, 100, 105), make(4, 103.2, 103.4, 101.5, 102.4),
    make(5, 102.3, 104.8, 101.8, 104.6), make(6, 104.7, 104.7, 104.7, 104.7)];
  const trend = () => sell ? 'bearish' as const : 'bullish' as const;
  const lower = [qml, pair];
  const opposing: StructureZone = { ...zone, id: 'opposing', isBuy: sell,
    bottom: price(sell ? 122 : 120), top: price(sell ? 120 : 122) };
  return { zone, lower, qml, candles, step, trend, higher, opposing };
}

test('unapproved Internal parent zones and CHOCH retest zones cannot open either Gold route', () => {
  for (const higher of ['M15', 'H1'] as const) for (const sell of [false, true]) {
    const f = wideChochFixture(sell, higher);
    const signal = findGoldZoneEntrySignal(f.zone, higher, f.candles, f.lower, f.trend)!;
    assert.ok(signal, 'structural CHOCH confirmation remains eligible');
    const internalParents: StructureZone[] = [
      { ...f.zone, category: 'internal' },
      { ...f.zone, name: 'Internal DB' },
    ];
    for (const parent of internalParents) {
      assert.equal(findGoldZoneEntrySignal(parent, higher, f.candles, f.lower, f.trend), undefined);
      assert.equal(goldScalpingEntryLevels(parent, higher, f.candles, signal), undefined);
    }
    assert.equal(goldScalpingEntryLevels(f.zone, higher, f.candles,
      { ...signal, choch: { ...signal.choch!, zoneName: 'Internal RBS' } }), undefined);
  }
  for (const name of ['Internal TJL1', 'Internal DB', 'Internal DT', 'Internal SBR',
    'Internal RBS', 'Internal DBD', 'Internal DTD', 'Internal Unknown', 'internal qml', 'Internal QML extra']) {
    assert.equal(isGoldScalpingEntryZoneAllowed({ name }), false, name);
  }
  assert.equal(isGoldScalpingEntryZoneAllowed({ name: 'QML', category: 'internal' }), false);
});

test('only Internal TJL2 and the QML family admit parent entries and Internal QML CHOCH retests', () => {
  for (const higher of ['M15', 'H1'] as const) for (const sell of [false, true]) {
    const f = wideChochFixture(sell, higher);
    for (const name of ['Internal TJL2', 'Internal QML', 'Internal QML A+', 'Internal QML A++'] as const) {
      const parent = { ...f.zone, name, category: 'internal' as const };
      assert.equal(isGoldScalpingEntryZoneAllowed(parent), true);
      const signal = findGoldZoneEntrySignal(parent, higher, f.candles, f.lower, f.trend);
      assert.ok(signal, `${higher} ${name} ${sell ? 'SELL' : 'BUY'}`);
      assert.ok(goldScalpingEntryLevels(parent, higher, f.candles, signal));
      assert.equal(findGoldZoneEntrySignal(parent, higher, f.candles, f.lower,
        () => sell ? 'bullish' : 'bearish'), undefined, 'Internal entries still require H1 agreement');
    }
    const internalLower = f.lower.map(z => ({ ...z, category: 'internal' as const,
      name: `Internal ${z.name}` as StructureZone['name'] }));
    const signal = findGoldZoneEntrySignal(f.zone, higher, f.candles, internalLower, f.trend);
    assert.equal(signal?.choch?.zoneName, 'Internal QML');
    assert.ok(signal && goldScalpingEntryLevels(f.zone, higher, f.candles, signal));
    assert.equal(findGoldZoneEntrySignal(f.zone, higher, f.candles,
      internalLower.map(z => z.name === 'Internal QML' ? { ...z, tradeable: false } : z), f.trend), undefined,
    'a disabled Internal QML cannot fall back to an unapproved Internal RBS/SBR');
  }
});

test('wide-zone CHOCH uses the MTF source pair and QML retest, without any Fib evidence', () => {
  for (const higher of ['M15', 'H1'] as const) for (const sell of [false, true]) {
    const f = wideChochFixture(sell, higher);
    assert.equal(findGoldScalpingCandleSignal(f.zone, higher, f.candles, f.trend), undefined,
      'the retest pattern does not touch the wide parent midpoint');
    const signal = findGoldZoneEntrySignal(f.zone, higher, f.candles, f.lower, f.trend)!;
    assert.equal(signal?.type, 'T1');
    assert.equal(signal?.timeframe, higher === 'M15' ? 'M1' : 'M5');
    assert.equal(signal?.direction, sell ? 'bearish' : 'bullish');
    assert.equal(signal?.choch?.zoneId, f.qml.id);
    assert.equal(signal?.choch?.time, SESSION + 3 * f.step);
    const trade = goldScalpingEntryLevels(f.zone, higher, f.candles, signal, 'HALF_3R_ZONE',
      { opposingZones: [f.opposing], h1Zones: [] })!;
    assert.ok(trade);
    assert.equal(trade.zoneEntry?.id, f.zone.id, 'attempt belongs to the original HTF zone');
    assert.deepEqual(trade.zoneEntry?.choch, signal.choch);
    assert.equal(trade.riskFreeEnabled, false);
    assert.equal(trade.takeProfit, sell ? f.opposing.top : f.opposing.bottom);
    assert.equal(trade.zoneRiskMultiplier, 1);
    assert.ok(trade.rewardRisk >= 3);
    const wick = higher === 'M15' ? 95 : 101.5;
    const stop = sell ? 203 - wick + (higher === 'M15' ? .5 : .8)
      : wick - (higher === 'M15' ? .5 : .8);
    assert.ok(Math.abs(trade.stopLoss - stop) < 1e-8);
    const broker = JSON.parse(JSON.stringify(tradeToMt5Signal({ source: 'ENGULFING',
      setupId: `GOLD_SCALP:${higher}:${f.zone.id}`, zoneName: f.zone.name, zoneTimeframe: higher,
      trade, now: trade.calculatedAt, pendingExpiryMinutes: 240 })));
    assert.deepEqual(broker.zoneEntry.choch, signal.choch, 'MT5 and journal payload retain exact confirmation evidence');
    for (const chart of [higher, signal.timeframe]) {
      const chartStep = chart === 'M15' ? 900 : chart === 'H1' ? 3600 : f.step;
      const anchor = Math.floor(trade.calculatedAt / chartStep) * chartStep;
      const inputs = [{ id: broker.id, origin: 'MT5' as const, zoneTimeframe: higher,
        zoneName: f.zone.name, trade: { ...trade, zoneEntry: broker.zoneEntry } }];
      assert.equal(buildGoldZoneTradeDisplays(inputs, chart, [{ time: anchor }], trade.calculatedAt - 1).length, 0);
      const drawing = buildGoldZoneTradeDisplays(inputs, chart, [{ time: anchor }], trade.calculatedAt)[0];
      assert.deepEqual(drawing?.zoneBounds?.choch, signal.choch);
      assert.equal(drawing?.trade.stopLoss, trade.stopLoss);
      assert.equal(drawing?.trade.takeProfit, trade.takeProfit);
      assert.equal(drawing?.markerTime, higher === 'M15' ? undefined : anchor,
        'the wider M15/M1 visit stop creates an unfilled limit, not a filled entry arrow');
    }
  }
});

test('CHOCH requires a completed break, exact matching source pair, retest and valid entry zone', () => {
  const f = wideChochFixture();
  const scan = (candles = f.candles, lower = f.lower) =>
    findGoldZoneEntrySignal(f.zone, f.higher, candles, lower, f.trend);
  assert.equal(scan(f.candles, []), undefined);
  assert.equal(scan(f.candles, [f.qml]), undefined, 'an isolated QML cannot invent a CHOCH pair');
  const first = f.lower.map(z => ({ ...z, id: `${z.id}-first`, chochTime: SESSION + 2 * f.step,
    activeFromTime: SESSION + 2 * f.step, invalidatedAt: SESSION + 3 * f.step }));
  assert.equal(scan(f.candles, [...first, ...f.lower]), undefined, 'a later CHOCH cannot reopen the same zone');
  assert.equal(scan(f.candles.map((b, i) => i === 2 ? { ...b, complete: false } : b)), undefined);
  assert.equal(scan(f.candles.map((b, i) => i === 4 ? { ...b, complete: false } : b)), undefined);
  assert.equal(scan(f.candles, f.lower.map(z => ({ ...z, chochTime: SESSION + 20 * f.step }))), undefined);
  assert.equal(scan(f.candles, f.lower.map(z => ({ ...z, bottom: 110, top: 112 }))), undefined,
    'a CHOCH from an unrelated price area cannot use an older parent touch');
  assert.equal(scan(f.candles, f.lower.map(z => ({ ...z, invalidatedAt: SESSION + 5 * f.step }))), undefined);
  assert.equal(scan(f.candles, f.lower.map(z => ({ ...z, active: false }))), undefined);
  assert.equal(scan(f.candles, f.lower.map(z => ({ ...z, confirmationRouteDisabled: true }))), undefined);
  assert.equal(scan(f.candles, f.lower.map(z => ({ ...z, tradeable: false }))), undefined);
  assert.equal(scan(f.candles.map((b, i) => i === 0 ? { ...b, low: 96.1 } : b)), undefined,
    'wide parent must have been touched at its midpoint or deeper');
  assert.equal(scan(f.candles.map((b, i) => i === 3 || i === 4 ? { ...b, low: 102.2 } : b)), undefined,
    'the lower QML midpoint must be retested');
  assert.equal(scan(f.candles.map((b, i) => i === 4 ? { ...b, time: b.time + 1 } : b)), undefined);
  assert.equal(scan(f.candles.map((b, i) => i === 4 ? { ...b, high: 107 } : b)), undefined,
    'confirmation must retain the 60 percent body requirement');
  assert.equal(findGoldZoneEntrySignal(f.zone, f.higher, f.candles, f.lower, () => 'bearish'), undefined);
  assert.ok(findGoldZoneEntrySignal({ ...f.zone, name: 'DEMAND', category: 'supplyDemand' },
    f.higher, f.candles, f.lower, f.trend)?.choch, 'this route has no hidden parent Fib filter either');
});

test('CHOCH retests accept T2 and T3 with the same engulfing definitions for BUY and SELL', () => {
  for (const sell of [false, true]) for (const type of ['T2', 'T3'] as const) {
    const f = wideChochFixture(sell);
    const bars = type === 'T2' ? [
      [103, 104, 102, 102.5], [102.4, 103.5, 101, 103.2], [102.5, 105, 102, 104.7],
    ] : [
      [104, 105, 102, 103], [102.4, 104, 101, 103.2], [103, 104.7, 102.8, 104.5],
    ];
    const pattern = bars.map(([open, high, low, close], i): StructureCandle => ({
      time: SESSION + (4 + i) * f.step, complete: true,
      open: sell ? 203 - open : open, close: sell ? 203 - close : close,
      high: sell ? 203 - low : high, low: sell ? 203 - high : low,
    }));
    const signal = findGoldZoneEntrySignal(f.zone, f.higher, [...f.candles.slice(0, 3), ...pattern], f.lower, f.trend);
    assert.equal(signal?.type, type);
    assert.equal(signal?.choch?.zoneId, f.qml.id);
  }
});

test('CHOCH keeps the 100-pip threshold, Extreme A+, sessions, 50-pip limit and target clearance', () => {
  const f = wideChochFixture();
  assert.equal(findGoldZoneEntrySignal({ ...f.zone, bottom: 92 }, f.higher, f.candles, f.lower, f.trend), undefined,
    'exactly 100 pips does not enable the wide-zone fallback');
  assert.equal(findGoldZoneEntrySignal(f.zone, f.higher, f.candles, f.lower, f.trend,
    [f.zone, { ...f.zone, id: 'extreme', top: 89, bottom: 87 }]), undefined);
  const shift = 3 * 3600;
  assert.equal(findGoldZoneEntrySignal(f.zone, f.higher, f.candles.map(b => ({ ...b, time: b.time + shift })),
    f.lower.map(z => ({ ...z, startTime: z.startTime + shift, activeFromTime: z.activeFromTime! + shift,
      chochTime: z.chochTime! + shift, tjlPairTime: z.tjlPairTime! + shift })), f.trend), undefined);
  const signal = findGoldZoneEntrySignal(f.zone, f.higher, f.candles, f.lower, f.trend)!;
  const bars = f.candles.map((b, i) => i === 5 ? { ...b, open: 110, high: 110, low: 110, close: 110 } : b);
  const trade = goldScalpingEntryLevels(f.zone, f.higher, bars, signal, 'HALF_3R_ZONE',
    { opposingZones: [{ ...f.opposing, bottom: 130, top: 132 }], h1Zones: [] })!;
  assert.equal(trade.riskPips, 50);
  assert.equal(trade.pendingAtCreation, true);
  assert.equal(trade.filledAt, undefined);
  assert.equal(goldScalpingEntryLevels(f.zone, f.higher, bars, signal, 'HALF_3R_ZONE',
    { opposingZones: [{ ...f.opposing, bottom: trade.entry + 14.9 }], h1Zones: [] }), undefined);
  assert.equal(goldScalpingEntryLevels(f.zone, f.higher, bars, signal, 'HALF_3R_ZONE',
    { opposingZones: [f.opposing], h1Zones: [{ ...f.zone, id: 'h1-overlap' }] }), undefined);
});

test('saved CHOCH trade rechecks the derived zone instead of requiring a second parent touch', () => {
  const f = wideChochFixture();
  const signal = findGoldZoneEntrySignal(f.zone, f.higher, f.candles, f.lower, f.trend)!;
  const trade = goldScalpingEntryLevels(f.zone, f.higher, f.candles, signal)!;
  const record = { id: `GOLD_SCALP:M15:${f.zone.id}:${signal.time}:${trade.entry}`, source: 'ENGULFING',
    tradeStyle: 'SCALPING', zoneTimeframe: f.higher, signalAt: signal.time,
    engulfingType: signal.type, zoneEntry: trade.zoneEntry };
  assert.equal(savedGoldScalpMatchesReversal(record, [f.zone], f.candles), true);
  assert.equal(savedGoldScalpMatchesReversal(record, [f.zone],
    f.candles.map((b, i) => i === 4 ? { ...b, close: b.open } : b)), false);
});

test('Gold scalp zone width routes follow only M15 and H1', () => {
  assert.equal(goldScalpingCandleTimeframe('M15', 20), 'M1');
  assert.equal(goldScalpingCandleTimeframe('M15', 40), 'M1');
  assert.equal(goldScalpingCandleTimeframe('M15', 40.1), 'M1');
  assert.equal(goldScalpingCandleTimeframe('M15', 100), 'M1');
  assert.equal(goldScalpingCandleTimeframe('H1', 20), 'M5');
  assert.equal(goldScalpingCandleTimeframe('H1', 40), 'M5');
  assert.equal(goldScalpingCandleTimeframe('H1', 41), 'M5');
  assert.equal(goldScalpingCandleTimeframe('H4', 30), undefined);
  assert.equal(isGoldScalpingChochZone('M15', 41), true);
  assert.equal(isGoldScalpingChochZone('H1', 100), true);
  assert.equal(isGoldScalpingChochZone('H1', 40), false);
  assert.equal(isGoldScalpingZone('M15', 30), true);
  assert.equal(isGoldScalpingZone('D', 30), false);
});

test('Gold scalp confirms T1-T3, directional wick and specified stop limits', () => {
  assert.deepEqual(['T1', 'T2', 'T3', 'T4'].map(isGoldScalpingEngulfingType),
    [true, true, true, false]);
  assert.equal(goldScalpingConfirmationWickPasses({
    time: 0, open: 100, close: 101, high: 102, low: 99,
  }, 'bullish'), true);
  assert.equal(goldScalpingConfirmationWickPasses({
    time: 0, open: 100, close: 101, high: 102.1, low: 99,
  }, 'bullish'), false);
  assert.equal(goldScalpingConfirmationWickPasses({
    time: 0, open: 101, close: 100, high: 102, low: 98.9,
  }, 'bearish'), false);
  assert.deepEqual(goldScalpingTradeRule('M15', 'M1'), {
    zoneTimeframe: 'M15', engulfingTimeframe: 'M1',
    rewardRisk: 3, stopBufferPips: 5, maximumRiskPips: 50,
  });
  assert.deepEqual(goldScalpingTradeRule('H1', 'M5'), {
    zoneTimeframe: 'H1', engulfingTimeframe: 'M5',
    rewardRisk: 3, stopBufferPips: 8, maximumRiskPips: 50,
  });
  assert.equal(goldScalpingTradeRule('M15', 'M5')?.rewardRisk, 3);
  assert.equal(goldScalpingChochTradeRule('M15', 'M1')?.rewardRisk, 3);
  assert.equal(goldScalpingChochTradeRule('H1', 'M1')?.rewardRisk, 3);
  assert.deepEqual(goldScalpingChochTradeRule('H1', 'M1'), {
    zoneTimeframe: 'H1', engulfingTimeframe: 'M1',
    rewardRisk: 3, stopBufferPips: 5, maximumRiskPips: 40,
  });
});

test('Gold intraday accepts only the four candle pairs and two MTF pairs', () => {
  const candlePairs = [
    ['M15', 'M15'], ['M15', 'M30'], ['H1', 'M15'], ['H1', 'M30'],
  ] as const;
  for (const [zone, entry] of candlePairs) {
    assert.equal(isGoldIntradayCandleRoute(zone, entry), true);
  }
  assert.equal(isGoldIntradayCandleRoute('M1', 'M1'), false);
  assert.equal(isGoldIntradayCandleRoute('M5', 'M5'), false);
  assert.equal(isGoldIntradayCandleRoute('M15', 'M5'), false);
  assert.equal(isGoldIntradayMtfRoute('H1', 'M5'), true);
  assert.equal(isGoldIntradayMtfRoute('H4', 'M15'), true);
  assert.equal(isGoldIntradayMtfRoute('M15', 'M1'), false);
  assert.equal(isGoldIntradayMtfRoute('D', 'H1'), false);
  assert.deepEqual(goldIntradayMtfTradeRule('H1', 'M5'), {
    zoneTimeframe: 'H1', engulfingTimeframe: 'M5',
    rewardRisk: 3, stopBufferPips: 8, maximumRiskPips: 80,
  });
  assert.deepEqual(goldIntradayMtfTradeRule('H4', 'M15'), {
    zoneTimeframe: 'H4', engulfingTimeframe: 'M15',
    rewardRisk: 5, stopBufferPips: 20, maximumRiskPips: 200,
  });
});

test('Gold narrow-zone confirmation requires a zone touch and 60% body, without mandatory Fib', () => {
  const zone: StructureZone = {
    id: 'gold-zone', name: 'TJL1', category: 'mg', isBuy: true,
    startTime: 0, endTime: 1000, activeFromTime: 0,
    top: 103, bottom: 100, active: true, status: 'valid',
    fibStatus: 'a-plus', fibBand: '0.71-0.79',
  };
  const noMidline: StructureCandle[] = [
    { time: SESSION + 60, open: 102.8, close: 102.3, high: 103, low: 102.1, complete: true },
    { time: SESSION + 120, open: 102.2, close: 103.2, high: 103.4, low: 102, complete: true },
  ];
  assert.equal(findGoldScalpingCandleSignal(zone, 'M15', noMidline)?.type, 'T1');
  const withMidline: StructureCandle[] = [
    { time: SESSION + 60, open: 102, close: 101.7, high: 102.2, low: 101.4, complete: true },
    { time: SESSION + 120, open: 101.6, close: 102.4, high: 102.5, low: 101.2, complete: true },
  ];
  assert.equal(findGoldScalpingCandleSignal(zone, 'M15', withMidline)?.type, 'T1');
  assert.equal(findGoldScalpingCandleSignal({ ...zone, fibStatus: undefined },
    'M15', withMidline)?.type, 'T1');
});

test('Gold M15 sell scalp rejects a replacement candle after a break entirely above the zone', () => {
  const zone: StructureZone = {
    id: 'sell-wick', name: 'TJL2', category: 'mg', isBuy: false,
    startTime: 0, endTime: 1000, activeFromTime: 0,
    top: 103, bottom: 100, active: true, status: 'valid',
    fibStatus: 'a-plus', fibBand: '0.5-0.618',
  };
  const candles: StructureCandle[] = [
    { time: SESSION + 60, open: 101, close: 102, high: 102.2, low: 100.8, complete: true },
    { time: SESSION + 120, open: 104, close: 105, high: 105.2, low: 103.8, complete: true },
    { time: SESSION + 180, open: 105.1, close: 103.7, high: 105.3, low: 103.5, complete: true },
  ];
  const signal = findGoldScalpingCandleSignal(zone, 'M15', candles);
  assert.equal(signal, undefined);
});

test('Gold M15 scalp rejects a later zone engulfing below the sell reversal high', () => {
  const zone: StructureZone = {
    id: 'late-sell', name: 'TJL2', category: 'mg', isBuy: false,
    startTime: 0, endTime: 1000, activeFromTime: 0,
    top: 103, bottom: 100, active: true, status: 'valid',
    fibStatus: 'a-plus', fibBand: '0.5-0.618',
  };
  const candles: StructureCandle[] = [
    { time: SESSION + 60, open: 101, close: 102, high: 102.2, low: 100.8, complete: true },
    { time: SESSION + 120, open: 104, close: 105, high: 105.2, low: 103.8, complete: true },
    { time: SESSION + 180, open: 105.1, close: 105.05, high: 105.3, low: 104.8, complete: true },
    { time: SESSION + 240, open: 103.2, close: 102.8, high: 103.3, low: 100.5, complete: true },
    { time: SESSION + 300, open: 102.5, close: 102.9, high: 103, low: 102.4, complete: true },
    { time: SESSION + 360, open: 103, close: 102.2, high: 103.1, low: 102.1, complete: true },
  ];
  assert.equal(findGoldScalpingCandleSignal(zone, 'M15', candles), undefined);
});

test('Gold M15 buy scalp rejects a replacement candle after a break entirely below the zone', () => {
  const zone: StructureZone = {
    id: 'buy-wick', name: 'TJL2', category: 'mg', isBuy: true,
    startTime: 0, endTime: 1000, activeFromTime: 0,
    top: 103, bottom: 100, active: true, status: 'valid',
    fibStatus: 'a-plus', fibBand: '0.5-0.618',
  };
  const candles: StructureCandle[] = [
    { time: SESSION + 60, open: 102, close: 101, high: 102.2, low: 100.8, complete: true },
    { time: SESSION + 120, open: 99, close: 98, high: 99.2, low: 97.8, complete: true },
    { time: SESSION + 180, open: 97.9, close: 99.3, high: 99.5, low: 97.7, complete: true },
  ];
  const signal = findGoldScalpingCandleSignal(zone, 'M15', candles);
  assert.equal(signal, undefined);
});

test('saved Gold scalp arrows reject outside-zone resets and retain zone-touching wick reversals', () => {
  const zone: StructureZone = {
    id: 'source-zone', name: 'TJL2', category: 'mg', isBuy: false,
    startTime: 0, endTime: 1000, activeFromTime: 0,
    top: 103, bottom: 100, active: false, status: 'superseded',
  };
  const candles: StructureCandle[] = [
    { time: SESSION + 60, open: 101, close: 102, high: 102.2, low: 100.8, complete: true },
    { time: SESSION + 120, open: 104, close: 105, high: 105.2, low: 103.8, complete: true },
    { time: SESSION + 180, open: 105.1, close: 103.7, high: 105.3, low: 103.5, complete: true },
    { time: SESSION + 240, open: 102.5, close: 102.9, high: 103, low: 102.4, complete: true },
    { time: SESSION + 300, open: 103, close: 102.2, high: 103.1, low: 102.1, complete: true },
  ];
  const saved = (offset: number) => { const signalAt = SESSION + offset; return ({
    id: `GOLD_SCALP:M15:source-zone:${signalAt}:102.2`,
    source: 'ENGULFING', tradeStyle: 'SCALPING', zoneTimeframe: 'M15' as const,
    signalAt, engulfingType: 'T1',
  }); };
  assert.equal(savedGoldScalpMatchesReversal(saved(180), [zone], candles), false,
    'a break entirely above the zone cannot replace candle 1');
  candles[1] = { ...candles[1], low: 102.8 };
  candles[2] = { ...candles[2], close: 102.7, low: 102.5 };
  assert.equal(savedGoldScalpMatchesReversal(saved(180), [zone], candles), true);
  assert.equal(savedGoldScalpMatchesReversal(saved(180), [{ ...zone,
    status: 'invalidated', invalidatedAt: SESSION + 240 }], candles), true,
  'a later source-zone invalidation must not erase a verified historical entry');
  assert.equal(savedGoldScalpMatchesReversal(saved(300), [zone], candles), false);
});

test('M15 zones no longer use M5 confirmation even when wider than 40 pips', () => {
  const zone: StructureZone = {
    id: 'TJL2-1790597700-4171.42', name: 'TJL2', category: 'mg', isBuy: false,
    startTime: 1790597700, endTime: 1790700000, activeFromTime: 1790604900,
    top: 4171.42, bottom: 4165.6454, active: true, status: 'valid',
    fibStatus: 'a-plus', fibBand: '0.5-0.618', fibLevel50: 4155.6,
  };
  const candles: StructureCandle[] = [
    { time: 1790691600, open: 4170.47, high: 4175.155, low: 4167.66, close: 4174.525, complete: true },
    { time: 1790691900, open: 4174.6, high: 4175.21, low: 4171.805, close: 4172.76, complete: true },
    { time: 1790692200, open: 4172.68, high: 4174.675, low: 4167.89, close: 4168.19, complete: true },
    { time: 1790692500, open: 4168.135, high: 4169.185, low: 4162.855, close: 4165.115, complete: true },
  ];
  const signal = findGoldScalpingCandleSignal(zone, 'M15', candles);
  assert.equal(signal, undefined);
});
