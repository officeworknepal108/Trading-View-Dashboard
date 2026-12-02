import type { JournalTradeRecord } from '../components/TradeJournal';
import { mt5ClosedReturnR, type Mt5StoredSignal } from './mt5Automation';
import { sanitizeTradeExitMetadata } from './tradeLevels';
import { tradeOverlayZoneOriginKey } from './tradeOverlayIdentity';

export type ScalpingExecutionSnapshot = Pick<Mt5StoredSignal,
  'id' | 'symbol' | 'source' | 'tradeStyle' | 'zoneId' | 'setupId' | 'zoneName' | 'zoneTimeframe'
  | 'signalTimeframe' | 'signalAt' | 'calculatedAt' | 'direction' | 'engulfingType'
  | 'status' | 'account' | 'server' | 'brokerSymbol' | 'brokerTicket' | 'brokerPosition'
  | 'entry' | 'executionPrice' | 'stopLoss' | 'initialStopLoss' | 'takeProfit' | 'executionTakeProfit'
  | 'rewardRisk' | 'riskPips' | 'riskFree' | 'openedAt' | 'closedAt' | 'updatedAt'
  | 'volume' | 'initialVolume' | 'partialClosedVolume' | 'remainingVolume' | 'partialClosePrice' | 'partialClosedAt'>
  & ReturnType<typeof sanitizeTradeExitMetadata>;

/** Keep confirmed regular scalping fills after they leave the recent-25 list. */
export function scalpingExecutionSnapshots(signals: readonly Mt5StoredSignal[]): ScalpingExecutionSnapshot[] {
  return signals.filter(signal => signal.tradeStyle === 'SCALPING'
    && ['M1', 'M5'].includes(signal.signalTimeframe)
    && ['ACTIVE', 'RISK_FREE', 'TP', 'SL', 'RF', 'CLOSED'].includes(signal.status)
    && (signal.brokerPosition ?? signal.brokerTicket ?? 0) > 0
    && (signal.openedAt ?? 0) > 0 && (signal.executionPrice ?? 0) > 0)
    .map(signal => ({ ...sanitizeTradeExitMetadata(signal),
      id: signal.id, symbol: signal.symbol, source: signal.source, tradeStyle: signal.tradeStyle,
      zoneId: signal.zoneId, setupId: signal.setupId, zoneName: signal.zoneName, zoneTimeframe: signal.zoneTimeframe,
      signalTimeframe: signal.signalTimeframe, signalAt: signal.signalAt, calculatedAt: signal.calculatedAt,
      direction: signal.direction, engulfingType: signal.engulfingType, status: signal.status,
      account: signal.account, server: signal.server, brokerSymbol: signal.brokerSymbol,
      brokerTicket: signal.brokerTicket, brokerPosition: signal.brokerPosition,
      entry: signal.entry, executionPrice: signal.executionPrice, stopLoss: signal.stopLoss,
      initialStopLoss: signal.initialStopLoss, takeProfit: signal.takeProfit, executionTakeProfit: signal.executionTakeProfit,
      rewardRisk: signal.rewardRisk, riskPips: signal.riskPips, riskFree: signal.riskFree,
      openedAt: signal.openedAt, closedAt: signal.closedAt, updatedAt: signal.updatedAt,
      volume: signal.volume, initialVolume: signal.initialVolume, partialClosedVolume: signal.partialClosedVolume,
      remainingVolume: signal.remainingVolume, partialClosePrice: signal.partialClosePrice, partialClosedAt: signal.partialClosedAt }));
}

function zoneOrigin(record: JournalTradeRecord): string | undefined {
  if (record.zoneId) return tradeOverlayZoneOriginKey(record.zoneId);
  const prefix = `GOLD_SCALP:${record.zoneTimeframe}:`;
  const end = record.id.lastIndexOf(`:${record.signalAt}:`);
  return record.id.startsWith(prefix) && end > prefix.length
    ? tradeOverlayZoneOriginKey(record.id.slice(prefix.length, end)) : undefined;
}

function matchesExecution(record: JournalTradeRecord, signal: ScalpingExecutionSnapshot): boolean {
  if (record.tradeStyle !== 'SCALPING' || (record.symbol ?? 'XAUUSD') !== signal.symbol
    || record.signalAt !== signal.signalAt || record.signalTimeframe !== signal.signalTimeframe
    || record.zoneTimeframe !== signal.zoneTimeframe || record.source !== (signal.source === 'MTF' ? 'MTF' : 'ENGULFING')
    || record.direction !== (signal.direction === 'BUY' ? 'bullish' : 'bearish')) return false;
  const zone = zoneOrigin(record);
  return zone && signal.zoneId ? zone === tradeOverlayZoneOriginKey(signal.zoneId) : record.zoneName === signal.zoneName;
}

/** Historical execution facts own their entry, even when the source zone has expired. */
export function reconcileScalpingHistory(records: readonly JournalTradeRecord[], signals: readonly ScalpingExecutionSnapshot[],
  options: { marketSymbol: string; asOf: number; connection: { account?: string; server?: string; brokerSymbol?: string } }): JournalTradeRecord[] {
  const { marketSymbol, asOf, connection } = options;
  if (marketSymbol !== 'XAUUSD' || !connection.account || !connection.server || !connection.brokerSymbol) return [...records];
  let history = [...records];
  const executions = new Map<number, ScalpingExecutionSnapshot>();
  for (const signal of signals) {
    const ticket = signal.brokerPosition ?? signal.brokerTicket ?? 0;
    if (signal.tradeStyle !== 'SCALPING' || signal.symbol !== marketSymbol
      || signal.account !== connection.account || signal.server !== connection.server || signal.brokerSymbol !== connection.brokerSymbol
      || !['ACTIVE', 'RISK_FREE', 'TP', 'SL', 'RF', 'CLOSED'].includes(signal.status)
      || !['M1', 'M5'].includes(signal.signalTimeframe)
      || ticket <= 0 || !(signal.openedAt! > 0) || signal.openedAt! > asOf || signal.calculatedAt > asOf
      || ![signal.executionPrice, signal.initialStopLoss ?? signal.stopLoss, signal.takeProfit].every(value => Number.isFinite(value) && value! > 0)) continue;
    const previous = executions.get(ticket);
    if (!previous || signal.updatedAt > previous.updatedAt) executions.set(ticket, signal);
  }
  for (const [ticket, signal] of executions) {
    const matches = history.filter(record => matchesExecution(record, signal));
    const chart = matches.find(record => !record.mt5Managed && record.brokerTicket === undefined);
    const entry = signal.executionPrice!, stopLoss = signal.initialStopLoss ?? signal.stopLoss;
    const closed = ['TP', 'SL', 'RF', 'CLOSED'].includes(signal.status)
      && (signal.closedAt ?? Infinity) <= asOf && signal.closedAt! >= signal.openedAt! && (signal.closePrice ?? 0) > 0;
    const partial = (signal.partialClosedAt ?? Infinity) <= asOf && (signal.partialClosedVolume ?? 0) > 0;
    const result: JournalTradeRecord['result'] = closed ? signal.status === 'TP' ? 'tp' : signal.status === 'SL' ? 'sl'
      : signal.status === 'RF' ? 'rf' : 'closed' : partial ? 'risk-free' : 'open';
    const actualR = closed ? signal.realizedReturnR ?? mt5ClosedReturnR({ direction: signal.direction,
      entry, stopLoss, closePrice: signal.exitAveragePrice ?? signal.closePrice!,
      initialVolume: signal.initialVolume ?? signal.volume,
      partialClosedVolume: signal.exitAveragePrice === undefined ? signal.partialClosedVolume : undefined,
      partialClosePrice: signal.exitAveragePrice === undefined ? signal.partialClosePrice : undefined }) : undefined;
    const projected: JournalTradeRecord = { ...chart,
      ...(!closed ? {} : sanitizeTradeExitMetadata(signal)),
      id: chart?.id ?? `${signal.setupId ?? `GOLD_SCALP:${signal.zoneTimeframe}:${signal.zoneId ?? signal.id}`}:${signal.signalAt}:${signal.entry}`,
      symbol: 'XAUUSD', source: signal.source === 'MTF' ? 'MTF' : 'ENGULFING', tradeStyle: 'SCALPING',
      confirmedScalpingExecution: true, executionTicket: ticket,
      // Keep the chart identity; this projection cannot become another broker row.
      mt5Managed: undefined, mt5SignalId: undefined, brokerTicket: undefined,
      zoneId: signal.zoneId, setupId: signal.setupId, zoneName: signal.zoneName,
      zoneTimeframe: signal.zoneTimeframe, signalTimeframe: signal.signalTimeframe, signalAt: signal.signalAt,
      engulfingType: signal.engulfingType, direction: signal.direction === 'BUY' ? 'bullish' : 'bearish',
      entry, stopLoss, takeProfit: signal.executionTakeProfit ?? signal.takeProfit,
      riskPips: Math.abs(entry - stopLoss) * 10,
      rewardRisk: Math.abs(entry - stopLoss) > 0 ? Math.abs((signal.executionTakeProfit ?? signal.takeProfit) - entry) / Math.abs(entry - stopLoss) : signal.rewardRisk,
      openedAt: signal.openedAt, completedAt: closed ? signal.closedAt! : partial ? signal.partialClosedAt! : signal.openedAt!,
      closedAt: closed ? signal.closedAt : undefined, result, lifecycleStatus: closed ? 'closed' : partial ? 'risk-free' : 'open',
      closePrice: closed ? signal.closePrice : undefined, realizedReturnR: actualR,
      exitAveragePrice: closed ? signal.exitAveragePrice : undefined, exitZone: closed ? signal.exitZone : undefined,
      realizedProfit: closed ? signal.realizedProfit : undefined,
      exitReason: closed ? signal.exitReason : undefined, exitOutcome: closed ? signal.exitOutcome : undefined,
      partialClosedAt: partial ? signal.partialClosedAt : undefined,
      partialClosedVolume: partial ? signal.partialClosedVolume : undefined,
      partialClosePrice: partial ? signal.partialClosePrice : undefined,
      volume: signal.initialVolume ?? signal.volume, remainingVolume: closed ? 0 : signal.remainingVolume };
    history = history.filter(record => !matchesExecution(record, signal));
    history.push(projected);
  }
  return history;
}
