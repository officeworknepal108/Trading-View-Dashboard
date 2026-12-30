import assert from 'node:assert/strict';
import test from 'node:test';
import { abhi15OneM15Turns, abhi15OneTp2Target, findGoldScalpingCandleSignal, goldScalpingEntryLevels } from '../src/services/goldScalping';
import { tradeToMt5Signal } from '../src/services/mt5Automation';
import type { StructureCandle, StructureZone } from '../src/services/marketStructure';

const at = Date.UTC(2026, 11, 23) / 1000;
const zone = (changes: Partial<StructureZone> = {}): StructureZone => ({ id: 'entry', name: 'TJL2', category: 'mg',
  isBuy: false, startTime: at - 3600, endTime: at + 3600, bottom: 4000, top: 4005,
  active: true, status: 'valid', ...changes });
const candle = (time: number, low: number, high = low + 2): StructureCandle =>
  ({ time, open: low + .5, close: high - .5, high, low, complete: true });
const mirrorZone = (z: StructureZone): StructureZone => ({ ...z, isBuy: !z.isBuy, bottom: 8000 - z.top, top: 8000 - z.bottom });
const mirrorCandle = (c: StructureCandle): StructureCandle => ({ ...c,
  open: 8000 - c.open, close: 8000 - c.close, high: 8000 - c.low, low: 8000 - c.high });

for (const buy of [false, true]) test(`${buy ? 'BUY' : 'SELL'} TP2 prioritizes the opposing zone over a nearer confirmed turn`, () => {
  const price = (p: number) => buy ? 8000 - p : p;
  const source = buy ? mirrorZone(zone()) : zone();
  const target = zone({ id: 'target', isBuy: true, bottom: 3973, top: 3975 });
  const bars = [candle(at - 2700, 3980), candle(at - 1800, 3983), candle(at - 900, 3990)];
  const select = (targets = [target], history = bars) => abhi15OneTp2Target(source,
    buy ? targets.map(mirrorZone) : targets, buy ? history.map(mirrorCandle) : history, 4000, price(4005), at);
  const level = select()!;
  assert.equal(level.price, price(3975));
  assert.equal(level.kind, 'zone');
  assert.equal(level.id, target.id);
  const fallback = select([])!;
  assert.equal(fallback.price, price(3980));
  assert.equal(fallback.kind, buy ? 'price-high' : 'price-low');
  assert.equal(fallback.candle?.time, at - 2700);
  assert.equal(fallback.confirmationCandle?.time, at - 1800);
  assert.equal(select([{ ...target, bottom: 3981, top: 3982 }])?.price, price(3982));
  assert.equal(select([], [candle(at - 900, 3980)]), undefined, 'a wick alone is not a turn');
  assert.equal(select([], [candle(at - 1800, 3985), candle(at - 900, 3988)]), undefined, 'exact 3R is not a new TP2');
});

test('M15 turns track extremes and alternate only after a later confirming close', () => {
  const bars = [candle(at - 7200, 3982), candle(at - 6300, 3980),
    { ...candle(at - 5400, 3980.5, 3983), close: 3981.5 },
    candle(at - 4500, 3980), candle(at - 3600, 3983),
    candle(at - 2700, 3986), candle(at - 1800, 3989),
    { ...candle(at - 900, 3985, 3988), close: 3985.5 }];
  const turns = abhi15OneM15Turns(bars, at);
  assert.deepEqual(turns.map(t => [t.kind, t.candle.time, t.confirmationCandle.time]), [
    ['price-high', at - 7200, at - 6300],
    ['price-low', at - 4500, at - 3600], ['price-high', at - 1800, at - 900],
  ]);
  assert.equal(abhi15OneM15Turns(bars.slice(0, 4), at).filter(t => t.kind === 'price-low').length, 0, 'inside close and equal base do not confirm a bottom');
  assert.deepEqual(abhi15OneM15Turns(bars.map(mirrorCandle), at).map(t => t.kind), ['price-low', 'price-high', 'price-low']);
});

test('reported SELL keeps TP1 at 3642.265 and selects the opposing TJL1 edge at 3629.390 for TP2', async () => {
  const entry = 3657.265, stop = 3662.265;
  const source = zone({ name: 'QML A++', bottom: 3656.207, top: 3660.110 });
  const target = zone({ id: 'opposing-tjl1', name: 'TJL1', isBuy: true,
    bottom: 3627.411, top: 3629.390 });
  const bars = [candle(at - 2700, 3642.175, 3643.5), candle(at - 1800, 3644, 3646),
    candle(at - 900, 3646, 3648)];
  const before = JSON.stringify([source, target, bars]);
  const priorTurn = abhi15OneTp2Target(source, [], bars, entry, stop, at)!;
  assert.equal(priorTurn.price, 3642.175, 'reproduces the near-3R price turn from the screenshot');
  const selected = abhi15OneTp2Target(source, [target], bars, entry, stop, at)!;
  assert.ok(Math.abs(entry - 3 * (stop - entry) - 3642.265) < 1e-8);
  assert.equal(selected.id, target.id);
  assert.equal(selected.kind, 'zone');
  assert.equal(selected.price, 3629.390);
  assert.ok(Math.abs((entry - selected.price) / (stop - entry) - 5.575) < 1e-8);
  const future = { ...target, id: 'future-zone', top: 3635, confirmationTime: at + 1 };
  assert.equal(abhi15OneTp2Target(source, [future, target], bars, entry, stop, at)?.id, target.id);
  assert.equal(JSON.stringify([source, target, bars]), before, 'selecting TP2 never changes source candles or zones');
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { GoldZoneTableRows } = await import('../src/components/OandaProChart');
  const { buildGoldZoneTradeDisplays } = await import('../src/services/goldZoneTradeDisplay');
  const [display] = buildGoldZoneTradeDisplays([{ id: 'screenshot-sell', zoneTimeframe: 'M15',
    zoneName: source.name, zone: source, origin: 'CHART', trade: {
      entry, stopLoss: stop, takeProfit: selected.price, riskFree: entry - (stop - entry),
      riskPips: 50, rewardRisk: (entry - selected.price) / (stop - entry),
      zoneExitMode: 'STAGED_1R_3R_ZONE', zoneTarget: selected, riskFreeEnabled: true,
      calculatedAt: at, filledAt: at, status: 'active', pendingAtCreation: false,
      signal: { time: at - 60, type: 'T2', direction: 'bearish', timeframe: 'M1', candleCount: 3 },
    } }], 'M15', [{ time: at }], at);
  assert.equal(display.trade.zoneTarget?.price, display.trade.takeProfit);
  const html = renderToStaticMarkup(createElement(GoldZoneTableRows, { item: display, replay: true, onFit: () => {} }));
  assert.match(html, /TP1[\s\S]*?3,642\.265/);
  assert.match(html, /TP2[\s\S]*?3,629\.390/);
  assert.doesNotMatch(html, /3,642\.175/);
});

test('opposing-zone selection uses the nearest facing edge, independent of array order', () => {
  const near = zone({ id: 'near', isBuy: true, bottom: 3968, top: 3970 });
  const far = zone({ id: 'far', isBuy: true, bottom: 3948, top: 3950 });
  const sameSide = zone({ id: 'same-side', bottom: 3978, top: 3980 });
  const tooNear = { ...near, id: 'before-3r', bottom: 3988, top: 3990 };
  for (const targets of [[far, near, sameSide, tooNear], [tooNear, sameSide, near, far]]) {
    const target = abhi15OneTp2Target(zone(), targets, [], 4000, 4005, at)!;
    assert.equal(target.id, near.id);
    assert.equal(target.price, near.top);
  }
});

test('turn confirmation and opposing zones must be valid and known at entry', () => {
  const extreme = candle(at - 1800, 3980), confirm = candle(at - 900, 3983);
  const choose = (history: StructureCandle[], targets: StructureZone[] = []) =>
    abhi15OneTp2Target(zone(), targets, history, 4000, 4005, at);
  assert.equal(choose([extreme, confirm])?.price, 3980);
  assert.equal(choose([extreme, { ...confirm, complete: false }]), undefined);
  assert.equal(choose([extreme, { ...confirm, time: at }]), undefined);
  assert.equal(choose([{ ...extreme, low: NaN }, confirm]), undefined);
  assert.equal(choose([{ ...extreme, high: 3900 }, confirm]), undefined);
  const target = zone({ id: 'opposing', isBuy: true, bottom: 3978, top: 3980 });
  assert.equal(choose([confirm, extreme], [target])?.kind, 'zone');
  assert.equal(choose([], [{ ...target, active: false }]), undefined);
  assert.equal(choose([], [{ ...target, activeFromTime: at + 1 }]), undefined);
  assert.equal(choose([], [{ ...target, confirmationTime: at + 1 }]), undefined);
  assert.equal(choose([], [{ ...target, invalidatedAt: at - 1 }]), undefined);
});

test('chart trade and MT5 signal share the frozen TP2 while preserving SL, risk and partial-close stages', () => {
  const source = zone({ isBuy: true, bottom: 100, top: 103, startTime: 0, activeFromTime: at + 60 });
  const bars: StructureCandle[] = [
    { time: at + 60, open: 102, high: 102.2, low: 100.5, close: 101, complete: true },
    { time: at + 120, open: 100.9, high: 103.1, low: 100.7, close: 102.9, complete: true },
    { time: at + 180, open: 103, high: 103, low: 103, close: 103, complete: false },
  ];
  const signal = findGoldScalpingCandleSignal(source, 'M15', bars)!;
  const opposite = zone({ id: 'opposing', isBuy: false, bottom: 130, top: 132 });
  const history = [candle(at - 1800, 113, 116), candle(at - 900, 110, 112)];
  const context = { opposingZones: [opposite], h1Zones: [], m15Candles: history };
  const plan = goldScalpingEntryLevels(source, 'M15', bars, signal, 'STAGED_1R_3R_ZONE', context)!;
  assert.equal(goldScalpingEntryLevels(source, 'M15', bars, signal, 'STAGED_1R_3R_ZONE', {
    ...context, opposingZones: [],
  }), undefined, 'a confirmed price turn cannot qualify a trade without the original opposing zone');
  assert.equal(goldScalpingEntryLevels(source, 'M15', bars, signal, 'STAGED_1R_3R_ZONE', {
    ...context, opposingZones: [{ ...opposite, bottom: 110, top: 111 }],
  }), undefined, 'a near opposing zone still rejects the entry even when a turn is beyond 3R');
  const boundary = goldScalpingEntryLevels(source, 'M15', bars, signal, 'STAGED_1R_3R_ZONE', {
    ...context, opposingZones: [{ ...opposite, bottom: 112, top: 113 }], m15Candles: [],
  });
  assert.equal(boundary?.takeProfit, 112, 'legacy exact-3R qualification remains valid');
  assert.ok(plan); assert.equal(plan.takeProfit, 130); assert.equal(plan.zoneTarget?.kind, 'zone');
  assert.equal(plan.entry, 103); assert.equal(plan.stopLoss, 100); assert.equal(plan.riskPips, 30);
  const mt5 = tradeToMt5Signal({ source: 'ENGULFING', setupId: 'GOLD_SCALP:M15:entry', zoneName: 'TJL2',
    zoneTimeframe: 'M15', trade: plan, now: at + 180, pendingExpiryMinutes: 30 });
  assert.equal(mt5.takeProfit, plan.takeProfit); assert.deepEqual(mt5.zoneTarget, plan.zoneTarget);
  const later = [...bars.slice(0, 2), { ...bars[2], complete: true },
    { ...bars[2], time: at + 240, open: 106, high: 106, low: 106, close: 106, complete: true },
    { ...bars[2], time: at + 300, open: 112, high: 112, low: 112, close: 112, complete: true },
    { ...bars[2], time: at + 360, open: 130, high: 130, low: 130, close: 130, complete: true }];
  const result = goldScalpingEntryLevels(source, 'M15', later, signal, 'STAGED_1R_3R_ZONE', {
    ...context, m15Candles: [...history, candle(at + 180, 113, 114)],
  })!;
  assert.equal(result.takeProfit, 130, 'later M15 candles cannot reprice an older setup');
  assert.equal(result.result, 'tp');
  assert.ok(Math.abs(result.realizedReturnR! - (.5 + .3 * 3 + .2 * 27 / 3)) < 1e-8);
  const legacy = goldScalpingEntryLevels(source, 'M15', bars, signal, 'FULL_3R', context)!;
  assert.equal(legacy.takeProfit, 112, 'fixed 3R mode is unaffected');
});
