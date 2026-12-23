import { isGoldZoneTargetExitMode } from './tradeLevels';
import type { StructureZone } from './marketStructure';
import type { TradeLevels, TradeTimeframe } from './tradeLevels';
import { goldZoneAuditedBacktestRows as goldZoneBacktestRows } from '../studyAssets/goldZoneAuditedBacktest20261223';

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

/** Use replay-filtered execution evidence, never the current quote or return. */
export function goldZoneCompletedLevels(trade: TradeLevels) {
  const filled = trade.filledAt !== undefined;
  const tp2 = filled && trade.result === 'tp';
  const tp1 = filled && (trade.zoneExitStage === 'TP1' || tp2);
  const rf = filled && trade.zoneExitMode === 'STAGED_1R_3R_ZONE'
    && (trade.zoneExitStage === 'RF' || tp1);
  return { rf, tp1, tp2 };
}

/** Broker checkpoints come from confirmed cumulative volume, never inferred P/L. */
export function goldZoneStageFromVolumes(record: { initialVolume?: number; volume?: number; partialClosedVolume?: number }): TradeLevels['zoneExitStage'] {
  const initial = record.initialVolume ?? record.volume, closed = record.partialClosedVolume;
  if (!(initial! > 0) || !Number.isFinite(initial) || !Number.isFinite(closed) || closed! > initial! + 1e-8) return;
  if (closed! / initial! >= .8 - 1e-6) return 'TP1';
  if (closed! / initial! >= .5 - 1e-6) return 'RF';
}

export function goldZoneTradeStatus(trade: TradeLevels): string {
  if (trade.result === 'tp') return 'TP2';
  if (trade.result === 'rf') return trade.zoneExitStage === 'TP1' ? 'TP1 → BE' : trade.zoneExitStage === 'RF' ? '1R → BE' : 'BE';
  if (trade.result === 'sl') return 'SL';
  if (trade.result === 'closed' || trade.status === 'closed') return 'CLOSED';
  if (trade.zoneOutcomeUncertain) return 'UNCONFIRMED';
  if (trade.filledAt === undefined) return trade.pendingAtCreation ? 'PENDING LIMIT' : 'AWAITING ENTRY';
  return trade.zoneExitStage === 'TP1' ? 'TP1 ACTIVE' : trade.zoneExitStage === 'RF' ? 'RF ACTIVE' : 'ACTIVE';
}

/** Frozen research fills are explicitly labelled as simulations, never broker executions. */
export function goldZoneBacktestInputs(): GoldZoneDisplayInput[] {
  return goldZoneBacktestRows.map(r => {
    const direction = r.direction === 'BUY' ? 'bullish' as const : 'bearish' as const;
    const result = r.status === 'TP2' ? 'tp' as const : ['SL', 'TP1_THEN_SL'].includes(r.status) ? 'sl' as const
      : ['ONE_R_THEN_BE', 'THREE_R_THEN_BE'].includes(r.status) ? 'rf' as const : undefined;
    return { id: `BACKTEST:${r.id}`, zoneTimeframe: r.zoneTimeframe, zoneName: r.zoneName,
      origin: 'BACKTEST', resultKnownAt: r.endTime, gapExposed: r.gapCrossings > 0,
      trade: { entry: r.entry, stopLoss: r.stop, takeProfit: r.target, riskFree: r.tp1,
        riskPips: r.riskPips, rewardRisk: r.targetR, zoneRiskMultiplier: r.multiplier,
        zoneExitMode: r.exitMode, riskFreeEnabled: true, zoneTarget: r.zoneTarget,
        zoneExitStage: r.status === 'THREE_R_THEN_BE' || r.status === 'TP2' ? 'TP1' : r.status === 'ONE_R_THEN_BE' ? 'RF' : undefined,
        zoneExitStageAt: r.endTime,
        zoneEntry: { id: r.id, name: r.zoneName, timeframe: r.zoneTimeframe,
          bottom: r.zoneBottom, top: r.zoneTop, startTime: r.zoneStart, knownAt: r.plannedAt, choch: r.choch ?? undefined },
        signal: { time: r.signalAt, type: r.engulfingType, direction,
          timeframe: r.confirmationTimeframe, candleCount: r.engulfingType === 'T1' ? 2 : 3 },
        calculatedAt: r.plannedAt, filledAt: r.filledAt ?? undefined, resolvedAt: r.endTime,
        pendingAtCreation: r.orderType === 'LIMIT', status: result === 'tp' ? 'tp-hit'
          : result === 'sl' ? 'sl-hit' : result === 'rf' ? 'risk-free' : 'closed', result, realizedReturnR: result ? r.netR : undefined } };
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
    if (!isGoldZoneTargetExitMode(original.zoneExitMode) || original.calculatedAt > asOf) continue;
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
      zoneExitStage: finished || original.zoneExitStageAt !== undefined && original.zoneExitStageAt <= asOf ? original.zoneExitStage : undefined,
      zoneExitStageAt: original.zoneExitStageAt !== undefined && original.zoneExitStageAt <= asOf ? original.zoneExitStageAt : undefined,
      status: finished && original.result ? original.status : filled ? 'active' : 'pending',
      riskFreeEnabled: original.zoneExitMode === 'STAGED_1R_3R_ZONE' };
    const zoneBounds = original.zoneEntry ?? (input.zone ? { id: input.zone.id, name: input.zone.name,
      timeframe: input.zoneTimeframe, bottom: input.zone.bottom, top: input.zone.top,
      startTime: input.zone.startTime, knownAt: original.calculatedAt } : undefined);
    byTrade.set(key, { ...input, trade, zoneBounds: zoneBounds && zoneBounds.knownAt <= asOf ? zoneBounds : undefined,
      gapExposed: finished && input.gapExposed,
      markerTime: filled ? candle.time : undefined,
      statusLabel: goldZoneTradeStatus(trade) });
  }
  return [...byTrade.values()].sort((a, b) => b.trade.calculatedAt - a.trade.calculatedAt);
}
