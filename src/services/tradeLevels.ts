import type {
  EngulfingDirection,
  EngulfingType,
  StructureCandle,
  StructureZone,
} from './marketStructure';
import { createEngulfingPatternDetector, isGoldZoneEntryBlocked, isZoneEligibleForEngulfingEntry, isStructureFibAvailableAt } from './marketStructure';
export type TradeTimeframe = 'M1' | 'M5' | 'M15' | 'M30' | 'H1' | 'H4' | 'D';
export type TradeStatus = 'pending' | 'active' | 'risk-free' | 'tp-hit' | 'sl-hit' | 'closed';
export type TradeResult = 'sl' | 'rf' | 'tp' | 'closed';

export interface TradeExitMetadata {
  /** OHLC simulation evidence only; never a broker volume or close instruction. */
  chartFibPartial?: { at: number; observedAt: number; price: number; fraction: .8; zoneId: string };
  /** Confirmed staged-exit checkpoint; display evidence, not an execution instruction. */
  zoneExitStage?: 'RF' | 'TP1';
  zoneExitStageAt?: number;
  exitReason?: 'TP' | 'SL' | 'FIB_TOUCH' | 'FIB_ENGULFING' | 'MANUAL' | 'OTHER';
  exitOutcome?: 'profit' | 'loss' | 'breakeven';
  brokerExitReason?: number;
  exitComment?: string;
  exitAveragePrice?: number;
  realizedReturnR?: number;
  closePrice?: number;
  realizedProfit?: number;
  exitZone?: {
    id: string; name?: string; timeframe: string; bottom?: number; top?: number;
    fibQualifications?: Array<{ source: string; band: string; level50?: number; sourcePrice?: number; zeroPrice?: number }>;
  };
}

export function tradeExitLabel(trade: TradeExitMetadata & { result?: string; status?: string }): string | undefined {
  const reason = trade.exitReason;
  const closed = trade.result === 'closed' || trade.status === 'CLOSED' || trade.status === 'closed';
  const final = closed || ['tp', 'sl', 'rf'].includes(trade.result ?? '')
    || ['TP', 'SL', 'RF', 'tp-hit', 'sl-hit'].includes(trade.status ?? '');
  if (!final) return undefined;
  if (!closed && !reason) return undefined;
  if (reason === 'TP') return 'TP HIT';
  if (reason === 'SL') return trade.result === 'rf' || trade.status === 'RF' ? 'RISK FREE CLOSED' : 'SL HIT';
  const outcome = trade.exitOutcome ?? (Number.isFinite(trade.realizedProfit)
    ? trade.realizedProfit! > 0.005 ? 'profit' : trade.realizedProfit! < -0.005 ? 'loss' : 'breakeven' : undefined);
  const label = reason === 'FIB_TOUCH' || reason === 'FIB_ENGULFING' ? 'FIB EXIT'
    : reason === 'MANUAL' ? 'MANUAL EXIT' : 'CLOSED';
  return outcome ? `${label} · ${outcome.toUpperCase()}` : label;
}

/** Concise visible outcome text for chart entry arrows. */
export function tradeExitMarkerText(trade: TradeExitMetadata & { result?: string; status?: string }): string | undefined {
  if (trade.exitReason === 'FIB_TOUCH' || trade.exitReason === 'FIB_ENGULFING') return 'FIB EXIT';
  if (trade.exitReason === 'TP' || trade.result === 'tp' || ['TP', 'tp-hit'].includes(trade.status ?? '')) return 'TP';
  if (trade.result === 'rf' || trade.status === 'RF') return 'BE';
  if (trade.exitReason === 'SL' || trade.result === 'sl' || ['SL', 'sl-hit'].includes(trade.status ?? '')) return 'SL';
  if (trade.exitReason === 'MANUAL') return 'MANUAL EXIT';
  if (trade.result === 'closed' || trade.status === 'CLOSED' || trade.status === 'closed') return 'CLOSED';
  return undefined;
}

export function sanitizeTradeExitMetadata(value: unknown): TradeExitMetadata {
  if (!value || typeof value !== 'object') return {};
  const v = value as Record<string, unknown>, result: TradeExitMetadata = {};
  const partial = v.chartFibPartial as TradeExitMetadata['chartFibPartial'];
  if (partial && partial.fraction === .8 && typeof partial.zoneId === 'string'
    && [partial.at, partial.observedAt, partial.price].every(n => typeof n === 'number' && Number.isFinite(n) && n > 0)
    && partial.observedAt >= partial.at)
    result.chartFibPartial = { at: partial.at, observedAt: partial.observedAt, price: partial.price,
      fraction: .8, zoneId: partial.zoneId.slice(0, 200) };
  if (v.zoneExitStage === 'RF' || v.zoneExitStage === 'TP1') result.zoneExitStage = v.zoneExitStage;
  if (typeof v.zoneExitStageAt === 'number' && Number.isFinite(v.zoneExitStageAt) && v.zoneExitStageAt > 0)
    result.zoneExitStageAt = v.zoneExitStageAt;
  if (['TP', 'SL', 'FIB_TOUCH', 'FIB_ENGULFING', 'MANUAL', 'OTHER'].includes(String(v.exitReason)))
    result.exitReason = v.exitReason as TradeExitMetadata['exitReason'];
  if (['profit', 'loss', 'breakeven'].includes(String(v.exitOutcome)))
    result.exitOutcome = v.exitOutcome as TradeExitMetadata['exitOutcome'];
  for (const key of ['brokerExitReason', 'exitAveragePrice', 'realizedReturnR', 'closePrice', 'realizedProfit'] as const)
    if (typeof v[key] === 'number' && Number.isFinite(v[key])) result[key] = v[key];
  if (typeof v.exitComment === 'string') result.exitComment = v.exitComment.slice(0, 200);
  const zone = v.exitZone as TradeExitMetadata['exitZone'];
  if (zone && typeof zone.id === 'string' && typeof zone.timeframe === 'string') {
    result.exitZone = { id: zone.id.slice(0, 200), timeframe: zone.timeframe.slice(0, 10) };
    if (typeof zone.name === 'string') result.exitZone.name = zone.name.slice(0, 80);
    for (const key of ['bottom', 'top'] as const)
      if (typeof zone[key] === 'number' && Number.isFinite(zone[key])) result.exitZone[key] = zone[key];
    if (Array.isArray(zone.fibQualifications)) result.exitZone.fibQualifications = zone.fibQualifications.slice(0, 4)
      .filter(q => q && typeof q.source === 'string' && typeof q.band === 'string')
      .map(q => ({ source: q.source.slice(0, 30), band: q.band.slice(0, 30),
        ...Object.fromEntries((['level50', 'sourcePrice', 'zeroPrice'] as const)
          .filter(key => typeof q[key] === 'number' && Number.isFinite(q[key])).map(key => [key, q[key]])) }));
  }
  return result;
}

export function tradeExitDisplayPrice(trade: TradeExitMetadata & {
  result?: string; status?: string; takeProfit: number; stopLoss: number;
}): number | undefined {
  if (Number.isFinite(trade.closePrice) && trade.closePrice! > 0) return trade.closePrice;
  if (trade.result === 'closed' || trade.status === 'closed' || trade.status === 'CLOSED') return undefined;
  return trade.result === 'tp' || trade.status === 'tp-hit' || trade.status === 'TP' ? trade.takeProfit : trade.stopLoss;
}

export function calculateHalfAtOneRResult(result: TradeResult, rewardRisk: number): number {
  if (result === 'sl') return -1;
  if (result === 'rf') return 0;
  if (result === 'closed') return 0; // Broker closures require their actual execution return.
  return (1 + rewardRisk) / 2;
}

export interface TradeRule {
  zoneTimeframe: TradeTimeframe;
  engulfingTimeframe: TradeTimeframe;
  rewardRisk: number;
  stopBufferPips: number;
  maximumRiskPips: number;
}

export interface EngulfingTradeSignal {
  type: EngulfingType;
  direction: EngulfingDirection;
  time: number;
  candleCount: number;
  timeframe: TradeTimeframe;
  /** Frozen evidence for a zone entry confirmed through the existing MTF structure. */
  choch?: { time: number; zoneId: string; zoneName: string; bottom: number; top: number };
}

export type MarketTrend = 'bullish' | 'bearish' | 'neutral';

export interface EngulfingVolumeAssessment {
  applicable: boolean;
  passes: boolean;
  bestQuality: boolean;
  firstVolume?: number;
  secondVolume?: number;
  thirdVolume?: number;
}

export type EngulfingVolumeStatus = 'not-applicable' | 'unavailable' | 'failed' | 'valid' | 'best';

export interface DirectEntryPolicyDecision {
  allowed: boolean;
  reason: 'unchanged' | 'volume-confirmed' | 'volume-failed'
    | 'volume-unavailable' | 'volume-not-applicable' | 'outside-trading-time' | 'zone-used' | 'countertrend-choch';
  rule?: TradeRule;
  volume: EngulfingVolumeAssessment;
}

export interface OpenPositionDirection {
  direction: 'BUY' | 'SELL';
}

export interface TradeLevels extends TradeExitMetadata {
  /** Selected-risk allocation for the Gold M15/M1 and H1/M5 engulfing routes. */
  zoneRiskMultiplier?: 1 | 0.5;
  zoneExitMode?: 'FULL_3R' | 'HALF_1R_BE' | 'HALF_3R_ZONE' | 'STAGED_1R_3R_ZONE';
  zoneEntry?: { id: string; name: string; timeframe: TradeTimeframe; bottom: number; top: number; startTime: number; knownAt: number; choch?: EngulfingTradeSignal['choch'] };
  zoneTarget?: { id: string; timeframe: TradeTimeframe; bottom: number; top: number; price: number; knownAt: number;
    kind?: 'zone' | 'price-low' | 'price-high';
    candle?: Pick<StructureCandle, 'time' | 'open' | 'high' | 'low' | 'close' | 'complete'>;
    confirmationCandle?: Pick<StructureCandle, 'time' | 'open' | 'high' | 'low' | 'close' | 'complete'> };
  zoneOutcomeUncertain?: boolean;
  /** Display-only reference; Intraday executes its two derived limits. */
  intradayReference?: boolean;
  entry: number;
  stopLoss: number;
  takeProfit: number;
  riskFree: number;
  riskFreeEnabled?: boolean;
  riskPips: number;
  rewardRisk: number;
  status: TradeStatus;
  pendingAtCreation: boolean;
  calculatedAt: number;
  filledAt?: number;
  result?: TradeResult;
  resolvedAt?: number;
  signal: EngulfingTradeSignal;
}

export const TRADE_PIP_SIZE = 0.1;

export function isGoldZoneTargetExitMode(mode: unknown): boolean {
  return mode === 'HALF_3R_ZONE' || mode === 'STAGED_1R_3R_ZONE';
}

export interface TradeableFibZoneMeasurement {
  pips: number;
  midline: number;
}

export function measureTradeableFibZone(
  zone: StructureZone,
  pipSize = TRADE_PIP_SIZE,
): TradeableFibZoneMeasurement | undefined {
  const inherentlyTradeableDbDt = zone.name === 'DB' || zone.name === 'DT';
  const measurableMajorLiquidity = zone.majorLiquidity === true
    && (zone.name === 'TJL2' || ['DBD', 'DTD', 'Internal DBD', 'Internal DTD'].includes(zone.name))
    && zone.active && zone.status === 'valid' && !zone.confirmationRouteDisabled;
  const fibAligned = inherentlyTradeableDbDt
    || (zone.fibStatus === 'a-plus' && zone.fibBand !== undefined)
    || (zone.swingFibStatus === 'a-plus' && zone.swingFibBand !== undefined)
    || (zone.h1SwingFibStatus === 'aligned' && zone.h1SwingFibBand !== undefined)
    || (zone.dayFibStatus === 'a-plus' && zone.dayFibBand !== undefined);
  if ((!fibAligned && !measurableMajorLiquidity) || zone.tapTime === undefined
    || (!measurableMajorLiquidity && !isZoneEligibleForEngulfingEntry(zone))) {
    return undefined;
  }

  const top = Math.max(zone.top, zone.bottom);
  const bottom = Math.min(zone.top, zone.bottom);
  if (!Number.isFinite(top) || !Number.isFinite(bottom) || top <= bottom
    || !Number.isFinite(pipSize) || pipSize <= 0) return undefined;
  return {
    pips: roundPips((top - bottom) / pipSize),
    midline: (top + bottom) / 2,
  };
}

function validVolume(candle: StructureCandle | undefined): number | undefined {
  return candle && Number.isFinite(candle.volume) && candle.volume! >= 0
    ? candle.volume
    : undefined;
}

/**
 * Evaluate only the agreed engulfing-volume relationships.
 * T1: V2 < V1.
 * T2/T3: V3 < V2; best quality additionally requires V3 < V1.
 * T4 is intentionally outside this rule.
 */
export function assessEngulfingVolumeLogic(
  candles: StructureCandle[],
  signal: Pick<EngulfingTradeSignal, 'type' | 'time'>,
): EngulfingVolumeAssessment {
  if (!['T1', 'T2', 'T3'].includes(signal.type)) {
    return { applicable: false, passes: false, bestQuality: false };
  }

  const endIndex = candles.findIndex((candle) => candle.time === signal.time);
  if (endIndex < 0) return { applicable: true, passes: false, bestQuality: false };

  if (signal.type === 'T1') {
    const firstVolume = validVolume(candles[endIndex - 1]);
    const secondVolume = validVolume(candles[endIndex]);
    const passes = firstVolume !== undefined
      && secondVolume !== undefined
      && secondVolume < firstVolume;
    return {
      applicable: true,
      passes,
      bestQuality: false,
      firstVolume,
      secondVolume,
    };
  }

  const firstVolume = validVolume(candles[endIndex - 2]);
  const secondVolume = validVolume(candles[endIndex - 1]);
  const thirdVolume = validVolume(candles[endIndex]);
  const passes = secondVolume !== undefined
    && thirdVolume !== undefined
    && thirdVolume < secondVolume;
  return {
    applicable: true,
    passes,
    bestQuality: passes
      && firstVolume !== undefined
      && thirdVolume !== undefined
      && thirdVolume < firstVolume,
    firstVolume,
    secondVolume,
    thirdVolume,
  };
}

export function getEngulfingVolumeStatus(
  assessment: EngulfingVolumeAssessment,
  type: EngulfingType,
): EngulfingVolumeStatus {
  if (!assessment.applicable) return 'not-applicable';
  const requiredVolumesAvailable = type === 'T1'
    ? assessment.firstVolume !== undefined && assessment.secondVolume !== undefined
    : assessment.secondVolume !== undefined && assessment.thirdVolume !== undefined;
  if (!requiredVolumesAvailable) return 'unavailable';
  if (assessment.bestQuality) return 'best';
  return assessment.passes ? 'valid' : 'failed';
}

/**
 * Native M1 entries require their agreed engulfing-volume relationship. The
 * existing M1-structure/M5-engulfing route and every other direct route pass
 * through unchanged.
 */
export function resolveDirectEntryPolicy(options: {
  zoneTimeframe: TradeTimeframe;
  signal: EngulfingTradeSignal;
  sourceCandles: StructureCandle[];
  baseRule: TradeRule;
}): DirectEntryPolicyDecision {
  const { zoneTimeframe, signal, sourceCandles, baseRule } = options;
  const volume = assessEngulfingVolumeLogic(sourceCandles, signal);
  if (zoneTimeframe === 'M1' && signal.timeframe === 'M1') {
    if (volume.passes) {
      return { allowed: true, reason: 'volume-confirmed', rule: baseRule, volume };
    }
    const status = getEngulfingVolumeStatus(volume, signal.type);
    const reason = status === 'unavailable'
      ? 'volume-unavailable'
      : status === 'not-applicable' ? 'volume-not-applicable' : 'volume-failed';
    return { allowed: false, reason, volume };
  }
  if (zoneTimeframe !== 'M1' || signal.timeframe !== 'M1') {
    return { allowed: true, reason: 'unchanged', rule: baseRule, volume };
  }
  return { allowed: true, reason: 'unchanged', rule: baseRule, volume };
}

export function hasOppositeOpenPosition(
  positions: readonly OpenPositionDirection[] | undefined,
  signalDirection: EngulfingDirection,
): boolean {
  const opposite = signalDirection === 'bullish' ? 'SELL' : 'BUY';
  return (positions ?? []).some((position) => position.direction === opposite);
}

export function applyOppositePositionRewardRisk(
  rule: TradeRule,
  positions: readonly OpenPositionDirection[] | undefined,
  signalDirection: EngulfingDirection,
): { rule: TradeRule; oppositePositionOpen: boolean } {
  const oppositePositionOpen = hasOppositeOpenPosition(positions, signalDirection);
  return {
    rule: oppositePositionOpen ? { ...rule, rewardRisk: 1 } : rule,
    oppositePositionOpen,
  };
}

const TIMEFRAME_SECONDS: Record<TradeTimeframe, number> = {
  M1: 60,
  M5: 300,
  M15: 900,
  M30: 1800,
  H1: 3600,
  H4: 14400,
  D: 86400,
};

/** End of the current higher-timeframe window, including an open live bar. */
export function timeframeWindowCutoff(openTime: number, barSeconds: number): number {
  return openTime + barSeconds;
}

const DIRECT_RULES: Record<string, Omit<TradeRule, 'zoneTimeframe' | 'engulfingTimeframe'>> = {
  'M1:M1': { rewardRisk: 3, stopBufferPips: 10, maximumRiskPips: 50 },
  'M1:M5': { rewardRisk: 2, stopBufferPips: 10, maximumRiskPips: 100 },
  'M5:M5': { rewardRisk: 2, stopBufferPips: 10, maximumRiskPips: 100 },
  'M15:M15': { rewardRisk: 2, stopBufferPips: 20, maximumRiskPips: 200 },
  'M15:M30': { rewardRisk: 1, stopBufferPips: 20, maximumRiskPips: 300 },
  'H1:M15': { rewardRisk: 2, stopBufferPips: 20, maximumRiskPips: 200 },
  'H1:M30': { rewardRisk: 2, stopBufferPips: 20, maximumRiskPips: 300 },
};

const MTF_ENGULFING_RULES: Partial<Record<TradeTimeframe,
Omit<TradeRule, 'zoneTimeframe' | 'engulfingTimeframe'>>> = {
  M1: { rewardRisk: 3, stopBufferPips: 10, maximumRiskPips: 50 },
  M5: { rewardRisk: 2, stopBufferPips: 10, maximumRiskPips: 100 },
  M15: { rewardRisk: 2, stopBufferPips: 20, maximumRiskPips: 200 },
  M30: { rewardRisk: 1, stopBufferPips: 20, maximumRiskPips: 300 },
};

export function getDirectTradeRule(
  zoneTimeframe: TradeTimeframe,
  engulfingTimeframe: TradeTimeframe,
): TradeRule | undefined {
  const rule = DIRECT_RULES[`${zoneTimeframe}:${engulfingTimeframe}`];
  return rule ? { zoneTimeframe, engulfingTimeframe, ...rule } : undefined;
}

export function getMtfTradeRule(
  zoneTimeframe: TradeTimeframe,
  engulfingTimeframe: TradeTimeframe,
): TradeRule | undefined {
  const exactRule = getDirectTradeRule(zoneTimeframe, engulfingTimeframe);
  const rule = exactRule ?? MTF_ENGULFING_RULES[engulfingTimeframe];
  return rule ? { zoneTimeframe, engulfingTimeframe, ...rule } : undefined;
}

export function formatTradeTimeframe(timeframe: string): string {
  if (timeframe.startsWith('M')) return `${timeframe.slice(1)}M`;
  return timeframe;
}

export type ZoneEngulfingFibSource = 'structure' | 'swing' | 'h1Swing' | 'day';

export function isDaySwingFibEntryTimeframe(timeframe: TradeTimeframe): boolean {
  return timeframe !== 'M1' && timeframe !== 'M5';
}

export function isZoneEngulfingFibQualified(
  zone: StructureZone,
  source: ZoneEngulfingFibSource,
): boolean {
  if (source === 'swing') {
    return zone.swingFibStatus === 'a-plus'
      && (zone.swingFibBand === '0.5-0.618' || zone.swingFibBand === '0.71-0.79');
  }
  if (source === 'h1Swing') {
    return zone.h1SwingFibStatus === 'aligned'
      && (zone.h1SwingFibBand === '0.5-0.618' || zone.h1SwingFibBand === '0.71-0.79');
  }
  if (source === 'day') {
    return zone.dayFibStatus === 'a-plus'
      && (zone.dayFibBand === '0.5-0.618' || zone.dayFibBand === '0.71-0.79');
  }
  const designatedMajorLiquidity = zone.majorLiquidity === true
    && (zone.name === 'TJL2' || ['DBD', 'DTD', 'Internal DBD', 'Internal DTD'].includes(zone.name));
  const inherentDbDtDeepDiscount = zone.name === 'DB' || zone.name === 'DT';
  if (designatedMajorLiquidity || inherentDbDtDeepDiscount) return true;
  return zone.fibStatus === 'a-plus'
    && (zone.fibBand === '0.5-0.618'
      || zone.fibBand === '0.71-0.79'
      || zone.fibBand === 'deep');
}

export function resolveZoneEngulfingSignal(
  zone: StructureZone,
  chartTimeframe: TradeTimeframe,
): EngulfingTradeSignal | undefined {
  if (chartTimeframe === 'M15' && isZoneEngulfingFibQualified(zone, 'h1Swing')
    && zone.h1SwingEngulfingType && zone.h1SwingEngulfingDirection
    && zone.h1SwingEngulfingTime !== undefined) {
    return {
      type: zone.h1SwingEngulfingType,
      direction: zone.h1SwingEngulfingDirection,
      time: zone.h1SwingEngulfingTime,
      candleCount: zone.h1SwingEngulfingCandleCount ?? 2,
      timeframe: 'M15',
    };
  }
  // A fallback can intentionally be preferred even when the zone also has a
  // chart-timeframe engulfing (for example, 1H entries confirmed on 15M/30M).
  if (isZoneEngulfingFibQualified(zone, 'structure')
    && zone.fallbackEngulfingType && zone.fallbackEngulfingDirection
    && zone.fallbackEngulfingTime !== undefined && zone.fallbackEngulfingTimeframe
    && isStructureFibAvailableAt(zone, zone.fallbackEngulfingTime)) {
    return {
      type: zone.fallbackEngulfingType,
      direction: zone.fallbackEngulfingDirection,
      time: zone.fallbackEngulfingTime,
      candleCount: zone.fallbackEngulfingCandleCount ?? 2,
      timeframe: zone.fallbackEngulfingTimeframe as TradeTimeframe,
    };
  }
  if (isZoneEngulfingFibQualified(zone, 'structure')
    && zone.engulfingType && zone.engulfingDirection && zone.engulfingTime !== undefined
    && isStructureFibAvailableAt(zone, zone.engulfingTime)) {
    return {
      type: zone.engulfingType,
      direction: zone.engulfingDirection,
      time: zone.engulfingTime,
      candleCount: zone.engulfingCandleCount ?? 2,
      timeframe: chartTimeframe,
    };
  }
  if (isDaySwingFibEntryTimeframe(chartTimeframe)
    && isZoneEngulfingFibQualified(zone, 'swing')
    && zone.swingEngulfingType && zone.swingEngulfingDirection
    && zone.swingEngulfingTime !== undefined) {
    return {
      type: zone.swingEngulfingType,
      direction: zone.swingEngulfingDirection,
      time: zone.swingEngulfingTime,
      candleCount: zone.swingEngulfingCandleCount ?? 2,
      timeframe: chartTimeframe,
    };
  }
  if (isDaySwingFibEntryTimeframe(chartTimeframe)
    && isZoneEngulfingFibQualified(zone, 'day')
    && zone.dayEngulfingType && zone.dayEngulfingDirection && zone.dayEngulfingTime !== undefined) {
    return {
      type: zone.dayEngulfingType,
      direction: zone.dayEngulfingDirection,
      time: zone.dayEngulfingTime,
      candleCount: zone.dayEngulfingCandleCount ?? 2,
      timeframe: chartTimeframe,
    };
  }
  return undefined;
}

export interface ZoneEntryEvidence {
  signal?: EngulfingTradeSignal;
  observedSignal?: EngulfingTradeSignal;
  waiting: string[];
  details: string[];
}

/** Explain an unqualified pattern without promoting it into an executable signal. */
export function inspectZoneEntryEvidence(
  zone: StructureZone, candles: StructureCandle[], timeframe: TradeTimeframe,
): ZoneEntryEvidence {
  const signal = resolveZoneEngulfingSignal(zone, timeframe);
  if (signal) return { signal, observedSignal: signal, waiting: [], details: [] };
  const waiting: string[] = [];
  const details: string[] = [];
  if (!candles.length) return { waiting: ['CANDLE DATA'], details: ['Waiting for source candles.'] };
  const independent = (zone.majorLiquidity === true
    && (zone.name === 'TJL2' || ['DBD', 'DTD', 'Internal DBD', 'Internal DTD'].includes(zone.name)))
    || zone.name === 'DB' || zone.name === 'DT';
  const alternateFib = (timeframe === 'M15' && isZoneEngulfingFibQualified(zone, 'h1Swing'))
    || (isDaySwingFibEntryTimeframe(timeframe)
      && (isZoneEngulfingFibQualified(zone, 'swing') || isZoneEngulfingFibQualified(zone, 'day')));
  const structureFib = isZoneEngulfingFibQualified(zone, 'structure');
  if (!structureFib && !alternateFib) {
    waiting.push('A+ FIB ALIGNMENT');
    details.push('No numerical A+ Fib entry route currently qualifies this zone.');
  }
  const requiresFib50 = !independent && !alternateFib && zone.fibBand === '0.5-0.618';
  const validFrom = Math.max(zone.startTime, zone.activeFromTime ?? zone.startTime,
    zone.confirmationTime ?? zone.startTime);
  const touchesZone = (candle: StructureCandle) => candle.time > zone.startTime
    && candle.time >= validFrom && candle.high >= zone.bottom && candle.low <= zone.top;
  if (zone.tapTime === undefined && !candles.some(candle => candle.complete !== false && touchesZone(candle))) {
    waiting.push('ZONE TOUCH');
    details.push('No completed candle has revisited this zone after activation.');
  }
  const direction = zone.isBuy ? 'bullish' : 'bearish';
  const evidence: ZoneEntryEvidence = { waiting, details };
  // Completed patterns take priority. Looking at a forming pattern is display-only.
  for (const forming of [false, true]) {
    const source = forming && candles.at(-1)?.complete === false
      ? [...candles.slice(0, -1), { ...candles.at(-1)!, complete: true }] : candles;
    const patternAt = createEngulfingPatternDetector(source, { zone });
    for (let end = source.length - 1; end >= 1 && source[end].time >= validFrom; end--) {
      if (forming && end !== source.length - 1) break;
      if (!forming && source[end].complete === false) continue;
      if (forming && candles[end].complete !== false) continue;
      const pattern = patternAt(end);
      if (!pattern || pattern.direction !== direction) continue;
      const patternCandles = source.slice(pattern.startIndex, pattern.endIndex + 1);
      if (!patternCandles.some(touchesZone)) continue;
      evidence.observedSignal = { type: pattern.type, direction, timeframe,
        time: source[end].time, candleCount: pattern.candleCount };
      if (forming) {
        waiting.push('CANDLE CLOSE');
        details.push('The observed engulfing candle is still forming; it is not an entry signal.');
      }
      if (requiresFib50 && (zone.fibLevel50 === undefined
        || !patternCandles.some(candle => candle.low <= zone.fibLevel50! && candle.high >= zone.fibLevel50!))) {
        waiting.push(zone.fibLevel50 === undefined ? 'FIB 0.5 DATA' : 'FIB 0.5 TOUCH');
        details.push(zone.fibLevel50 === undefined ? 'The required Fib 0.5 price is unavailable.'
          : `${pattern.type} observed, but none of its candles touched Fib 0.5 at ${zone.fibLevel50.toFixed(3)}.`);
      }
      if (!forming && waiting.length === 0) {
        waiting.push('QUALIFYING ENGULFING');
        details.push('A pattern is visible, but the strategy has not qualified it as an entry signal.');
      }
      return evidence;
    }
  }
  waiting.push('ENGULFING');
  details.push('No completed, direction-matching T1/T2/T3/T4 pattern qualifies at this active zone.');
  return evidence;
}

/** A cached signal cannot supply Fib qualification that its source zone lacks. */
export interface ZoneEntryQualification {
  version: 1;
  zoneTimeframe: TradeTimeframe;
  zone: StructureZone;
  signal: EngulfingTradeSignal;
}

export function isCurrentZoneEngulfingSignal(
  zone: StructureZone | undefined, signal: EngulfingTradeSignal, zoneTimeframe: TradeTimeframe,
): boolean {
  if (!zone || (zone.isBuy ? 'bullish' : 'bearish') !== signal.direction) return false;
  const current = resolveZoneEngulfingSignal(zone, zoneTimeframe);
  return current !== undefined && current.type === signal.type
    && current.direction === signal.direction && current.time === signal.time
    && current.timeframe === signal.timeframe && current.candleCount === signal.candleCount;
}

/** Revalidate an unfilled cached setup against the current source zone and candles. */
export function isUnfilledDirectSetupQualified(options: {
  zone: StructureZone | undefined;
  signal: EngulfingTradeSignal;
  zoneTimeframe: TradeTimeframe;
  sourceCandles: StructureCandle[];
  goldZone?: { candles: StructureCandle[]; pipSize: number };
}): boolean {
  const { zone, signal, zoneTimeframe, sourceCandles, goldZone } = options;
  if (!zone || !isZoneEligibleForEngulfingEntry(zone)) return false;
  if (!isCurrentZoneEngulfingSignal(zone, signal, zoneTimeframe)) return false;
  const signalIndex = sourceCandles.findIndex((candle) => candle.time === signal.time);
  if (signalIndex < 0 || sourceCandles[signalIndex].complete === false) return false;
  const pattern = createEngulfingPatternDetector(sourceCandles, { zone })(signalIndex);
  if (!pattern || pattern.type !== signal.type || pattern.direction !== signal.direction
    || pattern.candleCount !== signal.candleCount) return false;
  const validFrom = Math.max(zone.startTime, zone.activeFromTime ?? zone.startTime,
    zone.confirmationTime ?? zone.startTime);
  if (signal.time < validFrom || !sourceCandles.slice(pattern.startIndex, pattern.endIndex + 1)
    .some((candle) => candle.time > zone.startTime && candle.time >= validFrom
      && candle.high >= zone.bottom && candle.low <= zone.top)) return false;
  return !goldZone || !isGoldZoneEntryBlocked(
    zone, goldZone.candles, zoneTimeframe, goldZone.pipSize,
  );
}

function isDeepFibBand(band: StructureZone['fibBand'] | StructureZone['swingFibBand']
  | StructureZone['h1SwingFibBand'] | StructureZone['dayFibBand']): boolean {
  return band === '0.71-0.79' || band === 'deep';
}

export function isDeepDiscountTradeSignal(
  zone: StructureZone,
  signal: EngulfingTradeSignal,
): boolean {
  if (zone.name === 'DB' || zone.name === 'DT') return true;
  if (signal.time === zone.h1SwingEngulfingTime && signal.type === zone.h1SwingEngulfingType) {
    return isDeepFibBand(zone.h1SwingFibBand);
  }
  if (signal.time === zone.engulfingTime && signal.type === zone.engulfingType) {
    return isDeepFibBand(zone.fibBand);
  }
  if (signal.time === zone.swingEngulfingTime && signal.type === zone.swingEngulfingType) {
    return isDeepFibBand(zone.swingFibBand);
  }
  if (signal.time === zone.dayEngulfingTime && signal.type === zone.dayEngulfingType) {
    return isDeepFibBand(zone.dayFibBand);
  }
  return isDeepFibBand(zone.fibBand);
}

function roundPips(value: number): number {
  return Math.round(value * 100) / 100;
}

export function calculateTradeLevels(options: {
  sourceCandles: StructureCandle[];
  executionCandles: StructureCandle[];
  signal: EngulfingTradeSignal;
  rule: TradeRule;
  omitStopBuffer?: boolean;
  riskFreeEnabled?: boolean;
}): TradeLevels | undefined {
  const { sourceCandles, executionCandles, signal, rule, omitStopBuffer = false,
    riskFreeEnabled = true } = options;
  const signalIndex = sourceCandles.findIndex((candle) => candle.time === signal.time);
  if (signalIndex < 0) return undefined;
  const startIndex = signalIndex - signal.candleCount + 1;
  if (startIndex < 0) return undefined;
  const patternCandles = sourceCandles.slice(startIndex, signalIndex + 1);
  if (patternCandles.length !== signal.candleCount) return undefined;

  const isBuy = signal.direction === 'bullish';
  const liquidity = isBuy
    ? Math.min(...patternCandles.map((candle) => candle.low))
    : Math.max(...patternCandles.map((candle) => candle.high));
  const buffer = (omitStopBuffer ? 0 : rule.stopBufferPips) * TRADE_PIP_SIZE;
  const maximumRisk = rule.maximumRiskPips * TRADE_PIP_SIZE;
  const stopLoss = isBuy ? liquidity - buffer : liquidity + buffer;
  const confirmationClose = signal.time + TIMEFRAME_SECONDS[signal.timeframe];
  const entryIndex = executionCandles.findIndex((candle) => candle.time >= confirmationClose);
  if (entryIndex < 0) return undefined;
  const entryCandle = executionCandles[entryIndex];
  const openRisk = isBuy ? entryCandle.open - stopLoss : stopLoss - entryCandle.open;
  const immediate = openRisk > 0 && openRisk <= maximumRisk;
  const entry = immediate
    ? entryCandle.open
    : isBuy ? stopLoss + maximumRisk : stopLoss - maximumRisk;
  const risk = Math.abs(entry - stopLoss);
  const takeProfit = isBuy ? entry + risk * rule.rewardRisk : entry - risk * rule.rewardRisk;
  const riskFree = isBuy ? entry + risk : entry - risk;

  let filled = immediate;
  let filledAt = immediate ? entryCandle.time : undefined;
  let reachedRiskFree = false;
  let status: TradeStatus = immediate ? 'active' : 'pending';
  let result: TradeResult | undefined;
  let resolvedAt: number | undefined;

  for (let index = entryIndex; index < executionCandles.length; index += 1) {
    const candle = executionCandles[index];
    if (!filled) {
      const entryTouched = isBuy ? candle.low <= entry : candle.high >= entry;
      if (!entryTouched) {
        // A capped order that misses entry must not remain pending forever
        // after price has already completed the projected move to target.
        const targetReachedWithoutEntry = isBuy
          ? candle.high >= takeProfit
          : candle.low <= takeProfit;
        if (targetReachedWithoutEntry) return undefined;
        continue;
      }
      filled = true;
      filledAt = candle.time;
      status = 'active';
    }

    const tpHit = isBuy ? candle.high >= takeProfit : candle.low <= takeProfit;
    const riskFreeHit = isBuy ? candle.high >= riskFree : candle.low <= riskFree;
    const slHit = isBuy ? candle.low <= stopLoss : candle.high >= stopLoss;
    if (tpHit) {
      status = 'tp-hit';
      reachedRiskFree = true;
      result = 'tp';
      resolvedAt = candle.time;
      break;
    }
    reachedRiskFree = riskFreeEnabled && (reachedRiskFree || riskFreeHit);
    if (slHit) {
      status = reachedRiskFree ? 'risk-free' : 'sl-hit';
      result = reachedRiskFree ? 'rf' : 'sl';
      resolvedAt = candle.time;
      break;
    }
    if (reachedRiskFree) status = 'risk-free';
  }

  return {
    entry,
    stopLoss,
    takeProfit,
    riskFree,
    riskFreeEnabled,
    riskPips: roundPips(risk / TRADE_PIP_SIZE),
    rewardRisk: rule.rewardRisk,
    status,
    pendingAtCreation: !immediate,
    calculatedAt: entryCandle.time,
    filledAt,
    result,
    resolvedAt,
    signal,
  };
}
