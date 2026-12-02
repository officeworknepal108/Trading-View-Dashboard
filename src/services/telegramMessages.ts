import type { TradeTimeframe } from './tradeLevels';
import { tradeExitLabel, type TradeExitMetadata } from './tradeLevels';
import type { TelegramTradeNumber } from './telegramTradeNumbers';
import type { SentTelegramAlerts } from './telegramTradeNumbers';
import { nepalTradeDate } from './telegramTradeNumbers';
import { controlledTradeStyle } from './scalpingControls';

export type AbhiEntryStatus = 'open' | 'waiting' | 'expired' | 'skipped' | 'uncertain' | 'tp' | 'sl';
export interface TelegramTradeAlert extends TradeExitMetadata {
  id: string; tradeKey?: string;
  kind: 'pending' | 'cancelled' | 'entry' | 'entry2' | 'leg-result' | 'rf' | 'tp' | 'sl' | 'closed';
  legResult?: { leg: 10 | 25; outcome: 'tp' | 'sl' };
  chartSetup?: boolean;
  pullback?: { firstEntry: number; firstRiskPips: number; secondEntry: number; secondRiskPips: number; secondOnly: boolean;
    abhi?: boolean; firstTarget?: number; secondTarget?: number; netReturnR?: number;
    firstStatus?: AbhiEntryStatus; secondStatus?: AbhiEntryStatus };
  outsideTradingTime?: boolean;
  symbol: string; direction: 'BUY' | 'SELL'; zoneName: string;
  zoneTimeframe: TradeTimeframe; signalTimeframe: TradeTimeframe; engulfingType: string;
  source?: 'MTF' | 'ENGULFING' | 'BOLLINGER'; higherZoneName?: string; entryZoneName?: string;
  entry: number; stopLoss: number; takeProfit: number; riskPips: number; rewardRisk: number;
  tradeStyle?: 'SCALPING' | 'INTRADAY' | 'SCALP_1_1' | 'BOLLINGER_M5'; riskFree?: number; openedAt: number;
  rfAt?: number; partialClosedVolume?: number; remainingVolume?: number;
  closedAt?: number; exitPrice?: number; returnR?: number;
  closedEntryLeg?: 10 | 25;
}

const timeframes: Record<TradeTimeframe, string> = {
  M1: '1-minute', M5: '5-minute', M15: '15-minute', M30: '30-minute',
  H1: '1-hour', H4: '4-hour', D: '1-day',
};
const zoneName = (name: string) => name.replace(/^Int\.?\s+/i, 'Internal ');
const price = (value: number) => value.toLocaleString('en-US', {
  minimumFractionDigits: Math.abs(value) < 10 ? 5 : 3,
  maximumFractionDigits: Math.abs(value) < 10 ? 5 : 3,
});
const entryTime = (seconds: number) => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kathmandu', day: 'numeric', month: 'short', year: 'numeric',
  hour: 'numeric', minute: '2-digit', hour12: true,
}).format(seconds * 1000) + ' Nepal';

export function telegramAlertEventKey(alert: TelegramTradeAlert): string {
  return `${alert.id}:${alert.kind}${alert.kind === 'leg-result' ? `:${alert.legResult?.leg}` : ''}`;
}

export function validAbhiLegResult(alert: TelegramTradeAlert): boolean {
  const leg = alert.legResult;
  const p = alert.pullback;
  return alert.chartSetup === true && p?.abhi === true && alert.tradeStyle === 'SCALP_1_1'
    && !!leg && (leg.leg === 10 || leg.leg === 25) && !(p.secondOnly && leg.leg === 10)
    && (leg.outcome === 'tp' || leg.outcome === 'sl')
    && (leg.leg === 10 ? p.firstStatus : p.secondStatus) === leg.outcome
    && alert.returnR === (leg.outcome === 'tp' ? 1.25 : -1);
}

const signedR = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(2)}R`;
const abhiStatus = (status?: AbhiEntryStatus) => status === 'tp' ? '🟢 TP HIT'
  : status === 'sl' ? '🔴 SL HIT' : status === 'open' ? '⏳ Still open'
  : status === 'expired' ? 'Expired without a fill' : status === 'skipped' ? 'Skipped'
  : status === 'uncertain' ? 'Fill / outcome uncertain' : '⏳ Waiting';

export interface TelegramDailyResult { netR: number; missingR: number }

/** Closing-day results, with aliases and the current setup counted only once. */
export function telegramDailyResult(sent: SentTelegramAlerts, alert: TelegramTradeAlert,
  number: TelegramTradeNumber): TelegramDailyResult {
  const date = nepalTradeDate(alert.closedAt ?? Date.now() / 1000);
  const unique = new Map<string, typeof sent[string]>();
  for (const state of Object.values(sent)) {
    if (!state.entry || !state.result || !state.tradeNumber || !state.tradeDate
      || state.closedAt === undefined || nepalTradeDate(state.closedAt) !== date) continue;
    const key = `${state.tradeDate}:${state.tradeNumber}`;
    const previous = unique.get(key);
    if (!previous || !Number.isFinite(previous.returnR)) unique.set(key, state);
  }
  unique.set(`${number.tradeDate}:${number.tradeNumber}`, {
    returnR: alert.pullback?.netReturnR ?? alert.returnR,
  });
  let netR = 0, missingR = 0;
  for (const state of unique.values()) {
    if (Number.isFinite(state.returnR)) netR += state.returnR!;
    else missingR++;
  }
  return { netR, missingR };
}

function formatAbhiMessage(alert: TelegramTradeAlert, number: TelegramTradeNumber, daily?: TelegramDailyResult): string | undefined {
  const p = alert.pullback;
  if (!alert.chartSetup || !p?.abhi) return;
  const header = [`TRADE #${number.tradeNumber} · ABHI SCALP LOGIC`, `${alert.symbol} · ${alert.direction} · ${alert.signalTimeframe}`, ''];
  const entry = (leg: 10 | 25) => {
    const first = leg === 10;
    const name = first ? '1st Entry' : '2nd Entry';
    if (first && p.secondOnly) return [`${name}: Skipped — split lot below broker minimum`];
    const state = first ? p.firstStatus ?? 'open' : p.secondStatus ?? (p.secondOnly ? 'open' : 'waiting');
    const filled = state === 'open' || state === 'tp' || state === 'sl';
    return [`${name}: ${price(first ? p.firstEntry : p.secondEntry)} ${filled ? '✓ Filled' : abhiStatus(state)}`,
      `🔴 SL: ${price(alert.stopLoss)} (${(first ? p.firstRiskPips : p.secondRiskPips).toFixed(2)} pips)`,
      `🟢 TP: ${price((first ? p.firstTarget : p.secondTarget)!)}`,
      `Risk: ${p.secondOnly ? 100 : first ? 40 : 60}% · R:R: 1:1.25`];
  };
  if (alert.kind === 'entry') return [...header, ...entry(10), '', ...entry(25)].join('\n');
  if (alert.kind === 'entry2') return [...header, `✅ Entry 2 filled at ${price(p.secondEntry)}`,
    p.firstStatus === 'open' ? 'Both entries are now active.' : `Entry 1: ${abhiStatus(p.firstStatus)}`].join('\n');
  if (alert.kind === 'leg-result' && alert.legResult) {
    const first = alert.legResult.leg === 10;
    return [...header, `${first ? '1st' : '2nd'} Entry: ${abhiStatus(alert.legResult.outcome)}`,
      `${first ? '2nd' : '1st'} Entry: ${abhiStatus(first ? p.secondStatus : p.firstStatus)}`].join('\n');
  }
  if ((alert.kind === 'tp' || alert.kind === 'sl') && p.netReturnR !== undefined) {
    return [...header, `1st Entry: ${abhiStatus(p.firstStatus)}`, `2nd Entry: ${abhiStatus(p.secondStatus)}`, '',
      '✅ Trade closed', `Trade result: ${signedR(p.netReturnR)} before costs`,
      ...(daily ? [`📊 Today's net result: ${summaryR(daily.netR, daily.missingR)} before costs`] : [])].join('\n');
  }
}

export function formatTelegramTradeMessage(alert: TelegramTradeAlert, number: TelegramTradeNumber, daily?: TelegramDailyResult,
  pendingWasSent = false): string {
  if (alert.kind === 'closed') {
    const fib = alert.exitReason === 'FIB_TOUCH' || alert.exitReason === 'FIB_ENGULFING';
    if (!fib) return `${alert.symbol} ${alert.direction}\n${tradeExitLabel({ ...alert, status: 'CLOSED' })}\nExit: ${price(alert.exitPrice ?? alert.closePrice ?? alert.entry)}`;
    const exit = alert.exitPrice ?? alert.closePrice;
    const netR = alert.pullback?.netReturnR ?? alert.realizedReturnR ?? alert.returnR;
    const exitZone = alert.exitZone;
    const zone = exitZone ? `${exitZone.timeframe} ${exitZone.name ?? 'opposing'} zone` : 'Opposing zone';
    const fibDetails = [...new Set(exitZone?.fibQualifications?.map(q => `${q.source} Fib ${q.band}`) ?? [])];
    const reason = `${zone} · ${fibDetails.length ? fibDetails.join(', ') : 'Fib details unavailable'}`;
    const closePrice = (value: number) => alert.symbol === 'XAUUSD'
      ? value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : price(value);
    return [`🔔 Trade #${number.tradeNumber} CLOSED — FIB EXIT`, `${alert.symbol} | ${alert.direction}`, '',
      `Entry: ${closePrice(alert.entry)}`, `Exit: ${exit === undefined ? 'Unavailable' : closePrice(exit)}`,
      `Net result: ${Number.isFinite(netR) ? signedR(netR!) : 'Unavailable'}`, '',
      `Reason: ${reason}`, '', '✅ Trade ended. No need to wait for TP or SL.'].join('\n');
  }
  const abhi = formatAbhiMessage(alert, number, daily);
  if (abhi !== undefined) return abhi;
  if (alert.kind === 'entry2' && alert.pullback) return `2nd Entry: ${price(alert.pullback.secondEntry)} ✓ Filled${alert.pullback.abhi ? ` · TP: ${price(alert.pullback.secondTarget!)} · 60% setup risk` : ''}`;
  const style = alert.pullback?.abhi || alert.zoneName === 'Abhi Scalp Logic' ? 'ABHI SCALP LOGIC' : alert.tradeStyle === 'BOLLINGER_M5' ? 'BOLLINGER M5' : alert.tradeStyle === 'SCALP_1_1' ? 'SCALP 1:1'
    : controlledTradeStyle(alert) ?? (['M1', 'M5'].includes(alert.zoneTimeframe) ? 'SCALPING' : 'INTRADAY');
  const identity = `${alert.symbol} ${alert.direction} · ${style}`;
  const heading = (event: string) => `Trade #${number.tradeNumber} — ${event}\n${identity}`;
  if (alert.kind === 'entry' && pendingWasSent && style === 'SCALPING' && !alert.chartSetup)
    return `${heading('✅ ORDER FILLED')}\nEntry: ${price(alert.entry)}`;
  if (alert.chartSetup && alert.kind === 'entry' && alert.pullback) {
    const p = alert.pullback;
    return [`TRADE #${number.tradeNumber} · ${style}`, `${alert.symbol} · ${alert.direction} · ${alert.signalTimeframe}`, '',
      p.secondOnly ? '1st Entry: Skipped — split lot below broker minimum' : `1st Entry: ${price(p.firstEntry)} ✓ Filled`,
      ...(!p.secondOnly ? [`SL: ${p.firstRiskPips.toFixed(2)} pips`, ''] : []),
      ...(p.abhi && !p.secondOnly ? [`1st TP: ${price(p.firstTarget!)} · 40% setup risk`] : []),
      `2nd Entry: ${price(p.secondEntry)} ${p.secondOnly ? '✓ Filled' : '⏳ Waiting'}`,
      `SL: ${p.secondRiskPips.toFixed(2)} pips`,
      ...(p.abhi ? [`2nd TP: ${price(p.secondTarget!)} · ${p.secondOnly ? 100 : 60}% setup risk`] : []),
      ...(p.secondOnly ? ['Risk allocation: 100% of setup risk'] : []), '',
      `🔴 SL: ${price(alert.stopLoss)}`, ...(p.abhi ? ['Each entry: fixed 1:1.25 target'] : [`🟢 TP: ${price(alert.takeProfit)}`])].join('\n');
  }
  if (alert.kind === 'tp' || alert.kind === 'sl') {
    if (alert.pullback?.abhi && alert.pullback.netReturnR !== undefined)
      return heading(`SETUP CLOSED · ${alert.pullback.netReturnR >= 0 ? '+' : ''}${alert.pullback.netReturnR.toFixed(2)}R before costs`);
    return heading(alert.kind === 'tp' ? 'TAKE PROFIT HIT' : 'STOP LOSS HIT');
  }
  if (alert.kind === 'rf') return [heading('RISK-FREE HIT'), '',
    `1R reached: ${price(alert.riskFree!)}`, '',
    '✅ Partial position closed', '⏳ Remaining position is still open',
    `SL: ${price(alert.stopLoss)} · TP: ${price(alert.takeProfit)}`].join('\n');

  const mtf = alert.source === 'MTF' || alert.entryZoneName !== undefined;
  const setup = alert.tradeStyle === 'BOLLINGER_M5' ? [
    'Confirmation: M5 Bollinger re-entry + EMA200 + SuperTrend + ADX >=15; confirmed H4 structure bias',
    'Entry method: One market entry; original SL and 1.5R TP fixed. No engulfing filter.',
  ] : [
    `Main zone: ${timeframes[alert.zoneTimeframe]} ${zoneName(alert.higherZoneName ?? (mtf ? 'zone not recorded' : alert.zoneName))}`,
    ...(mtf ? [`Entry zone: ${timeframes[alert.signalTimeframe]} ${zoneName(alert.entryZoneName ?? alert.zoneName)}`] : []),
    `Confirmation: ${timeframes[alert.signalTimeframe]} ${alert.direction === 'BUY' ? 'bullish' : 'bearish'} engulfing ${alert.engulfingType}`,
    ...(!mtf ? ['Entry method: Candle confirmation at the main zone'] : []),
  ];
  if (alert.kind === 'cancelled') return [heading('PENDING ORDER CANCELLED'), '', ...setup, '',
    'Price moved beyond 1.5R before entry. The unfilled order was removed.',
    `Time: ${entryTime(alert.closedAt!)}`].join('\n');
  return [heading(alert.kind === 'pending' ? 'PENDING LIMIT ORDER' : 'NEW ENTRY'),
    ...(alert.outsideTradingTime ? ['⚠️ Outside trading hours'] : []), '',
    '📍 Trade setup', ...setup, '', '💰 Trade levels',
    `${alert.kind === 'pending' ? 'Limit entry' : 'Entry'}: ${price(alert.entry)}`,
    `Stop loss: ${price(alert.stopLoss)} · ${Number(alert.riskPips.toFixed(1))} pips`,
    ...(style === 'SCALPING' && alert.riskFree !== undefined ? [`Risk-free at 1R: ${price(alert.riskFree)}`] : []),
    `Take profit: ${price(alert.takeProfit)}`, `Risk/reward: 1:${alert.rewardRisk}`,
    ...(alert.kind === 'pending' ? ['This order has not filled yet.'] : []),
    '', `🕒 ${entryTime(alert.openedAt)}`].join('\n');
}

export interface DailyTradeCounts { date: string; total: number; wins: number; losses: number; riskFree: number;
  open?: number; netR?: number; missingR?: number; otherClosed?: number; missedEntries?: number;
  strategies?: Record<string, { total: number; wins: number; losses: number; riskFree: number; open: number; netR?: number; missingR?: number; otherClosed?: number }> }

export function countTelegramSetups(sent: SentTelegramAlerts, now: number): DailyTradeCounts {
  const day = previousNepalDay(now);
  const unique = new Map<string, typeof sent[string]>();
  for (const state of Object.values(sent)) {
    if (!state.entry || !state.tradeNumber || state.tradeDate !== day.date || !state.tradeStyle) continue;
    const key = `${state.tradeDate}:${state.tradeNumber}`;
    const previous = unique.get(key);
    if (!previous || !previous.result && state.result
      || previous.result === state.result && !Number.isFinite(previous.returnR) && Number.isFinite(state.returnR)) unique.set(key, state);
  }
  const summary: DailyTradeCounts = { date: day.date, total: unique.size, wins: 0, losses: 0, riskFree: 0, open: 0, netR: 0, missingR: 0, strategies: {} };
  for (const style of ['SCALP_1_1', 'INTRADAY', 'SCALPING', 'BOLLINGER_M5']) summary.strategies![style] = { total: 0, wins: 0, losses: 0, riskFree: 0, open: 0, netR: 0, missingR: 0 };
  for (const state of unique.values()) {
    const row = summary.strategies![state.tradeStyle!];
    if (!row) continue;
    row.total++;
    if (state.entryAlertSent === false) summary.missedEntries = (summary.missedEntries ?? 0) + 1;
    // Preserve the existing entry-day grouping and day-end result cutoff.
    const result = (state.closedAt ?? Infinity) < day.end ? state.result : undefined;
    const category = result === 'tp' ? 'wins' : result === 'sl' ? 'losses' : 'open';
    if (result === 'closed') {
      row.otherClosed = (row.otherClosed ?? 0) + 1;
      summary.otherClosed = (summary.otherClosed ?? 0) + 1;
    } else { row[category]++; summary[category]!++; }
    if (result) {
      if (Number.isFinite(state.returnR)) { row.netR! += state.returnR!; summary.netR! += state.returnR!; }
      else { row.missingR!++; summary.missingR!++; }
    }
    if (state.rf && (state.rfAt ?? 0) < day.end) { row.riskFree++; summary.riskFree++; }
  }
  return summary;
}

export function previousNepalDay(nowSeconds: number): { date: string; start: number; end: number } {
  const offset = 20700;
  const end = Math.floor((nowSeconds + offset) / 86400) * 86400 - offset;
  return { start: end - 86400, end, date: new Date((end - 1 + offset) * 1000).toISOString().slice(0, 10) };
}

export function countDailyTrades(signals: readonly {
  id: string; account?: string; server?: string; status: string; closedAt?: number; updatedAt: number;
  brokerTicket?: number; brokerPosition?: number;
}[], account: string, server: string, nowSeconds: number): DailyTradeCounts {
  const day = previousNepalDay(nowSeconds);
  const unique = new Map<number, typeof signals[number]>();
  for (const signal of signals) {
    const ticket = signal.brokerPosition || signal.brokerTicket;
    if (signal.account !== account || signal.server !== server || !ticket || !['TP', 'SL', 'RF', 'CLOSED'].includes(signal.status)
      || signal.closedAt === undefined || signal.closedAt < day.start || signal.closedAt >= day.end) continue;
    const prior = unique.get(ticket);
    if (!prior || prior.updatedAt < signal.updatedAt) unique.set(ticket, signal);
  }
  const rows = [...unique.values()];
  return { date: day.date, total: rows.length, wins: rows.filter(row => row.status === 'TP').length,
    losses: rows.filter(row => row.status === 'SL').length, riskFree: rows.filter(row => row.status === 'RF').length,
    ...(rows.some(row => row.status === 'CLOSED') ? { otherClosed: rows.filter(row => row.status === 'CLOSED').length } : {}) };
}

function summaryR(value = 0, missing = 0, closed = 0): string {
  if (missing && missing === closed) return `Unavailable (${missing} closed trades missing R)`;
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(2)}R${missing ? ` (${missing} results unavailable)` : ''}`;
}

export function formatDailyTradeSummary(summary: DailyTradeCounts): string {
  const date = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(`${summary.date}T12:00:00Z`));
  if (summary.strategies) return [`📊 DAILY SUMMARY · ${date}`, '', `Total trades: ${summary.total}`,
    `🟢 TP: ${summary.wins}`, `🔴 SL: ${summary.losses}`, `⏳ Open: ${summary.open ?? 0}`,
    ...(summary.riskFree ? [`🟡 Risk-free: ${summary.riskFree}`] : []),
    ...(summary.otherClosed ? [`Other exits: ${summary.otherClosed}`] : []),
    `📈 Total R: ${summaryR(summary.netR, summary.missingR, summary.wins + summary.losses)}`,
    `Entry alerts missed: ${summary.missedEntries ?? 0}`,
    ...Object.entries(summary.strategies).flatMap(([style, row]) => ['', style === 'SCALP_1_1' ? 'SCALP 1:1' : style,
      `Trades: ${row.total} · TP: ${row.wins} · SL: ${row.losses} · Open: ${row.open}${row.riskFree ? ` · RF: ${row.riskFree}` : ''}${row.otherClosed ? ` · Other exits: ${row.otherClosed}` : ''}`,
      `Result: ${summaryR(row.netR, row.missingR, row.wins + row.losses)}`]), '',
    'R results before costs · Nepal time'].join('\n');
  return [`DAILY TRADE SUMMARY — ${date}`, '', `Total trades: ${summary.total}`,
    `✅ Wins: ${summary.wins}`, `❌ Losses: ${summary.losses}`, `🟡 Risk-free: ${summary.riskFree}`,
    ...(summary.otherClosed ? [`Other exits: ${summary.otherClosed}`] : [])].join('\n');
}

export function telegramDemoMessages(): string[] {
  const base: TelegramTradeAlert = { id: 'demo', kind: 'entry', symbol: 'XAUUSD', direction: 'SELL',
    source: 'MTF', tradeStyle: 'SCALPING', zoneName: 'QML', higherZoneName: 'Internal DT', entryZoneName: 'QML',
    zoneTimeframe: 'M15', signalTimeframe: 'M1', engulfingType: 'T3', entry: 4021.48, stopLoss: 4024.05,
    takeProfit: 4014.01, riskFree: 4018.91, riskPips: 25.700000000001637, rewardRisk: 3,
    openedAt: Date.parse('2026-10-26T17:03:00Z') / 1000 };
  const number = { tradeNumber: 1, tradeDate: '2026-10-26' };
  const entries: TelegramTradeAlert[] = [base,
    { ...base, tradeStyle: 'INTRADAY', higherZoneName: 'DT', zoneTimeframe: 'H1', signalTimeframe: 'M5', engulfingType: 'T2' },
    { ...base, direction: 'BUY', source: 'ENGULFING', higherZoneName: 'QML', entryZoneName: undefined,
      zoneTimeframe: 'H1', signalTimeframe: 'M15', tradeStyle: 'INTRADAY', engulfingType: 'T1',
      entry: 4000, stopLoss: 3990, takeProfit: 4020, riskFree: undefined, riskPips: 100, rewardRisk: 2 },
    { ...base, direction: 'BUY', source: 'ENGULFING', higherZoneName: 'QML', entryZoneName: undefined,
      zoneTimeframe: 'H1', signalTimeframe: 'M5', engulfingType: 'T2',
      entry: 4000, stopLoss: 3998, takeProfit: 4006, riskFree: 4002, riskPips: 20 },
    ...(['rf', 'tp', 'sl', 'pending', 'cancelled'] as const).map(kind => ({ ...base, kind, closedAt: base.openedAt + 120 })),
  ];
  return [...entries.map(alert => formatTelegramTradeMessage(alert, number)),
    formatDailyTradeSummary({ date: '2026-10-26', total: 1, wins: 0, losses: 1, riskFree: 0 })]
    .map((message, index) => `DEMO ${index + 1}/10 — NOT A LIVE TRADE\n\n${message}`);
}
