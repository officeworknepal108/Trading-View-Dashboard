import assert from 'node:assert/strict';
import test from 'node:test';
import { formatTelegramTradeMessage, formatDailyTradeSummary, countDailyTrades, previousNepalDay,
  telegramDailyResult, telegramDemoMessages, type TelegramTradeAlert } from '../src/services/telegramMessages';
import type { SentTelegramAlerts } from '../src/services/telegramTradeNumbers';

const alert: TelegramTradeAlert = { id: 'sample', kind: 'entry', symbol: 'XAUUSD', direction: 'SELL',
  source: 'MTF', higherZoneName: 'Internal DT', entryZoneName: 'QML', zoneName: 'QML',
  zoneTimeframe: 'M15', signalTimeframe: 'M1', engulfingType: 'T3', tradeStyle: 'SCALPING',
  entry: 4021.48, stopLoss: 4024.05, takeProfit: 4014.01, riskFree: 4018.91,
  riskPips: 25.700000000001637, rewardRisk: 3, openedAt: 1793034182 };
const number = { tradeNumber: 1, tradeDate: '2026-10-26' };

test('a previously announced scalping limit sends only the numbered fill and actual entry price', () => {
  const filled = { ...alert, direction: 'BUY' as const, entry: 3614.445 };
  assert.equal(formatTelegramTradeMessage(filled, { ...number, tradeNumber: 3 }, undefined, true),
    'Trade #3 — ✅ ORDER FILLED\nXAUUSD BUY · SCALPING\nEntry: 3,614.445');
  assert.match(formatTelegramTradeMessage(filled, number), /Trade setup/,
    'a market entry without an earlier pending alert still includes its initial setup');
  assert.match(formatTelegramTradeMessage({ ...filled, kind: 'pending' }, number, undefined, true), /PENDING LIMIT ORDER/);
  assert.match(formatTelegramTradeMessage({ ...filled, kind: 'sl' }, number, undefined, true), /STOP LOSS HIT/);
});

test('Abhi second fill is short and mixed closure shows trade and daily R', () => {
  const base: TelegramTradeAlert = { ...alert, chartSetup: true, tradeStyle: 'SCALP_1_1',
    pullback: { abhi: true, firstEntry: 4021, secondEntry: 4022, firstRiskPips: 30,
      secondRiskPips: 40, secondOnly: false, firstStatus: 'open', secondStatus: 'open',
      firstTarget: 4017.25, secondTarget: 4017 } };
  const fill = formatTelegramTradeMessage({ ...base, kind: 'entry2' }, number);
  assert.match(fill, /Entry 2 filled at 4,022.000/);
  assert.match(fill, /Both entries are now active/);
  assert.doesNotMatch(fill, /SL:|TP:|Risk:|R:R:/);
  for (const [firstStatus, secondStatus, result] of [
    ['sl', 'sl', -1], ['tp', 'tp', 1.25], ['sl', 'tp', .35], ['tp', 'sl', -.1],
  ] as const) {
    const text = formatTelegramTradeMessage({ ...base, kind: result >= 0 ? 'tp' : 'sl',
      pullback: { ...base.pullback!, firstStatus, secondStatus, netReturnR: result } }, number,
    { netR: result + 1.25, missingR: 0 });
    assert.match(text, new RegExp(`1st Entry:.*${firstStatus.toUpperCase()} HIT`));
    assert.match(text, new RegExp(`2nd Entry:.*${secondStatus.toUpperCase()} HIT`));
    assert.ok(text.includes(`Trade result: ${result > 0 ? '+' : ''}${result.toFixed(2)}R before costs`));
    assert.match(text, /Today's net result:/);
    assert.doesNotMatch(text, /Setup contribution/);
  }
});

test('running R counts each closed setup once, survives saved history and resets at Nepal midnight', () => {
  const close = Date.parse('2026-10-26T18:14:59Z') / 1000;
  const first = { entry: true, result: 'tp' as const, tradeNumber: 1, tradeDate: '2026-10-26', closedAt: close, returnR: 1.25 };
  const sent: SentTelegramAlerts = JSON.parse(JSON.stringify({ first, alias: first,
    open: { entry: true, tradeNumber: 3, tradeDate: '2026-10-26' },
    yesterday: { ...first, tradeDate: '2026-10-25', closedAt: close - 86400, returnR: 10 } }));
  const second = { ...alert, kind: 'sl' as const, closedAt: close, returnR: -1 };
  const secondNumber = { ...number, tradeNumber: 2 };
  assert.deepEqual(telegramDailyResult(sent, second, secondNumber), { netR: .25, missingR: 0 });
  sent.second = { ...first, ...secondNumber, result: 'sl', returnR: -1 };
  assert.deepEqual(telegramDailyResult(sent, second, secondNumber), { netR: .25, missingR: 0 });
  assert.deepEqual(telegramDailyResult(sent, { ...second, closedAt: close + 1 }, secondNumber), { netR: -1, missingR: 0 });
  sent.first.returnR = undefined; sent.alias.returnR = undefined;
  assert.deepEqual(telegramDailyResult(sent, second, secondNumber), { netR: -1, missingR: 1 });
});

test('Fib closures never become TP/SL alerts or daily stop-loss counts', () => {
  const text = formatTelegramTradeMessage({ ...alert, kind: 'closed', exitReason: 'FIB_TOUCH',
    exitOutcome: 'breakeven', exitPrice: 3664.94, realizedProfit: 0 }, number);
  assert.ok(text.includes('CLOSED — FIB EXIT'));
  assert.ok(text.includes('3,664.94'));
  assert.ok(!text.includes('STOP LOSS HIT') && !text.includes('TAKE PROFIT HIT'));
  const at = Date.parse('2026-10-26T10:00:00Z') / 1000;
  const counts = countDailyTrades([{ id: 'fib', brokerTicket: 107335803, account: 'test', server: 'test',
    status: 'CLOSED', closedAt: at, updatedAt: at }], 'test', 'test', at + 86400);
  assert.equal(counts.total, 1);
  assert.equal(counts.wins, 0);
  assert.equal(counts.losses, 0);
  assert.equal(counts.otherClosed, 1);
  assert.ok(formatDailyTradeSummary(counts).includes('Other exits: 1'));
});

test('Fib close messages use the short format with actual signed R and exit zone qualifications', () => {
  for (const exitReason of ['FIB_TOUCH', 'FIB_ENGULFING'] as const) {
    for (const direction of ['BUY', 'SELL'] as const) {
      for (const netR of [-.5, 0, .35]) {
        const text = formatTelegramTradeMessage({ ...alert, kind: 'closed', exitReason,
          direction, entry: 3583.98, exitPrice: 3580.38, realizedReturnR: netR,
          returnR: 99, realizedProfit: 3.6, closedEntryLeg: 25,
          exitZone: { id: 'exit-zone', name: 'QML', timeframe: 'M15',
            fibQualifications: [{ source: 'structure', band: '0.5–0.618' }] } }, number);
        assert.equal(text, `🔔 Trade #1 CLOSED — FIB EXIT\nXAUUSD | ${direction}\n\n`
          + `Entry: 3,583.98\nExit: 3,580.38\nNet result: ${netR > 0 ? '+' : ''}${netR.toFixed(2)}R\n\n`
          + 'Reason: M15 QML zone · structure Fib 0.5–0.618\n\n✅ Trade ended. No need to wait for TP or SL.');
        assert.doesNotMatch(text, /Net P\/L|account currency|points|2nd|Position:|Broker ticket|Closed:/);
      }
    }
  }
  const missing = formatTelegramTradeMessage({ ...alert, kind: 'closed', exitReason: 'FIB_TOUCH' }, number);
  assert.match(missing, /Net result: Unavailable/);
  assert.match(missing, /Fib details unavailable/);
  const saved = formatTelegramTradeMessage({ ...alert, kind: 'closed', exitReason: 'FIB_TOUCH', returnR: .3,
    exitZone: { id: 'exit-zone', name: 'Internal RBS', timeframe: 'M15',
      fibQualifications: [{ source: 'structure', band: 'deep' }] } }, number);
  assert.match(saved, /Net result: \+0.30R/);
  assert.match(saved, /Reason: M15 Internal RBS zone · structure Fib deep/);
});

test('MTF entries name both source zones and round risk pips', () => {
  const text = formatTelegramTradeMessage(alert, number);
  assert.ok(text.includes('Main zone: 15-minute Internal DT'));
  assert.ok(text.includes('Entry zone: 1-minute QML'));
  assert.ok(text.includes('Confirmation: 1-minute bearish engulfing T3'));
  assert.ok(text.includes('25.7 pips'));
  assert.ok(!text.includes('0000000000'));
  assert.ok(!text.includes('Main zone: 15-minute QML'));
});

test('direct candle entries do not invent a lower-timeframe zone', () => {
  const text = formatTelegramTradeMessage({ ...alert, source: 'ENGULFING', higherZoneName: 'QML',
    entryZoneName: undefined, zoneTimeframe: 'H1', signalTimeframe: 'M15', tradeStyle: 'INTRADAY' }, number);
  assert.ok(text.includes('Main zone: 1-hour QML'));
  assert.ok(text.includes('Confirmation: 15-minute bearish engulfing T3'));
  assert.ok(!text.includes('Entry zone:'));
  assert.ok(!text.includes('Risk-free at'));
  assert.ok(formatTelegramTradeMessage({ ...alert, higherZoneName: undefined }, number)
    .includes('Main zone: 15-minute zone not recorded'));
});

test('TP and SL use only the two requested lines', () => {
  assert.equal(formatTelegramTradeMessage({ ...alert, kind: 'tp' }, number),
    'Trade #1 — TAKE PROFIT HIT\nXAUUSD SELL · SCALPING');
  assert.equal(formatTelegramTradeMessage({ ...alert, kind: 'sl' }, number),
    'Trade #1 — STOP LOSS HIT\nXAUUSD SELL · SCALPING');
});

test('RF uses exactly the requested short format', () => {
  assert.equal(formatTelegramTradeMessage({ ...alert, kind: 'rf' }, number),
    'Trade #1 — RISK-FREE HIT\nXAUUSD SELL · SCALPING\n\n1R reached: 4,018.910\n\n✅ Partial position closed\n⏳ Remaining position is still open\nSL: 4,024.050 · TP: 4,014.010');
});

test('daily counts use Nepal closing day, current account and one final outcome per execution', () => {
  const now = Date.parse('2026-10-26T18:16:00Z') / 1000;
  const day = previousNepalDay(now);
  const base = { id: 'one', account: '538197', server: 'Broker', status: 'SL',
    closedAt: day.end - 1, updatedAt: day.end, brokerTicket: 1 };
  const counts = countDailyTrades([base, { ...base, id: 'slipped-copy' },
    { ...base, brokerTicket: 2, status: 'TP' }, { ...base, brokerTicket: 3, status: 'RF' },
    { ...base, brokerTicket: 4, status: 'RISK_FREE', closedAt: undefined },
    { ...base, brokerTicket: 5, status: 'SIMULATED' },
    { ...base, brokerTicket: 6, account: 'another' }, { ...base, brokerTicket: 7, server: 'another' },
    { ...base, brokerTicket: 8, closedAt: day.end }, { ...base, brokerTicket: 9, closedAt: day.start - 1 },
  ], '538197', 'Broker', now);
  assert.deepEqual(counts, { date: '2026-10-26', total: 3, wins: 1, losses: 1, riskFree: 1 });
  assert.equal(formatDailyTradeSummary(counts),
    'DAILY TRADE SUMMARY — 26 Oct 2026\n\nTotal trades: 3\n✅ Wins: 1\n❌ Losses: 1\n🟡 Risk-free: 1');
  assert.ok(!formatDailyTradeSummary(counts).includes('$'));
});

test('all demo messages are labelled and use the same production formatters', () => {
  const messages = telegramDemoMessages();
  assert.equal(messages.length, 10);
  assert.ok(messages.every(text => text.includes('NOT A LIVE TRADE')));
  assert.ok(messages[1].includes('Risk/reward: 1:3'), 'H1/M5 MTF intraday stays at 1:3');
  assert.ok(messages[2].includes('Risk/reward: 1:2'), 'H1/M15 candle intraday uses 1:2');
  assert.ok(messages[2].includes('Take profit: 4,020.000'), 'candle demo TP matches its 1:2 RR');
  assert.ok(messages[0].endsWith(formatTelegramTradeMessage({ ...alert, openedAt: Date.parse('2026-10-26T17:03:00Z') / 1000 }, number)));
});
