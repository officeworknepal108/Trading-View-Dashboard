import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateJournalCashSummary,
  calculateJournalPerformance,
  combineJournalTradeSetups,
  inferTradingSession,
  journalDateKey,
  journalResultLabel,
  type JournalTradeRecord,
} from '../src/components/TradeJournal';

function unixTime(isoTime: string): number {
  return Date.parse(isoTime) / 1000;
}

test('Fib breakeven is a completed zero-R broker exit, never an SL loss', () => {
  const record: JournalTradeRecord = { ...setupLeg(25, 'closed'), id: 'MT5:107335803',
    mt5Managed: true, brokerTicket: 107335803, entry: 3664.94, stopLoss: 3680.81,
    takeProfit: 3645.08, closePrice: 3664.94, realizedProfit: 0, realizedReturnR: 0,
    exitReason: 'FIB_TOUCH', exitOutcome: 'breakeven' };
  assert.equal(journalResultLabel(record), 'FIB EXIT · BREAKEVEN');
  assert.equal(calculateJournalPerformance([record]).completed, 1);
  assert.equal(calculateJournalPerformance([record]).totalR, 0);
  assert.equal(calculateJournalPerformance([record]).realizedProfit, 0);
  assert.deepEqual(calculateJournalCashSummary([record]), { tradeCount: 1, realizedProfit: 0 });
});

test('Fib profits/losses use actual execution R and grouped setups keep their exit category', () => {
  const fib: JournalTradeRecord = { ...setupLeg(10, 'closed'), realizedProfit: 30,
    realizedReturnR: .5, exitReason: 'FIB_TOUCH', exitOutcome: 'profit', closePrice: 101 };
  const stop: JournalTradeRecord = { ...setupLeg(25, 'sl'), realizedProfit: -10,
    realizedReturnR: -.25, exitReason: 'SL' };
  const group = combineJournalTradeSetups([fib, stop])[0];
  assert.equal(group.result, 'closed');
  assert.equal(journalResultLabel(group), 'FIB EXIT · PROFIT');
  assert.ok(Math.abs(group.setupNetR! - .2) < 1e-9);
  assert.equal(calculateJournalPerformance([fib, stop]).winRate, 100);
  assert.equal(calculateJournalPerformance([fib, stop]).realizedProfit, 20);
});

function setupLeg(leg: 10 | 25, result: JournalTradeRecord['result']): JournalTradeRecord {
  return {
    id: `setup-${leg}`, setupId: `DIRECT:M15:zone:P${leg}`, symbol: 'XAUUSD',
    zoneName: 'DB', zoneTimeframe: 'M15', signalTimeframe: 'M5', source: 'ENGULFING',
    tradeStyle: 'INTRADAY', direction: 'bullish', engulfingType: 'T1', result,
    completedAt: leg === 10 ? 100 : 200, openedAt: leg === 10 ? 50 : 60,
    entry: leg === 10 ? 100 : 99, stopLoss: 98, takeProfit: 104, rewardRisk: 2, riskPips: 20,
    intradayEntry: { version: 3, leg, riskShare: leg === 10 ? .6 : .4,
      setupKey: 'same-confirmation', referenceEntry: 101, nextOpen: 100, confirmationBody: 2 },
  };
}

test('two filled legs become one setup with combined R, cash, volume and weighted prices', () => {
  const first = { ...setupLeg(10, 'tp'), realizedProfit: 60, volume: .03 };
  const second = { ...setupLeg(25, 'sl'), realizedProfit: -20, volume: .02 };
  const grouped = combineJournalTradeSetups([first, second]);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].result, 'tp');
  assert.ok(Math.abs(grouped[0].setupNetR! - .8) < 1e-9);
  assert.equal(grouped[0].realizedProfit, 40);
  assert.equal(grouped[0].volume, .05);
  assert.equal(grouped[0].entry, 99.6);
  assert.equal(grouped[0].completedAt, 200);
  assert.equal(grouped[0].openedAt, 50);
  assert.deepEqual(grouped[0].setupEntries, [first, second]);
  assert.deepEqual(combineJournalTradeSetups(grouped), grouped);
  const performance = calculateJournalPerformance([first, second]);
  assert.equal(performance.completed, 1);
  assert.equal(performance.winRate, 100);
  assert.ok(Math.abs(performance.totalR - .8) < 1e-9);
  assert.equal(first.entry, 100);
});

test('setup results use combined risk and stay open until every filled leg closes', () => {
  assert.equal(combineJournalTradeSetups([setupLeg(10, 'sl'), setupLeg(25, 'sl')])[0].result, 'sl');
  const even = { ...setupLeg(10, 'tp'), rewardRisk: 2 / 3 };
  assert.equal(combineJournalTradeSetups([even, setupLeg(25, 'sl')])[0].result, 'rf');
  const running = [setupLeg(10, 'tp'), setupLeg(25, 'open')];
  assert.equal(combineJournalTradeSetups(running)[0].result, 'open');
  assert.equal(calculateJournalPerformance(running).completed, 0);
  assert.deepEqual(combineJournalTradeSetups([setupLeg(25, 'tp')]), [setupLeg(25, 'tp')]);
});

test('different setups and chart versus broker records remain distinct', () => {
  const first = setupLeg(10, 'tp');
  const other = { ...setupLeg(25, 'tp'), intradayEntry: { ...first.intradayEntry!, setupKey: 'other' } };
  assert.equal(combineJournalTradeSetups([first, other]).length, 2);
  assert.equal(combineJournalTradeSetups([first, { ...setupLeg(25, 'tp'), brokerTicket: 123 }]).length, 2);
});

test('legacy scalp legs can group by their stored setup ID without an entry setup key', () => {
  const entries = [setupLeg(10, 'tp'), setupLeg(25, 'tp')].map((entry): JournalTradeRecord => ({
    ...entry, tradeStyle: 'SCALP_1_1', setupId: 'SCALP:A', intradayEntry: undefined,
    scalpEntry: { ...entry.intradayEntry!, setupKey: undefined },
  }));
  assert.equal(combineJournalTradeSetups(entries).length, 1);
  assert.equal(calculateJournalPerformance(entries).totalR, 2);
});

test('journal infers sessions from Nepal-local trade time', () => {
  assert.equal(inferTradingSession(unixTime('2024-07-09T04:00:00Z')), 'ASIAN');
  assert.equal(inferTradingSession(unixTime('2024-07-03T08:15:00Z')), 'LONDON');
  assert.equal(inferTradingSession(unixTime('2024-07-10T14:15:00Z')), 'LON + NYC');
  assert.equal(inferTradingSession(unixTime('2024-07-10T18:00:00Z')), 'NEW YORK');
});

test('journal calendar groups trades by the selected chart timezone', () => {
  const timestamp = unixTime('2024-07-09T19:00:00Z');
  assert.equal(journalDateKey(timestamp, 'Asia/Kathmandu'), '2024-07-10');
  assert.equal(journalDateKey(timestamp, 'UTC'), '2024-07-09');
});

test('journal calendar totals only completed trades with actual broker cash results', () => {
  const base: JournalTradeRecord = {
    id: 'mt5-1', zoneName: 'DB', zoneTimeframe: 'M15', result: 'tp',
    completedAt: unixTime('2024-07-09T10:00:00Z'), source: 'ENGULFING',
    direction: 'bullish', signalTimeframe: 'M15', engulfingType: 'T1',
    entry: 100, stopLoss: 99, takeProfit: 102, rewardRisk: 2, riskPips: 10,
    realizedProfit: 125,
  };
  const summary = calculateJournalCashSummary([
    base,
    { ...base, id: 'mt5-2', result: 'sl', realizedProfit: -50 },
    { ...base, id: 'chart-only', result: 'tp', realizedProfit: undefined },
    { ...base, id: 'running', result: 'open', realizedProfit: 10 },
  ]);

  assert.deepEqual(summary, { tradeCount: 2, realizedProfit: 75 });
});

test('journal overview keeps broker cash and normalized R analytics separate', () => {
  const base: JournalTradeRecord = {
    id: 'trade-1', zoneName: 'DB', zoneTimeframe: 'M15', result: 'tp',
    completedAt: unixTime('2024-07-09T10:00:00Z'), source: 'ENGULFING',
    direction: 'bullish', signalTimeframe: 'M15', engulfingType: 'T1',
    entry: 100, stopLoss: 99, takeProfit: 103, rewardRisk: 3, riskPips: 10,
    realizedProfit: 100,
  };
  const performance = calculateJournalPerformance([
    base,
    { ...base, id: 'trade-2', result: 'sl', realizedProfit: -50 },
    { ...base, id: 'trade-3', result: 'rf', realizedProfit: undefined },
    { ...base, id: 'trade-4', result: 'open', realizedProfit: undefined },
  ]);

  assert.equal(performance.completed, 3);
  assert.equal(Math.round(performance.winRate * 100) / 100, 33.33);
  assert.equal(performance.profitFactor, 2);
  assert.equal(performance.averageWinLoss, 2);
  assert.equal(performance.totalR, 1);
  assert.equal(performance.realizedProfit, 50);
  assert.equal(performance.realizedTradeCount, 2);
});

test('Gold intraday journal uses full-position R while scalping keeps half-at-1R R', () => {
  const base: JournalTradeRecord = {
    id: 'intraday-tp', zoneName: 'TJL2', zoneTimeframe: 'M15', result: 'tp',
    completedAt: unixTime('2024-07-09T10:00:00Z'), source: 'ENGULFING',
    direction: 'bullish', signalTimeframe: 'M15', engulfingType: 'T2',
    entry: 100, stopLoss: 99, takeProfit: 103, rewardRisk: 3, riskPips: 10,
    tradeStyle: 'INTRADAY',
  };
  const performance = calculateJournalPerformance([
    base,
    { ...base, id: 'intraday-sl', result: 'sl' },
    { ...base, id: 'scalp-tp', tradeStyle: 'SCALPING' },
  ]);
  assert.equal(performance.totalR, 4);
});


test('zone 3R partial results never use the legacy 1R/breakeven payoff', () => {
  const base: JournalTradeRecord = { ...setupLeg(10, 'tp'), tradeStyle: 'SCALPING', scalpEntry: undefined,
    intradayEntry: undefined, zoneExitMode: 'HALF_3R_ZONE', rewardRisk: 5 };
  assert.equal(calculateJournalPerformance([base]).totalR, 4);
  assert.equal(calculateJournalPerformance([{ ...base, result: 'sl' }]).totalR, -1);
  assert.equal(calculateJournalPerformance([{ ...base, result: 'sl', partialClosedAt: 123 }]).totalR, 1);
  assert.equal(calculateJournalPerformance([{ ...base, realizedReturnR: 3.75 }]).totalR, 3.75);
});
