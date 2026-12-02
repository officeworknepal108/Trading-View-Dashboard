import assert from 'node:assert/strict';
import test from 'node:test';
import { recoverDailyTradeHistory } from '../src/services/dailyTradeRecovery';
import { countTelegramSetups, formatDailyTradeSummary, previousNepalDay } from '../src/services/telegramMessages';
import { buildPullbackChartSetups } from '../src/services/pullbackChartSetup';
import type { Mt5StoredSignal } from '../src/services/mt5Automation';
import type { SentTelegramAlerts } from '../src/services/telegramTradeNumbers';

const now = Date.parse('2026-12-02T18:16:00Z') / 1000;
const day = previousNepalDay(now);
const signal = (overrides: Partial<Mt5StoredSignal> = {}): Mt5StoredSignal => ({
  id: 'broker-trade', symbol: 'XAUUSD', brokerSymbol: 'XAUUSD', account: 'A', server: 'Broker',
  source: 'ENGULFING', zoneName: 'QML', zoneId: 'zone', zoneTimeframe: 'M15', signalTimeframe: 'M15',
  signalAt: day.start + 900, calculatedAt: day.start + 1800, direction: 'BUY', engulfingType: 'T1',
  tradeStyle: 'INTRADAY', orderType: 'MARKET', entry: 100, stopLoss: 90, takeProfit: 120,
  riskFree: 110, riskPips: 100, rewardRisk: 2, expiresAt: day.start + 3600,
  createdAt: day.start + 1800, updatedAt: day.end + 30, brokerTicket: 1,
  status: 'TP', openedAt: day.start + 1800, closedAt: day.end - 30, closePrice: 120,
  ...overrides,
});
const counts = (signals: Mt5StoredSignal[], sent: SentTelegramAlerts = {}) =>
  countTelegramSetups(recoverDailyTradeHistory(sent, signals, now), now);

test('recovers missed executed trades without changing delivery history or replaying entries', () => {
  const sent: SentTelegramAlerts = {};
  const summary = counts([signal()], sent);
  assert.equal(summary.total, 1); assert.equal(summary.wins, 1);
  assert.equal(summary.netR, 2); assert.equal(summary.missedEntries, 1);
  assert.deepEqual(sent, {});
  assert.match(formatDailyTradeSummary(summary), /Entry alerts missed: 1/);
  assert.match(formatDailyTradeSummary(summary), /INTRADAY\nTrades: 1/);
});

test('deduplicates sent entries, price aliases, broker copies and account copies and recovers a missed close', () => {
  const s = signal();
  const key = `XAUUSD:bullish:M15:${s.signalAt}`;
  const state = { entry: true, tradeStyle: 'INTRADAY' as const, tradeDate: day.date, tradeNumber: 1 };
  const sent = { [key]: state, [`${key}:100.00000`]: state };
  const summary = counts([s, { ...s, id: 'copy', executionPrice: 100.2 },
    { ...s, id: 'account-copy', account: 'B', brokerTicket: 2 }], sent);
  assert.equal(summary.total, 1); assert.equal(summary.netR, 2);
  assert.equal(summary.open, 0); assert.equal(summary.missedEntries ?? 0, 0);
  assert.equal(sent[key].entry, true); assert.ok(!('result' in sent[key]));
});

test('a delivered close alone does not pretend the entry alert was sent', () => {
  const s = signal();
  const sent: SentTelegramAlerts = { [s.id]: { entry: true, entryAlertSent: false,
    tradeNumber: 1, tradeDate: day.date, tradeStyle: 'INTRADAY', result: 'tp', returnR: 2, closedAt: s.closedAt } };
  assert.equal(counts([s], sent).missedEntries, 1);
});

const split = (leg: 10 | 25, overrides: Partial<Mt5StoredSignal> = {}): Mt5StoredSignal => signal({
  id: `split:P${leg}`, setupId: `split:P${leg}`, brokerTicket: leg,
  tradeStyle: 'SCALP_1_1', status: leg === 10 ? 'SL' : 'TP',
  closePrice: leg === 10 ? 90 : 112.5, realizedReturnR: leg === 10 ? -1 : 1.25,
  scalpEntry: { version: 4, leg, riskShare: leg === 10 ? .4 : .6,
    referenceEntry: 100, nextOpen: 100, confirmationClose: 100,
    confirmationBody: 1, confirmationRange: 2, setupKey: 'ABHI_SCALP:setup' }, ...overrides,
});

test('split entries remain one setup with a weighted +0.35R mixed result', () => {
  const signals = [split(10), split(25)];
  const key = buildPullbackChartSetups({ signals, asOf: now, candles: {} })[0].telegramKey;
  const sent: SentTelegramAlerts = { [key]: { entry: true, tradeNumber: 1,
    tradeDate: day.date, tradeStyle: 'SCALP_1_1' } };
  const summary = counts(signals, sent);
  assert.equal(summary.total, 1); assert.equal(summary.wins, 1);
  assert.ok(Math.abs(summary.netR! - .35) < 1e-10);
  assert.equal(summary.missedEntries ?? 0, 0);
  assert.equal(counts(signals).missedEntries, 1);
});

test('Fib exits, cancelled siblings and missing R remain honest in the summary', () => {
  const summary = counts([split(10, { status: 'CLOSED', exitReason: 'FIB_TOUCH', realizedReturnR: .3 }),
    split(25, { status: 'CANCELLED' })]);
  assert.equal(summary.total, 1); assert.equal(summary.otherClosed, 1);
  assert.ok(Math.abs(summary.netR! - .12) < 1e-10);
  assert.equal(summary.losses, 0);
  const missing = counts([signal({ status: 'CLOSED', closePrice: undefined })]);
  assert.equal(missing.missingR, 1); assert.equal(missing.otherClosed, 1);
});

test('Nepal midnight uses entry day and leaves trades closed after midnight open at day end', () => {
  const summary = counts([signal({ closedAt: day.end + 10 }),
    signal({ id: 'next-day', signalAt: day.end, openedAt: day.end, brokerTicket: 2 }),
    signal({ id: 'old-entry', signalAt: day.start - 1000, openedAt: day.start - 1, brokerTicket: 3 })]);
  assert.equal(summary.total, 1); assert.equal(summary.open, 1); assert.equal(summary.netR, 0);
});

test('unfilled, rejected and simulated signals never inflate missed entry totals', () => {
  const summary = counts(['PLACED', 'QUEUED', 'REJECTED', 'SIMULATED', 'CANCELLED'].map((status, i) =>
    signal({ id: `unfilled-${i}`, status: status as Mt5StoredSignal['status'] })));
  assert.equal(summary.total, 0); assert.equal(summary.missedEntries ?? 0, 0);
});
