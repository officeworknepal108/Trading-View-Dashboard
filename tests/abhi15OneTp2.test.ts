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

for (const buy of [false, true]) test(`${buy ? 'BUY' : 'SELL'} TP2 chooses confirmed turns or the nearer opposing zone`, () => {
  const price = (p: number) => buy ? 8000 - p : p;
  const source = buy ? mirrorZone(zone()) : zone();
  const target = zone({ id: 'target', isBuy: true, bottom: 3973, top: 3975 });
  const bars = [candle(at - 2700, 3980), candle(at - 1800, 3983), candle(at - 900, 3990)];
  const select = (targets = [target], history = bars) => abhi15OneTp2Target(source,
    buy ? targets.map(mirrorZone) : targets, buy ? history.map(mirrorCandle) : history, 4000, price(4005), at);
  const level = select()!;
  assert.equal(level.price, price(3980));
  assert.equal(level.kind, buy ? 'price-high' : 'price-low');
  assert.equal(level.candle?.time, at - 2700);
  assert.equal(level.confirmationCandle?.time, at - 1800);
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

test('turn confirmation must be completed and known at entry; zones retain stable tie priority', () => {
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
  assert.ok(plan); assert.equal(plan.takeProfit, 116); assert.equal(plan.zoneTarget?.kind, 'price-high');
  assert.equal(plan.entry, 103); assert.equal(plan.stopLoss, 100); assert.equal(plan.riskPips, 30);
  const mt5 = tradeToMt5Signal({ source: 'ENGULFING', setupId: 'GOLD_SCALP:M15:entry', zoneName: 'TJL2',
    zoneTimeframe: 'M15', trade: plan, now: at + 180, pendingExpiryMinutes: 30 });
  assert.equal(mt5.takeProfit, plan.takeProfit); assert.deepEqual(mt5.zoneTarget, plan.zoneTarget);
  const later = [...bars.slice(0, 2), { ...bars[2], complete: true },
    { ...bars[2], time: at + 240, open: 106, high: 106, low: 106, close: 106, complete: true },
    { ...bars[2], time: at + 300, open: 112, high: 112, low: 112, close: 112, complete: true },
    { ...bars[2], time: at + 360, open: 116, high: 116, low: 116, close: 116, complete: true }];
  const result = goldScalpingEntryLevels(source, 'M15', later, signal, 'STAGED_1R_3R_ZONE', {
    ...context, m15Candles: [...history, candle(at + 180, 113, 114)],
  })!;
  assert.equal(result.takeProfit, 116, 'later M15 candles cannot reprice an older setup');
  assert.equal(result.result, 'tp');
  assert.ok(Math.abs(result.realizedReturnR! - (.5 + .3 * 3 + .2 * 13 / 3)) < 1e-8);
  const legacy = goldScalpingEntryLevels(source, 'M15', bars, signal, 'FULL_3R', context)!;
  assert.equal(legacy.takeProfit, 112, 'fixed 3R mode is unaffected');
});
