import { buildPullbackChartSetups } from './pullbackChartSetup';
import { mt5ClosedReturnR, type Mt5StoredSignal } from './mt5Automation';
import { nepalTradeDate, telegramSignalKey, type SentTelegramAlerts, type SentTelegramTradeState } from './telegramTradeNumbers';
import { previousNepalDay } from './telegramMessages';

/** Reporting projection only. Never marks an unsent entry as delivered in the live ledger. */
export function recoverDailyTradeHistory(sent: SentTelegramAlerts, signals: readonly Mt5StoredSignal[], now: number): SentTelegramAlerts {
  const day = previousNepalDay(now);
  const history = { ...sent };
  const splitKeys = new Map<string, string>();
  for (const setup of buildPullbackChartSetups({ signals, asOf: now, candles: {} })) {
    for (const id of setup.memberIds) splitKeys.set(id, setup.telegramKey);
  }
  const groups = new Map<string, { aliases: Set<string>; accounts: Map<string, Map<number, Mt5StoredSignal>> }>();
  for (const signal of signals) {
    if (!signal.account || !signal.server || !(signal.brokerPosition || signal.brokerTicket)
      || !Number.isFinite(signal.openedAt) || signal.openedAt! <= 0 || signal.openedAt! >= day.end
      || !['ACTIVE', 'RISK_FREE', 'TP', 'SL', 'RF', 'CLOSED'].includes(signal.status)) continue;
    const style = signal.tradeStyle ?? (['M1', 'M5'].includes(signal.zoneTimeframe) ? 'SCALPING' : 'INTRADAY');
    const prefix = ['SCALP_1_1', 'BOLLINGER_M5'].includes(style) ? `${style}:` : '';
    const baseKey = `${prefix}${signal.symbol}:${signal.direction === 'BUY' ? 'bullish' : 'bearish'}:${signal.signalTimeframe}:${signal.signalAt}`;
    const leg = signal.scalpEntry ?? signal.intradayEntry;
    const key = leg ? splitKeys.get(signal.id) : baseKey;
    if (!key) continue;
    let group = groups.get(key);
    if (!group) { group = { aliases: new Set([key]), accounts: new Map() }; groups.set(key, group); }
    group.aliases.add(signal.id);
    if (!leg) {
      group.aliases.add(baseKey);
      group.aliases.add(`${baseKey}:${signal.entry.toFixed(5)}`);
    } else {
      // Include old per-entry Fib notifications without counting the setup twice.
      group.aliases.add(`FIB_ENTRY:${style}:${signal.symbol}:${signal.direction}:${signal.signalTimeframe}:${signal.signalAt}:${(leg.setupKey ?? signal.setupId ?? '').replace(/:secondary$/, '').replace(/:P(?:10|25)$/, '')}:P${leg.leg}`);
    }
    const account = `${signal.account}:${signal.server}`;
    let entries = group.accounts.get(account);
    if (!entries) { entries = new Map(); group.accounts.set(account, entries); }
    const slot = leg?.leg ?? 0, previous = entries.get(slot);
    if (!previous || signal.updatedAt > previous.updatedAt) entries.set(slot, signal);
  }
  for (const [key, group] of groups) {
    // Account 1 is supplied first; account copies represent the same team setup.
    const entries = [...group.accounts.values()][0];
    const filled = [...entries.values()];
    const openedAt = Math.min(...filled.map(s => s.openedAt!));
    if (openedAt < day.start) continue;
    const matches = Object.entries(sent).filter(([alias]) => group.aliases.has(alias) || group.aliases.has(telegramSignalKey(alias)));
    const original = sent[key] ?? matches.find(([, state]) => state.entry)?.[1] ?? matches[0]?.[1];
    const numbers = new Set(matches.filter(([, state]) => state.tradeNumber && state.tradeDate)
      .map(([, state]) => `${state.tradeDate}:${state.tradeNumber}`));
    for (const [alias, state] of Object.entries(history)) {
      if (group.aliases.has(alias) || numbers.has(`${state.tradeDate}:${state.tradeNumber}`)) delete history[alias];
    }
    const tradeNumber = original?.tradeDate === day.date && original.tradeNumber ? original.tradeNumber
      : 1 + Math.max(0, ...Object.values(history).filter(s => s.tradeDate === day.date).map(s => s.tradeNumber ?? 0));
    const closed = filled.every(s => ['TP', 'SL', 'RF', 'CLOSED'].includes(s.status)
      && Number.isFinite(s.closedAt) && s.closedAt! >= s.openedAt! && s.closedAt! < day.end);
    const returns = filled.map(s => {
      if (Number.isFinite(s.realizedReturnR)) return s.realizedReturnR;
      const entry = s.executionPrice ?? s.entry, stopLoss = s.initialStopLoss ?? s.stopLoss;
      const exit = s.exitAveragePrice ?? s.closePrice;
      if (!Number.isFinite(exit) || !(exit! > 0) || !(Math.abs(entry - stopLoss) > 0)) return undefined;
      return mt5ClosedReturnR({ direction: s.direction, entry, stopLoss, closePrice: exit!,
        initialVolume: s.initialVolume ?? s.volume,
        partialClosedVolume: s.exitAveragePrice === undefined ? s.partialClosedVolume : undefined,
        partialClosePrice: s.exitAveragePrice === undefined ? s.partialClosePrice : undefined });
    });
    const returnR = closed && returns.every(r => Number.isFinite(r)) ? filled.reduce((sum, s, index) => {
      const meta = s.scalpEntry ?? s.intradayEntry;
      const share = meta && s.pullbackFallback !== 'SECOND_ONLY' ? meta.riskShare : 1;
      return sum + share * returns[index]!;
    }, 0) : undefined;
    const result: SentTelegramTradeState['result'] = !closed ? undefined
      : filled.some(s => s.status === 'CLOSED') ? 'closed'
      : filled.every(s => s.status === 'TP') ? 'tp'
      : filled.every(s => s.status === 'SL' || s.status === 'RF') ? 'sl'
      : Number.isFinite(returnR) ? returnR! >= 0 ? 'tp' : 'sl' : 'closed';
    const rfTimes = filled.flatMap(s => s.partialClosedAt && s.partialClosedAt < day.end ? [s.partialClosedAt]
      : s.status === 'RF' && s.closedAt && s.closedAt < day.end ? [s.closedAt] : []);
    history[key] = { ...original, tradeNumber, tradeDate: nepalTradeDate(openedAt), openedAt,
      tradeStyle: filled[0].tradeStyle ?? (['M1', 'M5'].includes(filled[0].zoneTimeframe) ? 'SCALPING' : 'INTRADAY'),
      entry: true, entryAlertSent: matches.some(([, state]) => state.entryAlertSent ?? state.entry),
      result, closedAt: closed ? Math.max(...filled.map(s => s.closedAt!)) : undefined, returnR,
      rf: rfTimes.length > 0, rfAt: rfTimes.length ? Math.min(...rfTimes) : undefined };
  }
  return history;
}
