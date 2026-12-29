import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGoldZoneTradeDisplays, goldZoneBacktestInputs, goldZoneCompletedLevels, goldZoneStageFromVolumes, goldZoneTradeVisibility, isAbhi15OneDisplay, type GoldZoneTradeDisplay } from '../src/services/goldZoneTradeDisplay';
import type { StructureCandle } from '../src/services/marketStructure';
import type { TradeTimeframe } from '../src/services/tradeLevels';

const archive = goldZoneBacktestInputs();

const displayBar = (time: number, changes: Partial<StructureCandle> = {}): StructureCandle => ({
  time, open: 100, high: 101, low: 99, close: 100, complete: true, ...changes,
});
const abhiDisplay = (changes: Partial<GoldZoneTradeDisplay['trade']> = {},
  zoneTimeframe: 'M15' | 'H1' = 'M15', entryTimeframe: 'M1' | 'M5' = 'M1'): GoldZoneTradeDisplay => ({
  id: 'abhi-15-1', origin: 'CHART', zoneTimeframe, zoneName: 'QML', statusLabel: 'ACTIVE',
  trade: { entry: 100, stopLoss: 95, takeProfit: 120, riskFree: 105, riskPips: 50, rewardRisk: 4,
    zoneExitMode: 'HALF_3R_ZONE', calculatedAt: 60, filledAt: 60, status: 'active', pendingAtCreation: false,
    signal: { time: 0, timeframe: entryTimeframe, type: 'T1', candleCount: 2, direction: 'bullish' }, ...changes },
});

test('H1/M5 uses the same Abhi 15/1 display route and M5 candle timing', () => {
  const item = abhiDisplay({}, 'H1', 'M5');
  assert.equal(isAbhi15OneDisplay(item), true);
  const liveBar = displayBar(300, { low: 94, high: 100, close: 95, complete: false });
  const state = goldZoneTradeVisibility(item, [liveBar], 'M5', 305, [liveBar], true);
  assert.equal(state.drawing, false);
  assert.equal(state.statusLabel, 'SL TOUCHED');
});

test('Abhi 15/1 keeps old active trades and TP1 stages visible without a tap-age limit', () => {
  for (const zoneExitStage of [undefined, 'RF', 'TP1'] as const) {
    const item = abhiDisplay({ zoneExitStage });
    assert.deepEqual(goldZoneTradeVisibility(item, [], 'M1', 100000),
      { drawing: true, table: true, statusLabel: 'ACTIVE' });
  }
});

test('Abhi 15/1 removes final drawings immediately and expires rows at five completed chart bars', () => {
  for (const result of ['sl', 'tp', 'rf', 'closed'] as const) {
    for (const timeframe of ['M1', 'M15'] as const) {
      const step = timeframe === 'M1' ? 60 : 900;
      const exitAt = step * 2;
      const item = abhiDisplay({ result, resolvedAt: exitAt });
      const bars = Array.from({ length: 8 }, (_, i) => displayBar(i * step));
      assert.equal(goldZoneTradeVisibility(item, bars, timeframe, exitAt).drawing, false);
      assert.equal(goldZoneTradeVisibility(item, bars, timeframe, exitAt + 5 * step).table, true,
        'the exit candle is excluded and only four following bars have closed');
      assert.equal(goldZoneTradeVisibility(item, bars, timeframe, exitAt + 6 * step).table, false);
      const sparse = [bars[3], bars[3], bars[5], { ...bars[6], complete: false }];
      assert.equal(goldZoneTradeVisibility(item, sparse, timeframe, exitAt + 20 * step).table, true,
        'elapsed time, duplicate bars and forming bars cannot replace five actual closed bars');
    }
  }
});

test('Abhi 15/1 live SL and TP2 touches retire drawings before candle close without changing results', () => {
  for (const sell of [false, true]) {
    const item = abhiDisplay(sell ? { stopLoss: 105, takeProfit: 80,
      signal: { ...abhiDisplay().trade.signal, direction: 'bearish' } } : {});
    for (const tp of [false, true]) {
      const quote = tp ? item.trade.takeProfit : item.trade.stopLoss;
      const liveBar = displayBar(120, { high: Math.max(100, quote), low: Math.min(100, quote), close: quote, complete: false });
      const state = goldZoneTradeVisibility(item, [liveBar], 'M1', 125, [liveBar], true);
      assert.equal(state.drawing, false);
      assert.equal(state.table, true);
      assert.equal(state.statusLabel, tp ? 'TP2 TOUCHED' : 'SL TOUCHED');
      assert.equal(item.trade.result, undefined, 'chart touches never become broker or backtest results');
      assert.equal(goldZoneTradeVisibility(item, [liveBar], 'M1', 125, [liveBar], false).drawing, true,
        'replay must not inspect a forming candle range');
      assert.equal(goldZoneTradeVisibility({ ...item, trade: { ...item.trade, filledAt: undefined } },
        [liveBar], 'M1', 125, [liveBar], true).drawing, true, 'unfilled limits have no exit touch');
    }
  }
});

test('Abhi 15/1 handles ambiguous touches and ignores pre-fill wicks and other routes', () => {
  const item = abhiDisplay();
  const both = displayBar(120, { low: 94, high: 121, close: 100, complete: false });
  assert.equal(goldZoneTradeVisibility(item, [both], 'M1', 125, [both], true).statusLabel,
    'SL / TP2 TOUCHED · ORDER UNKNOWN');
  const midBarFill = abhiDisplay({ filledAt: 122 });
  assert.equal(goldZoneTradeVisibility(midBarFill, [both], 'M1', 125, [both], true).drawing, true);
  assert.equal(goldZoneTradeVisibility(midBarFill, [both], 'M1', 125,
    [{ ...both, close: 121 }], true).drawing, false);
  const touched = goldZoneTradeVisibility(midBarFill, [both], 'M1', 125,
    [{ ...both, close: 121 }], true);
  assert.equal(goldZoneTradeVisibility(midBarFill, [both], 'M1', 126,
    [both], true, touched.touch).drawing, false, 'a detected touch cannot reappear after the quote reverses');
  assert.equal(goldZoneTradeVisibility({ ...item, origin: 'BACKTEST' }, [both], 'M1', 125, [both], true).drawing, true);
  assert.deepEqual(goldZoneTradeVisibility({ ...item, zoneTimeframe: 'H1', trade: { ...item.trade,
    result: 'tp', resolvedAt: 120, signal: { ...item.trade.signal, timeframe: 'M5' } } }, [], 'H1', 100000),
  { drawing: false, table: true, statusLabel: 'ACTIVE' });
});

test('Abhi 15/1 completed table rows retain levels without offering to restore the drawing', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { GoldZoneTableRows } = await import('../src/components/OandaProChart');
  const item = abhiDisplay();
  const render = (drawingVisible: boolean) => renderToStaticMarkup(createElement(GoldZoneTableRows,
    { item, replay: false, drawingVisible, onFit: () => {} }));
  const active = render(true);
  assert.match(active, /Abhi 15\/1 Strategy/);
  assert.match(active, /gold-zone-fit-drawing/);
  const completed = render(false);
  assert.match(completed, /gold-zone-trade-details/);
  assert.match(completed, /TP2/);
  assert.doesNotMatch(completed, /gold-zone-fit-drawing/);
});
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
