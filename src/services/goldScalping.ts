import {
  analyzeMarketStructure,
  createEngulfingPatternDetector,
  isZoneEligibleForEngulfingEntry,
  type EngulfingDirection,
  type StructureCandle,
  type StructureZone,
} from './marketStructure';
import {
  TRADE_PIP_SIZE,
  isGoldZoneTargetExitMode,
  getDirectTradeRule,
  getMtfTradeRule,
  isZoneEngulfingFibQualified,
  type EngulfingTradeSignal,
  type TradeRule,
  type TradeTimeframe,
  type TradeLevels,
} from './tradeLevels';
import { isNepalTradingTime } from './tradingTime';
import { selectExtremeAPlusTjl2Zones } from './zoneConfluence';

export type GoldScalpingRoute = 'CANDLE' | 'MTF_CHOCH';

export function goldScalpingZoneWidthPips(zone: Pick<StructureZone, 'top' | 'bottom'>): number {
  return Math.round(Math.abs(zone.top - zone.bottom) / TRADE_PIP_SIZE * 100) / 100;
}

export function isGoldScalpingZone(
  zoneTimeframe: TradeTimeframe,
  widthPips: number,
): boolean {
  return (zoneTimeframe === 'M15' || zoneTimeframe === 'H1')
    && Number.isFinite(widthPips) && widthPips > 0;
}

export function goldScalpingCandleTimeframe(
  zoneTimeframe: TradeTimeframe,
  widthPips: number,
): 'M1' | 'M5' | undefined {
  if (!isGoldScalpingZone(zoneTimeframe, widthPips)) return undefined;
  if (zoneTimeframe === 'M15') return 'M1';
  if (zoneTimeframe === 'H1') return 'M5';
  return undefined;
}

export function isGoldScalpingChochZone(
  zoneTimeframe: TradeTimeframe,
  widthPips: number,
): boolean {
  return (zoneTimeframe === 'M15' || zoneTimeframe === 'H1')
    && widthPips > 40 && widthPips <= 100;
}

export function isGoldScalpingEngulfingType(type: string | undefined): boolean {
  return type === 'T1' || type === 'T2' || type === 'T3';
}

export function goldScalpingConfirmationWickPasses(
  candle: StructureCandle,
  direction: EngulfingDirection,
): boolean {
  if (direction === 'bullish') {
    return candle.close > candle.open
      && candle.high - candle.close <= candle.close - candle.open;
  }
  return candle.close < candle.open
    && candle.close - candle.low <= candle.open - candle.close;
}

export function goldScalpingTradeRule(
  zoneTimeframe: TradeTimeframe,
  signalTimeframe: 'M1' | 'M5',
): TradeRule | undefined {
  const base = getMtfTradeRule(zoneTimeframe, signalTimeframe);
  if (!base) return undefined;
  return {
    ...base,
    rewardRisk: 3,
    stopBufferPips: signalTimeframe === 'M1' ? 5 : 8,
    maximumRiskPips: 50,
  };
}

export function goldScalpingChochTradeRule(
  zoneTimeframe: TradeTimeframe,
  signalTimeframe: TradeTimeframe,
): TradeRule | undefined {
  const base = getMtfTradeRule(zoneTimeframe, signalTimeframe);
  return base ? {
    ...base,
    rewardRisk: 3,
    stopBufferPips: 5,
    maximumRiskPips: 40,
  } : undefined;
}

export function isGoldIntradayCandleRoute(
  zoneTimeframe: TradeTimeframe,
  signalTimeframe: TradeTimeframe,
): boolean {
  return (zoneTimeframe === 'M15' || zoneTimeframe === 'H1')
    && (signalTimeframe === 'M15' || signalTimeframe === 'M30');
}

export function isGoldIntradayMtfRoute(
  zoneTimeframe: TradeTimeframe,
  signalTimeframe: TradeTimeframe,
): boolean {
  return (zoneTimeframe === 'H1' && signalTimeframe === 'M5')
    || (zoneTimeframe === 'H4' && signalTimeframe === 'M15');
}

export function goldIntradayMtfTradeRule(
  zoneTimeframe: TradeTimeframe,
  signalTimeframe: TradeTimeframe,
): TradeRule | undefined {
  if (!isGoldIntradayMtfRoute(zoneTimeframe, signalTimeframe)) return undefined;
  const base = getMtfTradeRule(zoneTimeframe, signalTimeframe);
  if (!base) return undefined;
  return {
    ...base,
    rewardRisk: zoneTimeframe === 'H4' ? 5 : 3,
    stopBufferPips: zoneTimeframe === 'H4' ? 20 : 8,
    maximumRiskPips: zoneTimeframe === 'H4' ? 200 : 80,
  };
}

/** Use the same route policy when a chart trade becomes accuracy/journal history. */
export function isGoldTradeRecordRoute(record: {
  source: string;
  tradeStyle?: string;
  zoneTimeframe: TradeTimeframe;
  signalTimeframe: TradeTimeframe;
  rewardRisk: number;
  scalpEntry?: { leg: number; riskShare: number; version: number };
  intradayEntry?: { leg: number; riskShare: number; version: number };
  fibSource?: string;
  zoneExitMode?: TradeLevels['zoneExitMode'];
}, requireLtfFib = false): boolean {
  if (record.tradeStyle === 'SCALP_1_1') {
    return record.source === 'ENGULFING' && record.zoneTimeframe === 'M15'
      && record.signalTimeframe === 'M15' && (record.scalpEntry
        ? [1, 2, 3, 4].includes(record.scalpEntry.version) && (record.scalpEntry.leg === 10 && record.scalpEntry.riskShare === (record.scalpEntry.version === 4 ? .4 : .6)
          || record.scalpEntry.leg === 25 && record.scalpEntry.riskShare === (record.scalpEntry.version === 4 ? .6 : .4))
          && Number.isFinite(record.rewardRisk) && record.rewardRisk > 0
        : record.rewardRisk === 1);
  }
  if (record.tradeStyle === 'SCALPING') {
    return (isGoldZoneTargetExitMode(record.zoneExitMode)
      ? Number.isFinite(record.rewardRisk) && record.rewardRisk >= 3 - 1e-8 : record.rewardRisk === 3) && (
      (record.source === 'MTF' && record.signalTimeframe === 'M1'
        && (!requireLtfFib || record.fibSource === 'MTF FIB')
        && (record.zoneTimeframe === 'M15' || record.zoneTimeframe === 'H1'))
      || (record.source === 'ENGULFING'
        && ((record.zoneTimeframe === 'M15'
          && (record.signalTimeframe === 'M1' || record.signalTimeframe === 'M5'))
          || (record.zoneTimeframe === 'H1' && record.signalTimeframe === 'M5')))
    );
  }
  const rule = record.source === 'ENGULFING'
    ? getDirectTradeRule(record.zoneTimeframe, record.signalTimeframe)
    : goldIntradayMtfTradeRule(record.zoneTimeframe, record.signalTimeframe);
  const layered = record.intradayEntry;
  const validReward = layered ? [1, 2, 3].includes(layered.version)
    && (layered.leg === 10 && layered.riskShare === 0.6 || layered.leg === 25 && layered.riskShare === 0.4)
    && Number.isFinite(record.rewardRisk) && record.rewardRisk > 0 : record.rewardRisk === rule?.rewardRisk;
  return rule !== undefined && validReward
    && (record.source !== 'ENGULFING'
      || isGoldIntradayCandleRoute(record.zoneTimeframe, record.signalTimeframe));
}

const GOLD_INTERNAL_ENTRY_ZONES = new Set([
  'Internal TJL2', 'Internal QML', 'Internal QML A+', 'Internal QML A++',
]);

/** Entry policy only. Other Internal zones remain eligible as opposing targets. */
export function isGoldScalpingEntryZoneAllowed(zone: { name: string; category?: string }): boolean {
  const name = zone.name.trim();
  const internal = zone.category === 'internal' || /^internal(?:\s|$)/i.test(name);
  return !internal || GOLD_INTERNAL_ENTRY_ZONES.has(name);
}

export function findGoldScalpingCandleSignal(
  zone: StructureZone,
  zoneTimeframe: TradeTimeframe,
  candles: StructureCandle[],
  h1Candles?: readonly StructureCandle[] | ((at: number) => ReturnType<typeof goldScalpingH1TrendAt>),
  peerZones: readonly StructureZone[] = [zone],
): EngulfingTradeSignal | undefined {
  if (!isGoldScalpingEntryZoneAllowed(zone) || !isZoneEligibleForEngulfingEntry(zone)) return undefined;
  // Compare structural TJL2 zones from the same timeframe.
  if (selectExtremeAPlusTjl2Zones(peerZones, TRADE_PIP_SIZE).blockedZoneIds.has(zone.id)) return undefined;
  return findGoldScalpingReversalSignal(zone, zoneTimeframe, candles, h1Candles);
}

/** Numerical Fib confluence only: DB/DT and liquidity labels alone are not Fib evidence. */
export function goldScalpingHasFibConfluence(zone: StructureZone, at = Infinity): boolean {
  const structureFib = zone.fibStatus === 'a-plus'
    && ['0.5-0.618', '0.71-0.79', 'deep'].includes(zone.fibBand ?? '')
    && (zone.fibSourceTime ?? -Infinity) <= at && (zone.fibZeroTime ?? -Infinity) <= at;
  const alternateFib = (['swing', 'h1Swing', 'day'] as const).some(source => {
    const confirmedAt = source === 'swing' ? zone.swingEngulfingTime
      : source === 'h1Swing' ? zone.h1SwingEngulfingTime : zone.dayEngulfingTime;
    return isZoneEngulfingFibQualified(zone, source) && (confirmedAt ?? -Infinity) <= at;
  });
  return structureFib || alternateFib;
}

export function goldScalpingRiskAllocation(zone: StructureZone, at = Infinity): 1 | 0.5 {
  return ['TJL2', 'QML', 'QML A+', 'QML A++', 'ISS L4'].includes(zone.name)
    || goldScalpingHasFibConfluence(zone, at) ? 1 : 0.5;
}

/** The H1 candle containing entry is excluded, including when its complete flag is wrong. */
export function goldScalpingH1TrendAt(candles: readonly StructureCandle[], entryAt: number) {
  const closed = candles.filter(c => c.complete !== false && c.time + 3600 <= entryAt).slice(-1500);
  if (closed.length < 12) return 'neutral' as const;
  return analyzeMarketStructure(closed, { allowSupplyDemand: true,
    sourceBarSeconds: 3600, confirmationBarSeconds: 14400, zoneVisualBars: 30 }).trend;
}

/** One cache per immutable scan snapshot, shared across zones and both entry routes. */
export function goldScalpingH1TrendResolver(candles: readonly StructureCandle[]) {
  const cache = new Map<number, ReturnType<typeof goldScalpingH1TrendAt>>();
  return (at: number) => {
    const end = candles.filter(c => c.complete !== false && c.time + 3600 <= at).length;
    if (!cache.has(end)) cache.set(end, goldScalpingH1TrendAt(candles, at));
    return cache.get(end)!;
  };
}

/** Recheck a historical scalp without requiring its source zone to remain active now. */
export function findGoldScalpingReversalSignal(
  zone: StructureZone,
  zoneTimeframe: TradeTimeframe,
  candles: StructureCandle[],
  h1Candles?: readonly StructureCandle[] | ((at: number) => ReturnType<typeof goldScalpingH1TrendAt>),
): EngulfingTradeSignal | undefined {
  const signalTimeframe = goldScalpingCandleTimeframe(
    zoneTimeframe,
    goldScalpingZoneWidthPips(zone),
  );
  if (!signalTimeframe) return undefined;
  const validFrom = Math.max(
    zone.startTime,
    zone.activeFromTime ?? zone.startTime,
    zone.confirmationTime ?? zone.startTime,
  );
  const midline = (zone.top + zone.bottom) / 2;
  const wide = goldScalpingZoneWidthPips(zone) >= 60;
  const requiredDirection = zone.isBuy ? 'bullish' : 'bearish';
  const patternAt = createEngulfingPatternDetector(candles, { zone, validFrom });
  for (let endIndex = 0; endIndex < candles.length; endIndex += 1) {
    const candle = candles[endIndex];
    if (candle.complete === false || candle.time < validFrom) continue;
    const pattern = patternAt(endIndex);
    if (!pattern || pattern.direction !== requiredDirection
      || !isGoldScalpingEngulfingType(pattern.type)
      || !goldScalpingConfirmationWickPasses(candle, pattern.direction)) continue;
    const range = candle.high - candle.low;
    if (!(range > 0) || Math.abs(candle.close - candle.open) / range + 1e-9 < .6) continue;
    const seconds = signalTimeframe === 'M1' ? 60 : 300;
    const patternCandles = candles.slice(pattern.startIndex, pattern.endIndex + 1);
    if (patternCandles.some((c, i) => c.complete === false
      || i > 0 && c.time !== patternCandles[i - 1].time + seconds)) continue;
    const depthTouched = patternCandles.some(c => c.time > zone.startTime && c.time >= validFrom
      && c.low <= zone.top && c.high >= zone.bottom
      && (!wide || (zone.isBuy ? c.low <= midline : c.high >= midline)));
    if (!depthTouched || !isNepalTradingTime(candle.time + seconds)) continue;
    if (h1Candles && (typeof h1Candles === 'function' ? h1Candles(candle.time + seconds)
      : goldScalpingH1TrendAt(h1Candles, candle.time + seconds)) !== requiredDirection) continue;
    return {
      type: pattern.type,
      direction: pattern.direction,
      time: candle.time,
      candleCount: pattern.candleCount,
      timeframe: signalTimeframe,
    };
  }
  return undefined;
}

function goldZoneAvailableAt(zone: StructureZone, at: number): boolean {
  return zone.active && zone.status === 'valid'
    && Math.max(zone.startTime, zone.activeFromTime ?? 0, zone.confirmationTime ?? 0) <= at;
}

/** Any active, valid H1 area takes priority over its overlapping M15 area. */
export function goldScalpingHigherZoneOverlap(zone: StructureZone, zoneTimeframe: TradeTimeframe,
  h1Zones: readonly StructureZone[], at: number): boolean {
  return zoneTimeframe === 'M15' && h1Zones.some(higher => goldZoneAvailableAt(higher, at)
    && higher.bottom <= zone.top && higher.top >= zone.bottom);
}

/** Nearest opposing zone's facing edge, frozen from information available at entry planning. */
export function goldScalpingOpposingTarget(zone: StructureZone, zoneTimeframe: TradeTimeframe,
  zones: readonly StructureZone[], entry: number, at: number): TradeLevels['zoneTarget'] {
  return zones.filter(z => z.id !== zone.id && z.isBuy !== zone.isBuy
    && goldZoneAvailableAt(z, at) && (zone.isBuy ? z.top >= entry : z.bottom <= entry))
    .map(z => ({ id: z.id, timeframe: zoneTimeframe, bottom: z.bottom, top: z.top,
      price: zone.isBuy ? Math.max(entry, z.bottom) : Math.min(entry, z.top), knownAt: at }))
    .sort((a, b) => Math.abs(a.price - entry) - Math.abs(b.price - entry) || a.id.localeCompare(b.id))[0];
}

/** Alternating M15 turns, confirmed by a later close through the extreme
 * candle's opposite edge. Inside candles and unconfirmed wicks are not turns. */
export function abhi15OneM15Turns(candles: readonly StructureCandle[], at: number) {
  const known = [...new Map(candles.filter(c => c.complete !== false && c.time + 900 <= at)
    .map(c => [c.time, c])).values()].sort((a, b) => a.time - b.time);
  const turns: { kind: 'price-low' | 'price-high'; candle: StructureCandle; confirmationCandle: StructureCandle }[] = [];
  let low: StructureCandle | undefined, high: StructureCandle | undefined;
  let leg: 'up' | 'down' | undefined;
  for (const c of known) {
    if (![c.time, c.open, c.high, c.low, c.close].every(Number.isFinite)
      || c.time <= 0 || c.low <= 0 || c.high < Math.max(c.open, c.close, c.low)
      || c.low > Math.min(c.open, c.close, c.high)) {
      low = high = undefined; leg = undefined; continue;
    }
    // Equal extremes retain the latest candle of the base.
    if (!low || c.low <= low.low) low = c;
    if (!high || c.high >= high.high) high = c;
    if (leg !== 'up' && c.time > low.time && c.close > low.high) {
      turns.push({ kind: 'price-low', candle: low, confirmationCandle: c });
      leg = 'up'; high = c;
    } else if (leg !== 'down' && c.time > high.time && c.close < high.low) {
      turns.push({ kind: 'price-high', candle: high, confirmationCandle: c });
      leg = 'down'; low = c;
    }
  }
  return turns;
}

/** Prefer an opposing M15 zone beyond 3R; confirmed turns are a fallback only. */
export function abhi15OneTp2Target(zone: StructureZone, zones: readonly StructureZone[],
  m15Candles: readonly StructureCandle[], entry: number, stopLoss: number, at: number): TradeLevels['zoneTarget'] {
  const sign = zone.isBuy ? 1 : -1, risk = sign * (entry - stopLoss);
  if (!(risk > 0) || !Number.isFinite(risk) || !Number.isFinite(entry) || !Number.isFinite(at)) return;
  const eligible = (price: number) => Number.isFinite(price) && price > 0
    && sign * (price - entry) - 3 * risk > 1e-8;
  const targets: NonNullable<TradeLevels['zoneTarget']>[] = zones.filter(z => z.id !== zone.id
    && z.isBuy !== zone.isBuy && goldZoneAvailableAt(z, at)
    && (z.invalidatedAt === undefined || z.invalidatedAt > at))
    .map(z => ({ id: z.id, timeframe: 'M15' as const, bottom: z.bottom, top: z.top,
      price: zone.isBuy ? z.bottom : z.top, knownAt: at, kind: 'zone' as const }))
    .filter(target => eligible(target.price));
  if (targets.length) {
    return targets.sort((a, b) => Math.abs(a.price - entry) - Math.abs(b.price - entry)
      || a.id.localeCompare(b.id))[0];
  }
  for (const { candle, confirmationCandle, kind } of abhi15OneM15Turns(m15Candles, at)) {
    if (kind !== (zone.isBuy ? 'price-high' : 'price-low')) continue;
    const price = zone.isBuy ? candle.high : candle.low;
    if (!eligible(price)) continue;
    targets.push({ id: `M15:${kind}:${candle.time}:${price}`, timeframe: 'M15',
      bottom: price, top: price, price, knownAt: at, kind,
      candle: { ...candle, complete: true }, confirmationCandle: { ...confirmationCandle, complete: true } });
  }
  return targets.sort((a, b) => Math.abs(a.price - entry) - Math.abs(b.price - entry)
    || Number(a.kind !== 'zone') - Number(b.kind !== 'zone')
    || (b.candle?.time ?? 0) - (a.candle?.time ?? 0) || a.id.localeCompare(b.id))[0];
}

export interface GoldScalpingSetupWick {
  price: number;
  time: number;
  rangeStartTime: number;
  rangeEndTime: number;
  visitStartTime: number;
  candleCount: number;
}

/** M15/M1 stop range: current zone visit through completed engulfing confirmation. */
export function goldScalpingSetupWick(
  zone: StructureZone, candles: readonly StructureCandle[], signal: EngulfingTradeSignal,
): GoldScalpingSetupWick | undefined {
  if (signal.timeframe !== 'M1' || !isGoldScalpingEngulfingType(signal.type)) return;
  const lowerBound = (time: number) => {
    let lo = 0, hi = candles.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (candles[mid].time < time) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const firstEligibleTime = Math.max(zone.startTime + 60,
    zone.activeFromTime ?? zone.startTime, zone.confirmationTime ?? zone.startTime);
  const begin = lowerBound(firstEligibleTime), end = lowerBound(signal.time);
  const patternStart = end - signal.candleCount + 1;
  if (candles[end]?.time !== signal.time || begin > end || patternStart < 0) return;
  let visitStart: number | undefined;
  let resetKnown = candles[begin]?.time === firstEligibleTime, visitKnown = false;
  for (let i = begin; i <= end; i++) {
    const candle = candles[i];
    if (candle.complete === false) return;
    if (i > begin && candle.time !== candles[i - 1].time + 60) {
      resetKnown = false;
      visitKnown = false;
    }
    const away = zone.isBuy ? candle.low > zone.top : candle.high < zone.bottom;
    // Keep stop-side excursions and the entire engulfing formation in the range.
    if (away && candle.time < candles[patternStart].time) {
      visitStart = undefined;
      resetKnown = true;
      visitKnown = false;
      continue;
    }
    if (visitStart === undefined && candle.low <= zone.top && candle.high >= zone.bottom) {
      visitStart = i;
      visitKnown = resetKnown;
    }
  }
  // A truncated visit or a missing minute cannot establish its extreme wick.
  if (visitStart === undefined || !visitKnown) return;
  const start = Math.min(visitStart, patternStart);
  let extreme = candles[start];
  for (let i = start; i <= end; i++) {
    const candle = candles[i];
    if (candle.complete === false || !Number.isFinite(candle.high) || !Number.isFinite(candle.low)
      || candle.low > candle.high || i > start && candle.time !== candles[i - 1].time + 60) return;
    if (zone.isBuy ? candle.low < extreme.low : candle.high > extreme.high) extreme = candle;
  }
  return { price: zone.isBuy ? extreme.low : extreme.high, time: extreme.time,
    rangeStartTime: candles[start].time, rangeEndTime: signal.time,
    visitStartTime: candles[visitStart].time, candleCount: end - start + 1 };
}

/** Wick-based SL stays fixed; a limit entry caps the total risk distance at 50 pips. */
export function goldScalpingEntryLevels(zone: StructureZone, zoneTimeframe: TradeTimeframe,
  candles: StructureCandle[], signal: EngulfingTradeSignal,
  exitMode?: TradeLevels['zoneExitMode'],
  context?: { opposingZones: readonly StructureZone[]; h1Zones: readonly StructureZone[];
    m15Candles?: readonly StructureCandle[] }): TradeLevels | undefined {
  if (!isGoldScalpingEntryZoneAllowed(zone)
    || signal.choch && !isGoldScalpingEntryZoneAllowed({ name: signal.choch.zoneName })) return;
  const rule = goldScalpingTradeRule(zoneTimeframe, signal.timeframe as 'M1' | 'M5');
  const seconds = signal.timeframe === 'M1' ? 60 : 300;
  const next = candles.find(c => c.time === signal.time + seconds);
  if (!rule || goldScalpingCandleTimeframe(zoneTimeframe, goldScalpingZoneWidthPips(zone)) !== signal.timeframe
    || !next || !isNepalTradingTime(next.time)) return;
  const patternEnd = candles.findIndex(c => c.time === signal.time);
  if (patternEnd < signal.candleCount - 1 || !isGoldScalpingEngulfingType(signal.type)) return;
  const pattern = candles.slice(patternEnd - signal.candleCount + 1, patternEnd + 1);
  if (pattern.some(c => c.complete === false)) return;
  const abhi15One = zoneTimeframe === 'M15' && signal.timeframe === 'M1';
  const setupWick = abhi15One ? goldScalpingSetupWick(zone, candles, signal) : undefined;
  if (abhi15One && !setupWick) return;
  const wick = setupWick?.price
    ?? (zone.isBuy ? Math.min(...pattern.map(c => c.low)) : Math.max(...pattern.map(c => c.high)));
  const stop = wick + (zone.isBuy ? -1 : 1) * rule.stopBufferPips * TRADE_PIP_SIZE;
  if ((zone.isBuy ? 1 : -1) * (next.open - stop) <= 0) return;
  const sign = zone.isBuy ? 1 : -1;
  const immediate = sign * (next.open - stop) <= 50 * TRADE_PIP_SIZE + 1e-9;
  const price = immediate ? next.open : stop + sign * 50 * TRADE_PIP_SIZE;
  const risk = sign * (price - stop);
  let target = price + sign * 3 * risk;
  let zoneTarget: TradeLevels['zoneTarget'];
  if (isGoldZoneTargetExitMode(exitMode)) {
    if (!context || goldScalpingHigherZoneOverlap(zone, zoneTimeframe, context.h1Zones, next.time)) return;
    zoneTarget = goldScalpingOpposingTarget(zone, zoneTimeframe, context.opposingZones, price, next.time);
    if (!zoneTarget || sign * (zoneTarget.price - price) + 1e-8 < 3 * risk) return;
    // TP2 selection must never expand or suppress the original entry qualification.
    if (abhi15One && context.m15Candles !== undefined) {
      zoneTarget = abhi15OneTp2Target(zone, context.opposingZones, context.m15Candles, price, stop, next.time) ?? zoneTarget;
    }
    target = zoneTarget.price;
  }
  const trade: TradeLevels = { entry: price, stopLoss: stop, takeProfit: target,
    riskFree: price + sign * (exitMode === 'HALF_3R_ZONE' ? 3 : 1) * risk,
    riskPips: Math.round(risk / TRADE_PIP_SIZE * 100) / 100, rewardRisk: sign * (target - price) / risk,
    riskFreeEnabled: exitMode === 'STAGED_1R_3R_ZONE', pendingAtCreation: !immediate, status: immediate ? 'active' : 'pending',
    filledAt: immediate ? next.time : undefined, calculatedAt: next.time, signal,
    zoneRiskMultiplier: goldScalpingRiskAllocation(zone, next.time), zoneExitMode: exitMode, zoneTarget,
    zoneEntry: { id: zone.id, name: zone.name, timeframe: zoneTimeframe, bottom: zone.bottom, top: zone.top, startTime: zone.startTime, knownAt: next.time, choch: signal.choch } };
  return exitMode ? resolveGoldScalpingTrade(trade, candles) : trade;
}

/** Versioned exits retain historical management; staged entries protect at 1R. */
function resolveGoldZoneTargetTrade(trade: TradeLevels, candles: readonly StructureCandle[]): TradeLevels {
  const sign = trade.signal.direction === 'bullish' ? 1 : -1;
  const risk = sign * (trade.entry - trade.stopLoss);
  if (!(risk > 0)) return trade;
  const seconds = trade.signal.timeframe === 'M1' ? 60 : 300;
  const firstTarget = trade.entry + sign * 3 * risk;
  const staged = trade.zoneExitMode === 'STAGED_1R_3R_ZONE';
  const oneR = trade.entry + sign * risk;
  const bars = candles.filter(b => b.time >= trade.calculatedAt);
  const run = (path: 'HL' | 'LH') => {
    let filled = !trade.pendingAtCreation, filledAt = filled ? trade.calculatedAt : undefined;
    let partial = false, atThreeR = false, net = 0, remaining = 1, end: number | undefined, cancelled = false;
    let result: TradeLevels['result'];
    let stageAt: number | undefined;
    const close = (p: number, fraction: number) => { net += fraction * sign * (p - trade.entry) / risk; remaining -= fraction; };
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      if (b.time !== (i ? bars[i - 1].time + seconds : trade.calculatedAt)) break;
      // A forming candle supplies only its opening price, never its unfinished range.
      const visit = (p: number, opening = false) => {
        if (!filled) {
          if (!isNepalTradingTime(b.time) || sign * (p - trade.takeProfit) >= -1e-9) {
            cancelled = true; end = b.time; return;
          }
          if (sign * (p - trade.entry) > 1e-9) return;
          filled = true; filledAt = b.time;
        }
        const stop = staged && partial ? trade.entry : trade.stopLoss;
        if (sign * (p - stop) <= 1e-9) {
          close(opening ? p : stop, remaining); result = staged && partial ? 'rf' : 'sl'; end = b.time; return;
        }
        if (staged && !partial && sign * (p - oneR) >= -1e-9) { close(oneR, .5); partial = true; stageAt = opening ? b.time : b.time + seconds; }
        if (staged && !atThreeR && sign * (p - firstTarget) >= -1e-9) { close(firstTarget, .3); atThreeR = true; stageAt = opening ? b.time : b.time + seconds; }
        if (!staged && !partial && sign * (trade.takeProfit - firstTarget) > 1e-8
          && sign * (p - firstTarget) >= -1e-9) { close(firstTarget, .5); partial = true; }
        if (sign * (p - trade.takeProfit) >= -1e-9) {
          close(trade.takeProfit, remaining); result = 'tp'; end = b.time; return;
        }
      };
      visit(b.open, true);
      if (b.complete === false) break;
      const points = path === 'HL' ? [b.open, b.high, b.low, b.close] : [b.open, b.low, b.high, b.close];
      for (let j = 1; j < points.length && !cancelled && !result; j++) {
        const a = points[j - 1], z = points[j];
        const levels = [trade.entry, trade.stopLoss, ...(staged ? [oneR] : []), firstTarget, trade.takeProfit]
          .filter(p => p >= Math.min(a, z) && p <= Math.max(a, z)).sort((x, y) => z >= a ? x - y : y - x);
        for (const p of [...levels, z]) { visit(p); if (cancelled || result) break; }
      }
      if (cancelled || result) break;
    }
    return { filled, filledAt, partial, atThreeR, stageAt, net, remaining, result, end, cancelled };
  };
  const hl = run('HL'), lh = run('LH');
  const uncertain = hl.filledAt !== lh.filledAt || hl.result !== lh.result || hl.end !== lh.end
    || hl.cancelled !== lh.cancelled || hl.partial !== lh.partial || hl.atThreeR !== lh.atThreeR || Math.abs(hl.net - lh.net) > 1e-8;
  const result = uncertain ? undefined : hl.result;
  return { ...trade, result, filledAt: uncertain ? undefined : hl.filledAt,
    resolvedAt: !uncertain ? hl.end : undefined, zoneOutcomeUncertain: uncertain,
    status: uncertain ? 'pending' : hl.cancelled ? 'closed' : result === 'tp' ? 'tp-hit'
      : result === 'sl' ? 'sl-hit' : result === 'rf' ? 'risk-free' : hl.filled ? 'active' : 'pending',
    riskFreeEnabled: staged, realizedReturnR: result ? hl.net : undefined,
    zoneExitStage: !uncertain && staged && hl.partial ? hl.atThreeR ? 'TP1' : 'RF' : undefined,
    zoneExitStageAt: !uncertain && hl.stageAt === lh.stageAt ? hl.stageAt : undefined };
}

/** Compare both OHLC paths; unknown ordering or missing bars never becomes a chart win. */
export function resolveGoldScalpingTrade(trade: TradeLevels, candles: readonly StructureCandle[]): TradeLevels {
  if (isGoldZoneTargetExitMode(trade.zoneExitMode)) return resolveGoldZoneTargetTrade(trade, candles);
  if (!trade.zoneExitMode || trade.filledAt === undefined) return trade;
  const sign = trade.signal.direction === 'bullish' ? 1 : -1;
  const risk = sign * (trade.entry - trade.stopLoss);
  if (!(risk > 0)) return trade;
  const seconds = trade.signal.timeframe === 'M1' ? 60 : 300;
  const bars = candles.filter(c => c.time >= trade.filledAt!);
  const run = (path: 'HL' | 'LH') => {
    let partial = false, remaining = 1, net = 0, end: number | undefined;
    let result: TradeLevels['result'];
    const close = (price: number, fraction: number) => {
      net += fraction * sign * (price - trade.entry) / risk; remaining -= fraction;
    };
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      if (b.time !== (i ? bars[i - 1].time + seconds : trade.filledAt)) break;
      if (b.complete === false) break;
      const visit = (price: number, gap = false) => {
        const r = sign * (price - trade.entry) / risk;
        if (r <= (partial ? 0 : -1) + 1e-9) {
          close(gap ? price : partial ? trade.entry : trade.stopLoss, remaining);
          result = partial ? 'rf' : 'sl'; return;
        }
        if (!partial && trade.zoneExitMode === 'HALF_1R_BE' && r >= 1 - 1e-9) {
          close(trade.riskFree, .5); partial = true;
        }
        if (r >= 3 - 1e-9) { close(trade.takeProfit, remaining); result = 'tp'; }
      };
      visit(b.open, true);
      if (remaining > 1e-9) {
        const points = path === 'HL' ? [b.open, b.high, b.low, b.close] : [b.open, b.low, b.high, b.close];
        for (let j = 1; j < points.length && remaining > 1e-9; j++) {
          const from = points[j - 1], to = points[j];
          // Include entry as a possible stop even before the partial is reached on this segment.
          const levels = [trade.stopLoss, trade.entry, trade.riskFree, trade.takeProfit]
            .filter(p => p >= Math.min(from, to) && p <= Math.max(from, to))
            .sort((a, b) => to >= from ? a - b : b - a);
          for (const p of [...levels, to]) { visit(p); if (remaining <= 1e-9) break; }
        }
      }
      if (remaining <= 1e-9) { end = b.time; break; }
    }
    return { result, net, remaining, end, partial };
  };
  const hl = run('HL'), lh = run('LH');
  const uncertain = hl.result !== lh.result || hl.end !== lh.end || Math.abs(hl.net - lh.net) > 1e-8
    || hl.partial !== lh.partial;
  const result = uncertain ? undefined : hl.result;
  return { ...trade, result, resolvedAt: result ? hl.end : undefined,
    status: result === 'tp' ? 'tp-hit' : result === 'sl' ? 'sl-hit'
      : result === 'rf' ? 'risk-free' : !uncertain && hl.partial ? 'risk-free' : 'active',
    riskFreeEnabled: trade.zoneExitMode === 'HALF_1R_BE', zoneOutcomeUncertain: uncertain,
    realizedReturnR: result ? hl.net : undefined };
}

/** A single chronological portfolio is shared by the two direct engulfing routes. */
export function selectGoldScalpingPortfolio<T extends { zone: StructureZone;
  zoneTimeframe: TradeTimeframe; trade: TradeLevels }>(candidates: readonly T[]): T[] {
  const used = new Set<string>(), selected: T[] = [];
  let occupiedUntil = -Infinity;
  for (const row of [...candidates].sort((a, b) => a.trade.calculatedAt - b.trade.calculatedAt)) {
    const key = `${row.zoneTimeframe}:${row.zone.id}`;
    if (used.has(key) || row.trade.calculatedAt <= occupiedUntil) continue;
    used.add(key); selected.push(row);
    occupiedUntil = row.trade.resolvedAt === undefined ? Infinity
      : row.trade.resolvedAt + (row.trade.signal.timeframe === 'M1' ? 60 : 300) - 1;
  }
  return selected;
}

/** Keep saved scalp arrows only when the loaded candles still confirm that reversal. */
export function savedGoldScalpMatchesReversal(
  record: {
    id: string;
    source: string;
    tradeStyle?: string;
    zoneTimeframe: TradeTimeframe;
    signalAt?: number;
    engulfingType: string;
    zoneEntry?: TradeLevels['zoneEntry'];
  },
  sourceZones: readonly StructureZone[] | undefined,
  signalCandles: readonly StructureCandle[] | undefined,
): boolean {
  const prefix = `GOLD_SCALP:${record.zoneTimeframe}:`;
  if (record.tradeStyle !== 'SCALPING' || record.source !== 'ENGULFING'
    || !record.id.startsWith(prefix) || record.signalAt === undefined) return true;
  if (!sourceZones || !signalCandles?.some((candle) => candle.time === record.signalAt)) return true;
  const signalPosition = record.id.lastIndexOf(`:${record.signalAt}:`);
  if (signalPosition <= prefix.length) return false;
  const zoneId = record.id.slice(prefix.length, signalPosition);
  const zone = sourceZones.find((candidate) => candidate.id === zoneId);
  if (!zone) return false;
  const proof = record.zoneEntry?.choch;
  if (proof) {
    const timeframe = goldScalpingCandleTimeframe(record.zoneTimeframe, goldScalpingZoneWidthPips(zone));
    if (!timeframe || proof.time >= record.signalAt) return false;
    const signal = findGoldScalpingReversalSignal({ ...zone, id: proof.zoneId,
      bottom: proof.bottom, top: proof.top, startTime: proof.time,
      activeFromTime: proof.time + (timeframe === 'M1' ? 60 : 300), confirmationTime: undefined,
      invalidatedAt: undefined }, record.zoneTimeframe,
    signalCandles.filter(c => c.time <= record.signalAt!));
    return signal?.time === record.signalAt && signal.type === record.engulfingType;
  }
  const signal = findGoldScalpingReversalSignal(
    zone.invalidatedAt !== undefined && zone.invalidatedAt > record.signalAt
      ? { ...zone, active: true, status: 'valid' } : zone, record.zoneTimeframe,
    signalCandles.filter((candle) => candle.time <= record.signalAt!),
  );
  return signal?.time === record.signalAt && signal.type === record.engulfingType;
}
