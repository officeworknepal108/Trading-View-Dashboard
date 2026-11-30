import type { Mt5AutomationStatus, Mt5SignalInput, Mt5StoredSignal } from './mt5Automation';
import type { TradeLevels, TradeTimeframe } from './tradeLevels';
import { tradeExitLabel } from './tradeLevels';
import type { StructureCandle } from './marketStructure';
import type { ScalpOneToOneChartFill } from './scalpOneToOne';
import { chartExecutionStatus, chartPullbackState, currentPullbackDisplay, type PullbackTableSignal } from './pullbackEntryDisplay';

export interface ScalpDisplayOutcome {
  level: 'tp' | 'sl' | 'both' | 'closed';
  at: number;
  label: string;
  noFill: boolean;
}

/** Count completed entry-timeframe candles after the exit, excluding its own candle. */
export function closedTradeTableExpired(hitAt: number | undefined, candles: readonly StructureCandle[],
  timeframe: TradeTimeframe, asOf: number, retentionBars = 2): boolean {
  if (hitAt === undefined || hitAt > asOf) return false;
  const seconds = timeframe === 'D' ? 86400 : Number(timeframe.slice(1)) * (timeframe.startsWith('H') ? 3600 : 60);
  return new Set(candles.filter(candle => candle.time > hitAt && candle.complete !== false
    && candle.time + seconds <= asOf).map(candle => candle.time)).size >= retentionBars;
}

export function scalpOutcomeExpired(outcome: ScalpDisplayOutcome, candles: readonly StructureCandle[],
  timeframe: TradeTimeframe, asOf: number): boolean {
  return closedTradeTableExpired(outcome.at, candles, timeframe, asOf, outcome.noFill ? 5 : 2);
}

/** Chart touches retire unfilled references; only the broker proves a position closed. */
export function scalpDisplayOutcome(signal: Mt5StoredSignal, candles: readonly StructureCandle[],
  asOf: number, hasOpenPosition = false): ScalpDisplayOutcome | undefined {
  if (hasOpenPosition || signal.calculatedAt > asOf) return undefined;
  if (signal.status === 'CLOSED') {
    const at = signal.closedAt ?? signal.updatedAt;
    return at > asOf ? undefined : { level: 'closed', at, label: tradeExitLabel(signal) ?? 'CLOSED', noFill: false };
  }
  if (signal.status === 'TP' || signal.status === 'SL') {
    const at = signal.closedAt ?? signal.updatedAt;
    if (at > asOf) return undefined;
    return { level: signal.status === 'TP' ? 'tp' : 'sl', at, label: `${signal.status} HIT`, noFill: false };
  }
  if (['ACTIVE', 'RISK_FREE', 'RF'].includes(signal.status) || signal.openedAt !== undefined) return undefined;
  if (![signal.stopLoss, signal.takeProfit].every(value => Number.isFinite(value) && value > 0)) return undefined;
  const seconds = signal.signalTimeframe === 'D' ? 86400
    : Number(signal.signalTimeframe.slice(1)) * (signal.signalTimeframe.startsWith('H') ? 3600 : 60);
  for (const candle of [...candles].sort((a, b) => a.time - b.time)) {
    if (candle.time < signal.calculatedAt || candle.time > asOf
      || candle.complete !== false && candle.time + seconds > asOf) continue;
    const buy = signal.direction === 'BUY';
    const tp = buy ? candle.high >= signal.takeProfit : candle.low <= signal.takeProfit;
    const sl = buy ? candle.low <= signal.stopLoss : candle.high >= signal.stopLoss;
    if (tp || sl) return { level: tp && sl ? 'both' : tp ? 'tp' : 'sl', at: candle.time,
      label: `${tp && sl ? 'SL / TP' : tp ? 'TP' : 'SL'} REACHED · NO FILL`, noFill: true };
  }
  return undefined;
}

export interface ScalpChartDisplay {
  markerOnly?: boolean;
  entryLeg?: 10 | 25;
  chartFilled?: boolean;
  id: string;
  symbol: 'XAUUSD';
  setupId?: string;
  trade: TradeLevels;
  chartTimeframe: TradeTimeframe;
  zoneTimeframe?: TradeTimeframe;
  referenceOnly: boolean;
  kind: 'live' | 'pending' | 'rejected' | 'preview';
  style: 'SCALPING' | 'SCALP_1_1';
  label: string;
  markerTime: number;
  markerText: string;
  statusText: string;
  brokerTicket?: number;
  alwaysVisible: boolean;
  displayOffset: number;
}

/** Entry-marker facts never become result/journal records or trade-level drawings. */
export function scalpHistoryFillDisplays(fills: readonly ScalpOneToOneChartFill[], asOf: number): ScalpChartDisplay[] {
  // These facts come from completed M15 OHLC, so intrabar replay must wait
  // until that candle closes. Live observed fills use the separate live path.
  return fills.filter(fill => fill.trade.filledAt !== undefined && fill.trade.filledAt + 900 <= asOf).map(fill => {
    const futureExit = fill.trade.resolvedAt !== undefined && fill.trade.resolvedAt + 900 > asOf;
    const outcome = futureExit ? 'active' : fill.outcome;
    const trade = futureExit ? { ...fill.trade, result: undefined, resolvedAt: undefined, status: 'active' as const } : fill.trade;
    const result = outcome === 'uncertain' ? 'Outcome uncertain' : outcome === 'active' ? 'Open' : outcome.toUpperCase();
    return { id: fill.id, setupId: fill.setupId, symbol: 'XAUUSD' as const, trade,
      style: 'SCALP_1_1' as const, kind: 'preview' as const, chartTimeframe: 'M15' as const,
      zoneTimeframe: 'M15' as const, entryLeg: fill.leg, markerOnly: true, chartFilled: true,
      referenceOnly: true, alwaysVisible: false, displayOffset: 0,
      markerTime: trade.filledAt!, markerText: `SCALP ${trade.signal.direction === 'bullish' ? 'BUY' : 'SELL'} ${fill.leg === 10 ? '1st' : '2nd'} ENTRY · ${result}`,
      statusText: `CHART: Filled · ${result} · MT5: Not linked`, label: `${fill.signal?.scalpEntry?.version === 4 ? 'ABHI SCALP LOGIC' : 'SCALP 1:1'} · CHART FILL HISTORY` };
  });
}

type Position = Mt5AutomationStatus['positions'][number];
type Connection = { account?: string; server?: string; brokerSymbol?: string; connected?: boolean };
const scalpStyle = (signal: { tradeStyle?: string; setupId?: string }) => signal.tradeStyle === 'SCALP_1_1'
  ? 'SCALP_1_1' as const : signal.tradeStyle === 'SCALPING' ? 'SCALPING' as const
  : signal.tradeStyle ? undefined : signal.setupId?.startsWith('SCALP_1_1:') ? 'SCALP_1_1' as const
  : signal.setupId?.startsWith('GOLD_SCALP:') ? 'SCALPING' as const : undefined;

function matchesAccount(signal: Mt5StoredSignal, connection: Connection) {
  return !!connection.account && !!connection.server && !!connection.brokerSymbol
    && signal.account === connection.account && signal.server === connection.server
    && signal.brokerSymbol === connection.brokerSymbol;
}

export function scalpPositionSignal(position: Position, signals: readonly Mt5StoredSignal[], connection: Connection): Mt5StoredSignal | undefined {
  return signals.find(signal => matchesAccount(signal, connection)
    && (signal.brokerPosition === position.ticket || signal.brokerTicket === position.ticket
      || position.identifier !== undefined && (signal.brokerPosition === position.identifier || signal.brokerTicket === position.identifier)
      || position.setupId !== undefined && signal.setupId === position.setupId
        && ['ACTIVE', 'RISK_FREE', 'PLACED'].includes(signal.status)));
}

/** Display only: broker positions prove fills; pending/rejected signals never do. */
export function buildScalpChartDisplays(options: {
  marketSymbol: string;
  timeframe: TradeTimeframe;
  asOf: number;
  replay?: boolean;
  connection: Connection;
  positions: readonly Position[];
  signals: readonly Mt5StoredSignal[];
  previews?: readonly Mt5SignalInput[];
  candles?: readonly StructureCandle[];
}): ScalpChartDisplay[] {
  const { marketSymbol, timeframe, asOf, connection, positions } = options;
  const signals = options.signals.map(signal => currentPullbackDisplay(signal, asOf, positions));
  if (marketSymbol !== 'XAUUSD' || options.replay || !connection.account || !connection.server || !connection.brokerSymbol) return [];
  const result: ScalpChartDisplay[] = [];
  const representedIds = new Set<string>(), representedSetups = new Set<string>();
  for (const position of positions) {
    if (position.symbol !== connection.brokerSymbol) continue;
    const signal = scalpPositionSignal(position, signals, connection);
    const style = scalpStyle(signal ?? position);
    if (!style) continue;
    if (signal) representedIds.add(signal.id);
    if (position.setupId ?? signal?.setupId) representedSetups.add((position.setupId ?? signal?.setupId)!);
    const entryTimeframe = position.signalTimeframe ?? signal?.signalTimeframe ?? (style === 'SCALP_1_1' ? 'M15' : undefined);
    const zoneTimeframe = position.zoneTimeframe ?? signal?.zoneTimeframe;
    if (!entryTimeframe || !(timeframe === entryTimeframe || style === 'SCALPING' && timeframe === zoneTimeframe)) continue;
    const openedAt = position.openedAt;
    if (![position.priceOpen, position.stopLoss, position.takeProfit, openedAt].every(v => Number.isFinite(v) && v > 0) || openedAt > asOf) continue;
    const buy = position.direction === 'BUY';
    const signalAt = position.signalAt ?? signal?.signalAt ?? openedAt;
    const referenceRisk = Math.abs(position.priceOpen - (signal?.initialStopLoss ?? signal?.stopLoss ?? position.stopLoss));
    const rr = referenceRisk > 0 ? Math.abs(position.takeProfit - position.priceOpen) / referenceRisk : 0;
    const leg = signal?.scalpEntry?.leg;
    const name = style === 'SCALP_1_1' ? signal?.scalpEntry?.version === 4 ? 'ABHI SCALP LOGIC' : 'SCALP 1:1' : 'SCALP';
    const statusText = connection.connected === false ? 'MT5 LAST KNOWN OPEN POSITION' : 'MT5 LIVE OPEN POSITION';
    result.push({ id: `MT5:${position.ticket}`, symbol: 'XAUUSD', setupId: position.setupId ?? signal?.setupId,
      chartTimeframe: timeframe, zoneTimeframe, referenceOnly: false, kind: 'live', style,
      alwaysVisible: true, displayOffset: 0, brokerTicket: position.ticket,
      entryLeg: leg,
      label: `${name} · ${statusText} · #${position.ticket}${leg ? ` · ${leg}% PULLBACK` : ''}`,
      markerTime: openedAt, markerText: `${name} ${position.direction} #${position.ticket}${leg ? ` P${leg}` : ''}`,
      statusText,
      trade: { entry: position.priceOpen, stopLoss: position.stopLoss, takeProfit: position.takeProfit,
        riskFree: position.riskFree ?? signal?.riskFree ?? position.priceOpen + (buy ? 1 : -1) * referenceRisk,
        riskFreeEnabled: style === 'SCALPING', rewardRisk: rr, riskPips: referenceRisk * 10,
        status: position.signalStatus === 'RISK_FREE' || signal?.status === 'RISK_FREE' ? 'risk-free' : 'active',
        pendingAtCreation: false, calculatedAt: openedAt, filledAt: openedAt,
        signal: { type: (signal?.engulfingType ?? position.engulfingType ?? 'T1') as TradeLevels['signal']['type'],
          direction: buy ? 'bullish' : 'bearish', timeframe: entryTimeframe, time: signalAt,
          candleCount: signal?.engulfingType === 'T1' || position.engulfingType === 'T1' ? 2 : 3 } },
    });
  }
  const current = signals.filter(s => matchesAccount(s, connection) && s.tradeStyle === 'SCALP_1_1'
    && s.signalTimeframe === timeframe && s.calculatedAt <= asOf
    && (['QUEUED', 'CLAIMED', 'PLACED'].includes(s.status)
      && (s.expiresAt > asOf || chartPullbackState(s, options.candles ?? [], asOf).status === 'filled')
      || ['EXPIRED', 'CANCELLED'].includes(s.status) && chartPullbackState(s, options.candles ?? [], asOf).status === 'filled'
      || ['REJECTED', 'SIMULATED'].includes(s.status) && (asOf - s.calculatedAt <= 86400
        || chartPullbackState(s, options.candles ?? [], asOf).status === 'filled')));
  const newest = Math.max(-Infinity, ...current.map(s => s.signalAt),
    ...(options.previews ?? []).filter(s => s.tradeStyle === 'SCALP_1_1'
      && s.signalTimeframe === timeframe && s.expiresAt > asOf && s.calculatedAt <= asOf).map(s => s.signalAt));
  const pending = current.filter(s => s.signalAt === newest || chartPullbackState(s, options.candles ?? [], asOf).status === 'filled');
  const candidates: Array<Mt5SignalInput & { displayState: string; displayPlan?: PullbackTableSignal['displayPlan'] }> = [
    ...pending.map(s => ({ ...s, displayState: s.status })),
    ...(options.previews ?? []).filter(s => s.tradeStyle === 'SCALP_1_1' && s.signalAt === newest
      && s.signalTimeframe === timeframe && s.calculatedAt <= asOf && s.expiresAt > asOf
      && !signals.some(stored => matchesAccount(stored, connection) && stored.signalAt === s.signalAt
        && stored.tradeStyle === 'SCALP_1_1' && (stored.scalpEntry?.leg === s.scalpEntry?.leg || !stored.scalpEntry)))
      .map(s => ({ ...s, displayState: 'PREVIEW' })),
  ];
  const seen = new Set<string>();
  for (const signal of candidates) {
    if (signal.displayPlan?.error) continue;
    if (representedIds.has(signal.id) || signal.setupId && representedSetups.has(signal.setupId) || seen.has(signal.id)) continue;
    const chart = chartPullbackState(signal, options.candles ?? [], asOf);
    const chartFilled = chart.status === 'filled';
    const markerOnly = chartFilled && chart.outcome !== undefined;
    if (chart.beforeEntryExit || chart.outcome && !chartFilled) continue;
    if (!chartFilled && !signal.scalpEntry && scalpDisplayOutcome({ ...signal, status: signal.displayState === 'PREVIEW' ? 'SIMULATED'
      : signal.displayState as Mt5StoredSignal['status'], createdAt: signal.calculatedAt,
      updatedAt: signal.calculatedAt }, options.candles ?? [], asOf)) continue;
    if (![signal.entry, signal.stopLoss, signal.takeProfit].every(v => Number.isFinite(v) && v > 0)) continue;
    seen.add(signal.id);
    const rejected = signal.displayState === 'REJECTED';
    const preview = signal.displayState === 'PREVIEW' || signal.displayState === 'SIMULATED';
    const statusText = signal.scalpEntry || chart.status !== 'unavailable' ? chartExecutionStatus(chart, false)
      : rejected ? 'ORDER REJECTED · NO FILL' : preview ? 'CHART SETUP ONLY · NO BROKER FILL' : 'MT5 PENDING LIMIT · NOT FILLED';
    const leg = signal.scalpEntry?.leg;
    result.push({ id: `SCALP_SETUP:${signal.id}`, symbol: 'XAUUSD', setupId: signal.setupId,
      chartTimeframe: timeframe, zoneTimeframe: signal.zoneTimeframe, referenceOnly: true, chartFilled, markerOnly, entryLeg: leg,
      kind: rejected ? 'rejected' : preview ? 'preview' : 'pending', style: 'SCALP_1_1',
      alwaysVisible: !markerOnly, displayOffset: 0, statusText,
      label: `SCALP 1:1 · ${statusText}${leg ? ` · ${leg}% PULLBACK` : ''}`,
      markerTime: chartFilled ? chart.filledAt! : signal.signalAt,
      markerText: chartFilled ? `SCALP ${signal.direction} ${leg === 25 ? '2nd' : leg === 10 ? '1st' : ''} ENTRY · ${chart.outcome ? chart.outcome.level.toUpperCase() : 'CHART FILLED'} · MT5: Not executed`
        : `SCALP ${signal.direction} ${signal.displayPlan ? 'PLAN' : 'SETUP'}${leg ? ` P${leg}` : ''}${rejected && !signal.displayPlan ? ' · REJECTED' : ''}`,
      trade: { entry: signal.entry, stopLoss: signal.stopLoss, takeProfit: signal.takeProfit,
        riskFree: signal.takeProfit, riskFreeEnabled: false, rewardRisk: signal.rewardRisk,
        riskPips: signal.riskPips, status: chart.outcome?.level === 'tp' ? 'tp-hit' : chart.outcome?.level === 'sl' ? 'sl-hit' : chartFilled ? 'active' : 'pending',
        result: chart.outcome?.level === 'tp' || chart.outcome?.level === 'sl' ? chart.outcome.level : undefined,
        resolvedAt: chart.outcome?.at, pendingAtCreation: true,
        calculatedAt: chart.filledAt ?? signal.calculatedAt, filledAt: chart.filledAt,
        signal: { type: signal.engulfingType as TradeLevels['signal']['type'], time: signal.signalAt,
          timeframe: signal.signalTimeframe, direction: signal.direction === 'BUY' ? 'bullish' : 'bearish',
          candleCount: signal.engulfingType === 'T1' ? 2 : 3 } },
    });
  }
  const offsets = new Map<string, number>();
  for (const item of result) {
    const key = `${item.trade.entry}:${item.trade.stopLoss}:${item.trade.takeProfit}`;
    item.displayOffset = offsets.get(key) ?? 0;
    offsets.set(key, item.displayOffset + 1);
  }
  return result;
}
