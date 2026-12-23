import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGoldZoneTradeDisplays, goldZoneBacktestInputs, goldZoneCompletedLevels, goldZoneStageFromVolumes } from '../src/services/goldZoneTradeDisplay';
import type { TradeTimeframe } from '../src/services/tradeLevels';

const archive = goldZoneBacktestInputs();
test('staged report drawing ledger retains BUY/SELL directions and partial-plus-BE returns', () => {
  const filled = archive.filter(r => r.trade.filledAt !== undefined);
  assert.equal(filled.filter(r => r.trade.signal.direction === 'bullish').length, 6);
  assert.equal(filled.filter(r => r.trade.signal.direction === 'bearish').length, 8);
  assert.equal(filled.filter(r => r.trade.result === 'rf').length, 10);
  assert.equal(filled.filter(r => r.trade.result === 'sl').length, 2);
  assert.equal(filled.filter(r => r.trade.result === 'tp').length, 2);
});
const afterStudy = Date.UTC(2026, 11, 23) / 1000;
const steps: Record<string, number> = { M1: 60, M5: 300, M15: 900, H1: 3600 };
const candles = (tf: TradeTimeframe) => [...new Set(archive.flatMap(r =>
  [r.trade.calculatedAt, r.trade.filledAt].filter((t): t is number => t !== undefined)
    .map(t => Math.floor(t / steps[tf]) * steps[tf])))].map(time => ({ time }));

test('completion ticks retain reached stages after BE and hide future milestones in replay', () => {
  const expected = { '1R → BE': [true, false, false], 'TP1 → BE': [true, true, false], TP2: [true, true, true], SL: [false, false, false] };
  for (const tf of ['M15', 'H1'] as const) {
    for (const row of buildGoldZoneTradeDisplays(archive, tf, candles(tf), afterStudy)) {
      assert.deepEqual(Object.values(goldZoneCompletedLevels(row.trade)), expected[row.statusLabel as keyof typeof expected]);
      const before = buildGoldZoneTradeDisplays([row], tf, candles(tf), row.trade.filledAt!)[0];
      assert.deepEqual(goldZoneCompletedLevels(before.trade), { rf: false, tp1: false, tp2: false });
    }
  }
  const source = archive.find(r => r.trade.result === 'tp')!;
  const active = { ...source.trade, result: undefined, zoneExitStage: 'RF' as const };
  assert.deepEqual(goldZoneCompletedLevels(active), { rf: true, tp1: false, tp2: false });
  assert.deepEqual(goldZoneCompletedLevels({ ...active, zoneExitStage: 'TP1' }), { rf: true, tp1: true, tp2: false });
  assert.deepEqual(goldZoneCompletedLevels({ ...source.trade, filledAt: undefined }), { rf: false, tp1: false, tp2: false });
});

test('zone results distinguish 1R/BE, TP1/BE, TP2 and SL from confirmed checkpoint evidence', () => {
  const rows = buildGoldZoneTradeDisplays(archive, 'M15', candles('M15'), afterStudy);
  const all = [...rows, ...buildGoldZoneTradeDisplays(archive, 'H1', candles('H1'), afterStudy)];
  for (const [label, count] of [['1R → BE', 7], ['TP1 → BE', 3], ['TP2', 2], ['SL', 2]] as const)
    assert.equal(all.filter(r => r.statusLabel === label).length, count);
  const source = archive.find(r => r.trade.zoneExitStage === 'TP1' && r.trade.result === 'rf')!;
  const gap = { ...source, trade: { ...source.trade, realizedReturnR: -.25 } };
  assert.equal(buildGoldZoneTradeDisplays([gap], gap.zoneTimeframe, candles(gap.zoneTimeframe), afterStudy)[0].statusLabel, 'TP1 → BE',
    'an adverse execution price does not change which milestone was reached');
  const before = buildGoldZoneTradeDisplays([source], source.zoneTimeframe, candles(source.zoneTimeframe), source.trade.filledAt!)[0];
  assert.equal(before.trade.zoneExitStage, undefined, 'replay must not expose a future checkpoint');
  assert.equal(goldZoneStageFromVolumes({ initialVolume: .1, partialClosedVolume: .05 }), 'RF');
  assert.equal(goldZoneStageFromVolumes({ initialVolume: .1, partialClosedVolume: .08 }), 'TP1');
  assert.equal(goldZoneStageFromVolumes({ initialVolume: .1, partialClosedVolume: .03 }), undefined);
  assert.equal(goldZoneStageFromVolumes({ initialVolume: .1, partialClosedVolume: .2 }), undefined);
});

test('saved report fills appear on exactly their source and confirmation charts with identical levels', () => {
  for (const [tf, count] of [['M15', 10], ['M1', 10], ['H1', 4], ['M5', 4]] as const) {
    const rows = buildGoldZoneTradeDisplays(archive, tf, candles(tf), afterStudy);
    assert.equal(rows.length, count);
    assert.ok(rows.every(r => r.markerTime !== undefined && r.zoneBounds));
    assert.ok(rows.every(r => r.origin === 'BACKTEST' && r.trade.riskFreeEnabled === true));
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
  const gap = { ...archive.find(r => r.trade.result)!, gapExposed: true };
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
