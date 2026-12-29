import test from 'node:test';
import assert from 'node:assert/strict';
import { scalpFibBarPaths, type ScalpFibPath } from '../src/services/scalpFibExit';
import type { Mt5SignalInput, OpposingFibProfitZone } from '../src/services/mt5Automation';

const signal = { direction: 'BUY', entry: 100, stopLoss: 90, takeProfit: 112.5,
  zoneTimeframe: 'M15', expiresAt: 10000 } as Mt5SignalInput;
const zone: OpposingFibProfitZone = { id: 'opposing', timeframe: 'M15', isBuy: false, bottom: 105, top: 106 };
const bar = { time: 1800, open: 102, high: 107, low: 101, close: 104, complete: true };

test('Fib touch takes exactly 80%, then confirmed engulfing closes the remaining 20% at its current price', () => {
  const partials = scalpFibBarPaths(bar, signal, { mask: 1, exit: 0, filledAt: 900 }, [zone], [zone]);
  assert.equal(partials.length, 1);
  assert.equal(partials[0].exit, 0);
  assert.deepEqual(partials[0].chartFibPartial, { at: 1800, observedAt: 2700, price: 105, fraction: .8, zoneId: zone.id });
  const next = { time: 2700, open: 104, high: 104, low: 103, close: 103, complete: true };
  const closed = scalpFibBarPaths(next, signal, partials[0], [zone], [{ ...zone, engulfingConfirmedAt: 3600 }]);
  assert.equal(closed.length, 1);
  assert.equal(closed[0].exitReason, 'FIB_ENGULFING');
  assert.equal(closed[0].closePrice, 103);
  assert.ok(Math.abs(closed[0].realizedReturnR! - .46) < 1e-8);
  assert.equal(closed[0].resolvedAt, 2700);
  assert.equal(signal.stopLoss, 90); assert.equal(signal.takeProfit, 112.5);
});

test('remaining 20% retains the original SL and weighted return after the partial exit', () => {
  const [partial] = scalpFibBarPaths(bar, signal, { mask: 1, exit: 0 }, [zone], [zone]);
  const paths = scalpFibBarPaths({ ...bar, time: 2700, open: 104, high: 104, low: 89, close: 91 }, signal, partial, [zone], [zone]);
  assert.ok(paths.every(p => p.exit === -1 && p.exitReason === 'SL'));
  assert.ok(paths.every(p => Math.abs(p.realizedReturnR! - .2) < 1e-8));
});

test('a zone first qualified at the close cannot retroactively close an earlier wick touch', () => {
  const paths = scalpFibBarPaths(bar, signal, { mask: 1, exit: 0 }, [], [{ ...zone, engulfingConfirmedAt: 2700 }]);
  assert.ok(paths.every(p => p.exit === 0 && !p.chartFibPartial));
});

test('a previously confirmed zone closes fully on touch; a lower timeframe cannot close an M15 trade', () => {
  const paths = scalpFibBarPaths(bar, signal, { mask: 1, exit: 0 }, [{ ...zone, engulfingConfirmedAt: 1800 }], []);
  assert.ok(paths.every(p => p.exit === 3 && p.closePrice === 105 && !p.chartFibPartial));
  const ignored = scalpFibBarPaths(bar, signal, { mask: 1, exit: 0 }, [{ ...zone, timeframe: 'M5' }], []);
  assert.ok(ignored.every(p => p.exit === 0 && !p.chartFibPartial));
});

test('SELL mirrors BUY and simultaneous fill/touch paths preserve uncertainty', () => {
  const sell = { ...signal, direction: 'SELL' as const, stopLoss: 110, takeProfit: 87.5 };
  const buyZone = { ...zone, isBuy: true, bottom: 94, top: 95 };
  const [partial] = scalpFibBarPaths({ ...bar, open: 98, high: 99, low: 93, close: 96 }, sell, { mask: 1, exit: 0 }, [buyZone], [buyZone]);
  assert.equal(partial.chartFibPartial?.price, 95);
  const ambiguous = scalpFibBarPaths({ ...bar, open: 102, high: 107, low: 99, close: 102 }, signal, { mask: 0, exit: 0 }, [zone], [zone]);
  assert.ok(ambiguous.some(p => p.mask && p.chartFibPartial));
  assert.ok(ambiguous.some(p => p.mask && !p.chartFibPartial));
});

test('touch before a late fill, expiry, and SL/TP gaps never create an exit on an unfilled position', () => {
  const gap = scalpFibBarPaths({ ...bar, open: 89, low: 88, close: 102 }, signal, { mask: 0, exit: 0 }, [zone], [zone]);
  assert.ok(gap.every(p => !p.mask && !p.chartFibPartial));
  const expired = scalpFibBarPaths({ ...bar, low: 99 }, { ...signal, expiresAt: bar.time }, { mask: 0, exit: 0 }, [zone], [zone]);
  assert.ok(expired.every(p => !p.mask && !p.chartFibPartial));
});

test('H4 remainder confirmation requires the existing MTF CHoCH route', () => {
  const [partial] = scalpFibBarPaths(bar, signal, { mask: 1, exit: 0 }, [{ ...zone, timeframe: 'H4', engulfingConfirmedAt: 1800 }], []);
  assert.ok(partial.chartFibPartial); assert.equal(partial.exit, 0);
  const next = { ...zone, timeframe: 'H4' as const, engulfingConfirmedAt: 1800, confirmationRoute: 'MTF_CHOCH' as const };
  const closed = scalpFibBarPaths({ ...bar, time: 2700 }, signal, partial, [next], [next]);
  assert.ok(closed.every(p => p.exit === 3));
});
