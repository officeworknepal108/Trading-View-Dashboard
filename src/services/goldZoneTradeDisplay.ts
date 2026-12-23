import type { StructureZone } from './marketStructure';
import type { TradeLevels, TradeTimeframe } from './tradeLevels';
import { goldZoneBacktestRows } from '../studyAssets/goldZoneBacktest20261223';

export interface GoldZoneDisplayInput {
  id: string;
  trade: TradeLevels;
  zoneTimeframe: TradeTimeframe;
  zoneName: string;
  zone?: StructureZone;
  origin: 'BACKTEST' | 'CHART' | 'MT5';
  resultKnownAt?: number;
  gapExposed?: boolean;
}

export interface GoldZoneTradeDisplay extends GoldZoneDisplayInput {
  markerTime?: number;
  zoneBounds?: NonNullable<TradeLevels['zoneEntry']>;
  statusLabel: string;
}

export const GOLD_ZONE_ARROW = { fill: '#16a34a', border: '#facc15', strokeWidth: 2 } as const;

/** Frozen research fills are explicitly labelled as simulations, never broker executions. */
export function goldZoneBacktestInputs(): GoldZoneDisplayInput[] {
  return goldZoneBacktestRows.map(r => {
    const direction = r.direction === 'BUY' ? 'bullish' as const : 'bearish' as const;
    const result = r.status === 'TP2' ? 'tp' as const : ['SL', 'TP1_THEN_SL'].includes(r.status) ? 'sl' as const : undefined;
    return { id: `BACKTEST:${r.id}`, zoneTimeframe: r.zoneTimeframe, zoneName: r.zoneName,
      origin: 'BACKTEST', resultKnownAt: r.endTime, gapExposed: r.gapCrossings > 0,
      trade: { entry: r.entry, stopLoss: r.stop, takeProfit: r.target, riskFree: r.tp1,
        riskPips: r.riskPips, rewardRisk: r.targetR, zoneRiskMultiplier: r.multiplier,
        zoneExitMode: 'HALF_3R_ZONE', riskFreeEnabled: false, zoneTarget: r.zoneTarget,
        zoneEntry: { id: r.id, name: r.zoneName, timeframe: r.zoneTimeframe,
          bottom: r.zoneBottom, top: r.zoneTop, startTime: r.zoneStart, knownAt: r.plannedAt },
        signal: { time: r.signalAt, type: r.engulfingType, direction,
          timeframe: r.confirmationTimeframe, candleCount: r.engulfingType === 'T1' ? 2 : 3 },
        calculatedAt: r.plannedAt, filledAt: r.filledAt ?? undefined, resolvedAt: r.endTime,
        pendingAtCreation: r.orderType === 'LIMIT', status: result === 'tp' ? 'tp-hit'
          : result === 'sl' ? 'sl-hit' : 'closed', result, realizedReturnR: result ? r.netR : undefined } };
  });
}

/** Both chart timeframes share frozen prices. Replay masks future fills and outcomes. */
export function buildGoldZoneTradeDisplays(inputs: readonly GoldZoneDisplayInput[],
  timeframe: TradeTimeframe, candles: readonly { time: number }[], asOf: number): GoldZoneTradeDisplay[] {
  const step: Record<TradeTimeframe, number> = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D: 86400 };
  const rank = { BACKTEST: 0, CHART: 1, MT5: 2 };
  const byTrade = new Map<string, GoldZoneTradeDisplay>();
  for (const input of [...inputs].sort((a, b) => rank[a.origin] - rank[b.origin])) {
    const original = input.trade;
    if (original.zoneExitMode !== 'HALF_3R_ZONE' || original.calculatedAt > asOf) continue;
    if (!((input.zoneTimeframe === 'M15' && original.signal.timeframe === 'M1')
      || (input.zoneTimeframe === 'H1' && original.signal.timeframe === 'M5'))) continue;
    if (timeframe !== input.zoneTimeframe && timeframe !== original.signal.timeframe) continue;
    const filled = original.filledAt !== undefined && original.filledAt <= asOf;
    const knownAt = input.resultKnownAt ?? (original.resolvedAt === undefined ? undefined : original.resolvedAt + step[original.signal.timeframe]);
    const finished = knownAt !== undefined && knownAt <= asOf;
    const key = `${input.zoneTimeframe}:${original.signal.time}:${original.signal.direction}`;
    if (finished && !original.result && original.status === 'closed' && !filled) { byTrade.delete(key); continue; }
    const anchor = filled ? original.filledAt! : original.calculatedAt;
    const candle = candles.find(b => b.time <= anchor && anchor < b.time + step[timeframe]);
    if (!candle) continue;
    const trade: TradeLevels = { ...original, result: finished ? original.result : undefined,
      realizedReturnR: finished ? original.realizedReturnR : undefined,
      resolvedAt: finished ? original.resolvedAt : undefined, filledAt: filled ? original.filledAt : undefined,
      status: finished && original.result ? original.status : filled ? 'active' : 'pending',
      riskFreeEnabled: false };
    const zoneBounds = original.zoneEntry ?? (input.zone ? { id: input.zone.id, name: input.zone.name,
      timeframe: input.zoneTimeframe, bottom: input.zone.bottom, top: input.zone.top,
      startTime: input.zone.startTime, knownAt: original.calculatedAt } : undefined);
    byTrade.set(key, { ...input, trade, zoneBounds: zoneBounds && zoneBounds.knownAt <= asOf ? zoneBounds : undefined,
      gapExposed: finished && input.gapExposed,
      markerTime: filled ? candle.time : undefined,
      statusLabel: trade.result === 'tp' ? 'TP2 HIT' : trade.result === 'sl' ? 'SL HIT'
        : filled ? 'ACTIVE' : original.pendingAtCreation ? 'PENDING LIMIT' : 'AWAITING ENTRY' });
  }
  return [...byTrade.values()].sort((a, b) => b.trade.calculatedAt - a.trade.calculatedAt);
}
