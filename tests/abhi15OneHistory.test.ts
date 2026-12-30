import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TRADE_STRATEGIES, matchesTradeStrategies, tradeHistoryStrategy, tradeHistoryStrategyLabel } from '../src/services/tradeHistoryStrategy';
import { abhi15OneHistoryOutcome } from '../src/services/abhi15OneHistory';
import { DEFAULT_TRADE_RECORD_FILTERS, filterAccuracyTradeRecords, filterTradeRecords, selectAccuracyChartEntries } from '../src/services/tradeRecordFilters';
import { TradeStrategyCheckboxes } from '../src/components/TradeMultiSelect';
import { abhi15OneAccuracyCounts, EngulfingAccuracyTable, entryArrowResultLabel, goldZoneChartEntryDisplays, tradeDrawingFromRecord } from '../src/components/OandaProChart';
import { calculateJournalPerformance, journalResultLabel, tradeResultR, type JournalTradeRecord } from '../src/components/TradeJournal';

const at = Date.UTC(2026, 11, 25, 12) / 1000;
const abhi: JournalTradeRecord = { id: 'GOLD_SCALP:M15:entry', symbol: 'XAUUSD', tradeStyle: 'SCALPING',
  source: 'ENGULFING', zoneName: 'QML', zoneTimeframe: 'M15', signalTimeframe: 'M1', direction: 'bullish',
  signalAt: at - 120, openedAt: at - 60, completedAt: at, engulfingType: 'T1',
  entry: 100, stopLoss: 95, takeProfit: 130, rewardRisk: 6, riskPips: 50, result: 'tp',
  zoneExitMode: 'STAGED_1R_3R_ZONE', zoneExitStage: 'TP1', realizedReturnR: 2.6, realizedProfit: 260 };
const completed: JournalTradeRecord[] = [abhi,
  { ...abhi, id: 'tp1-be', result: 'rf', realizedReturnR: 1.4, realizedProfit: 140 },
  { ...abhi, id: 'one-r-be', result: 'rf', zoneExitStage: 'RF', realizedReturnR: .5, realizedProfit: 50 },
  { ...abhi, id: 'sl', result: 'sl', zoneExitStage: undefined, realizedReturnR: -1, realizedProfit: -100 }];
const scalp: JournalTradeRecord = { ...abhi, id: 'general-scalp', zoneTimeframe: 'H1', signalTimeframe: 'M5',
  result: undefined, completedAt: undefined, realizedReturnR: undefined, realizedProfit: undefined,
  zoneExitMode: undefined, zoneExitStage: undefined };

test('saved Gold M15/M1 and H1/M5 engulfings belong to Abhi 15/1; execution styles and results remain unchanged', () => {
  const original = structuredClone(abhi);
  assert.equal(tradeHistoryStrategy(abhi), 'ABHI_15_1');
  assert.equal(tradeHistoryStrategy({ ...abhi, symbol: undefined }), 'ABHI_15_1', 'legacy Gold histories default to Gold');
  assert.equal(tradeHistoryStrategy({ ...abhi, tradeStyle: undefined, zoneTimeframe: undefined, source: undefined }),
    'ABHI_15_1', 'the saved Gold ID identifies legacy records without rewriting them');
  assert.equal(matchesTradeStrategies(abhi, ['SCALPING']), false);
  assert.equal(matchesTradeStrategies(abhi, ['ABHI_15_1']), true);
  assert.equal(tradeHistoryStrategy(scalp), 'ABHI_15_1');
  assert.equal(matchesTradeStrategies(scalp, ['ABHI_15_1']), true);
  assert.equal(matchesTradeStrategies(scalp, ['SCALPING']), false);
  assert.equal(tradeHistoryStrategy({ ...scalp, source: 'MTF', tradeStyle: 'INTRADAY' }), 'SCALPING');
  assert.equal(tradeHistoryStrategy({ ...abhi, symbol: 'EURUSD' }), 'SCALPING');
  assert.equal(tradeHistoryStrategy({ ...abhi, source: 'MTF' }), 'SCALPING');
  assert.equal(tradeHistoryStrategy({ ...abhi, tradeStyle: 'SCALP_1_1', signalTimeframe: 'M15' }), 'SCALP_1_1');
  assert.equal(tradeHistoryStrategy({ ...abhi, tradeStyle: 'INTRADAY' }), 'INTRADAY');
  assert.deepEqual(abhi, original);
});

test('arrows, accuracy, and journal select exactly the same Abhi trades for every strategy combination', () => {
  const records = [...completed, scalp,
    { ...abhi, id: 'abhi-scalp-logic', tradeStyle: 'SCALP_1_1' as const, signalTimeframe: 'M15' as const },
    { ...abhi, id: 'intraday', tradeStyle: 'INTRADAY' as const, signalTimeframe: 'M15' as const },
    { ...abhi, id: 'bollinger', tradeStyle: 'BOLLINGER_M5' as const, signalTimeframe: 'M5' as const }];
  for (let mask = 0; mask < 1 << TRADE_STRATEGIES.length; mask++) {
    const selected = TRADE_STRATEGIES.filter((_, i) => mask & 1 << i);
    const filters = { ...DEFAULT_TRADE_RECORD_FILTERS, timeframes: 'ALL' as const, tradeStyle: selected };
    const arrowRecords = records.filter(record => matchesTradeStrategies(record, selected));
    const accuracy = filterAccuracyTradeRecords(records, filters, 'UTC', 'XAUUSD');
    const journal = filterTradeRecords(records, filters, 'UTC');
    assert.deepEqual(accuracy.map(r => r.id), arrowRecords.map(r => r.id));
    assert.deepEqual(journal.map(r => r.id), arrowRecords.map(r => r.id));
    assert.equal(new Set(journal.map(r => r.id)).size, journal.length);
  }
  const selected = filterAccuracyTradeRecords(records, { ...DEFAULT_TRADE_RECORD_FILTERS,
    timeframes: 'ALL', tradeStyle: ['ABHI_15_1'] }, 'UTC', 'XAUUSD');
  assert.deepEqual(selectAccuracyChartEntries(selected, null, 'M1', at).map(r => r.id), completed.map(r => r.id));
  assert.equal(calculateJournalPerformance(selected).realizedProfit, 350);
});

test('TP1, TP2, stop loss, and partial-profit break-even labels agree with realized R', () => {
  assert.deepEqual(completed.map(journalResultLabel), ['TP2', 'TP1 → BE', '1R → BE', 'SL']);
  assert.deepEqual(completed.map(tradeResultR), [2.6, 1.4, .5, -1]);
  assert.equal(abhi15OneHistoryOutcome({ ...abhi, result: 'rf', zoneExitStage: undefined,
    volume: 1, partialClosedVolume: .8 })?.label, 'TP1 → BE');
  assert.equal(abhi15OneHistoryOutcome({ ...abhi, result: 'rf', zoneExitStage: undefined,
    volume: 1, partialClosedVolume: .5 })?.label, '1R → BE');
  assert.equal(abhi15OneHistoryOutcome({ ...abhi, result: 'rf', zoneExitStage: undefined,
    realizedReturnR: 1.4 })?.label, 'BE', 'do not guess checkpoints from a cash or R return');
  const counts = abhi15OneAccuracyCounts([...completed, scalp, { ...abhi, id: 'open', result: 'open' }]);
  assert.equal(counts.entries, 4); assert.equal(counts.tp1, 2); assert.equal(counts.tp2, 1);
  assert.equal(counts.oneRBe, 1); assert.equal(counts.tp1Be, 1); assert.equal(counts.sl, 1);
  assert.equal(counts.wins, 3); assert.equal(counts.losses, 1); assert.equal(counts.totalR, 3.5);
});

test('history selectors and the trade-style summary display Abhi 15/1 without a duplicate banner', () => {
  const choices = renderToStaticMarkup(React.createElement(TradeStrategyCheckboxes, {
    label: 'Shared history strategies', selected: ['ABHI_15_1'], onChange: () => undefined,
  }));
  assert.match(choices, /Abhi 15\/1 Strategy/);
  assert.equal((choices.match(/checked=""/g) ?? []).length, 1);
  const html = renderToStaticMarkup(React.createElement(EngulfingAccuracyTable, {
    records: completed, entryArrows: completed.map(r => ({ id: r.id })), allRecords: [...completed, scalp],
    mt5Records: [], timeframe: 'M1', showAllTrades: true, historyAsOf: at + 60,
    timeZone: 'UTC', marketSymbol: 'XAUUSD', entryArrowsVisible: true,
    selectedStrategies: ['ABHI_15_1'], onStrategiesChange: () => undefined, onClose: () => undefined,
  }));
  assert.match(html, /Abhi 15\/1 Strategy/);
  assert.doesNotMatch(html, /abhi-15-1-accuracy-summary/);
  assert.doesNotMatch(html, /Trade ID: general-scalp/);
});

test('Gold entry arrows and accuracy retain the same chart result when broker and stale simulation results disagree', () => {
  for (const [zoneTimeframe, signalTimeframe] of [['M15', 'M1'], ['H1', 'M5']] as const) {
    const chart = { ...abhi, zoneTimeframe, signalTimeframe, signalAt: at - 600,
      openedAt: at - 300, result: 'sl' as const, realizedReturnR: -1, realizedProfit: undefined };
    const broker = { ...chart, id: 'MT5:123', brokerTicket: 123, mt5Managed: true,
      result: 'tp' as const, realizedReturnR: 6 };
    const stale = { id: 'stale-simulation', origin: 'CHART' as const, zoneName: chart.zoneName,
      zoneTimeframe, resultKnownAt: chart.completedAt, trade: tradeDrawingFromRecord({ ...chart, result: 'tp' }) };
    const before = JSON.stringify([chart, broker, stale]);
    for (const timeframe of [zoneTimeframe, signalTimeframe]) {
      const arrows = goldZoneChartEntryDisplays([stale, { ...stale, id: broker.id, origin: 'MT5' }],
        [chart, broker], timeframe, [{ time: at - 300 }], at + 60);
      assert.equal(arrows.length, 1);
      assert.equal(arrows[0].id, chart.id);
      assert.equal(arrows[0].trade.result, 'sl');
      assert.equal(arrows[0].trade.realizedReturnR, -1);
      assert.equal(entryArrowResultLabel(arrows[0].trade, 'ABHI_15_1'), journalResultLabel(chart));
      const html = renderToStaticMarkup(React.createElement(EngulfingAccuracyTable, {
        records: [chart], allRecords: [chart], mt5Records: [broker],
        entryArrows: arrows.map(({ id }) => ({ id })), timeframe, historyAsOf: at + 60,
        timeZone: 'UTC', marketSymbol: 'XAUUSD', showAllTrades: true, entryArrowsVisible: true,
        selectedStrategies: ['ABHI_15_1'], onStrategiesChange: () => {}, onClose: () => {},
      }));
      assert.match(html, /1 setup · 1 arrow/);
      assert.match(html, /Trade ID: GOLD_SCALP:M15:entry/);
      assert.doesNotMatch(html, /Trade ID: MT5:123/);
    }
    assert.equal(JSON.stringify([chart, broker, stale]), before);
    const retained = goldZoneChartEntryDisplays([stale], [], zoneTimeframe, [{ time: at - 300 }], at + 60);
    assert.equal(retained.length, 1, 'completed arrows survive missing or still-loading accuracy history');
    assert.equal(retained[0].id, stale.id);
    assert.equal(retained[0].markerTime, at - 300);
    assert.equal(retained[0].trade.result, 'tp');
    const replay = goldZoneChartEntryDisplays([], [chart], signalTimeframe, [{ time: at - 300 }], at - 1)[0];
    assert.equal(replay.trade.result, undefined, 'replay masks future results');
    assert.equal(replay.trade.realizedReturnR, undefined);
    assert.equal(entryArrowResultLabel(replay.trade, 'ABHI_15_1'), undefined);
  }
});

test('Gold chart and broker arrows remain visible while shared history loads and when only some trades match', () => {
  const record = { ...abhi, signalAt: at - 600, openedAt: at - 300, realizedProfit: undefined };
  const current = [
    { id: 'chart-completed', origin: 'CHART' as const, zoneName: record.zoneName,
      zoneTimeframe: record.zoneTimeframe, trade: tradeDrawingFromRecord(record) },
    { id: 'broker-completed', origin: 'MT5' as const, zoneName: record.zoneName,
      zoneTimeframe: record.zoneTimeframe, trade: tradeDrawingFromRecord({ ...record, signalAt: at - 540 }) },
    { id: 'chart-active', origin: 'CHART' as const, zoneName: record.zoneName,
      zoneTimeframe: record.zoneTimeframe, trade: tradeDrawingFromRecord({ ...record, signalAt: at - 480, result: 'open' }) },
    { id: 'broker-active', origin: 'MT5' as const, zoneName: record.zoneName,
      zoneTimeframe: record.zoneTimeframe, trade: tradeDrawingFromRecord({ ...record, signalAt: at - 420, result: 'open' }) },
  ];
  for (const timeframe of ['M1', 'M15'] as const) {
    const candles = [{ time: at - 300 }];
    const before = goldZoneChartEntryDisplays(current, [], timeframe, candles, at + 60);
    assert.deepEqual(new Set(before.map(item => item.id)), new Set(current.map(item => item.id)));
    assert.ok(before.every(item => item.markerTime === at - 300));
    const after = goldZoneChartEntryDisplays(current, [{ ...record, result: 'sl' }], timeframe, candles, at + 60);
    assert.equal(after.length, before.length, 'synchronizing a result must not hide another entry');
    assert.equal(after.find(item => item.id === record.id)?.trade.result, 'sl');
    for (const id of ['broker-completed', 'chart-active', 'broker-active']) {
      assert.equal(after.find(item => item.id === id)?.markerTime, at - 300);
    }
  }
});

test('staged arrow labels match accuracy labels including partial-profit break-even results', () => {
  for (const record of completed) {
    assert.equal(entryArrowResultLabel(tradeDrawingFromRecord(record), 'ABHI_15_1'), journalResultLabel(record));
  }
});
