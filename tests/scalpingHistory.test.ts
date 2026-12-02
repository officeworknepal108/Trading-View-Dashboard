import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { reconcileScalpingHistory, scalpingExecutionSnapshots } from '../src/services/scalpingHistory';
import { chartOnlyTradeRecords, chartArrowRecordLinks } from '../src/services/chartEntryData';
import { selectTradeChartRecords, filterAccuracyTradeRecords, DEFAULT_TRADE_RECORD_FILTERS } from '../src/services/tradeRecordFilters';
import { TradeJournal, journalResultLabel, tradeResultR, type JournalTradeRecord } from '../src/components/TradeJournal';
import { EngulfingAccuracyTable } from '../src/components/OandaProChart';
import type { Mt5StoredSignal } from '../src/services/mt5Automation';

const connection = { account: 'test-account', server: 'test-broker', brokerSymbol: 'XAUUSD' };
const cases = [
  { signalAt: 1795631700, zoneId: 'TJL2-1795595400-3540.5', zoneName: 'TJL2', direction: 'SELL' as const,
    planned: 3534.5350000000003, entry: 3534.55, stop: 3542.5350000000003, target: 3510.535,
    openedAt: 1795632187, closedAt: 1795632340, exit: 3542.49, ticket: 106820888, stale: 'risk-free' as const },
  { signalAt: 1796138700, zoneId: 'TJL1-1796048100-3614.7012', zoneName: 'QML', direction: 'BUY' as const,
    planned: 3614.4449999999997, entry: 3613.34, stop: 3606.4449999999997, target: 3638.445,
    openedAt: 1796139117, closedAt: 1796140314, exit: 3606.33, ticket: 107782479, stale: 'open' as const },
];
const signals: Mt5StoredSignal[] = cases.map(row => ({ ...connection,
  id: `M5:${row.signalAt}:${row.direction}`, symbol: 'XAUUSD', source: 'ENGULFING', tradeStyle: 'SCALPING',
  zoneId: row.zoneId, setupId: `GOLD_SCALP:M15:${row.zoneId}`, zoneName: row.zoneName,
  zoneTimeframe: 'M15', signalTimeframe: 'M5', signalAt: row.signalAt, calculatedAt: row.signalAt + 300,
  createdAt: row.signalAt + 300, updatedAt: row.closedAt, direction: row.direction, orderType: 'MARKET',
  engulfingType: 'T1', entry: row.planned, executionPrice: row.entry, stopLoss: row.stop, initialStopLoss: row.stop,
  takeProfit: row.target, riskFree: row.entry + (row.direction === 'BUY' ? 1 : -1) * Math.abs(row.entry - row.stop),
  riskPips: 80, rewardRisk: 3, expiresAt: row.signalAt + 4800,
  brokerTicket: row.ticket, brokerPosition: row.ticket, status: 'SL', openedAt: row.openedAt, closedAt: row.closedAt,
  closePrice: row.exit, exitReason: 'SL', volume: .03, realizedProfit: -20,
}));
const chart: JournalTradeRecord[] = cases.map(row => ({
  id: `GOLD_SCALP:M15:${row.zoneId}:${row.signalAt}:${row.planned}`, symbol: 'XAUUSD',
  source: 'ENGULFING', tradeStyle: 'SCALPING', zoneName: row.zoneName, zoneTimeframe: 'M15', signalTimeframe: 'M5',
  signalAt: row.signalAt, direction: row.direction === 'BUY' ? 'bullish' : 'bearish', engulfingType: 'T1',
  result: row.stale, openedAt: row.signalAt + 300, completedAt: row.signalAt + 300,
  entry: row.planned, stopLoss: row.stop, takeProfit: row.target, riskPips: 80, rewardRisk: 3,
}));
const options = { marketSymbol: 'XAUUSD', asOf: 1796200000, connection };

test('both reported M5-in-M15 trades keep their chart IDs and receive confirmed historical results', () => {
  const result = reconcileScalpingHistory(chart, scalpingExecutionSnapshots(signals), options);
  assert.equal(result.length, 2);
  for (const [index, row] of cases.entries()) {
    const trade = result.find(record => record.signalAt === row.signalAt)!;
    assert.equal(trade.id, chart[index].id);
    assert.equal(trade.result, 'sl'); assert.equal(journalResultLabel(trade), 'SL HIT');
    assert.equal(trade.entry, row.entry); assert.equal(trade.closePrice, row.exit);
    assert.equal(trade.openedAt, row.openedAt); assert.equal(trade.completedAt, row.closedAt);
    assert.equal(trade.confirmedScalpingExecution, true);
    assert.equal(trade.executionTicket, row.ticket);
    assert.ok(tradeResultR(trade)! < -.99);
    assert.equal(chart[index].result, row.stale, 'persisted chart evidence is not mutated');
  }
  assert.equal(chartOnlyTradeRecords(result).length, 2);
  assert.equal(reconcileScalpingHistory(result, scalpingExecutionSnapshots(signals), options).length, 2, 'refresh never duplicates an execution');
});

test('older executed scalping entries are recovered without a chart row or a current source zone', () => {
  const result = reconcileScalpingHistory([], scalpingExecutionSnapshots(signals), options);
  assert.equal(result.length, 2);
  assert.deepEqual(result.map(row => row.id), chart.map(row => row.id));
  assert.ok(result.every(row => row.result === 'sl' && row.confirmedScalpingExecution));
});

test('confirmed scalps remain selectable as arrows on M5 and their M15 parent bars, and in accuracy history', () => {
  const result = reconcileScalpingHistory(chart, scalpingExecutionSnapshots(signals), options);
  const m5 = cases.map(row => ({ time: row.signalAt }));
  const m15 = cases.map(row => ({ time: Math.floor(row.openedAt / 900) * 900 }));
  for (const timeframe of ['M5', 'M15'] as const) {
    const arrows = selectTradeChartRecords(result, timeframe, timeframe === 'M5' ? m5 : m15, true);
    assert.equal(arrows.length, 2);
    const rows = filterAccuracyTradeRecords(result, { ...DEFAULT_TRADE_RECORD_FILTERS,
      timeframes: [timeframe], tradeStyle: ['SCALPING'] }, 'Asia/Kathmandu', 'XAUUSD');
    assert.equal(rows.length, 2);
    assert.equal(chartArrowRecordLinks(arrows, rows).size, 2);
  }
});

test('a confirmed fill waits for its real opening time and cannot leak a future close into replay', () => {
  const snapshot = scalpingExecutionSnapshots([signals[1]]);
  assert.equal(reconcileScalpingHistory([], snapshot, { ...options, asOf: signals[1].openedAt! - 1 }).length, 0);
  const active = reconcileScalpingHistory([], snapshot, { ...options, asOf: signals[1].openedAt! })[0];
  assert.equal(active.result, 'open'); assert.equal(active.closedAt, undefined);
  assert.equal(active.closePrice, undefined); assert.equal(active.realizedReturnR, undefined);
  assert.equal(active.realizedProfit, undefined); assert.equal(active.exitReason, undefined);
  const arrows = selectTradeChartRecords([active], 'M5', [{ time: active.signalAt! }], true,
    { includeActive: true, asOf: signals[1].openedAt });
  assert.equal(arrows.length, 1);
});

test('cancelled/rejected orders, foreign accounts and other strategies cannot create scalping history', () => {
  for (const status of ['CANCELLED', 'REJECTED', 'EXPIRED', 'PLACED', 'SIMULATED'] as const)
    assert.equal(scalpingExecutionSnapshots([{ ...signals[0], status }]).length, 0);
  assert.equal(scalpingExecutionSnapshots([{ ...signals[0], tradeStyle: 'SCALP_1_1' }]).length, 0);
  assert.equal(scalpingExecutionSnapshots([{ ...signals[0], tradeStyle: 'INTRADAY' }]).length, 0);
  assert.equal(reconcileScalpingHistory([], scalpingExecutionSnapshots(signals), {
    ...options, connection: { ...connection, account: 'another-account' },
  }).length, 0);
  const other = { ...chart[0], tradeStyle: 'SCALP_1_1' as const, id: 'unchanged-other-strategy' };
  const result = reconcileScalpingHistory([other], scalpingExecutionSnapshots(signals), options);
  assert.equal(result.find(row => row.id === other.id), other);
});

test('different zones on the same candle stay distinct; revised prices do not duplicate the executed zone', () => {
  const unrelated = { ...chart[1], id: `GOLD_SCALP:M15:OTHER-1796048100-3600:${cases[1].signalAt}:3614`, zoneId: 'OTHER-1796048100-3600' };
  const revised = { ...chart[1], id: chart[1].id.replace('3614.7012', '3614.8') };
  const result = reconcileScalpingHistory([revised, unrelated], scalpingExecutionSnapshots([signals[1]]), options);
  assert.equal(result.length, 2);
  assert.equal(result.find(row => row.id === unrelated.id), unrelated);
  assert.equal(result.find(row => row.id === revised.id)?.result, 'sl');
});

test('actual partial exits contribute to realized R instead of assuming a full SL', () => {
  const partial = { ...signals[1], executionPrice: 100, initialStopLoss: 90, stopLoss: 100,
    closePrice: 100, partialClosedAt: signals[1].openedAt! + 1, partialClosedVolume: .5,
    initialVolume: 1, volume: .5, partialClosePrice: 110, status: 'RF' as const };
  const result = reconcileScalpingHistory([], scalpingExecutionSnapshots([partial]), options)[0];
  assert.equal(result.result, 'rf'); assert.equal(result.realizedReturnR, .5); assert.equal(tradeResultR(result), .5);
});

test('both historical scalp entries render in the accuracy table and journal', () => {
  const records = reconcileScalpingHistory(chart, scalpingExecutionSnapshots(signals), options);
  const table = renderToStaticMarkup(React.createElement(EngulfingAccuracyTable, {
    records, allRecords: records, mt5Records: [], entryArrows: records.map(row => ({ id: row.id })),
    timeframe: 'M15', marketSymbol: 'XAUUSD', historyAsOf: options.asOf, timeZone: 'Asia/Kathmandu',
    showAllTrades: true, entryArrowsVisible: true, selectedStrategies: ['SCALPING'], onStrategiesChange: () => {}, onClose: () => {},
  }));
  assert.equal((table.match(/>ARROW</g) ?? []).length, 2);
  assert.equal((table.match(/>SL HIT</g) ?? []).length, 2);
  assert.match(table, /TJL2/); assert.match(table, /QML/);
  const journal = renderToStaticMarkup(React.createElement(TradeJournal, {
    records, timeframe: 'M15', marketSymbol: 'XAUUSD', historyAsOf: options.asOf,
    timeZone: 'Asia/Kathmandu', selectedStrategies: ['SCALPING'], onClose: () => {},
  }));
  assert.match(journal, /3,534.550/); assert.match(journal, /3,613.340/);
  assert.match(journal, /3,542.490/); assert.match(journal, /3,606.330/);
});
