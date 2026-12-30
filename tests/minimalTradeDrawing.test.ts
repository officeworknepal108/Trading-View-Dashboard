import assert from 'node:assert/strict';
import test from 'node:test';
import { abhi15OneDrawingLevels, minimalTradeDrawingLevels } from '../src/services/minimalTradeDrawing';
import type { TradeLevels } from '../src/services/tradeLevels';

test('minimal SELL drawing shows only the agreed prices and RR', () => {
  const input = { entry: 3657.265, stopLoss: 3662.265, tp2: 3629.390, direction: 'bearish' as const };
  const before = JSON.stringify(input);
  const levels = minimalTradeDrawingLevels(input);
  assert.deepEqual(levels.map(level => level.label), [
    'ENTRY 3,657.265 · RR 1:5.58', 'SL 3,662.265', '1R 3,652.265', 'TP1 3,642.265', 'TP2 3,629.390',
  ]);
  assert.equal(JSON.stringify(input), before, 'formatting a drawing cannot change trade prices');
});

test('minimal BUY drawing puts 1R and TP1 above entry and measures RR to TP2', () => {
  const levels = minimalTradeDrawingLevels({ entry: 100, stopLoss: 95, tp2: 130, direction: 'bullish' });
  assert.deepEqual(levels.map(level => level.price), [100, 95, 105, 115, 130]);
  assert.equal(levels[0].label, 'ENTRY 100.000 · RR 1:6.00');
});

test('invalid stops or targets cannot create misleading level labels', () => {
  for (const input of [
    { entry: 100, stopLoss: 100, tp2: 130, direction: 'bullish' as const },
    { entry: 100, stopLoss: 105, tp2: 130, direction: 'bullish' as const },
    { entry: 100, stopLoss: 95, tp2: 90, direction: 'bullish' as const },
    { entry: 100, stopLoss: 105, tp2: NaN, direction: 'bearish' as const },
  ]) assert.deepEqual(minimalTradeDrawingLevels(input), []);
});

test('compact drawings apply to both Gold Abhi 15/1 routes and exclude Intraday and Abhi Scalp Logic', () => {
  const trade: TradeLevels = { entry: 3657.265, stopLoss: 3662.265, takeProfit: 3629.390,
    riskFree: 3652.265, riskPips: 50, rewardRisk: 5.575, zoneExitMode: 'STAGED_1R_3R_ZONE',
    calculatedAt: 1800, filledAt: 1800, status: 'active', pendingAtCreation: false,
    signal: { type: 'T2', candleCount: 3, direction: 'bearish', time: 1740, timeframe: 'M1' } };
  const overlay = { symbol: 'XAUUSD', style: 'SCALPING', zoneEngulfing: true, zoneTimeframe: 'M15' as const, trade };
  const before = JSON.stringify(overlay);
  assert.equal(abhi15OneDrawingLevels(overlay)?.length, 5);
  assert.equal(abhi15OneDrawingLevels({ ...overlay, zoneTimeframe: 'H1',
    trade: { ...trade, signal: { ...trade.signal, timeframe: 'M5' } } })?.length, 5);
  for (const variant of [
    { ...overlay, style: 'INTRADAY' }, { ...overlay, style: 'SCALP_1_1' },
    { ...overlay, symbol: 'EURUSD' }, { ...overlay, zoneEngulfing: false },
    { ...overlay, trade: { ...trade, signal: { ...trade.signal, timeframe: 'M15' as const } } },
  ]) assert.equal(abhi15OneDrawingLevels(variant), undefined);
  assert.equal(JSON.stringify(overlay), before, 'the drawing never changes the trade or its execution rules');
});
