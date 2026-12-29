import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TRADE_STRATEGIES, matchesTradeStrategies, tradeHistoryStrategy, tradeHistoryStrategyLabel } from '../src/services/tradeHistoryStrategy';
import { abhi15OneHistoryOutcome } from '../src/services/abhi15OneHistory';
import { DEFAULT_TRADE_RECORD_FILTERS, filterAccuracyTradeRecords, filterTradeRecords, selectAccuracyChartEntries } from '../src/services/tradeRecordFilters';
import { TradeStrategyCheckboxes } from '../src/components/TradeMultiSelect';
import { abhi15OneAccuracyCounts, EngulfingAccuracyTable } from '../src/components/OandaProChart';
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

test('history selectors and the accuracy summary display a separate Abhi 15/1 category', () => {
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
  assert.match(html, /data-testid="abhi-15-1-accuracy-summary"/);
  assert.match(html, /Closed entries: 4/); assert.match(html, /TP1 hits: 2/); assert.match(html, /TP2 hits: 1/);
  assert.match(html, /75\.0%/); assert.match(html, /TP1 → BE/); assert.match(html, /1R → BE/);
  assert.doesNotMatch(html, /Trade ID: general-scalp/);
});
