import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { accuracyCounts, accuracyRecordsFromEntryArrows, EngulfingAccuracyTable, tradeDrawingFromRecord } from '../src/components/OandaProChart';
import { journalResultLabel, tradeResultR, type JournalTradeRecord } from '../src/components/TradeJournal';
import type { PullbackChartSetup } from '../src/services/pullbackChartSetup';

const asOf = Date.UTC(2026, 11, 30, 6) / 1000;
const record: JournalTradeRecord = {
  id: 'saved-entry', symbol: 'XAUUSD', zoneName: 'Abhi Scalp Logic', zoneTimeframe: 'M15',
  signalTimeframe: 'M15', tradeStyle: 'SCALP_1_1', source: 'ENGULFING', direction: 'bearish',
  engulfingType: 'T1', signalAt: asOf - 3600, openedAt: asOf - 2700, completedAt: asOf - 900,
  entry: 3600, stopLoss: 3610, takeProfit: 3587.5, rewardRisk: 1.25, riskPips: 100, result: 'tp',
};
const arrow = (id: string, result: 'tp' | 'sl' | 'closed' | 'open' = 'tp') => ({
  id, trade: tradeDrawingFromRecord({ ...record, id, result }), style: 'SCALP_1_1',
  zone: record.zoneName, source: 'CHART ENTRY', tradingTimeBlocked: false,
});
const table = (arrows: ReturnType<typeof arrow>[], history: JournalTradeRecord[] = []) => {
  const arrowRecords = accuracyRecordsFromEntryArrows(arrows, history, 'XAUUSD', asOf);
  return renderToStaticMarkup(React.createElement(EngulfingAccuracyTable, {
    arrowRecords, records: history, allRecords: history, mt5Records: [],
    entryArrows: arrows.map(({ id }) => ({ id })), timeframe: 'M15', marketSymbol: 'XAUUSD',
    timeZone: 'Asia/Kathmandu', historyAsOf: asOf, showAllTrades: true, entryArrowsVisible: true,
    selectedStrategies: ['SCALPING', 'ABHI_15_1', 'SCALP_1_1', 'INTRADAY', 'BOLLINGER_M5'],
    onStrategiesChange: () => {}, onClose: () => {},
  }));
};

test('accuracy counts every completed chart arrow even when saved history contains only a few trades', () => {
  const arrows = [arrow('tp-1'), arrow('tp-2'), arrow('tp-3'), arrow('tp-4'),
    arrow('sl-1', 'sl'), arrow('sl-2', 'sl'), arrow('sl-3', 'sl'), arrow('sl-4', 'sl'),
    { ...arrow('fib', 'closed'), trade: { ...arrow('fib', 'closed').trade,
      exitReason: 'FIB_TOUCH' as const, realizedReturnR: .02 } }, arrow('running', 'open')];
  const history = [{ ...record, id: 'tp-1' }, { ...record, id: 'tp-2' }, { ...record, id: 'no-arrow' }];
  const original = JSON.stringify([arrows, history]);
  const rows = accuracyRecordsFromEntryArrows(arrows, history, 'XAUUSD', asOf);
  assert.equal(rows.length, 9);
  assert.deepEqual(rows.map(row => row.id).sort(), arrows.filter(a => a.id !== 'running').map(a => a.id).sort());
  const counts = accuracyCounts(rows);
  assert.equal(counts.tp, 4); assert.equal(counts.sl, 4); assert.equal(counts.closed, 1);
  const html = table(arrows, history);
  assert.match(html, /9 setups · 9 arrows/);
  assert.match(html, /Completed chart arrows.*9\/9 shown/);
  assert.equal((html.match(/>ARROW</g) ?? []).length, 9);
  assert.equal((html.match(/title="Trade ID:/g) ?? []).length, 9);
  for (const row of rows) assert.ok(html.includes(`Trade ID: ${row.id}`));
  assert.doesNotMatch(html, /Trade ID: no-arrow|Trade ID: running/);
  assert.match(html, /aria-pressed="true"[^>]*>CHART ARROWS/);
  assert.equal(JSON.stringify([arrows, history]), original);
});

test('a stale saved result cannot override the arrow outcome or exit label in accuracy', () => {
  const item = arrow(record.id, 'sl');
  const stale = { ...record, result: 'closed' as const, exitReason: 'FIB_TOUCH' as const,
    realizedReturnR: 5, realizedProfit: 100, setupNetR: 5 };
  const [row] = accuracyRecordsFromEntryArrows([item], [stale], 'XAUUSD', asOf);
  assert.equal(row.result, 'sl');
  assert.equal(row.exitReason, undefined);
  assert.equal(journalResultLabel(row), 'SL');
  assert.equal(tradeResultR(row), -1);
});

test('loaded historical and projected arrows remain in accuracy across the two-month boundary', () => {
  const old = arrow('old', 'sl');
  old.trade = { ...old.trade, filledAt: asOf - 100 * 86400, resolvedAt: asOf - 99 * 86400 };
  const projected = { ...arrow('projected'), style: 'SCALPING', trade: {
    ...arrow('projected').trade, zoneExitMode: 'STAGED_1R_3R_ZONE' as const,
    zoneEntry: { id: 'zone', name: 'QML', timeframe: 'M15' as const, bottom: 3590, top: 3600,
      startTime: asOf - 86400, knownAt: asOf - 7200 },
    signal: { ...arrow('projected').trade.signal, timeframe: 'M1' as const },
  } };
  const html = table([old, projected]);
  assert.match(html, /2 setups · 2 arrows/);
  assert.match(html, /Trade ID: old/); assert.match(html, /Trade ID: projected/);
  assert.match(html, /all dates by default/);
});

test('two filled legs represented by one chart marker contribute one result and their weighted net R', () => {
  const item = arrow('group');
  const setup: PullbackChartSetup = {
    id: item.id, telegramKey: 'setup', symbol: 'XAUUSD', style: 'SCALP_1_1', trade: item.trade,
    secondOnly: false, memberIds: ['leg-10', 'leg-25'], chartTimeframe: 'M15', zoneTimeframe: 'M15',
    referenceOnly: false, chartFilled: true, alwaysVisible: false, drawing: false, markerText: 'TP', label: '',
    legs: [10, 25].map((leg, i) => ({ leg: leg as 10 | 25, entry: 3600, takeProfit: 3587.5,
      riskPips: 100, riskShare: i ? .6 : .4, filled: true, uncertain: false, executed: false, outcome: 'tp' })),
  };
  const rows = accuracyRecordsFromEntryArrows([{ ...item, pullbackSetup: setup }], [], 'XAUUSD', asOf);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].setupNetR, 1.25);
  assert.equal(tradeResultR(rows[0]), 1.25);
  assert.equal(accuracyCounts(rows).tp, 1);
});

test('open, unfilled, future and duplicate entries cannot inflate completed-arrow accuracy', () => {
  const completed = arrow('completed');
  const future = arrow('future'); future.trade.resolvedAt = asOf + 1;
  const pending = arrow('unfilled'); pending.trade.filledAt = undefined;
  const rows = accuracyRecordsFromEntryArrows([completed, completed, future, pending, arrow('open', 'open')], [], 'XAUUSD', asOf);
  assert.deepEqual(rows.map(row => row.id), ['completed']);
});

test('an empty arrow set never falls back to unrelated saved history', () => {
  const html = table([], [record]);
  assert.match(html, /0 setups · 0 arrows/);
  assert.doesNotMatch(html, /Trade ID: saved-entry/);
});
