import type { JournalTradeRecord } from '../components/TradeJournal';
import type { PullbackChartSetup } from './pullbackChartSetup';
import { sanitizeTradeExitMetadata, tradeExitLabel } from './tradeLevels';
import { tradeOverlayZoneOriginKey, type FibExitDisplayIdentity, type FibExitDisplaySignal } from './tradeOverlayIdentity';

type Connection = { account?: string; server?: string; brokerSymbol?: string };

/** Match an execution leg independently of chart price revisions and marker IDs. */
export function confirmedFibExit(identity: FibExitDisplayIdentity, signals: readonly FibExitDisplaySignal[],
  asOf: number, connection: Connection): FibExitDisplaySignal | undefined {
  if (!connection.account || !connection.server || !connection.brokerSymbol) return undefined;
  const direction = identity.direction === 'bullish' ? 'BUY' : identity.direction === 'bearish' ? 'SELL' : identity.direction;
  const matches = signals.filter(signal => signal.status === 'CLOSED'
    && (signal.exitReason === 'FIB_TOUCH' || signal.exitReason === 'FIB_ENGULFING')
    && signal.account === connection.account && signal.server === connection.server && signal.brokerSymbol === connection.brokerSymbol
    && (signal.brokerPosition ?? signal.brokerTicket ?? 0) > 0
    && signal.openedAt !== undefined && signal.closedAt !== undefined
    && signal.openedAt <= signal.closedAt && signal.closedAt <= asOf
    && (signal.closePrice ?? 0) > 0 && (signal.calculatedAt ?? Infinity) <= asOf
    && signal.symbol === (identity.symbol ?? 'XAUUSD') && signal.tradeStyle === identity.tradeStyle
    && signal.signalAt === identity.signalAt && signal.signalTimeframe === identity.signalTimeframe && signal.direction === direction
    && (signal.scalpEntry?.leg ?? signal.intradayEntry?.leg) === identity.leg
    && (identity.tradeStyle === 'SCALP_1_1' || identity.tradeStyle === 'BOLLINGER_M5'
      || !!identity.zoneId && !!signal.zoneId && tradeOverlayZoneOriginKey(identity.zoneId) === tradeOverlayZoneOriginKey(signal.zoneId)));
  return matches.sort((a, b) => b.closedAt! - a.closedAt!)[0];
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
  return records.map(record => {
    if (record.mt5Managed || record.brokerTicket !== undefined) return record;
    const exit = confirmedFibExit({ ...record, tradeStyle: record.tradeStyle,
      leg: record.scalpEntry?.leg ?? record.intradayEntry?.leg }, signals, asOf, connection);
    return exit ? { ...record, ...exitMetadata(exit), confirmedFibExit: true,
      entry: exit.executionPrice ?? exit.entry ?? record.entry,
      stopLoss: exit.initialStopLoss ?? exit.stopLoss ?? record.stopLoss,
      result: 'closed', lifecycleStatus: 'closed', completedAt: exit.closedAt!, closedAt: exit.closedAt,
      openedAt: exit.openedAt } : record;
  });
}

/** Keep both entry arrows and show independent outcomes when only one leg Fib-exits. */
export function applyFibExitsToSetups(setups: readonly PullbackChartSetup[], signals: readonly FibExitDisplaySignal[],
  asOf: number, connection: Connection): PullbackChartSetup[] {
  return setups.map(setup => {
    let changed = false;
    const legs = setup.legs.map(leg => {
      const exit = confirmedFibExit({ symbol: setup.symbol, tradeStyle: setup.style, zoneId: setup.zoneId,
        signalAt: setup.trade.signal.time, signalTimeframe: setup.chartTimeframe,
        direction: setup.trade.signal.direction, leg: leg.leg }, signals, asOf, connection);
      if (!exit) return leg;
      changed = true;
      return { ...leg, ...exitMetadata(exit), filled: true, uncertain: false, outcome: undefined,
        chartOutcome: undefined, entry: exit.executionPrice ?? exit.entry ?? leg.entry,
        filledAt: exit.openedAt, closedAt: exit.closedAt, chartResolvedAt: exit.closedAt, brokerRunning: false };
    });
    if (!changed) return setup;
    const closed = legs.every(leg => leg.filled ? leg.closedAt !== undefined || leg.outcome === 'tp' || leg.outcome === 'sl'
      : setup.secondOnly && leg.leg === 10 || !setup.drawing);
    const values = legs.filter(leg => leg.filled).map(leg => {
      const r = leg.closedAt !== undefined ? leg.realizedReturnR : leg.outcome === 'tp' ? setup.abhi ? 1.25 : setup.trade.rewardRisk
        : leg.outcome === 'sl' ? -1 : undefined;
      return r === undefined ? undefined : r * (setup.secondOnly ? 1 : leg.riskShare ?? 1);
    });
    const netR = closed && values.every(value => value !== undefined) ? values.reduce<number>((sum, value) => sum + value!, 0) : undefined;
    const amount = netR === undefined ? '' : ` · ${netR > 0 ? '+' : ''}${netR.toFixed(2)}R`;
    const label = closed ? `FIB EXIT${amount}` : 'FIB EXIT · OTHER ENTRY OPEN / WAITING';
    const firstExit = legs.find(leg => leg.closedAt !== undefined)!;
    return { ...setup, legs, markerText: label, netReturnR: netR,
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
