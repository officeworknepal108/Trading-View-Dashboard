import type { JournalTradeRecord } from '../components/TradeJournal';
import type { PullbackChartSetup } from './pullbackChartSetup';
import type { ScalpPullbackEntry } from './mt5Automation';
import type { OandaMarketSymbol } from './marketSymbols';
import type { TradeTimeframe } from './tradeLevels';
import { sanitizeTradeExitMetadata, tradeExitLabel } from './tradeLevels';
import { tradeOverlayZoneOriginKey, type FibExitDisplayIdentity, type FibExitDisplaySignal } from './tradeOverlayIdentity';

type Connection = { account?: string; server?: string; brokerSymbol?: string };

function sameEvent(identity: FibExitDisplayIdentity, signal: FibExitDisplaySignal, includeLeg = true): boolean {
  const direction = identity.direction === 'bullish' ? 'BUY' : identity.direction === 'bearish' ? 'SELL' : identity.direction;
  return identity.signalAt !== undefined && signal.symbol === (identity.symbol ?? 'XAUUSD')
    && signal.tradeStyle === identity.tradeStyle && signal.signalAt === identity.signalAt
    && signal.signalTimeframe === identity.signalTimeframe && signal.direction === direction
    && (!includeLeg || (signal.scalpEntry?.leg ?? signal.intradayEntry?.leg) === identity.leg)
    && (identity.tradeStyle === 'SCALP_1_1' || identity.tradeStyle === 'BOLLINGER_M5'
      || !!identity.zoneId && !!signal.zoneId && tradeOverlayZoneOriginKey(identity.zoneId) === tradeOverlayZoneOriginKey(signal.zoneId));
}

function sameAccount(signal: FibExitDisplaySignal, connection: Connection): boolean {
  return !!connection.account && !!connection.server && !!connection.brokerSymbol
    && signal.account === connection.account && signal.server === connection.server && signal.brokerSymbol === connection.brokerSymbol;
}

/** Match an execution leg independently of chart price revisions and marker IDs. */
export function confirmedFibExit(identity: FibExitDisplayIdentity, signals: readonly FibExitDisplaySignal[],
  asOf: number, connection: Connection): FibExitDisplaySignal | undefined {
  if (!connection.account || !connection.server || !connection.brokerSymbol) return undefined;
  const matches = signals.filter(signal => signal.status === 'CLOSED'
    && (signal.exitReason === 'FIB_TOUCH' || signal.exitReason === 'FIB_ENGULFING')
    && sameAccount(signal, connection)
    && (signal.brokerPosition ?? signal.brokerTicket ?? 0) > 0
    && signal.openedAt !== undefined && signal.closedAt !== undefined
    && signal.openedAt <= signal.closedAt && signal.closedAt <= asOf
    && (signal.closePrice ?? 0) > 0 && (signal.calculatedAt ?? Infinity) <= asOf
    && sameEvent(identity, signal));
  return matches.sort((a, b) => b.closedAt! - a.closedAt!)[0];
}

/** An order ticket/openedAt can describe placement; a zero position ID proves no execution. */
export function isCancelledFibSibling(identity: FibExitDisplayIdentity, signals: readonly FibExitDisplaySignal[],
  asOf: number, connection: Connection): boolean {
  const matching = signals.filter(signal => sameAccount(signal, connection) && sameEvent(identity, signal));
  // Never suppress a leg with positive execution evidence or a still-live order.
  if (matching.some(signal => (signal.brokerPosition ?? 0) > 0
    || ['ACTIVE', 'RISK_FREE', 'PLACED', 'CLAIMED', 'QUEUED'].includes(signal.status))) return false;
  return matching.some(signal => signal.status === 'CANCELLED' && signal.brokerPosition === 0
    && (signal.brokerTicket ?? 0) > 0 && (signal.updatedAt ?? Infinity) <= asOf)
    && signals.some(signal => sameEvent(identity, signal, false)
      && confirmedFibExit({ ...identity, leg: signal.scalpEntry?.leg ?? signal.intradayEntry?.leg }, [signal], asOf, connection));
}

function exitMetadata(exit: FibExitDisplaySignal) {
  const entry = exit.executionPrice ?? exit.entry;
  const stop = exit.initialStopLoss ?? exit.stopLoss;
  const risk = entry !== undefined && stop !== undefined ? Math.abs(entry - stop) : 0;
  const r = exit.realizedReturnR ?? (entry !== undefined && risk > 0
    ? ((exit.exitAveragePrice ?? exit.closePrice!) - entry) * (exit.direction === 'BUY' ? 1 : -1) / risk : undefined);
  return { ...sanitizeTradeExitMetadata(exit), realizedReturnR: r };
}

/** Retain chart identity and entry arrows; only confirmed closing facts replace simulations. */
export function applyConfirmedFibExits(records: readonly JournalTradeRecord[], signals: readonly FibExitDisplaySignal[],
  asOf: number, connection: Connection): JournalTradeRecord[] {
  const projected = records.flatMap((record): JournalTradeRecord[] => {
    if (record.mt5Managed || record.brokerTicket !== undefined) return [record];
    const identity = { ...record, leg: record.scalpEntry?.leg ?? record.intradayEntry?.leg };
    if (isCancelledFibSibling(identity, signals, asOf, connection)) return [];
    const exit = confirmedFibExit(identity, signals, asOf, connection);
    return exit ? [{ ...record, ...exitMetadata(exit), confirmedFibExit: true,
      entry: exit.executionPrice ?? exit.entry ?? record.entry,
      stopLoss: exit.initialStopLoss ?? exit.stopLoss ?? record.stopLoss,
      result: 'closed', lifecycleStatus: 'closed', completedAt: exit.closedAt!, closedAt: exit.closedAt,
      openedAt: exit.openedAt }] : [record];
  });
  // A broker fill can be absent from shared chart history. Restore its chart
  // identity from the confirmed execution instead of waiting for a new scan.
  for (const signal of signals) {
    const meta = signal.scalpEntry;
    const identity = { ...signal, leg: meta?.leg };
    if (signal.tradeStyle !== 'SCALP_1_1' || !meta
      || ![meta.version, meta.referenceEntry, meta.nextOpen, meta.confirmationBody, meta.riskShare].every(Number.isFinite)
      || !confirmedFibExit(identity, [signal], asOf, connection)
      || projected.some(record => sameEvent({ ...record, leg: record.scalpEntry?.leg }, signal))) continue;
    const entry = signal.executionPrice ?? signal.entry;
    const stopLoss = signal.initialStopLoss ?? signal.stopLoss;
    if (![entry, stopLoss, signal.takeProfit, signal.rewardRisk].every(value => Number.isFinite(value) && value! > 0)
      || !signal.signalTimeframe || !signal.zoneTimeframe) continue;
    projected.push({ ...exitMetadata(signal), confirmedFibExit: true,
      id: `SCALP_1_1:CHART:${signal.signalAt}:P${meta.leg}`,
      setupId: signal.setupId, zoneId: signal.zoneId, scalpEntry: meta as ScalpPullbackEntry,
      pullbackFallback: signal.pullbackFallback,
      symbol: signal.symbol as OandaMarketSymbol, tradeStyle: 'SCALP_1_1',
      source: signal.source === 'MTF' ? 'MTF' : 'ENGULFING',
      direction: signal.direction === 'BUY' ? 'bullish' : 'bearish', signalAt: signal.signalAt,
      signalTimeframe: signal.signalTimeframe as TradeTimeframe, zoneTimeframe: signal.zoneTimeframe as TradeTimeframe,
      zoneName: signal.zoneName ?? 'Abhi Scalp Logic', engulfingType: signal.engulfingType ?? 'T1',
      entry: entry!, stopLoss: stopLoss!, takeProfit: signal.takeProfit!, rewardRisk: signal.rewardRisk!,
      riskPips: Math.abs(entry! - stopLoss!) * 10, result: 'closed', lifecycleStatus: 'closed',
      openedAt: signal.openedAt, closedAt: signal.closedAt, completedAt: signal.closedAt! });
  }
  return projected;
}

/** Keep both entry arrows and show independent outcomes when only one leg Fib-exits. */
export function applyFibExitsToSetups(setups: readonly PullbackChartSetup[], signals: readonly FibExitDisplaySignal[],
  asOf: number, connection: Connection): PullbackChartSetup[] {
  return setups.map(setup => {
    let changed = false;
    const memberIds = new Set(setup.memberIds);
    const legs = setup.legs.map(leg => {
      const identity = { symbol: setup.symbol, tradeStyle: setup.style, zoneId: setup.zoneId,
        signalAt: setup.trade.signal.time, signalTimeframe: setup.chartTimeframe,
        direction: setup.trade.signal.direction, leg: leg.leg };
      if (isCancelledFibSibling(identity, signals, asOf, connection)) {
        changed = true;
        return { ...leg, brokerCancelled: true, filled: false, chartConfirmed: false, uncertain: false,
          outcome: undefined, chartOutcome: undefined, chartResolvedAt: undefined, brokerRunning: false };
      }
      const exit = confirmedFibExit(identity, signals, asOf, connection);
      if (!exit) return leg;
      changed = true;
      if (setup.style === 'SCALP_1_1') memberIds.add(`SCALP_1_1:CHART:${exit.signalAt}:P${leg.leg}`);
      return { ...leg, ...exitMetadata(exit), filled: true, uncertain: false, outcome: undefined,
        chartOutcome: undefined, entry: exit.executionPrice ?? exit.entry ?? leg.entry,
        filledAt: exit.openedAt, closedAt: exit.closedAt, chartResolvedAt: exit.closedAt, brokerRunning: false };
    });
    if (!changed) return setup;
    const firstExit = legs.find(leg => leg.closedAt !== undefined);
    if (!firstExit) return { ...setup, legs, markerText: '', netReturnR: undefined,
      markerTime: legs.some(leg => leg.filled) ? setup.markerTime : undefined };
    const closed = legs.every(leg => leg.filled ? leg.closedAt !== undefined || leg.outcome === 'tp' || leg.outcome === 'sl'
      : leg.brokerCancelled || setup.secondOnly && leg.leg === 10 || !setup.drawing);
    const values = legs.filter(leg => leg.filled).map(leg => {
      const r = leg.closedAt !== undefined ? leg.realizedReturnR : leg.outcome === 'tp' ? setup.abhi ? 1.25 : setup.trade.rewardRisk
        : leg.outcome === 'sl' ? -1 : undefined;
      return r === undefined ? undefined : r * (setup.secondOnly ? 1 : leg.riskShare ?? 1);
    });
    const netR = closed && values.every(value => value !== undefined) ? values.reduce<number>((sum, value) => sum + value!, 0) : undefined;
    const amount = netR === undefined ? '' : ` · ${netR > 0 ? '+' : ''}${netR.toFixed(2)}R`;
    const label = closed ? `FIB EXIT${amount}` : 'FIB EXIT · OTHER ENTRY OPEN / WAITING';
    const filledAt = legs.filter(leg => leg.filled).flatMap(leg => leg.filledAt === undefined ? [] : [leg.filledAt]);
    return { ...setup, legs, memberIds: [...memberIds], markerTime: filledAt.length ? Math.min(...filledAt) : setup.markerTime,
      markerText: label, netReturnR: netR,
      trade: closed ? { ...setup.trade, status: 'closed', result: 'closed', exitReason: firstExit.exitReason,
        realizedReturnR: netR, exitOutcome: netR === undefined ? undefined : netR > 1e-9 ? 'profit' : netR < -1e-9 ? 'loss' : 'breakeven',
        resolvedAt: Math.max(...legs.map(leg => leg.closedAt ?? leg.chartResolvedAt ?? 0)) } : { ...setup.trade, status: 'active', result: undefined, resolvedAt: undefined } };
  });
}

export function fibExitLegLabel(leg: PullbackChartSetup['legs'][number]): string | undefined {
  if (leg.closedAt === undefined) return undefined;
  const result = tradeExitLabel({ ...leg, result: 'closed' }) ?? 'FIB EXIT';
  return `${result}${Number.isFinite(leg.realizedReturnR) ? ` · ${leg.realizedReturnR! > 0 ? '+' : ''}${leg.realizedReturnR!.toFixed(2)}R` : ''}`;
}
