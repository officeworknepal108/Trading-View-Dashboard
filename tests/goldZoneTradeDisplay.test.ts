import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGoldZoneTradeDisplays, goldZoneBacktestInputs } from '../src/services/goldZoneTradeDisplay';
import type { TradeTimeframe } from '../src/services/tradeLevels';

const archive = goldZoneBacktestInputs();
const afterStudy = Date.UTC(2026, 11, 23) / 1000;
const steps: Record<string, number> = { M1: 60, M5: 300, M15: 900, H1: 3600 };
const candles = (tf: TradeTimeframe) => [...new Set(archive.flatMap(r =>
  [r.trade.calculatedAt, r.trade.filledAt].filter((t): t is number => t !== undefined)
    .map(t => Math.floor(t / steps[tf]) * steps[tf])))].map(time => ({ time }));

test('saved report fills appear on exactly their source and confirmation charts with identical levels', () => {
  for (const [tf, count] of [['M15', 12], ['M1', 12], ['H1', 8], ['M5', 8]] as const) {
    const rows = buildGoldZoneTradeDisplays(archive, tf, candles(tf), afterStudy);
    assert.equal(rows.length, count);
    assert.ok(rows.every(r => r.markerTime !== undefined && r.zoneBounds));
    assert.ok(rows.every(r => r.origin === 'BACKTEST' && r.trade.riskFreeEnabled === false));
  }
  const source = archive.find(r => r.zoneTimeframe === 'M15' && r.trade.filledAt !== undefined)!;
  const m15 = buildGoldZoneTradeDisplays([source], 'M15', candles('M15'), afterStudy)[0];
  const m1 = buildGoldZoneTradeDisplays([source], 'M1', candles('M1'), afterStudy)[0];
  assert.deepEqual(m15.trade, m1.trade);
  assert.deepEqual(m15.zoneBounds, m1.zoneBounds);
  assert.deepEqual(buildGoldZoneTradeDisplays([source], 'H1', candles('H1'), afterStudy), []);
  assert.deepEqual(buildGoldZoneTradeDisplays([source], 'M5', candles('M5'), afterStudy), []);
});

test('replay reveals no future setup, fill, result or gap label', () => {
  const source = archive.find(r => r.trade.pendingAtCreation && r.trade.filledAt! > r.trade.calculatedAt && r.trade.result)!;
  const tf = source.zoneTimeframe;
  assert.deepEqual(buildGoldZoneTradeDisplays([source], tf, candles(tf), source.trade.calculatedAt - 1), []);
  const pending = buildGoldZoneTradeDisplays([source], tf, candles(tf), source.trade.calculatedAt)[0];
  assert.equal(pending.markerTime, undefined);
  assert.equal(pending.statusLabel, 'PENDING LIMIT');
  assert.equal(pending.trade.result, undefined);
  assert.equal(pending.trade.realizedReturnR, undefined);
  const active = buildGoldZoneTradeDisplays([source], tf, candles(tf), source.trade.filledAt!)[0];
  assert.notEqual(active.markerTime, undefined);
  assert.equal(active.statusLabel, 'ACTIVE');
  assert.equal(active.trade.result, undefined);
  const gap = archive.find(r => r.gapExposed)!;
  assert.equal(buildGoldZoneTradeDisplays([gap], gap.zoneTimeframe, candles(gap.zoneTimeframe), gap.trade.filledAt!)[0].gapExposed, false);
  const done = buildGoldZoneTradeDisplays([source], tf, candles(tf), source.resultKnownAt!)[0];
  assert.equal(done.trade.result, source.trade.result);
  assert.equal(done.trade.realizedReturnR, source.trade.realizedReturnR);
});

test('cancelled limits never have filled arrows and confirmed broker data overrides simulations', () => {
  const cancelled = archive.find(r => r.trade.status === 'closed')!;
  const tf = cancelled.zoneTimeframe;
  assert.equal(buildGoldZoneTradeDisplays([cancelled], tf, candles(tf), cancelled.trade.calculatedAt)[0].markerTime, undefined);
  assert.deepEqual(buildGoldZoneTradeDisplays([cancelled], tf, candles(tf), afterStudy), []);
  const source = archive.find(r => r.zoneTimeframe === tf && r.trade.result)!;
  const broker = { ...source, id: 'MT5:confirmed', origin: 'MT5' as const,
    trade: { ...source.trade, entry: source.trade.entry + .01 } };
  const rows = buildGoldZoneTradeDisplays([broker, source], tf, candles(tf), afterStudy);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, broker.id);
  assert.equal(rows[0].trade.entry, broker.trade.entry);
  assert.equal(source.trade.entry + .01, broker.trade.entry);
  const rejectedFill = { ...broker, trade: { ...broker.trade, filledAt: undefined, result: undefined,
    status: 'closed' as const }, resultKnownAt: source.resultKnownAt };
  assert.deepEqual(buildGoldZoneTradeDisplays([source, rejectedFill], tf, candles(tf), afterStudy), []);
});
