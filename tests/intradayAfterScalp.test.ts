import assert from 'node:assert/strict';
import test from 'node:test';
import { buildIntradayPullbackSignals } from '../src/services/intradayPullback';
import { isClosedScalpForIntraday, intradaySetupRiskAllocation, findEarlierZoneEntry,
  priorGoldMt5ZoneExecution, goldAutomationRepeatAreaBlocked, type Mt5SignalInput, type Mt5StoredSignal } from '../src/services/mt5Automation';

const connection = { account: 'test', server: 'Broker', brokerSymbol: 'XAUUSD.x', equity: 8000 };
const base: Mt5SignalInput = { id: 'intraday', setupId: 'DIRECT:M15:QML-1796100000-4000', zoneId: 'QML-1796100000-4000',
  symbol: 'XAUUSD', source: 'ENGULFING', tradeStyle: 'INTRADAY', zoneName: 'QML', zoneTimeframe: 'M15', signalTimeframe: 'M15',
  direction: 'BUY', orderType: 'MARKET', engulfingType: 'T1', signalAt: 1800, calculatedAt: 2700,
  entry: 4000, stopLoss: 3980, takeProfit: 4040, riskFree: 4020, riskPips: 200, rewardRisk: 2, expiresAt: 7200 };
const legs = buildIntradayPullbackSignals(base, [
  { time: 1800, open: 3990, close: 4000, low: 3982, high: 4001, complete: true },
  { time: 2700, open: 4000, close: 4000, low: 3997, high: 4001, complete: false },
]);
const scalp: Mt5StoredSignal = { ...base, ...connection, id: 'scalp', setupId: 'GOLD_SCALP:M15:QML-1796100000-4000',
  tradeStyle: 'SCALPING', signalTimeframe: 'M1', signalAt: 900, calculatedAt: 960,
  openedAt: 960, brokerTicket: 1, closedAt: 1700, status: 'SL', createdAt: 960, updatedAt: 1700 };
const consumed = new Set(['TP', 'SL', 'ACTIVE', 'QUEUED', 'PLACED', 'RF'] as const);

test('M30 confirmation after a closed scalp gets half risk across both pullbacks', () => {
  const m30Legs = buildIntradayPullbackSignals({ ...base, signalTimeframe: 'M30', calculatedAt: 3600,
    takeProfit: 4020, rewardRisk: 1 }, [
    { time: 1800, open: 3990, close: 4000, low: 3982, high: 4001, complete: true },
    { time: 3600, open: 4000, close: 4000, low: 3997, high: 4001, complete: false },
  ]);
  assert.equal(m30Legs.length, 2);
  for (const status of ['TP', 'SL'] as const) {
    const prior = { ...scalp, status, closedAt: 3500 };
    const candidate = { ...m30Legs[0], ...connection };
    assert.equal(findEarlierZoneEntry(candidate, [prior]), undefined);
    assert.equal(priorGoldMt5ZoneExecution(candidate, [prior], consumed), undefined);
    assert.equal(goldAutomationRepeatAreaBlocked(candidate, [prior], []), false);
    const risk = intradaySetupRiskAllocation(candidate, [prior], connection, 1);
    assert.equal(risk.intradaySetupRiskBudget, 40, 'half of the normal 1% on 8000 equity');
    assert.equal(risk.intradaySetupRiskMultiplier, .5);
    const first: Mt5StoredSignal = { ...candidate, ...risk, status: 'PLACED', createdAt: 3600, updatedAt: 3600 };
    const second = { ...m30Legs[1], ...connection };
    assert.deepEqual(intradaySetupRiskAllocation(second, [prior, first], { ...connection, equity: 16000 }, 2), risk);
    assert.equal(priorGoldMt5ZoneExecution(second, [prior, first], consumed), undefined);
    assert.equal(m30Legs.reduce((total, leg) => total + 40 * leg.intradayEntry!.riskShare, 0), 40);
    for (const change of [{ status: 'ACTIVE' as const }, { closedAt: 3601 }, { direction: 'SELL' as const },
      { account: 'other' }, { zoneId: 'another-zone' }]) {
      assert.equal(isClosedScalpForIntraday(candidate, { ...prior, ...change }), false);
    }
  }
});

test('broker scalp TP and SL allow a later same-zone M15 Intraday at half normal risk', () => {
  assert.equal(legs.length, 2);
  for (const status of ['TP', 'SL'] as const) {
    const prior = { ...scalp, status };
    const candidate = { ...legs[0], ...connection };
    assert.equal(isClosedScalpForIntraday(candidate, prior), true);
    assert.equal(findEarlierZoneEntry(candidate, [prior]), undefined);
    assert.equal(priorGoldMt5ZoneExecution(candidate, [prior], consumed), undefined);
    assert.equal(goldAutomationRepeatAreaBlocked(candidate, [prior], []), false);
    const risk = intradaySetupRiskAllocation(candidate, [prior], connection, .5);
    assert.deepEqual(risk, { intradaySetupRiskMultiplier: .5, intradayAfterScalpSignalId: 'scalp', intradaySetupRiskBudget: 20 });
    const first: Mt5StoredSignal = { ...candidate, ...risk, status: 'ACTIVE', brokerTicket: 2, openedAt: 2760, createdAt: 2700, updatedAt: 2760 };
    const second = { ...legs[1], ...connection };
    const saved = JSON.parse(JSON.stringify([prior, first]));
    assert.deepEqual(intradaySetupRiskAllocation(second, saved, { ...connection, equity: 16000 }, 1), risk,
      'second leg retains the same half-risk budget after restart and equity or risk changes');
    assert.equal(priorGoldMt5ZoneExecution(second, saved, consumed), undefined, 'the sibling is allowed');
    assert.equal(priorGoldMt5ZoneExecution({ ...second, signalAt: 3600, intradayEntry: { ...second.intradayEntry!, setupKey: 'another' } },
      saved, consumed)?.id, first.id, 'a different Intraday setup cannot reuse the reserved zone');
    assert.equal(20 * legs[0].intradayEntry!.riskShare + 20 * legs[1].intradayEntry!.riskShare, 20);
  }
});

test('only an executed, closed scalp in the exact account, direction and zone grants the exception', () => {
  const candidate = { ...legs[0], ...connection };
  for (const change of [
    { brokerTicket: undefined, brokerPosition: undefined }, { openedAt: undefined }, { closedAt: undefined },
    { closedAt: 2701 }, { status: 'ACTIVE' as const }, { status: 'RF' as const }, { status: 'CLOSED' as const },
    { account: 'other' }, { server: 'other' }, { brokerSymbol: 'XAUUSDm' }, { direction: 'SELL' as const },
    { zoneId: 'QML-1796100060-4000' }, { tradeStyle: 'INTRADAY' as const }, { tradeStyle: 'SCALP_1_1' as const },
  ]) assert.equal(isClosedScalpForIntraday(candidate, { ...scalp, ...change }), false, JSON.stringify(change));
  assert.equal(isClosedScalpForIntraday({ ...candidate, source: 'MTF', zoneTimeframe: 'H1', signalTimeframe: 'M5' }, scalp), false);
  assert.equal(isClosedScalpForIntraday({ ...candidate, signalTimeframe: 'H1' }, scalp), false);
  assert.equal(isClosedScalpForIntraday({ ...candidate, intradayEntry: undefined }, scalp), false,
    'a legacy single-entry submission cannot reuse the zone without the server-frozen half-risk allocation');
  assert.equal(isClosedScalpForIntraday(candidate, { ...scalp, closedAt: 2699 }), true,
    'a scalp closed before the later Intraday confirmation completes qualifies');
  assert.equal(priorGoldMt5ZoneExecution(candidate, [{ ...scalp, status: 'ACTIVE' }], consumed)?.id, scalp.id);
  const unrelatedSl = { ...scalp, id: 'other-zone-sl', zoneId: 'QML-1796100060-4000' };
  assert.equal(goldAutomationRepeatAreaBlocked(candidate, [scalp, unrelatedSl], []), true,
    'the exception cannot erase a different stopped-area guard');
  assert.equal(intradaySetupRiskAllocation(candidate, [], connection, .5).intradaySetupRiskBudget, 40);
});
