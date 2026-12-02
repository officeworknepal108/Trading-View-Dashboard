import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { applyConfirmedFibExits, applyFibExitsToSetups, fibExitLegLabel, isCancelledFibSibling } from '../src/services/fibExitHistory';
import { chartArrowRecordLinks, chartOnlyTradeRecords } from '../src/services/chartEntryData';
import { accuracyCounts, EngulfingAccuracyTable } from '../src/components/OandaProChart';
import { TradeJournal, combineJournalTradeSetups, journalNetResultLabel, journalOutcome, journalResultColor, journalResultLabel, tradeResultR, type JournalTradeRecord } from '../src/components/TradeJournal';
import type { FibExitDisplaySignal } from '../src/services/tradeOverlayIdentity';
import type { PullbackChartSetup } from '../src/services/pullbackChartSetup';

const connection = { account: 'demo', server: 'broker', brokerSymbol: 'XAUUSD' };
const signalAt = Date.parse('2026-12-02T03:00:00Z') / 1000;
const closeAt = signalAt + 1200;
const record = (leg: 10 | 25): JournalTradeRecord => ({
  id: `SCALP_1_1:CHART:${signalAt}:P${leg}`, symbol: 'XAUUSD', tradeStyle: 'SCALP_1_1',
  source: 'ENGULFING', direction: 'bearish', signalAt, zoneTimeframe: 'M15', signalTimeframe: 'M15',
  zoneName: 'Abhi Scalp Logic', engulfingType: 'T1', entry: 3583, stopLoss: 3596, takeProfit: 3566.75,
  riskPips: 130, rewardRisk: 1.25, result: 'sl', openedAt: signalAt + 900, completedAt: signalAt + 3600,
  scalpEntry: { version: 4, leg, riskShare: leg === 10 ? .4 : .6, setupKey: 'abhi',
    referenceEntry: 3582, nextOpen: 3582, confirmationBody: 10, confirmationClose: 3582 },
});
const exit = (leg: 10 | 25, realizedReturnR = .3): FibExitDisplaySignal => ({
  ...connection, id: `broker:P${leg}`, symbol: 'XAUUSD', tradeStyle: 'SCALP_1_1', direction: 'SELL',
  signalAt, signalTimeframe: 'M15', calculatedAt: signalAt + 900, openedAt: signalAt + 910,
  closedAt: closeAt, status: 'CLOSED', exitReason: 'FIB_TOUCH', brokerTicket: leg + 1000,
  entry: 3583, executionPrice: 3584, initialStopLoss: 3596, closePrice: 3580.4,
  realizedReturnR, scalpEntry: { leg }, exitZone: { id: 'opposing', name: 'Internal RBS', timeframe: 'M15' },
});

test('confirmed Fib closes replace later simulated SL while retaining arrow links and independent leg results', () => {
  const records = [record(10), record(25)];
  const result = applyConfirmedFibExits(records, [exit(10)], closeAt, connection);
  assert.equal(result[0].id, records[0].id);
  assert.equal(result[0].result, 'closed');
  assert.equal(result[0].entry, 3584);
  assert.equal(result[0].closePrice, 3580.4);
  assert.equal(result[0].completedAt, closeAt);
  assert.equal(result[0].realizedReturnR, .3);
  assert.ok(Math.abs(tradeResultR(result[0])! - .12) < 1e-9);
  assert.match(journalResultLabel(result[0]), /FIB EXIT/);
  assert.equal(result[1], records[1]);
  assert.equal(records[0].result, 'sl', 'source simulation remains immutable');
  assert.equal(chartOnlyTradeRecords(result).length, 2);
  assert.equal(chartArrowRecordLinks([{ id: 'arrow', memberIds: records.map(r => r.id) }], result).size, 2);
  assert.equal(applyConfirmedFibExits([{ ...record(10), result: 'open' }], [exit(10)], closeAt, connection)[0].result,
    'closed', 'Fib exit does not have to wait for the simulated SL/TP');
});

test('replay, another account, a different candle, direction or leg cannot acquire an unrelated Fib exit', () => {
  const original = record(10);
  for (const [signals, at, account] of [
    [[exit(10)], closeAt - 1, connection],
    [[exit(10)], closeAt, { ...connection, account: 'other' }],
    [[{ ...exit(10), signalAt: signalAt + 900 }], closeAt, connection],
    [[{ ...exit(10), direction: 'BUY' }], closeAt, connection],
    [[exit(25)], closeAt, connection],
    [[{ ...exit(10), status: 'ACTIVE' }], closeAt, connection],
    [[{ ...exit(10), brokerTicket: undefined }], closeAt, connection],
  ] as const) assert.equal(applyConfirmedFibExits([original], signals, at, account)[0], original);
});

test('Fib accuracy uses actual R for wins, losses and breakeven, never the planned target', () => {
  const results = [.3, -.2, 0].map((r, i) => ({
    ...applyConfirmedFibExits([record(10)], [exit(10, r)], closeAt, connection)[0], id: `result-${i}`,
    scalpEntry: undefined, setupId: undefined, realizedProfit: undefined,
  }));
  assert.deepEqual(results.map(journalOutcome), ['win', 'loss', 'breakeven']);
  assert.deepEqual(results.map(journalResultColor), ['text-emerald-700', 'text-rose-700', 'text-amber-600']);
  const counts = accuracyCounts(results);
  assert.equal(counts.closed, 3);
  assert.equal(counts.sl, 0);
  assert.equal(counts.tp, 0);
  assert.equal(counts.wins, 1); assert.equal(counts.losses, 1); assert.equal(counts.breakeven, 1);
  assert.ok(Math.abs(counts.totalR - .1) < 1e-9);
  const group = combineJournalTradeSetups(applyConfirmedFibExits([record(10), record(25)], [exit(10, .3), exit(25, -.2)], closeAt, connection))[0];
  assert.equal(journalOutcome(group), 'breakeven');
  assert.match(journalResultLabel(group), /FIB EXIT/);
});

test('missing realized R is calculated from actual execution, original stop and average exit price', () => {
  const result = applyConfirmedFibExits([record(10)], [{ ...exit(10), realizedReturnR: undefined,
    closePrice: 3580, exitAveragePrice: 3581 }], closeAt, connection)[0];
  assert.equal(result.realizedReturnR, .25);
  assert.equal(tradeResultR(result), .1);
});

function setup(): PullbackChartSetup {
  return { id: 'arrow', telegramKey: 'chart', symbol: 'XAUUSD', style: 'SCALP_1_1', abhi: true,
    secondOnly: false, memberIds: [record(10).id, record(25).id], chartTimeframe: 'M15', zoneTimeframe: 'M15',
    referenceOnly: false, chartFilled: true, alwaysVisible: true, drawing: true,
    markerTime: signalAt + 900, markerText: 'SL', label: 'ABHI SCALP LOGIC',
    trade: { entry: 3583, stopLoss: 3596, takeProfit: 3566.75, riskFree: 3566.75, riskPips: 130,
      rewardRisk: 1.25, status: 'active', pendingAtCreation: true, calculatedAt: signalAt + 900, filledAt: signalAt + 900,
      signal: { timeframe: 'M15', direction: 'bearish', time: signalAt, type: 'T1', candleCount: 2 } },
    legs: [10, 25].map(leg => ({ leg: leg as 10 | 25, entry: 3583, riskPips: 130,
      filled: true, filledAt: signalAt + 900, uncertain: false, executed: false, riskShare: leg === 10 ? .4 : .6 })),
  };
}

test('arrow hover retains independent Fib results and does not mark a still-open sibling closed', () => {
  const original = setup();
  const partial = applyFibExitsToSetups([original], [exit(10)], closeAt, connection)[0];
  assert.equal(partial.id, original.id);
  assert.equal(partial.trade.status, 'active');
  assert.equal(partial.legs[1], original.legs[1]);
  assert.match(fibExitLegLabel(partial.legs[0])!, /FIB EXIT.*\+0.30R/);
  assert.equal(fibExitLegLabel(partial.legs[1]), undefined);
  const full = applyFibExitsToSetups([original], [exit(10), exit(25)], closeAt, connection)[0];
  assert.equal(full.trade.result, 'closed');
  assert.equal(full.markerText, 'FIB EXIT · +0.30R');
  assert.ok(Math.abs(full.netReturnR! - .3) < 1e-9);
  assert.equal(applyFibExitsToSetups([original], [exit(10)], closeAt - 1, connection)[0], original);
});

test('accuracy table renders confirmed Fib labels, actual exit price and net R', () => {
  const records = applyConfirmedFibExits([record(10)], [exit(10)], closeAt, connection);
  const html = renderToStaticMarkup(React.createElement(EngulfingAccuracyTable, {
    records, allRecords: records, mt5Records: [], timeframe: 'M15', marketSymbol: 'XAUUSD',
    historyAsOf: closeAt, timeZone: 'Asia/Kathmandu', showAllTrades: true,
    entryArrowsVisible: true, entryArrows: [{ id: record(10).id }], onClose: () => {},
    selectedStrategies: ['SCALP_1_1'], onStrategiesChange: () => {},
  }));
  assert.match(html, /FIB EXIT/); assert.match(html, /3,580.400/); assert.match(html, /\+0.12R/);
  assert.match(html, /100%/); assert.doesNotMatch(html, /SL HIT|TP HIT/);
});

test('journal shows Fib exit, cash and actual risk-weighted R together', () => {
  const records = applyConfirmedFibExits([record(10)], [{ ...exit(10), realizedProfit: 30 }], closeAt, connection);
  assert.equal(journalNetResultLabel(records[0]), '+$30.00 · +0.12R');
  const html = renderToStaticMarkup(React.createElement(TradeJournal, {
    records, timeframe: 'M15', marketSymbol: 'XAUUSD', historyAsOf: closeAt,
    timeZone: 'Asia/Kathmandu', onClose: () => {},
  }));
  assert.match(html, /FIB EXIT/); assert.match(html, /\+0.12R/); assert.match(html, /3,580.400/);
});

test('unknown R in a grouped Fib exit remains unknown rather than borrowing another leg result', () => {
  const missing = { ...record(25), result: 'closed' as const, closePrice: undefined, exitReason: 'FIB_TOUCH' as const };
  const group = combineJournalTradeSetups([record(10), missing])[0];
  assert.equal(tradeResultR(group), undefined);
  assert.equal(journalOutcome(group), undefined);
});

// Trade #1 on 2 December: only the cancelled P25 simulation survived in chart
// history. P10's actual +0.30R Fib close existed solely in broker history.
test('missing chart entry is restored from Fib execution and cancelled sibling cannot remain a simulated SL', () => {
  const filled: FibExitDisplaySignal = { ...exit(10, .30150753768844224),
    signalAt: 1796175900, calculatedAt: 1796176800, openedAt: 1796176828, closedAt: 1796176852,
    zoneTimeframe: 'M15', zoneName: 'Abhi Scalp Logic', source: 'ENGULFING', engulfingType: 'T1',
    executionPrice: 3583.98, initialStopLoss: 3595.92, closePrice: 3580.38,
    takeProfit: 3568.111, rewardRisk: 1.25, realizedProfit: 3.6,
    scalpEntry: { ...record(10).scalpEntry!, referenceEntry: 3582.885, nextOpen: 3582.955,
      confirmationClose: 3582.955, confirmationBody: 6.055, setupKey: 'ABHI_SCALP:1796175900:bearish' } };
  const cancelled: FibExitDisplaySignal = { ...filled, id: 'cancelled-P25', status: 'CANCELLED',
    brokerTicket: 107882657, brokerPosition: 0, openedAt: 1796176812, updatedAt: 1796176865,
    closedAt: undefined, closePrice: undefined, exitReason: undefined, realizedProfit: undefined,
    realizedReturnR: undefined, scalpEntry: { ...filled.scalpEntry, leg: 25, riskShare: .6 } };
  const stale = { ...record(25), signalAt: filled.signalAt,
    id: 'SCALP_1_1:CHART:1796175900:P25', scalpEntry: { ...record(25).scalpEntry!, setupKey: filled.scalpEntry!.setupKey! } };
  const actual = applyConfirmedFibExits([stale], [filled, cancelled], 1796176900, connection);
  assert.equal(actual.length, 1);
  assert.equal(actual[0].id, 'SCALP_1_1:CHART:1796175900:P10');
  assert.equal(actual[0].result, 'closed');
  assert.equal(actual[0].realizedReturnR, filled.realizedReturnR);
  assert.equal(actual[0].closePrice, 3580.38);
  assert.equal(actual[0].realizedProfit, 3.6);
  assert.equal(journalOutcome(actual[0]), 'win');
  assert.equal(accuracyCounts(actual).sl, 0);
  assert.equal(accuracyCounts(actual).wins, 1);
  assert.equal(chartOnlyTradeRecords(actual).length, 1);
  const html = renderToStaticMarkup(React.createElement(EngulfingAccuracyTable, {
    records: actual, allRecords: actual, mt5Records: [], timeframe: 'M15', marketSymbol: 'XAUUSD',
    historyAsOf: 1796176900, timeZone: 'Asia/Kathmandu', showAllTrades: true,
    entryArrowsVisible: true, entryArrows: [{ id: actual[0].id }], onClose: () => {},
    selectedStrategies: ['SCALP_1_1'], onStrategiesChange: () => {},
  }));
  assert.match(html, /FIB EXIT/); assert.match(html, /100%/); assert.match(html, /\+0.12R/);
  assert.doesNotMatch(html, /SL HIT|TP HIT/);
  assert.equal(applyConfirmedFibExits(actual, [filled, cancelled], 1796176900, connection).length, 1, 'repeated refreshes do not duplicate the restored entry');
  assert.equal(applyConfirmedFibExits([stale], [filled, cancelled], 1796176800, connection)[0], stale,
    'replay before broker closure retains the original historical view');
  const identity = { ...stale, leg: 25 as const };
  assert.equal(isCancelledFibSibling(identity, [filled, { ...cancelled, brokerPosition: 500 }], 1796176900, connection), false,
    'cancellation cannot hide a proven broker fill');
  assert.equal(isCancelledFibSibling(identity, [cancelled], 1796176900, connection), false,
    'unrelated cancellations do not change chart-only study results');
});

test('cancelled sibling is removed from arrow outcomes while the actual Fib entry remains linked', () => {
  const filled = exit(10);
  const cancelled: FibExitDisplaySignal = { ...exit(25), status: 'CANCELLED', brokerPosition: 0,
    closedAt: undefined, closePrice: undefined, exitReason: undefined, updatedAt: closeAt };
  const original = setup();
  original.legs[1].outcome = 'sl';
  original.legs[1].chartOutcome = 'sl';
  const actual = applyFibExitsToSetups([original], [filled, cancelled], closeAt, connection)[0];
  assert.equal(actual.trade.result, 'closed');
  assert.match(actual.markerText, /FIB EXIT/);
  assert.doesNotMatch(actual.markerText, /SL|ACTIVE/);
  assert.equal(actual.legs[1].brokerCancelled, true);
  assert.equal(actual.legs[1].filled, false);
  assert.equal(actual.legs[1].outcome, undefined);
  assert.ok(Math.abs(actual.netReturnR! - .12) < 1e-9);
  assert.ok(actual.memberIds.includes(record(10).id));
});
