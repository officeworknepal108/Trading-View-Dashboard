import type { JournalTradeRecord } from '../components/TradeJournal';
import type { Mt5SignalInput, Mt5StoredSignal } from './mt5Automation';
import { scalpEntryRiskShare } from './mt5Automation';
import type { StructureCandle } from './marketStructure';
import type { TradeLevels, TradeTimeframe, TradeExitMetadata } from './tradeLevels';
import { sanitizeTradeExitMetadata } from './tradeLevels';
import type { FibExitDisplayGate, FibExitDisplayIdentity } from './tradeOverlayIdentity';
import { entryTimeframeSeconds } from './intradayPullback';
import { pullbackExpirySeconds } from './pullbackExpiry';
import { controlledTradeStyle } from './scalpingControls';
import type { ScalpOneToOneChartFill } from './scalpOneToOne';
import { chartPullbackState, confirmedPullbackFill, currentPullbackDisplay, groupPullbackTableSignals, type PullbackTableSignal } from './pullbackEntryDisplay';

export interface PullbackChartLeg extends TradeExitMetadata {
  brokerCancelled?: boolean;
  closedAt?: number;
  brokerRunning?: boolean;
  leg: 10 | 25; entry: number; riskPips: number;
  takeProfit?: number; riskShare?: number;
  filled: boolean; filledAt?: number; uncertain: boolean; executed: boolean;
  chartConfirmed?: boolean;
  chartOutcome?: 'tp' | 'sl' | 'both' | 'closed';
  chartResolvedAt?: number;
  outcome?: 'tp' | 'sl' | 'both' | 'closed';
}
export interface PullbackChartSetup {
  intradaySetupRiskMultiplier?: 1 | 0.5;
  source?: 'MTF' | 'ENGULFING';
  zoneId?: string;
  abhi?: boolean;
  netReturnR?: number;
  secondOnly: boolean;
  telegramKey: string;
  id: string; symbol: 'XAUUSD'; style: 'SCALP_1_1' | 'INTRADAY';
  setupId?: string; trade: TradeLevels; legs: PullbackChartLeg[];
  chartTimeframe: TradeTimeframe; zoneTimeframe: TradeTimeframe;
  referenceOnly: boolean; chartFilled: boolean; alwaysVisible: boolean;
  drawing: boolean; markerTime?: number; markerText: string; label: string;
  /** Last verified candle for an unresolved historical drawing, not an exit. */
  drawingEndAt?: number;
  memberIds: string[];
}

/** Drawing-only projection. Independent entry arrows and saved history use the original setup. */
export function retireFibExitedPullbackSetups(setups: readonly PullbackChartSetup[], gate: FibExitDisplayGate): PullbackChartSetup[] {
  return setups.flatMap(setup => {
    const identity: FibExitDisplayIdentity = { id: setup.id, setupId: setup.setupId, zoneId: setup.zoneId,
      symbol: setup.symbol, tradeStyle: setup.style, signalAt: setup.trade.signal.time,
      signalTimeframe: setup.trade.signal.timeframe, direction: setup.trade.signal.direction };
    if (gate.blocks(identity)) return [];
    const legs = setup.legs.filter(leg => !gate.blocks({ ...identity, leg: leg.leg })
      && (leg.brokerRunning || leg.outcome !== 'tp' && leg.outcome !== 'sl' && leg.outcome !== 'closed'));
    if (!legs.length) return [];
    if (legs.length === setup.legs.length) return [setup];
    const first = legs.find(leg => leg.filled) ?? legs[0];
    return [{ ...setup, legs, markerTime: first.filledAt,
      trade: { ...setup.trade, entry: first.entry, takeProfit: first.takeProfit ?? setup.trade.takeProfit,
        filledAt: first.filledAt, riskPips: first.riskPips } }];
  });
}

export function chartSignalFromRecord(record: JournalTradeRecord): PullbackTableSignal | undefined {
  if (!(record.scalpEntry || record.intradayEntry) || record.signalAt === undefined) return;
  const seconds = entryTimeframeSeconds(record.signalTimeframe);
  const closed = record.result === 'tp' || record.result === 'sl' || record.result === 'closed';
  const simulated = !(record.mt5Managed || record.brokerTicket !== undefined);
  return { ...sanitizeTradeExitMetadata(record), id: record.id, setupId: record.setupId, symbol: record.symbol ?? 'XAUUSD',
    source: record.source, tradeStyle: record.tradeStyle, zoneName: record.zoneName, zoneId: record.zoneId, brokerTicket: record.brokerTicket,
    zoneTimeframe: record.zoneTimeframe, signalTimeframe: record.signalTimeframe,
    signalAt: record.signalAt, calculatedAt: record.signalAt + seconds,
    direction: record.direction === 'bullish' ? 'BUY' : 'SELL', orderType: 'LIMIT',
    engulfingType: record.engulfingType, entry: record.entry, stopLoss: record.stopLoss,
    takeProfit: record.takeProfit, riskFree: record.takeProfit, rewardRisk: record.rewardRisk,
    riskPips: record.riskPips, expiresAt: record.signalAt + seconds + pullbackExpirySeconds((record.scalpEntry ?? record.intradayEntry)!.version, seconds),
    scalpEntry: record.scalpEntry, intradayEntry: record.intradayEntry, pullbackFallback: record.pullbackFallback,
    intradaySetupRiskMultiplier: record.intradaySetupRiskMultiplier,
    intradayAfterScalpSignalId: record.intradayAfterScalpSignalId,
    status: closed ? record.result === 'closed' ? 'CLOSED' : record.result === 'tp' ? 'TP' : 'SL' : 'ACTIVE',
    openedAt: record.openedAt, closedAt: closed ? record.completedAt : undefined,
    createdAt: record.signalAt + seconds, updatedAt: record.completedAt,
    preview: simulated, simulatedFill: simulated && record.openedAt !== undefined,
    chartEvidence: simulated && record.openedAt !== undefined ? { observedAt: record.openedAt + seconds,
      outcome: closed ? record.result as 'tp' | 'sl' | 'closed' : 'active', resolvedAt: closed ? record.completedAt : undefined,
      outcomeObservedAt: closed ? record.completedAt + seconds : undefined, exit: sanitizeTradeExitMetadata(record) } : undefined };
}

/** Preserve history outcomes as chart evidence, never as broker executions. */
export function chartSignalFromHistoryFill(fill: ScalpOneToOneChartFill): PullbackTableSignal | undefined {
  if (!fill.signal || fill.trade.filledAt === undefined) return undefined;
  const seconds = entryTimeframeSeconds(fill.signal.signalTimeframe);
  const metadata = sanitizeTradeExitMetadata(fill.trade);
  return { ...fill.signal, ...metadata, preview: true, simulatedFill: true, status: fill.outcome === 'closed' ? 'CLOSED' : 'SIMULATED',
    closedAt: fill.outcome === 'closed' ? fill.trade.resolvedAt : undefined,
    openedAt: fill.trade.filledAt, createdAt: fill.signal.calculatedAt, updatedAt: fill.trade.filledAt,
    chartEvidence: { observedAt: fill.trade.filledAt + seconds, outcome: fill.outcome,
      resolvedAt: fill.trade.resolvedAt,
      outcomeObservedAt: fill.trade.resolvedAt === undefined ? undefined : fill.trade.resolvedAt + seconds, exit: metadata } };
}

/** Live rows retain chart fills after the entry preview expires, without claiming MT5 execution. */
export function buildLiveScalpTableSignals(options: {
  brokerSignals: readonly Mt5StoredSignal[];
  records: readonly JournalTradeRecord[];
  fills: readonly ScalpOneToOneChartFill[];
  previews: readonly Mt5SignalInput[];
  asOf: number;
}): PullbackTableSignal[] {
  const { asOf } = options;
  const key = (signal: PullbackTableSignal) => JSON.stringify([signal.symbol, signal.tradeStyle,
    signal.signalTimeframe, signal.signalAt, signal.direction, signal.scalpEntry?.leg ?? 0]);
  const eligible = (signal: PullbackTableSignal) => signal.tradeStyle === 'SCALP_1_1'
    && signal.calculatedAt <= asOf;
  const rows = new Map<string, PullbackTableSignal>();
  for (const record of options.records) {
    if (record.mt5Managed || record.brokerTicket !== undefined || record.mt5SignalId
      || record.id.startsWith('MT5:') || record.realizedProfit !== undefined) continue;
    const signal = chartSignalFromRecord(record);
    if (signal && eligible(signal) && signal.openedAt !== undefined
      && (signal.chartEvidence?.observedAt ?? Infinity) <= asOf)
      rows.set(key(signal), { ...signal, status: 'SIMULATED' });
  }
  for (const fill of options.fills) {
    const signal = chartSignalFromHistoryFill(fill);
    if (signal && eligible(signal) && (signal.chartEvidence?.observedAt ?? Infinity) <= asOf)
      rows.set(key(signal), signal);
  }
  // Broker facts own a matching event/leg even when the actual price differs.
  for (const signal of options.brokerSignals) if (eligible(signal)) {
    const chart = rows.get(key(signal));
    const compatible = chart && chart.entry === signal.entry && chart.stopLoss === signal.stopLoss
      && chart.takeProfit === signal.takeProfit && chart.expiresAt === signal.expiresAt;
    // Keep simulation evidence separate from the broker's execution lifecycle.
    rows.set(key(signal), compatible ? { ...signal, chartEvidence: chart.chartEvidence } : signal);
  }
  for (const preview of options.previews) {
    const signal: PullbackTableSignal = { ...preview, status: 'SIMULATED', preview: true,
      createdAt: preview.calculatedAt, updatedAt: preview.calculatedAt };
    if (eligible(signal) && signal.expiresAt > asOf && !rows.has(key(signal))) rows.set(key(signal), signal);
  }
  return [...rows.values()];
}

/** Presentation only: a single fixed-exit drawing and marker, with independent leg facts. */
export function buildPullbackChartSetups(options: {
  signals: readonly PullbackTableSignal[]; asOf: number;
  candles: Partial<Record<TradeTimeframe, readonly StructureCandle[]>>;
  positions?: Parameters<typeof confirmedPullbackFill>[2];
  context?: Pick<Mt5StoredSignal, 'account' | 'server' | 'brokerSymbol'>;
}): PullbackChartSetup[] {
  const { asOf, context = {}, positions = [] } = options;
  const signals = options.signals.filter(s => s.symbol === 'XAUUSD' && (s.scalpEntry || s.intradayEntry)
    && s.calculatedAt <= asOf && (!s.account || !context.account || s.account === context.account)
    && (!s.server || !context.server || s.server === context.server)
    && (!s.brokerSymbol || !context.brokerSymbol || s.brokerSymbol === context.brokerSymbol))
    .map(s => {
      const projected = currentPullbackDisplay(s, asOf, positions);
      return { ...projected, stopLoss: projected.initialStopLoss ?? projected.stopLoss };
    });
  return groupPullbackTableSignals(signals, context).map(({ key, entries }): PullbackChartSetup => {
    const base = entries[0], meta = (base.scalpEntry ?? base.intradayEntry)!;
    const secondOnly = entries.some(s => s.pullbackFallback === 'SECOND_ONLY');
    const abhi = base.scalpEntry?.version === 4;
    const buy = base.direction === 'BUY', sign = buy ? 1 : -1;
    const candles = options.candles[base.signalTimeframe] ?? [];
    const states = ([10, 25] as const).map(leg => {
      const saved = entries.find(s => (s.scalpEntry ?? s.intradayEntry)!.leg === leg);
      const raw = (abhi ? meta.confirmationClose! : meta.nextOpen) - sign * meta.confirmationBody * leg / 100;
      const entry = saved?.entry ?? (meta.version >= 2 ? raw : buy ? Math.min(raw, meta.referenceEntry) : Math.max(raw, meta.referenceEntry));
      const target = saved?.takeProfit ?? (abhi ? entry + sign * Math.abs(entry-base.stopLoss)*1.25 : base.takeProfit);
      const signal: Mt5SignalInput = saved ?? { ...base, entry, takeProfit: target, riskPips: Math.abs(entry - base.stopLoss) * 10,
        rewardRisk: Math.abs(target - entry) / Math.abs(entry - base.stopLoss),
        ...(base.scalpEntry ? { scalpEntry: { ...meta, leg, riskShare: scalpEntryRiskShare(meta.version, leg) } }
          : { intradayEntry: { ...base.intradayEntry!, leg, riskShare: leg === 10 ? .6 : .4 } }) };
      const chart = chartPullbackState(signal, candles, asOf);
      const evidence = saved?.chartEvidence;
      const visibleEvidence = evidence && evidence.observedAt <= asOf ? evidence : undefined;
      const historyOutcome = visibleEvidence && (visibleEvidence.outcome === 'tp' || visibleEvidence.outcome === 'sl' || visibleEvidence.outcome === 'closed')
        && visibleEvidence.outcomeObservedAt !== undefined && visibleEvidence.outcomeObservedAt <= asOf
        ? visibleEvidence.outcome : undefined;
      const known = saved?.openedAt !== undefined && saved.openedAt <= asOf
        && (visibleEvidence || !evidence && saved.simulatedFill || confirmedPullbackFill(saved, asOf, positions));
      const executed = !!saved && confirmedPullbackFill(saved, asOf, positions);
      const filled = !(secondOnly && leg === 10) && (chart.status === 'filled' || !!known);
      const brokerExit = !saved?.preview && saved?.closedAt !== undefined && saved.closedAt <= asOf
        && (saved.status === 'TP' || saved.status === 'SL') ? saved.status.toLowerCase() as 'tp' | 'sl' : undefined;
      const chartOutcome = historyOutcome ?? chart.outcome?.level;
      const exitMetadata = historyOutcome ? visibleEvidence?.exit : undefined;
      return { ...exitMetadata, chartFibPartial: visibleEvidence?.exit?.chartFibPartial
        && visibleEvidence.exit.chartFibPartial.observedAt <= asOf ? visibleEvidence.exit.chartFibPartial : undefined,
        leg, entry, takeProfit: target, riskShare: scalpEntryRiskShare(meta.version, leg), riskPips: Math.abs(entry - base.stopLoss) * 10, filled,
        chartConfirmed: !(secondOnly && leg === 10) && (chart.status === 'filled' || !!visibleEvidence),
        chartOutcome, chartResolvedAt: historyOutcome ? visibleEvidence?.resolvedAt : chart.outcome?.at,
        filledAt: filled ? chart.filledAt ?? saved?.openedAt : undefined,
        uncertain: chart.status === 'ambiguous' || chart.status === 'unavailable' || chart.continuityLost === true, executed,
        outcome: chartOutcome ?? brokerExit,
        resolvedAt: historyOutcome ? visibleEvidence?.resolvedAt : chart.outcome?.at ?? (brokerExit ? saved?.closedAt : undefined),
        chartRunning: !historyOutcome && chart.status === 'filled' && !chart.outcome && !chart.continuityLost && (chart.observedThrough ?? 0) >= asOf,
        observedThrough: chart.observedThrough,
        historyUncertain: visibleEvidence?.outcome === 'uncertain'
          && (visibleEvidence.outcomeObservedAt === undefined || visibleEvidence.outcomeObservedAt <= asOf),
        brokerRunning: !!saved && positions.some(p => p.openedAt <= asOf && p.volume > 0
          && p.symbol === (saved.brokerSymbol ?? context.brokerSymbol)
          && (p.ticket === saved.brokerTicket || p.ticket === saved.brokerPosition || p.identifier !== undefined && p.identifier === saved.brokerPosition
            || p.setupId !== undefined && p.setupId === saved.setupId)),
        expired: chart.status === 'expired' };
    });
    const filled = states.filter(s => s.filled);
    const exits = filled.filter(s => s.outcome);
    const running = filled.some(s => s.brokerRunning || s.chartRunning && !s.historyUncertain);
    const brokerRunning = filled.some(s => s.brokerRunning);
    // Keep Abhi's known levels inspectable when history cannot prove an exit.
    // A bounded reference must not look like a currently running broker trade.
    const historical = abhi && !running && !brokerRunning && filled.some(s => !s.outcome);
    const drawingEndAt = historical ? Math.max(...filled.filter(s => !s.outcome).map(s =>
      Math.max(s.filledAt ?? base.calculatedAt,
        (s.observedThrough ?? s.filledAt ?? base.calculatedAt) - entryTimeframeSeconds(base.signalTimeframe)))) : undefined;
    const netReturnR = abhi && filled.length && exits.length === filled.length && exits.every(s => s.outcome === 'tp' || s.outcome === 'sl' || s.outcome === 'closed')
      ? exits.reduce((sum,s)=>sum+(secondOnly ? 1 : s.riskShare)*(s.realizedReturnR ?? (s.outcome==='tp'?1.25:-1)),0) : undefined;
    const fibClosed = exits.some(s => s.outcome === 'closed');
    const result = netReturnR !== undefined ? fibClosed ? 'closed' : netReturnR >= 0 ? 'tp' : 'sl' : filled.length && exits.length === filled.length && exits.every(s => s.outcome === exits[0].outcome)
      && (exits[0].outcome === 'tp' || exits[0].outcome === 'sl') ? exits[0].outcome : undefined;
    const markerTime = filled.length ? states[0].filledAt ?? Math.min(...filled.map(s => s.filledAt!)) : undefined;
    const entry = states[secondOnly ? 1 : 0].entry, risk = Math.abs(entry - base.stopLoss);
    const resolvedAt = exits.length ? Math.max(...exits.map(s => s.resolvedAt ?? 0)) : undefined;
    const parent = (base.intradayEntry?.setupKey ?? base.setupId ?? '').replace(/:secondary$/, '').replace(/:P(?:10|25)$/, '');
    const identity = [base.tradeStyle, base.symbol, base.source, base.zoneTimeframe, base.signalTimeframe,
      base.signalAt, base.direction, parent, meta.referenceEntry, base.stopLoss, abhi ? meta.setupKey : base.takeProfit].join(':');
    let hash = 14695981039346656037n;
    for (const ch of identity) hash = BigInt.asUintN(64, (hash ^ BigInt(ch.charCodeAt(0))) * 1099511628211n);
    return { id: `PULLBACK_SETUP:${key}`, telegramKey: `CHART_SETUP:${base.tradeStyle}:${base.signalAt}:${hash.toString(16)}`,
      secondOnly, abhi, netReturnR, symbol: 'XAUUSD', source: base.source === 'MTF' ? 'MTF' : 'ENGULFING', style: base.scalpEntry ? 'SCALP_1_1' : 'INTRADAY',
      intradaySetupRiskMultiplier: entries.some(entry => entry.intradaySetupRiskMultiplier === .5) ? .5 : undefined,
      memberIds: entries.flatMap(s => [s.id, s.setupId,
        s.brokerTicket === undefined ? undefined : `MT5:${s.brokerTicket}`,
        s.brokerPosition === undefined ? undefined : `MT5:${s.brokerPosition}`].filter((id): id is string => !!id)),
      setupId: base.setupId, zoneId: base.zoneId, legs: states, chartTimeframe: base.signalTimeframe, zoneTimeframe: base.zoneTimeframe,
      referenceOnly: historical || !filled.length, chartFilled: !!filled.length, alwaysVisible: running && (abhi || !exits.length),
      drawingEndAt,
      drawing: historical || (abhi ? exits.length < filled.length || !filled.length || states.some(s=>!s.filled&&!s.expired&&asOf<base.expiresAt) : !exits.length) && (brokerRunning || !states.some(s => s.historyUncertain)
        && (running || !filled.length && asOf < base.expiresAt && states.some(s => !s.expired))),
      markerTime, markerText: result === 'closed' ? 'FIB EXIT' : result?.toUpperCase() ?? '', label: abhi ? historical ? 'ABHI SCALP LOGIC · OUTCOME UNCONFIRMED' : 'ABHI SCALP LOGIC'
        : controlledTradeStyle(base) === 'SCALPING' ? 'SCALPING · MTF' : '',
      trade: { ...(result === 'closed' ? { exitReason: 'FIB_ENGULFING' as const, realizedReturnR: netReturnR,
        exitZone: exits.find(s => s.outcome === 'closed')?.exitZone } : {}),
        entry, stopLoss: base.stopLoss, takeProfit: states[secondOnly ? 1 : 0].takeProfit,
        riskFree: states[secondOnly ? 1 : 0].takeProfit, riskFreeEnabled: false, riskPips: risk * 10,
        rewardRisk: Math.abs(states[secondOnly ? 1 : 0].takeProfit - entry) / risk,
        calculatedAt: markerTime ?? base.calculatedAt, filledAt: markerTime,
        status: result === 'tp' ? 'tp-hit' : result === 'sl' ? 'sl-hit' : result === 'closed' ? 'closed' : filled.length ? 'active' : 'pending',
        pendingAtCreation: true, result, resolvedAt,
        signal: { direction: buy ? 'bullish' : 'bearish', time: base.signalAt, timeframe: base.signalTimeframe,
          type: base.engulfingType as TradeLevels['signal']['type'], candleCount: base.engulfingType === 'T1' ? 2 : 3 } } };
  });
}

export function belongsToPullbackSetup(setup: PullbackChartSetup, trade: TradeLevels, style?: string,
  identity?: { id?: string; setupId?: string }): boolean {
  if (style && style !== setup.style) return false;
  if (identity && [identity.id, identity.setupId].some(id => id && setup.memberIds.includes(id))) return true;
  return (!style || style === setup.style) && trade.signal.time === setup.trade.signal.time
    && trade.signal.timeframe === setup.trade.signal.timeframe && trade.signal.direction === setup.trade.signal.direction
    && Math.abs(trade.stopLoss - setup.trade.stopLoss) < 1e-6
    && (setup.abhi ? setup.legs.some(l=>Math.abs((l.takeProfit??NaN)-trade.takeProfit)<1e-6) : Math.abs(trade.takeProfit - setup.trade.takeProfit) < 1e-6);
}
