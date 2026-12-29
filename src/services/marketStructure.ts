import type { SeriesMarker, UTCTimestamp } from 'lightweight-charts';

export interface StructureCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  complete?: boolean;
}

function hasFullBodyClosedBeyond(
  candle: StructureCandle,
  level: number,
  direction: 'up' | 'down',
): boolean {
  if (candle.complete === false) return false;
  return direction === 'up'
    ? Math.min(candle.open, candle.close) > level
    : Math.max(candle.open, candle.close) < level;
}

export type ChochClass = 'pending' | 'valid' | 'air' | 'vip';
export type DoubleChochStatus = 'pending' | 'valid';
export type DoubleChochOriginClass = ChochClass;
export type FibBand = '0.5-0.618' | '0.71-0.79' | 'deep' | 'DB/DT';
export type EngulfingType = 'T1' | 'T2' | 'T3' | 'T4';
export type EngulfingDirection = 'bullish' | 'bearish';

export interface EngulfingPattern {
  type: EngulfingType;
  direction: EngulfingDirection;
  candleCount: number;
  startIndex: number;
  endIndex: number;
}

export interface VipSupportContext {
  timeframe: string;
  zones: StructureZone[];
}

export interface StructureZone {
  id: string;
  name: 'TJL1' | 'TJL2' | 'QML' | 'QML A+' | 'QML A++' | 'SBR' | 'RBS' | 'DT' | 'DB' | 'DBD' | 'DTD' | 'ISS L3' | 'ISS L4' | 'Internal QML' | 'Internal QML A+' | 'Internal QML A++' | 'Internal DBD' | 'Internal DTD' | 'Internal SBR' | 'Internal RBS' | 'Internal DT' | 'Internal DB' | 'Internal TJL1' | 'Internal TJL2' | 'SUPPLY' | 'DEMAND';
  category: 'mg' | 'iss' | 'internal' | 'supplyDemand';
  isBuy: boolean;
  startTime: number;
  endTime: number;
  activeFromTime?: number;
  top: number;
  bottom: number;
  active: boolean;
  status: 'pending' | 'valid' | 'rejected' | 'invalidated' | 'superseded';
  // TJL1 confirmation is evaluated on the mapped higher timeframe. Before its
  // first higher-timeframe candle closes, normal invalidation is paused.
  tjl1ConfirmationAttempts?: number;
  confirmationTime?: number;
  confirmationWindowCloseTime?: number;
  // A confirmed TJL1 invalidates only through the side that faces its paired
  // TJL2, rather than from a hard-coded buy/sell side.
  invalidationDirection?: 'up' | 'down';
  // TJL1 and TJL2 created by the same BOS share this timestamp. It lets the
  // TJL1 FIB anchor to its current paired TJL2 even when that pivot is newer.
  tjlPairTime?: number;
  // Major Liquidity includes DBD/DTD and the second structure's TJL2 when the
  // first structure's TJL2 was swept or covered by at least 60% before the second BOS. Its trade
  // eligibility is independent from every FIB confluence layer.
  majorLiquidity?: boolean;
  majorLiquiditySourceZoneId?: string;
  majorLiquiditySweepTime?: number;
  majorLiquidityCoverageTime?: number;
  majorLiquidityBosTime?: number;
  invalidatedAt?: number;
  structureResetAt?: number;
  // A newer same-direction mapped-confirmation zone replaces an older one that
  // was still pending. Supersession is structural, so it cannot later revive.
  supersededAt?: number;
  tapTime?: number;
  tapBarsAgo?: number;
  lastTapTime?: number;
  lastTapBarsAgo?: number;
  tapCount?: number;
  // Zones converted/created by one CHoCH share this classification. It affects
  // trade eligibility only; normal zone invalidation continues unchanged.
  chochClass?: ChochClass;
  m15H1ChochClosePending?: boolean;
  tradeable?: boolean;
  chochTime?: number;
  chochConfirmationTime?: number;
  vipSupportTimeframe?: string;
  vipSupportZone?: StructureZone['name'];
  vipSupportTapTime?: number;
  confirmationRouteDisabled?: boolean;
  doubleChochStatus?: DoubleChochStatus;
  doubleChochOriginClass?: DoubleChochOriginClass;
  doubleChochTime?: number;
  doubleChochConfirmationTime?: number;
  doubleChochConfirmationDirection?: 'up' | 'down';
  // FIB is an independent confluence layer. It never creates, validates, or
  // invalidates a structure zone.
  fibRelevant?: boolean;
  fibBand?: FibBand;
  fibStatus?: 'a-plus' | 'not-valid';
  // A deep setup remains usable until a completed candle is entirely beyond
  // 0.79 toward the origin, including its wicks. Touching 0.79 remains valid.
  fibDeepInvalidatedAt?: number;
  // Anchors for the visible Fibonacci retracement overlay. The originating
  // structure price is level 1 and the completed move extreme is level 0.
  fibSourceTime?: number;
  fibSourcePrice?: number;
  fibZeroTime?: number;
  fibZeroPrice?: number;
  // Completed ISS anchors. Its FIB runs from Point 0 to Point 5 and keeps
  // extending level 0 when continuation makes a newer extreme.
  issPoint0Time?: number;
  issPoint0Price?: number;
  issPoint5Time?: number;
  issPoint5Price?: number;
  issDirection?: 'bullish' | 'bearish';
  issCompletionTime?: number;
  // Exact 0.5 retracement used as the minimum engulfing-pattern gate. A zone
  // can be A+ from band overlap, but at least one candle in the confirmed
  // engulfing sequence must trade through this price.
  fibLevel50?: number;
  // The first confirmed, direction-matching engulfing pattern that touches
  // this active zone. Primary FIB setups additionally require the pattern to
  // touch 0.5; a valid deep-discount setup qualifies from its own zone.
  engulfingType?: EngulfingType;
  engulfingDirection?: EngulfingDirection;
  engulfingTime?: number;
  engulfingCandleCount?: number;
  // Optional higher-timeframe fallback used only when this zone has no
  // qualifying engulfing on the chart timeframe. Keep its source explicit so
  // it can never be mistaken for a native-timeframe signal.
  fallbackEngulfingType?: EngulfingType;
  fallbackEngulfingDirection?: EngulfingDirection;
  fallbackEngulfingTime?: number;
  fallbackEngulfingCandleCount?: number;
  fallbackEngulfingTimeframe?: string;
  // Direction-matched confluence from the active 4H Swing FIB. This is kept
  // separate from the zone's own FIB classification so both can coexist.
  swingFibBand?: Extract<FibBand, '0.5-0.618' | '0.71-0.79'>;
  swingFibStatus?: 'a-plus';
  swingEngulfingType?: EngulfingType;
  swingEngulfingDirection?: EngulfingDirection;
  swingEngulfingTime?: number;
  swingEngulfingCandleCount?: number;
  // Independent 1H swing confluence for M15 TJL1/TJL2 after a M15 CHoCH.
  h1SwingFibBand?: Extract<FibBand, '0.5-0.618' | '0.71-0.79'>;
  h1SwingFibStatus?: 'aligned';
  h1SwingSourcePrice?: number;
  h1SwingZeroPrice?: number;
  h1SwingEngulfingType?: EngulfingType;
  h1SwingEngulfingDirection?: EngulfingDirection;
  h1SwingEngulfingTime?: number;
  h1SwingEngulfingCandleCount?: number;
  // Direction-matched confluence from the current 9:15 Nepal Day FIB.
  dayFibBand?: Extract<FibBand, '0.5-0.618' | '0.71-0.79'>;
  dayFibStatus?: 'a-plus';
  dayEngulfingType?: EngulfingType;
  dayEngulfingDirection?: EngulfingDirection;
  dayEngulfingTime?: number;
  dayEngulfingCandleCount?: number;
  // A native M1 QML whose originating pivot is the high or low of its broker
  // daily session. It keeps the underlying QML name for structure logic while
  // the UI and execution payload expose the agreed 1MG QML label.
  oneMinuteGenesisQml?: 'day-high' | 'day-low';
}

type ChochMetadata = Pick<StructureZone,
  'chochClass' | 'tradeable' | 'chochTime' | 'chochConfirmationTime'
  | 'vipSupportTimeframe' | 'vipSupportZone' | 'vipSupportTapTime'
  | 'confirmationRouteDisabled' | 'm15H1ChochClosePending'>;

export function applySingleChochMetadataToZone(
  zone: StructureZone,
  context: ChochMetadata,
): void {
  if (zone.name === 'DB' || zone.name === 'DT') {
    // The new extreme is already a completed same-timeframe structure zone.
    // Retain its CHoCH origin for FIB anchoring. A newly formed M15 CHoCH
    // still waits for its mapped H1 close before this extreme can trade.
    zone.chochTime = context.chochTime;
    zone.chochClass = context.m15H1ChochClosePending ? 'pending' : undefined;
    zone.tradeable = context.m15H1ChochClosePending ? false : undefined;
    zone.m15H1ChochClosePending = context.m15H1ChochClosePending;
    zone.chochConfirmationTime = undefined;
    zone.vipSupportTimeframe = undefined;
    zone.vipSupportZone = undefined;
    zone.vipSupportTapTime = undefined;
    zone.confirmationRouteDisabled = undefined;
    return;
  }
  Object.assign(zone, context);
}

type DoubleChochMetadata = Pick<StructureZone,
  'doubleChochStatus' | 'doubleChochOriginClass' | 'doubleChochTime'
  | 'doubleChochConfirmationTime' | 'doubleChochConfirmationDirection' | 'tradeable'
  | 'confirmationRouteDisabled'>;

export interface StructureLine {
  id: string;
  type: 'swing' | 'bos' | 'choch' | 'iss' | 'internal-swing' | 'internal-bos' | 'internal-choch';
  direction: 'bullish' | 'bearish';
  fromTime: number;
  fromPrice: number;
  toTime: number;
  toPrice: number;
  label?: string;
}

export const DISABLED_HIGHER_TIMEFRAME_CONFIRMATION = -1;

export type IssMarker = SeriesMarker<UTCTimestamp> & {
  // The precise wave vertex. Rendering from this value keeps the label tied to
  // the ISS line through every zoom level instead of inferring a candle wick.
  pivotPrice?: number;
};

export interface MarketStructureResult {
  markers: SeriesMarker<UTCTimestamp>[];
  issMarkers: IssMarker[];
  internalMarkers: SeriesMarker<UTCTimestamp>[];
  engulfingMarkers: SeriesMarker<UTCTimestamp>[];
  zones: StructureZone[];
  lines: StructureLine[];
  trend: 'bullish' | 'bearish' | 'neutral';
  genesis?: { time: number; price: number };
}

interface StructurePoint {
  index: number;
  time: number;
  price: number;
}

const HOUR_SECONDS = 60 * 60;
const DAY_SECONDS = 24 * HOUR_SECONDS;
const WEEK_SECONDS = 7 * DAY_SECONDS;
const newYorkDaylightByYear = new Map<number, { start: number; end: number }>();
const forexSessionStarts = new Map<number, number>();

function newYorkUtcOffsetSeconds(timestamp: number): number {
  const date = new Date(timestamp * 1000);
  const year = date.getUTCFullYear();
  let daylight = newYorkDaylightByYear.get(year);
  if (!daylight) {
    const marchFirst = new Date(Date.UTC(year, 2, 1));
    const novemberFirst = new Date(Date.UTC(year, 10, 1));
    const secondSundayInMarch = 8 + ((7 - marchFirst.getUTCDay()) % 7);
    const firstSundayInNovember = 1 + ((7 - novemberFirst.getUTCDay()) % 7);
    daylight = { start: Date.UTC(year, 2, secondSundayInMarch, 7) / 1000,
      end: Date.UTC(year, 10, firstSundayInNovember, 6) / 1000 };
    newYorkDaylightByYear.set(year, daylight);
    if (newYorkDaylightByYear.size > 64) newYorkDaylightByYear.delete(newYorkDaylightByYear.keys().next().value!);
  }
  return timestamp >= daylight.start && timestamp < daylight.end ? -4 * HOUR_SECONDS : -5 * HOUR_SECONDS;
}

function newYorkLocalToUtc(year: number, month: number, day: number, hour: number): number {
  const localAsUtc = Date.UTC(year, month, day, hour) / 1000;
  let timestamp = localAsUtc - newYorkUtcOffsetSeconds(localAsUtc);
  // Re-evaluate at the resulting instant because the initial UTC estimate can
  // sit on the other side of a daylight-saving transition.
  timestamp = localAsUtc - newYorkUtcOffsetSeconds(timestamp);
  return timestamp;
}

function forexSessionDayStart(timestamp: number): number {
  const localTimestamp = timestamp + newYorkUtcOffsetSeconds(timestamp);
  const local = new Date(localTimestamp * 1000);
  let localDate = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 17) / 1000;
  if (localTimestamp < localDate) localDate -= DAY_SECONDS;
  const cached = forexSessionStarts.get(localDate);
  if (cached !== undefined) return cached;
  const date = new Date(localDate * 1000);
  const start = newYorkLocalToUtc(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 17);
  forexSessionStarts.set(localDate, start);
  if (forexSessionStarts.size > 4096) forexSessionStarts.delete(forexSessionStarts.keys().next().value!);
  return start;
}

/**
 * TradingView's OANDA H4, daily, and weekly bars are anchored to the 5 p.m.
 * New York forex session, including its daylight-saving shift. Intraday bars
 * below H4 remain aligned to ordinary Unix/UTC intervals.
 */
export function getConfirmationBucketStart(timestamp: number, confirmationSeconds: number): number {
  if (confirmationSeconds < 4 * HOUR_SECONDS) {
    return Math.floor(timestamp / confirmationSeconds) * confirmationSeconds;
  }

  const sessionStart = forexSessionDayStart(timestamp);
  if (confirmationSeconds === 4 * HOUR_SECONDS) {
    return sessionStart + Math.floor((timestamp - sessionStart) / confirmationSeconds) * confirmationSeconds;
  }
  if (confirmationSeconds === DAY_SECONDS) return sessionStart;
  if (confirmationSeconds === WEEK_SECONDS) {
    const localTimestamp = sessionStart + newYorkUtcOffsetSeconds(sessionStart);
    const local = new Date(localTimestamp * 1000);
    return newYorkLocalToUtc(
      local.getUTCFullYear(),
      local.getUTCMonth(),
      local.getUTCDate() - local.getUTCDay(),
      17,
    );
  }
  return Math.floor(timestamp / confirmationSeconds) * confirmationSeconds;
}

function getConfirmationBucketEnd(bucketStart: number, confirmationSeconds: number): number {
  if (confirmationSeconds !== DAY_SECONDS && confirmationSeconds !== WEEK_SECONDS) {
    return bucketStart + confirmationSeconds;
  }
  const localTimestamp = bucketStart + newYorkUtcOffsetSeconds(bucketStart);
  const local = new Date(localTimestamp * 1000);
  return newYorkLocalToUtc(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate() + (confirmationSeconds === WEEK_SECONDS ? 7 : 1),
    17,
  );
}

function makeMarker(
  candle: StructureCandle,
  text: string,
  position: 'aboveBar' | 'belowBar',
  color: string,
  shape: 'arrowUp' | 'arrowDown' | 'circle' = 'circle',
  size = 0.55,
): SeriesMarker<UTCTimestamp> {
  return { time: candle.time as UTCTimestamp, position, color, shape, text, size };
}

function extreme(
  candles: StructureCandle[],
  from: number,
  to: number,
  kind: 'high' | 'low',
  excludedIndex: number | null = null,
): StructurePoint {
  let selected = Math.max(0, Math.min(from, candles.length - 1));
  const end = Math.max(selected, Math.min(to, candles.length - 1));
  for (let index = selected; index <= end; index += 1) {
    if (index === excludedIndex) continue;
    if (kind === 'high' && candles[index].high > candles[selected].high) selected = index;
    if (kind === 'low' && candles[index].low < candles[selected].low) selected = index;
  }
  return {
    index: selected,
    time: candles[selected].time,
    price: kind === 'high' ? candles[selected].high : candles[selected].low,
  };
}

/**
 * Select the swing extreme once a two-candle retracement is confirmed.
 * The first retracement candle can itself set the final high/low, while the
 * second candle only confirms the retracement and must not move the pivot.
 */
export function selectTwoCandleRetracementPivot(
  candles: StructureCandle[],
  from: number,
  confirmationIndex: number,
  kind: 'high' | 'low',
): StructurePoint {
  return extreme(candles, from, confirmationIndex - 1, kind);
}

function findOrderBlock(candles: StructureCandle[], from: number, to: number, bullish: boolean): number {
  const start = Math.max(from, to - 12);
  for (let index = to - 1; index >= start; index -= 1) {
    const opposite = bullish
      ? candles[index].close < candles[index].open
      : candles[index].close > candles[index].open;
    if (opposite) return index;
  }
  return Math.max(start, to - 1);
}

interface Tjl1ConfirmationOptions {
  confirmationDirection: 'up' | 'down';
  bottom: number;
  top: number;
  formationTime: number;
  sourceBarSeconds: number;
  confirmationBarSeconds?: number;
}

interface ConfirmationBar {
  time: number;
  closeTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  hasFormingSource: boolean;
  sourceCloseVerified: boolean;
}

export function resolveTjl1Confirmation(candles: StructureCandle[], options: Tjl1ConfirmationOptions) {
  return resolveTjl1ConfirmationWithCache(candles, options);
}

// Only reuse aggregates inside one synchronous analysis. A later live-candle
// update (including an in-place edit) must always build fresh aggregates.
function createTjl1ConfirmationResolver(candles: StructureCandle[]) {
  const cache = new Map<number, ConfirmationBar[]>();
  return (options: Tjl1ConfirmationOptions) => resolveTjl1ConfirmationWithCache(candles, options, cache);
}

function resolveTjl1ConfirmationWithCache(
  candles: StructureCandle[],
  options: Tjl1ConfirmationOptions,
  cache?: Map<number, ConfirmationBar[]>,
): Pick<StructureZone, 'status' | 'tjl1ConfirmationAttempts' | 'confirmationTime' | 'confirmationWindowCloseTime'> {
  const confirmationSeconds = options.confirmationBarSeconds;
  if (confirmationSeconds === DISABLED_HIGHER_TIMEFRAME_CONFIRMATION) {
    return { status: 'pending', tjl1ConfirmationAttempts: 0 };
  }
  if (!confirmationSeconds || confirmationSeconds <= options.sourceBarSeconds) {
    return {
      status: 'valid',
      tjl1ConfirmationAttempts: 0,
      confirmationTime: options.formationTime,
      confirmationWindowCloseTime: options.formationTime,
    };
  }

  let bars = cache?.get(confirmationSeconds);
  if (!bars) {
    const grouped = new Map<number, StructureCandle[]>();
    for (const candle of candles) {
      const bucket = getConfirmationBucketStart(candle.time, confirmationSeconds);
      const list = grouped.get(bucket) || [];
      list.push(candle);
      grouped.set(bucket, list);
    }
    bars = [...grouped.entries()]
      .sort(([a], [b]) => a - b)
      .map(([time, list]) => ({
        time,
        closeTime: getConfirmationBucketEnd(time, confirmationSeconds),
        open: list[0].open,
        high: Math.max(...list.map((candle) => candle.high)),
        low: Math.min(...list.map((candle) => candle.low)),
        close: list[list.length - 1].close,
        hasFormingSource: list.some(candle => candle.complete === false),
        sourceCloseVerified: list.length === (getConfirmationBucketEnd(time, confirmationSeconds) - time) / options.sourceBarSeconds
          && list.every((candle, index) => candle.time === time + index * options.sourceBarSeconds && candle.complete === true),
      }));
    cache?.set(confirmationSeconds, bars);
  }

  // Every mapped route accepts a qualifying close at formation itself.
  // The final aggregate needs explicit complete source coverage; a later
  // bucket can establish closure for historical feeds without complete flags.
  const confirmationBars = bars.filter((bar, index) => !bar.hasFormingSource
    && (index < bars.length - 1 || bar.sourceCloseVerified)
    && bar.closeTime >= options.formationTime);
  const firstCompletedBar = confirmationBars[0];
  for (const [index, bar] of confirmationBars.entries()) {
    const bodyLow = Math.min(bar.open, bar.close);
    const bodyHigh = Math.max(bar.open, bar.close);
    const invalidated = options.confirmationDirection === 'up'
      ? bodyHigh < options.bottom
      : bodyLow > options.top;
    if (invalidated) {
      return {
        status: 'rejected',
        tjl1ConfirmationAttempts: index + 1,
        confirmationWindowCloseTime: firstCompletedBar.closeTime,
      };
    }
    const confirmed = options.confirmationDirection === 'up'
      ? bar.close > bar.open && bar.close > options.top
      : bar.close < bar.open && bar.close < options.bottom;
    if (confirmed) {
      return {
        status: 'valid',
        tjl1ConfirmationAttempts: index + 1,
        confirmationTime: bar.closeTime,
        confirmationWindowCloseTime: firstCompletedBar.closeTime,
      };
    }
  }

  return {
    status: 'pending',
    tjl1ConfirmationAttempts: confirmationBars.length,
    confirmationWindowCloseTime: firstCompletedBar?.closeTime,
  };
}

// A close through the structure level can establish the break immediately
// when its own completed mapped HTF candle confirms it. Otherwise retain the
// existing full-body rule. Never borrow confirmation from a later candle.
function createStructureBreakResolver(
  resolveConfirmation: ReturnType<typeof createTjl1ConfirmationResolver>,
  sourceBarSeconds: number,
  confirmationBarSeconds?: number,
) {
  return (candle: StructureCandle, level: number, direction: 'up' | 'down'): boolean => {
    if (hasFullBodyClosedBeyond(candle, level, direction)) return true;
    if (candle.complete === false || !confirmationBarSeconds
      || confirmationBarSeconds <= sourceBarSeconds
      || !(direction === 'up' ? candle.close > level : candle.close < level)) return false;
    const formationTime = candle.time + sourceBarSeconds;
    const confirmation = resolveConfirmation({
      confirmationDirection: direction, bottom: level, top: level,
      formationTime, sourceBarSeconds, confirmationBarSeconds,
    });
    return confirmation.status === 'valid'
      && confirmation.confirmationTime === formationTime;
  };
}

export function doesInvalidateZone(zone: StructureZone, candle: StructureCandle): boolean {
  // No zone can be invalidated by the live candle. Its temporary close can move
  // beyond a boundary before returning inside the zone when the bar completes.
  if (candle.complete === false) return false;

  const bodyLow = Math.min(candle.open, candle.close);
  const bodyHigh = Math.max(candle.open, candle.close);

  if (requiresMappedConfirmation(zone) && zone.invalidationDirection) {
    // TJL1 and ISS Level 3 use the boundary facing their paired Level 2/4.
    // Wick re-entry does not preserve the zone once a completed candle's
    // entire body is outside.
    return zone.invalidationDirection === 'up'
      ? bodyLow > zone.top
      : bodyHigh < zone.bottom;
  }

  // Apply the same completed-body rule to every other MG, ISS, and S/D zone.
  return zone.isBuy
    ? bodyHigh < zone.bottom
    : bodyLow > zone.top;
}

function supersedePendingMappedConfirmationZone(
  zone: StructureZone,
  supersededAt: number,
): boolean {
  if (!zone.active
    || zone.status === 'rejected' || zone.status === 'invalidated' || zone.status === 'superseded') {
    return false;
  }
  // Structure is reconstructed with all loaded candles, so a zone may already
  // carry a future confirmation. It was still pending at replacement time and
  // must not be allowed to revive after the newer TJL1 has superseded it.
  if (zone.confirmationTime !== undefined && zone.confirmationTime <= supersededAt) return false;
  zone.active = false;
  zone.status = 'superseded';
  zone.supersededAt = supersededAt;
  zone.tapTime = undefined;
  zone.tapBarsAgo = undefined;
  return true;
}

export function supersedePendingTjl1(zone: StructureZone, supersededAt: number): boolean {
  const isTjl1 = zone.name === 'TJL1' || zone.name === 'Internal TJL1';
  return isTjl1 && supersedePendingMappedConfirmationZone(zone, supersededAt);
}

export function supersedePendingIssLevel3(
  zone: StructureZone,
  newerZone: StructureZone,
  supersededAt: number,
): boolean {
  if (zone === newerZone || zone.name !== 'ISS L3' || newerZone.name !== 'ISS L3') return false;
  return supersedePendingMappedConfirmationZone(zone, supersededAt);
}

export function rejectPendingIssLevel3OnExternalReset(
  zone: StructureZone,
  resetAt: number,
): boolean {
  if (zone.name !== 'ISS L3' || !zone.active
    || zone.status === 'rejected' || zone.status === 'invalidated' || zone.status === 'superseded') {
    return false;
  }
  // A mapped confirmation must complete strictly before the external CHoCH.
  // A future or same-close confirmation cannot revive the previous structure.
  if (zone.confirmationTime !== undefined && zone.confirmationTime < resetAt) return false;
  zone.active = false;
  zone.status = 'rejected';
  zone.structureResetAt = resetAt;
  zone.tapTime = undefined;
  zone.tapBarsAgo = undefined;
  return true;
}

export function applyIssLevel3Lifecycle(
  zones: StructureZone[],
  sourceBarSeconds: number,
  externalChochTimes: number[],
): void {
  const level3Zones = zones
    .filter((zone) => zone.name === 'ISS L3')
    .sort((first, second) => (
      (first.issCompletionTime ?? first.startTime)
      - (second.issCompletionTime ?? second.startTime)
    ));

  // A new completed ISS establishes the newest structural candidate. Any
  // older ISS L3 that had not confirmed yet is stale, regardless of direction.
  let latestLevel3: StructureZone | undefined;
  for (const level3 of level3Zones) {
    const replacementTime = (level3.issCompletionTime ?? level3.startTime) + sourceBarSeconds;
    if (latestLevel3) supersedePendingIssLevel3(latestLevel3, level3, replacementTime);
    latestLevel3 = level3;
  }

  const sortedExternalChochTimes = [...externalChochTimes].sort((a, b) => a - b);
  for (const level3 of level3Zones) {
    const completionTime = level3.issCompletionTime ?? level3.startTime;
    const resetCandleTime = sortedExternalChochTimes.find((time) => time > completionTime);
    if (resetCandleTime === undefined) continue;
    rejectPendingIssLevel3OnExternalReset(level3, resetCandleTime + sourceBarSeconds);
  }
}

export function markMajorLiquidityZone(zone: StructureZone, bosTime: number): boolean {
  if (!['DBD', 'DTD', 'Internal DBD', 'Internal DTD'].includes(zone.name)) return false;
  zone.majorLiquidity = true;
  zone.majorLiquidityBosTime = bosTime;
  return true;
}

export function isTjl2LiquiditySweep(zone: StructureZone, candle: StructureCandle): boolean {
  if (zone.name !== 'TJL2' || zone.category !== 'mg' || !zone.active
    || zone.status !== 'valid' || candle.complete === false
    || candle.time < (zone.activeFromTime ?? zone.startTime)
    || doesInvalidateZone(zone, candle)) return false;
  // A sweep takes the pivot-side wick while the completed body preserves TJL2.
  return zone.isBuy ? candle.low <= zone.bottom : candle.high >= zone.top;
}

export const TJL2_MAJOR_LIQUIDITY_COVERAGE = 0.6;

export function isTjl2LiquidityCoverage(zone: StructureZone, candle: StructureCandle): boolean {
  if (zone.name !== 'TJL2' || zone.category !== 'mg' || !zone.active
    || zone.status !== 'valid' || candle.complete === false
    || candle.time < (zone.activeFromTime ?? zone.startTime)
    || doesInvalidateZone(zone, candle)
    || !Number.isFinite(zone.top) || !Number.isFinite(zone.bottom)
    || zone.top <= zone.bottom) return false;
  const coveredPrice = zone.isBuy
    ? zone.top - (zone.top - zone.bottom) * TJL2_MAJOR_LIQUIDITY_COVERAGE
    : zone.bottom + (zone.top - zone.bottom) * TJL2_MAJOR_LIQUIDITY_COVERAGE;
  return zone.isBuy ? candle.low <= coveredPrice : candle.high >= coveredPrice;
}

export function promoteTjl2ToMajorLiquidity(
  zone: StructureZone,
  sweptZone: StructureZone,
  qualificationTime: number,
  bosTime: number,
  qualification: 'sweep' | 'coverage' = 'sweep',
): boolean {
  const qualificationStartedAfterSourceFormation = qualificationTime >= (sweptZone.activeFromTime ?? sweptZone.startTime);
  if (zone.name !== 'TJL2' || sweptZone.name !== 'TJL2'
    || zone.category !== 'mg' || sweptZone.category !== 'mg'
    || zone.isBuy !== sweptZone.isBuy || !qualificationStartedAfterSourceFormation
    || qualificationTime >= bosTime) return false;
  zone.majorLiquidity = true;
  zone.majorLiquiditySourceZoneId = sweptZone.id;
  if (qualification === 'sweep') zone.majorLiquiditySweepTime = qualificationTime;
  else zone.majorLiquidityCoverageTime = qualificationTime;
  zone.majorLiquidityBosTime = bosTime;
  return true;
}

function usesMajorLiquidityTradingRules(zone: StructureZone): boolean {
  return zone.majorLiquidity === true
    && (zone.name === 'TJL2' || ['DBD', 'DTD', 'Internal DBD', 'Internal DTD'].includes(zone.name));
}

export function findFirstZoneTapIndex(candles: StructureCandle[], zone: StructureZone): number {
  // Confirmation-controlled zones cannot record a trade tap while pending.
  if (requiresMappedConfirmation(zone) && zone.status !== 'valid') return -1;
  const activeFromTime = zone.activeFromTime ?? zone.startTime;
  return candles.findIndex((candle) => (
    // The source candle that defines a zone is its origin, not a revisit.
    candle.time > zone.startTime
    && candle.time >= activeFromTime
    && (!zone.invalidatedAt || candle.time < zone.invalidatedAt)
    && candle.high >= zone.bottom
    && candle.low <= zone.top
  ));
}

export function findZoneTapIndices(candles: StructureCandle[], zone: StructureZone): number[] {
  if (requiresMappedConfirmation(zone) && zone.status !== 'valid') return [];
  const activeFromTime = zone.activeFromTime ?? zone.startTime;
  const taps: number[] = [];
  let wasTouching = false;
  for (let index = 0; index < candles.length; index += 1) {
    const candle = candles[index];
    if (candle.time <= zone.startTime || candle.time < activeFromTime) continue;
    if (zone.invalidatedAt !== undefined && candle.time >= zone.invalidatedAt) break;
    const touching = candle.high >= zone.bottom && candle.low <= zone.top;
    if (touching && !wasTouching) taps.push(index);
    wasTouching = touching;
  }
  return taps;
}

const GOLD_ZONE_MOVE_PIPS: Partial<Record<string, number>> = {
  M1: 60,
  M5: 150,
  M15: 300,
  M30: 350,
  H1: 700,
  H4: 1000,
};

export function goldZoneMoveLimitPips(timeframe: string): number | undefined {
  return GOLD_ZONE_MOVE_PIPS[timeframe];
}

function recordedGoldZoneTapIndices(candles: StructureCandle[], zone: StructureZone): number[] {
  if (zone.tapTime === undefined) return [];
  const firstTapIndex = candles.findIndex((candle) => candle.time === zone.tapTime);
  if (firstTapIndex < 0) return [];
  return findZoneTapIndices(candles.slice(firstTapIndex), zone)
    .map((index) => index + firstTapIndex);
}

export function getGoldZoneTapState(
  zone: StructureZone,
  candles: StructureCandle[],
  timeframe: string,
  pipSize: number,
  beforeTime = Infinity,
  entry?: { price: number; filledAt: number; stopLoss: number },
  includeBoundaryTap = false,
): { tapIndices: number[]; opportunityExpired: boolean } {
  const empty = { tapIndices: [] as number[], opportunityExpired: false };
  const maximumMovePips = GOLD_ZONE_MOVE_PIPS[timeframe];
  if (maximumMovePips === undefined || !Number.isFinite(pipSize) || pipSize <= 0) return empty;
  const touches = recordedGoldZoneTapIndices(candles, zone);
  if (touches.length === 0) return empty;
  const touchIndices = new Set(touches);
  const tapIndices: number[] = [];
  const validEntry = entry
    && Number.isFinite(entry.price) && Number.isFinite(entry.filledAt)
    && Number.isFinite(entry.stopLoss) && entry.price !== entry.stopLoss
    && entry.filledAt >= candles[touches[0]].time && entry.filledAt < beforeTime;
  let anchorPrice = 0;
  let anchorTime = -Infinity;
  let maximumMove = maximumMovePips * pipSize;
  let opportunityExpired = false;
  let entryApplied = false;
  for (let index = touches[0]; index < candles.length; index += 1) {
    const candle = candles[index];
    if (candle.time > beforeTime || (candle.time === beforeTime && !includeBoundaryTap)) break;
    if (touchIndices.has(index) && (tapIndices.length === 0 || opportunityExpired)) {
      tapIndices.push(index);
      anchorPrice = zone.isBuy
        ? Math.max(zone.bottom, Math.min(zone.top, candle.low))
        : Math.max(zone.bottom, Math.min(zone.top, candle.high));
      anchorTime = candle.time;
      maximumMove = maximumMovePips * pipSize;
      opportunityExpired = false;
    }
    if (candle.time >= beforeTime) break;
    if (tapIndices.length === 1 && validEntry && !entryApplied
      && !opportunityExpired && candle.time >= entry.filledAt) {
      anchorPrice = entry.price;
      anchorTime = entry.filledAt;
      maximumMove = Math.abs(entry.price - entry.stopLoss);
      entryApplied = true;
    }
    if (candle.time <= anchorTime || candle.complete === false || opportunityExpired) continue;
    const favorableMove = zone.isBuy ? candle.high - anchorPrice : anchorPrice - candle.low;
    if (favorableMove >= maximumMove) opportunityExpired = true;
  }
  return { tapIndices, opportunityExpired };
}

export function isGoldZoneOpportunityExpired(
  zone: StructureZone,
  candles: StructureCandle[],
  timeframe: string,
  pipSize: number,
  beforeTime = Infinity,
  entry?: { price: number; filledAt: number; stopLoss: number },
): boolean {
  return getGoldZoneTapState(zone, candles, timeframe, pipSize, beforeTime, entry).opportunityExpired;
}

export function isGoldZoneEntryBlocked(
  zone: StructureZone,
  candles: StructureCandle[],
  timeframe: string,
  pipSize: number,
  beforeTime = Infinity,
  entry?: { price: number; filledAt: number; stopLoss: number },
): boolean {
  const state = getGoldZoneTapState(zone, candles, timeframe, pipSize, beforeTime, entry, true);
  return state.tapIndices.length > 1 || state.opportunityExpired;
}

function requiresMappedConfirmation(zone: StructureZone): boolean {
  return zone.name === 'TJL1' || zone.name === 'ISS L3' || zone.name === 'Internal TJL1';
}

export function activateZoneAfterChoch(
  zone: StructureZone,
  chochTime: number,
  sourceBarSeconds: number,
): void {
  // A CHoCH creates or converts the zone on its break candle. Historical
  // overlaps and the break candle itself are formation, not a trade revisit.
  zone.activeFromTime = chochTime + sourceBarSeconds;
  zone.tapTime = undefined;
  zone.tapBarsAgo = undefined;
}

export function classifyChoch(options: {
  tjl1Confirmed: boolean;
  tjl2Confirmed: boolean;
  vipZoneTapped: boolean;
}): { chochClass: ChochClass; tradeable: boolean } {
  if (!options.tjl2Confirmed) return { chochClass: 'pending', tradeable: false };
  if (options.vipZoneTapped) return { chochClass: 'vip', tradeable: true };
  if (options.tjl1Confirmed) return { chochClass: 'valid', tradeable: true };
  return { chochClass: 'air', tradeable: false };
}

export function isM15H1ChochClosePending(
  sourceBarSeconds: number,
  confirmationBarSeconds: number | undefined,
  chochClass: ChochClass,
): boolean {
  return sourceBarSeconds === 900
    && confirmationBarSeconds === 3600
    && chochClass === 'pending';
}

export function classifyFibOverlap(options: {
  zoneBottom: number;
  zoneTop: number;
  level50: number;
  level618: number;
  level71: number;
  level79: number;
  acceptDeep: boolean;
  sourcePrice?: number;
  deepBandValid?: boolean;
}): FibBand | undefined {
  const overlaps = (first: number, second: number) => (
    options.zoneBottom <= Math.max(first, second)
    && options.zoneTop >= Math.min(first, second)
  );
  if (overlaps(options.level50, options.level618)) return '0.5-0.618';
  if (options.acceptDeep && options.deepBandValid !== false) {
    if (overlaps(options.level71, options.level79)) return '0.71-0.79';
    // Any zone can sit deeper than 0.79 without overlapping the band itself. It
    // remains A+ while it is between 0.79 and the originating DB/DT and the
    // full-candle invalidation below/above 0.79 has not occurred.
    if (options.sourcePrice !== undefined && overlaps(options.level79, options.sourcePrice)) {
      return 'deep';
    }
  }
  return undefined;
}

export function findDeepFibInvalidationTime(
  candles: StructureCandle[],
  zeroTime: number,
  level79: number,
  isSell: boolean,
): number | undefined {
  return candles.find((candle) => (
    candle.time > zeroTime
    && candle.complete !== false
    && (isSell ? candle.low > level79 : candle.high < level79)
  ))?.time;
}

/** Shared Swing/Day qualification; deeper zones keep the existing deep-band label. */
export function classifyMoveFibZone(
  candles: StructureCandle[],
  zone: StructureZone,
  sourcePrice: number,
  zeroPrice: number,
  zeroTime: number,
  acceptDeep = true,
): '0.5-0.618' | '0.71-0.79' | undefined {
  if (sourcePrice === zeroPrice) return undefined;
  const level = (ratio: number) => zeroPrice + (sourcePrice - zeroPrice) * ratio;
  const band = classifyFibOverlap({
    zoneBottom: zone.bottom, zoneTop: zone.top,
    level50: level(0.5), level618: level(0.618),
    level71: level(0.71), level79: level(0.79),
    sourcePrice, acceptDeep,
    deepBandValid: findDeepFibInvalidationTime(
      candles, zeroTime, level(0.79), sourcePrice > zeroPrice,
    ) === undefined,
  });
  return band === 'deep' ? '0.71-0.79' : band === 'DB/DT' ? undefined : band;
}

function candleIsBullish(candle: StructureCandle): boolean {
  return candle.close > candle.open;
}

function candleIsBearish(candle: StructureCandle): boolean {
  return candle.close < candle.open;
}

/**
 * The final confirmation candle must have enough directional body strength.
 * For a bullish confirmation only its upper wick is relevant; for a bearish
 * confirmation only its lower wick is relevant. The body must be strictly
 * larger than that wick for every engulfing type, including Type 3.
 * A bullish confirmation must also have a lower wick; a bearish confirmation
 * must also have an upper wick.
 */
export function confirmationCandleHasDirectionalBodyStrength(candle: StructureCandle): boolean {
  if (candleIsBullish(candle)) {
    const body = candle.close - candle.open;
    const upperWick = Math.max(0, candle.high - candle.close);
    return candle.low < candle.open && body > upperWick;
  }
  if (candleIsBearish(candle)) {
    const body = candle.open - candle.close;
    const lowerWick = Math.max(0, candle.close - candle.low);
    return candle.high > candle.open && body > lowerWick;
  }
  return false;
}

export interface EngulfingReferenceContext {
  zone?: Pick<StructureZone, 'bottom' | 'top' | 'startTime' | 'activeFromTime' | 'confirmationTime'>;
  validFrom?: number;
}

/**
 * Candle 1 cannot move to an inside candle. A completed strict high/low break
 * releases the reference only when the breaking candle also touches the zone.
 * Record eligibility at each candle, so a T2/T3 sweep does not erase the
 * original first candle while its third confirmation candle is pending.
 */
function engulfingReferenceStarts(
  candles: readonly StructureCandle[],
  context: EngulfingReferenceContext,
): boolean[] {
  const { zone } = context;
  const validFrom = Math.max(context.validFrom ?? Number.NEGATIVE_INFINITY,
    zone?.startTime ?? Number.NEGATIVE_INFINITY,
    zone?.activeFromTime ?? Number.NEGATIVE_INFINITY,
    zone?.confirmationTime ?? Number.NEGATIVE_INFINITY);
  let reference: StructureCandle | undefined;
  return candles.map(candle => {
    if (candle.complete === false) return false;
    // Preserve the existing ability for a pattern's first candle to precede
    // its first active-zone contact. It cannot replace a reference after contact.
    if (candle.time < validFrom || (zone && candle.time <= zone.startTime)) return !reference;
    const touchesZone = !zone || candle.high >= zone.bottom && candle.low <= zone.top;
    if (!reference) {
      if (touchesZone) reference = candle;
      return true;
    }
    if (touchesZone && (candle.high > reference.high || candle.low < reference.low)) {
      reference = candle;
      return true;
    }
    return false;
  });
}

/** Prepare reference history once per scan; no cross-run cache or future-bar dependency. */
export function createEngulfingPatternDetector(
  candles: StructureCandle[],
  context: EngulfingReferenceContext = {},
  type4MaxCandles = 10,
  // Optional, scan-local cache: share only between detectors of this exact
  // candle snapshot. Zone reference history still participates in every key.
  patternCache?: Map<string, EngulfingPattern | undefined>,
): (endIndex: number) => EngulfingPattern | undefined {
  const referenceStarts = engulfingReferenceStarts(candles, context);
  if (!patternCache) return endIndex => detectEngulfingPatternAt(candles, endIndex, type4MaxCandles, referenceStarts);
  return endIndex => {
    const current = candles[endIndex];
    if (!current || current.complete === false || !confirmationCandleHasDirectionalBodyStrength(current)) return undefined;
    // T1-T4 can consult only the preceding nine reference starts. Different
    // zones with the same eligibility here have exactly the same pattern.
    let references = 0;
    for (let offset = 1; offset < 10; offset++) {
      if (referenceStarts[endIndex - offset]) references |= 1 << offset;
    }
    if (references === 0) return undefined;
    const key = `${endIndex}:${type4MaxCandles}:${references}`;
    if (patternCache.has(key)) return patternCache.get(key);
    const pattern = detectEngulfingPatternAt(candles, endIndex, type4MaxCandles, referenceStarts);
    patternCache.set(key, pattern);
    return pattern;
  };
}

/** Cheap study prefilter only. A true result is not a qualified entry signal. */
export function hasEngulfingGeometryAt(candles: StructureCandle[], endIndex: number): boolean {
  const local = candles.slice(Math.max(0, endIndex - 9), endIndex + 1);
  return detectEngulfingPatternAt(local, local.length - 1, 10, local.map(() => true)) !== undefined;
}

/**
 * Detect the strongest confirmed engulfing pattern ending at one candle.
 * T4 is checked first because its 3–10 candle containment can also satisfy a
 * shorter T1 pattern. T2 is checked before T1 for the same reason.
 */
export function detectEngulfingPatternAt(
  candles: StructureCandle[],
  endIndex: number,
  type4MaxCandles = 10,
  referenceStarts = engulfingReferenceStarts(candles, {}),
): EngulfingPattern | undefined {
  const current = candles[endIndex];
  if (!current || current.complete === false) return undefined;
  const hasDirectionalBodyStrength = confirmationCandleHasDirectionalBodyStrength(current);
  if (!hasDirectionalBodyStrength) return undefined;

  const maximumType4Count = Math.max(3, Math.min(10, Math.floor(type4MaxCandles)));
  // Prefer the longest valid sequence so the original tap candle is retained
  // when its final candles also form a shorter nested Type 4.
  for (let candleCount = maximumType4Count; candleCount >= 3; candleCount -= 1) {
    const startIndex = endIndex - candleCount + 1;
    if (startIndex < 0 || !referenceStarts[startIndex]) continue;
    const first = candles[startIndex];
    const patternCandles = candles.slice(startIndex, endIndex + 1);
    if (patternCandles.some((candle) => candle.complete === false)) continue;
    const middleInsideFirst = candles.slice(startIndex + 1, endIndex).every((candle) => (
      candle.high <= first.high && candle.low >= first.low
    ));
    if (!middleInsideFirst) continue;
    // The tap candle may have either color. Type 4 is defined by containment
    // followed by the final candle's body crossing and closing beyond the tap
    // candle's wick, in the breakout direction.
    if (hasDirectionalBodyStrength
      && candleIsBullish(current) && current.open <= first.high && current.close > first.high) {
      return { type: 'T4', direction: 'bullish', candleCount, startIndex, endIndex };
    }
    if (hasDirectionalBodyStrength
      && candleIsBearish(current) && current.open >= first.low && current.close < first.low) {
      return { type: 'T4', direction: 'bearish', candleCount, startIndex, endIndex };
    }
  }

  const second = candles[endIndex - 1];
  const first = candles[endIndex - 2];
  if (first && second && first.complete !== false && second.complete !== false) {
    // Type 2 BUY: red first candle, green second candle whose lower wick
    // sweeps the first low, then a third green body closes above the FIRST
    // candle's high. The second candle's upper wick must be contained in the
    // third candle's full range. SELL mirrors this with the lower wick.
    const bullishType2Geometry = candleIsBearish(first) && candleIsBullish(second)
      && second.low < first.low && candleIsBullish(current) && current.close > first.high;
    if (bullishType2Geometry) return referenceStarts[endIndex - 2] && hasDirectionalBodyStrength
      && second.close >= current.low && second.high <= current.high
      ? { type: 'T2', direction: 'bullish', candleCount: 3, startIndex: endIndex - 2, endIndex }
      : undefined;
    const bearishType2Geometry = candleIsBullish(first) && candleIsBearish(second)
      && second.high > first.high && candleIsBearish(current) && current.close < first.low;
    if (bearishType2Geometry) return referenceStarts[endIndex - 2] && hasDirectionalBodyStrength
      && second.low >= current.low && second.close <= current.high
      ? { type: 'T2', direction: 'bearish', candleCount: 3, startIndex: endIndex - 2, endIndex }
      : undefined;

    // Type 3 uses the same mixed-direction sweep, but its third continuation
    // candle closes through only the MIDDLE candle's extreme. Its body must
    // pass the same directional-wick check as every other type. Type 2 is
    // checked first so a strong close through the first candle is not mislabeled.
    if (referenceStarts[endIndex - 2] && candleIsBearish(first) && candleIsBullish(second)
      && second.low < first.low && candleIsBullish(current) && current.close > second.high) {
      return { type: 'T3', direction: 'bullish', candleCount: 3, startIndex: endIndex - 2, endIndex };
    }
    if (referenceStarts[endIndex - 2] && candleIsBullish(first) && candleIsBearish(second)
      && second.high > first.high && candleIsBearish(current) && current.close < second.low) {
      return { type: 'T3', direction: 'bearish', candleCount: 3, startIndex: endIndex - 2, endIndex };
    }
  }

  if (!hasDirectionalBodyStrength) return undefined;
  if (!second || second.complete === false || !referenceStarts[endIndex - 1]) return undefined;
  // Type 1 BUY: a green confirmation candle closes above the preceding red
  // candle's high. A lower-wick liquidity sweep improves the setup but is not
  // required. SELL is the exact inverse: a red candle closes below the
  // preceding green candle's low, with an upper-wick sweep remaining optional.
  if (candleIsBearish(second) && candleIsBullish(current)
    && current.close > second.high) {
    return { type: 'T1', direction: 'bullish', candleCount: 2, startIndex: endIndex - 1, endIndex };
  }
  if (candleIsBullish(second) && candleIsBearish(current)
    && current.close < second.low) {
    return { type: 'T1', direction: 'bearish', candleCount: 2, startIndex: endIndex - 1, endIndex };
  }
  return undefined;
}

/** A later move extreme cannot qualify an earlier engulfing retrospectively. */
export function isStructureFibAvailableAt(zone: StructureZone, signalTime: number): boolean {
  if (usesMajorLiquidityTradingRules(zone) || zone.name === 'DB' || zone.name === 'DT') return true;
  return (zone.fibSourceTime === undefined || zone.fibSourceTime <= signalTime)
    && (zone.fibZeroTime === undefined || zone.fibZeroTime <= signalTime);
}

export function findZoneEngulfingPattern(
  candles: StructureCandle[],
  zone: StructureZone,
  type4MaxCandles = 10,
  patternAt = createEngulfingPatternDetector(candles, { zone }, type4MaxCandles),
): EngulfingPattern | undefined {
  if (zone.m15H1ChochClosePending) return undefined;
  const fibIndependentMajorLiquidity = usesMajorLiquidityTradingRules(zone);
  const isDeepFib = zone.fibBand === '0.71-0.79' || zone.fibBand === 'deep';
  const inherentDbDtDeepDiscount = zone.name === 'DB' || zone.name === 'DT';
  const fibIndependentEntry = fibIndependentMajorLiquidity || inherentDbDtDeepDiscount;
  const hasNumericalFibAlignment = zone.fibBand === '0.5-0.618' || isDeepFib;
  if (zone.status !== 'valid'
    || (!fibIndependentEntry && (zone.fibStatus !== 'a-plus'
      || !hasNumericalFibAlignment
      || (!isDeepFib && zone.fibLevel50 === undefined)))) {
    return undefined;
  }
  const validFrom = Math.max(
    zone.startTime,
    zone.activeFromTime ?? zone.startTime,
    zone.confirmationTime ?? zone.startTime,
  );
  const requiredDirection: EngulfingDirection = zone.isBuy ? 'bullish' : 'bearish';

  for (let endIndex = 1; endIndex < candles.length; endIndex += 1) {
    const finalCandle = candles[endIndex];
    if (finalCandle.complete === false || finalCandle.time < validFrom) continue;
    if (!isStructureFibAvailableAt(zone, finalCandle.time)) continue;
    const pattern = patternAt(endIndex);
    if (!pattern || pattern.direction !== requiredDirection) continue;
    const patternCandles = candles.slice(pattern.startIndex, pattern.endIndex + 1);
    if (!fibIndependentEntry && !isDeepFib) {
      const patternTouchesFib50 = patternCandles.some((candle) => (
        candle.low <= zone.fibLevel50! && candle.high >= zone.fibLevel50!
      ));
      if (!patternTouchesFib50) continue;
    }
    const touchesActiveZone = patternCandles
      .some((candle) => (
        candle.time > zone.startTime
        && candle.time >= validFrom
        && candle.high >= zone.bottom
        && candle.low <= zone.top
      ));
    if (touchesActiveZone) return pattern;
  }
  return undefined;
}

export function findTradeableZoneEngulfingPattern(
  candles: StructureCandle[],
  zone: StructureZone,
  type4MaxCandles = 10,
): EngulfingPattern | undefined {
  if (!isZoneEligibleForEngulfingEntry(zone)) return undefined;
  // A mapped fallback changes only the timeframe used to confirm engulfing.
  // It must not bypass the same numerical structure-FIB gate used by a native
  // confirmation. Designated Major Liquidity zones remain the sole exception,
  // as handled inside findZoneEngulfingPattern.
  return findZoneEngulfingPattern(candles, zone, type4MaxCandles);
}

/**
 * An AIR CHoCH is not tradeable on structure alone. A touched QML that later
 * earns numerical A+ Fib alignment can, however, be promoted by a completed
 * engulfing confirmation. This keeps other AIR zones blocked while supporting
 * the agreed QML + lower-timeframe engulfing entry route.
 */
export function isZoneEligibleForEngulfingEntry(zone: StructureZone): boolean {
  if (zone.m15H1ChochClosePending) return false;
  if (zone.confirmationRouteDisabled) return false;
  if (!zone.active || zone.status !== 'valid') return false;
  if (zone.tradeable !== false) return true;
  return (zone.name === 'QML' || zone.name === 'Internal QML')
    && zone.tapTime !== undefined
    && zone.fibStatus === 'a-plus'
    && (zone.fibBand === '0.5-0.618'
      || zone.fibBand === '0.71-0.79'
      || zone.fibBand === 'deep');
}

/** Keep one canonical zone when overlapping ISS paths emit the same structure ID. */
export function deduplicateStructureZones(zones: StructureZone[]): StructureZone[] {
  const unique = new Map<string, StructureZone>();
  for (const zone of zones) unique.set(zone.id, zone);
  return Array.from(unique.values());
}

export function applyTradeableZoneEngulfingFallback(
  candles: StructureCandle[],
  zones: StructureZone[],
  timeframe: string,
  allowWithChartTimeframeEngulfing = false,
): StructureZone[] {
  return zones.map((sourceZone) => {
    const zone = { ...sourceZone };
    const hasChartTimeframeEngulfing = zone.engulfingType !== undefined
      || zone.swingEngulfingType !== undefined
      || zone.dayEngulfingType !== undefined;
    if (hasChartTimeframeEngulfing && !allowWithChartTimeframeEngulfing) {
      zone.fallbackEngulfingType = undefined;
      zone.fallbackEngulfingDirection = undefined;
      zone.fallbackEngulfingTime = undefined;
      zone.fallbackEngulfingCandleCount = undefined;
      zone.fallbackEngulfingTimeframe = undefined;
      return zone;
    }
    // Preserve a result from an earlier, higher-priority fallback timeframe.
    if (zone.fallbackEngulfingType !== undefined) return zone;

    const pattern = findTradeableZoneEngulfingPattern(candles, zone);
    if (!pattern) return zone;
    const finalCandle = candles[pattern.endIndex];
    zone.fallbackEngulfingType = pattern.type;
    zone.fallbackEngulfingDirection = pattern.direction;
    zone.fallbackEngulfingTime = finalCandle.time;
    zone.fallbackEngulfingCandleCount = pattern.candleCount;
    zone.fallbackEngulfingTimeframe = timeframe;
    return zone;
  });
}

function applyEngulfingConfluence(
  candles: StructureCandle[],
  zones: StructureZone[],
): SeriesMarker<UTCTimestamp>[] {
  const markerKeys = new Set<string>();
  const markers: SeriesMarker<UTCTimestamp>[] = [];
  const patternCache = new Map<string, EngulfingPattern | undefined>();
  for (const zone of zones) {
    const majorLiquidity = usesMajorLiquidityTradingRules(zone);
    // A Major Liquidity tap is only an opportunity. It becomes a direct trade
    // after one of the four accepted engulfing confirmations forms in-zone.
    if (majorLiquidity) zone.tradeable = false;
    zone.engulfingType = undefined;
    zone.engulfingDirection = undefined;
    zone.engulfingTime = undefined;
    zone.engulfingCandleCount = undefined;
    const pattern = findZoneEngulfingPattern(candles, zone, 10,
      createEngulfingPatternDetector(candles, { zone }, 10, patternCache));
    if (!pattern) continue;
    const finalCandle = candles[pattern.endIndex];
    zone.engulfingType = pattern.type;
    zone.engulfingDirection = pattern.direction;
    zone.engulfingTime = finalCandle.time;
    zone.engulfingCandleCount = pattern.candleCount;
    if (majorLiquidity) zone.tradeable = true;
    const markerKey = `${pattern.direction}:${pattern.type}:${finalCandle.time}`;
    if (markerKeys.has(markerKey)) continue;
    markerKeys.add(markerKey);
    const bullish = pattern.direction === 'bullish';
    markers.push(makeMarker(
      finalCandle,
      `${bullish ? 'B' : 'S'} ${pattern.type}`,
      bullish ? 'belowBar' : 'aboveBar',
      bullish ? '#059669' : '#e11d48',
      bullish ? 'arrowUp' : 'arrowDown',
      0.7,
    ));
  }
  return markers.sort((a, b) => Number(a.time) - Number(b.time)).slice(-120);
}

export const RECENT_CHOCH_FIB_COUNT = 4;

export function applyFibConfluence(candles: StructureCandle[], zones: StructureZone[]): void {
  const completed = candles.filter((candle) => candle.complete !== false);
  // Every zone queries a suffix of the same completed history. Build its
  // extrema once instead of allocating and rescanning that suffix per zone.
  const ordered = completed.every((candle, index) => index === 0 || candle.time >= completed[index - 1].time);
  const suffixLows: StructureCandle[] = [];
  const suffixHighs: StructureCandle[] = [];
  if (ordered) {
    for (let index = completed.length - 1; index >= 0; index -= 1) {
      const candle = completed[index];
      const nextLow = suffixLows[index + 1];
      const nextHigh = suffixHighs[index + 1];
      // Equal extrema keep the earliest candle, matching the original reduce.
      suffixLows[index] = !nextLow || candle.low <= nextLow.low ? candle : nextLow;
      suffixHighs[index] = !nextHigh || candle.high >= nextHigh.high ? candle : nextHigh;
    }
  }
  const zoneNames = (names: StructureZone['name'][]) => new Set<StructureZone['name']>(names);
  const tjl1Names = zoneNames(['TJL1', 'Internal TJL1']);
  const tjl2Names = zoneNames(['TJL2', 'Internal TJL2']);
  const singleChochNames = zoneNames([
    'QML', 'SBR', 'RBS', 'DT', 'DB',
    'Internal QML', 'Internal SBR', 'Internal RBS', 'Internal DT', 'Internal DB',
  ]);
  const doubleChochNames = zoneNames(['QML A+', 'QML A++', 'SBR', 'RBS', 'DTD', 'DBD',
    'Internal QML A+', 'Internal QML A++', 'Internal SBR', 'Internal RBS', 'Internal DTD', 'Internal DBD']);

  const classifyFromMove = (
    zone: StructureZone,
    sourceTime: number,
    sourcePrice: number,
    isSell: boolean,
    acceptDeep: boolean,
  ) => {
    let zeroCandle: StructureCandle;
    if (ordered) {
      let low = 0;
      let high = completed.length;
      while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (completed[middle].time < sourceTime) low = middle + 1;
        else high = middle;
      }
      if (low === completed.length) return;
      zeroCandle = isSell ? suffixLows[low] : suffixHighs[low];
    } else {
      const moveCandles = completed.filter((candle) => candle.time >= sourceTime);
      if (moveCandles.length === 0) return;
      zeroCandle = moveCandles.reduce((selected, candle) => (
        isSell
          ? candle.low < selected.low ? candle : selected
          : candle.high > selected.high ? candle : selected
      ));
    }
    const zeroPrice = isSell ? zeroCandle.low : zeroCandle.high;
    const validMove = isSell ? sourcePrice > zeroPrice : zeroPrice > sourcePrice;
    zone.fibRelevant = true;
    if (!validMove) {
      zone.fibStatus = 'not-valid';
      return;
    }
    zone.fibSourceTime = sourceTime;
    zone.fibSourcePrice = sourcePrice;
    zone.fibZeroTime = zeroCandle.time;
    zone.fibZeroPrice = zeroPrice;
    const move = Math.abs(zeroPrice - sourcePrice);
    const level = (ratio: number) => (
      isSell ? zeroPrice + move * ratio : zeroPrice - move * ratio
    );
    zone.fibLevel50 = level(0.5);
    zone.fibDeepInvalidatedAt = findDeepFibInvalidationTime(
      candles,
      zeroCandle.time,
      level(0.79),
      isSell,
    );
    zone.fibBand = classifyFibOverlap({
      zoneBottom: zone.bottom,
      zoneTop: zone.top,
      level50: level(0.5),
      level618: level(0.618),
      level71: level(0.71),
      level79: level(0.79),
      acceptDeep,
      sourcePrice,
      deepBandValid: zone.fibDeepInvalidatedAt === undefined,
    });
    zone.fibStatus = zone.fibBand ? 'a-plus' : 'not-valid';
  };

  for (const zone of zones) {
    zone.fibRelevant = false;
    zone.fibBand = undefined;
    zone.fibStatus = undefined;
    zone.fibLevel50 = undefined;
    zone.fibDeepInvalidatedAt = undefined;
    zone.fibSourceTime = undefined;
    zone.fibSourcePrice = undefined;
    zone.fibZeroTime = undefined;
    zone.fibZeroPrice = undefined;
  }

  const sorted = [...zones].sort((a, b) => a.startTime - b.startTime);
  for (const zone of sorted) {
    const isTjl1 = tjl1Names.has(zone.name);
    const isTjl2 = tjl2Names.has(zone.name);
    if (!isTjl1 && !isTjl2) continue;
    const source = findTjlFibSource(zone, sorted);
    if (!source) continue;
    classifyFromMove(
      zone,
      source.startTime,
      zone.isBuy ? source.bottom : source.top,
      !zone.isBuy,
      // All zone types accept a valid deep retracement toward the origin.
      true,
    );
  }

  const applyChochGroup = (
    group: StructureZone[],
    isDouble: boolean,
  ) => {
    const eligible = isDouble ? doubleChochNames : singleChochNames;
    const anchor = group.find((zone) => (
      isDouble
        ? ['DTD', 'DBD', 'Internal DTD', 'Internal DBD'].includes(zone.name)
        : zone.name === 'DT' || zone.name === 'DB'
          || zone.name === 'Internal DT' || zone.name === 'Internal DB'
    ));
    if (!anchor) return;
    const isSell = !anchor.isBuy;
    const sourcePrice = isSell ? anchor.top : anchor.bottom;
    for (const zone of group) {
      if (!eligible.has(zone.name)) continue;
      if (!isDouble && (zone.name === 'DT' || zone.name === 'DB')) {
        // Ordinary DB/DT is inherently the CHoCH move's deepest liquidity
        // origin. Keep its calculated anchors for drawing, but its entry does
        // not require an additional numerical FIB overlap.
        classifyFromMove(zone, anchor.startTime, sourcePrice, isSell, true);
        zone.fibRelevant = true;
        zone.fibBand = 'DB/DT';
        zone.fibStatus = 'a-plus';
        zone.fibDeepInvalidatedAt = undefined;
        continue;
      }
      classifyFromMove(zone, anchor.startTime, sourcePrice, isSell, true);
    }
  };

  const singleKeys = new Set(zones
    .filter((zone) => zone.chochTime !== undefined)
    .map((zone) => `${zone.category}:${zone.chochTime}`));
  for (const key of singleKeys) {
    const [category, timeText] = key.split(':');
    const eventTime = Number(timeText);
    applyChochGroup(zones.filter((zone) => (
      zone.category === category && zone.chochTime === eventTime
    )), false);
  }

  // Keep the latest CHoCH FIB plus its three predecessors active for external
  // MG confluence. A zone that misses its own move can qualify against any of
  // these four same-direction moves. The newest matching FIB wins.
  const recentExternalChochMoves = [...singleKeys]
    .map((key) => {
      const [category, timeText] = key.split(':');
      const eventTime = Number(timeText);
      if (category !== 'mg' || !Number.isFinite(eventTime)) return undefined;
      const group = zones.filter((zone) => (
        zone.category === 'mg' && zone.chochTime === eventTime
      ));
      const anchor = group.find((zone) => zone.name === 'DT' || zone.name === 'DB');
      if (!anchor) return undefined;
      const isSell = !anchor.isBuy;
      return {
        eventTime,
        sourceTime: anchor.startTime,
        sourcePrice: isSell ? anchor.top : anchor.bottom,
        isSell,
      };
    })
    .filter((move): move is {
      eventTime: number;
      sourceTime: number;
      sourcePrice: number;
      isSell: boolean;
    } => move !== undefined)
    .sort((first, second) => second.eventTime - first.eventTime)
    .slice(0, RECENT_CHOCH_FIB_COUNT);

  const assignFibFields = (zone: StructureZone, candidate: StructureZone) => {
    zone.fibRelevant = candidate.fibRelevant;
    zone.fibBand = candidate.fibBand;
    zone.fibStatus = candidate.fibStatus;
    zone.fibLevel50 = candidate.fibLevel50;
    zone.fibDeepInvalidatedAt = candidate.fibDeepInvalidatedAt;
    zone.fibSourceTime = candidate.fibSourceTime;
    zone.fibSourcePrice = candidate.fibSourcePrice;
    zone.fibZeroTime = candidate.fibZeroTime;
    zone.fibZeroPrice = candidate.fibZeroPrice;
  };
  for (const zone of sorted) {
    if (zone.category !== 'mg' || !singleChochNames.has(zone.name)
      || zone.name === 'DT' || zone.name === 'DB') continue;
    let newestCandidate: StructureZone | undefined;
    let matchingCandidate: StructureZone | undefined;
    for (const move of recentExternalChochMoves) {
      if (zone.isBuy !== !move.isSell) continue;
      const candidate: StructureZone = {
        ...zone,
        fibBand: undefined,
        fibStatus: undefined,
        fibLevel50: undefined,
        fibDeepInvalidatedAt: undefined,
        fibSourceTime: undefined,
        fibSourcePrice: undefined,
        fibZeroTime: undefined,
        fibZeroPrice: undefined,
      };
      classifyFromMove(candidate, move.sourceTime, move.sourcePrice, move.isSell, true);
      newestCandidate ??= candidate;
      if (candidate.fibStatus === 'a-plus') {
        matchingCandidate = candidate;
        break;
      }
    }
    if (matchingCandidate || newestCandidate) {
      assignFibFields(zone, matchingCandidate ?? newestCandidate!);
    }
  }

  const doubleKeys = new Set(zones
    .filter((zone) => zone.doubleChochTime !== undefined)
    .map((zone) => `${zone.category}:${zone.doubleChochTime}`));
  for (const key of doubleKeys) {
    const [category, timeText] = key.split(':');
    applyChochGroup(zones.filter((zone) => (
      zone.category === category && zone.doubleChochTime === Number(timeText)
    )), true);
  }
  invalidateTjlFibBeforeLatestStructureReset(zones);
  applyIssFibAnchors(candles, zones);
}

export function applyIssFibAnchors(
  candles: StructureCandle[],
  zones: StructureZone[],
): void {
  const completed = candles.filter((candle) => candle.complete !== false);
  for (const zone of zones) {
    if ((zone.name !== 'ISS L3' && zone.name !== 'ISS L4')
      || zone.issPoint0Time === undefined || zone.issPoint0Price === undefined
      || zone.issPoint5Time === undefined || zone.issPoint5Price === undefined
      || zone.issDirection === undefined) continue;
    const continuation = completed.filter((candle) => candle.time >= zone.issPoint5Time!);
    const extreme = continuation.reduce<StructureCandle | undefined>((selected, candle) => {
      if (!selected) return candle;
      return zone.issDirection === 'bullish'
        ? candle.high > selected.high ? candle : selected
        : candle.low < selected.low ? candle : selected;
    }, undefined);
    const zeroTime = extreme?.time ?? zone.issPoint5Time;
    const zeroPrice = extreme
      ? zone.issDirection === 'bullish' ? extreme.high : extreme.low
      : zone.issPoint5Price;
    zone.fibRelevant = true;
    zone.fibSourceTime = zone.issPoint0Time;
    zone.fibSourcePrice = zone.issPoint0Price;
    zone.fibZeroTime = zeroTime;
    zone.fibZeroPrice = zeroPrice;
    zone.fibLevel50 = zeroPrice + (zone.issPoint0Price - zeroPrice) * 0.5;
    {
      // Both ISS levels qualify their own zone against the completed ISS move.
      const level = (ratio: number) => zeroPrice + (zone.issPoint0Price! - zeroPrice) * ratio;
      zone.fibDeepInvalidatedAt = findDeepFibInvalidationTime(
        candles, zeroTime, level(0.79), zone.issDirection === 'bearish',
      );
      zone.fibBand = classifyFibOverlap({
        zoneBottom: zone.bottom,
        zoneTop: zone.top,
        level50: zone.fibLevel50,
        level618: level(0.618),
        level71: level(0.71),
        level79: level(0.79),
        acceptDeep: true,
        sourcePrice: zone.issPoint0Price,
        deepBandValid: zone.fibDeepInvalidatedAt === undefined,
      });
      zone.fibStatus = zone.fibBand ? 'a-plus' : 'not-valid';
    }
  }
}

export function findTjlFibSource(
  zone: StructureZone,
  zones: StructureZone[],
): StructureZone | undefined {
  const internal = zone.category === 'internal';
  const structureTime = zone.tjlPairTime ?? zone.startTime;
  const doubleReset = internal ? Math.max(-Infinity, ...zones
    .filter(candidate => candidate.category === 'internal' && candidate.doubleChochTime !== undefined
      && candidate.doubleChochTime < structureTime).map(candidate => candidate.doubleChochTime!)) : -Infinity;
  const resetTime = Math.max(doubleReset, ...zones
    .filter((candidate) => candidate.category === zone.category
      && candidate.chochTime !== undefined
      && candidate.chochTime < structureTime)
    .map((candidate) => candidate.chochTime!));
  return [...zones]
    .sort((first, second) => first.startTime - second.startTime)
    .filter((candidate) => candidate !== zone
      && candidate.category === zone.category
      && candidate.name === (internal ? 'Internal TJL2' : 'TJL2')
      && candidate.isBuy === zone.isBuy
      // A TJL pivot can precede the BOS/formation candle that confirms its
      // pair. Structure-reset eligibility therefore follows the shared pair
      // time, while the actual FIB anchor remains the TJL2 pivot wick/time.
      && (candidate.tjlPairTime ?? candidate.startTime) > resetTime
      && ((zone.name === 'TJL1' || zone.name === 'Internal TJL1')
        && zone.tjlPairTime !== undefined
        ? candidate.tjlPairTime === zone.tjlPairTime
        : candidate.startTime < zone.startTime))
    .at(-1);
}

export function invalidateTjlFibBeforeLatestStructureReset(zones: StructureZone[]): void {
  const resetTimes = zones
    .filter((zone) => zone.category === 'mg')
    .flatMap((zone) => [zone.chochTime, zone.doubleChochTime])
    .filter((time): time is number => time !== undefined);
  const internalDoubleTimes = zones.filter(zone => zone.category === 'internal')
    .map(zone => zone.doubleChochTime).filter((time): time is number => time !== undefined);
  if (resetTimes.length === 0 && internalDoubleTimes.length === 0) return;

  const externalResetTime = Math.max(-Infinity, ...resetTimes);
  const internalResetTime = Math.max(-Infinity, ...internalDoubleTimes);
  for (const zone of zones) {
    const latestResetTime = zone.category === 'mg' ? externalResetTime
      : zone.category === 'internal' ? internalResetTime : -Infinity;
    if (!['TJL1', 'TJL2', 'Internal TJL1', 'Internal TJL2'].includes(zone.name)
      || latestResetTime === -Infinity || (zone.tjlPairTime ?? zone.startTime) > latestResetTime) continue;
    zone.fibRelevant = false;
    zone.fibBand = undefined;
    zone.fibStatus = undefined;
    zone.fibDeepInvalidatedAt = undefined;
    zone.fibLevel50 = undefined;
    zone.fibSourceTime = undefined;
    zone.fibSourcePrice = undefined;
    zone.fibZeroTime = undefined;
    zone.fibZeroPrice = undefined;
  }
}

export function classifyDoubleChoch(
  originClass: ChochClass | undefined,
  higherTimeframeConfirmed: boolean,
): Pick<DoubleChochMetadata, 'doubleChochStatus' | 'doubleChochOriginClass' | 'tradeable'> | undefined {
  // Double CHoCH is a same-timeframe structural event, so even a first CHoCH
  // whose mapped confirmation is still pending can seed the reversal. The
  // Double CHoCH's own mapped HTF confirmation separately controls whether its
  // converted zones are pending or valid/tradeable.
  if (!originClass) return undefined;
  return {
    doubleChochStatus: higherTimeframeConfirmed ? 'valid' : 'pending',
    doubleChochOriginClass: originClass,
    tradeable: higherTimeframeConfirmed,
  };
}

export function isDoubleChochZoneTradeable(
  originClass: DoubleChochOriginClass | undefined,
  status: DoubleChochStatus | undefined,
  zoneName: StructureZone['name'],
): boolean {
  if (status !== 'valid') return false;
  const name = zoneName.replace(/^Internal /, '');
  // When the first CHoCH never received its mapped confirmation, the reversal
  // is still a structural Double CHoCH. Once the Double CHoCH receives its own
  // mapped confirmation, QML A+, QML A++, and its new Major Liquidity origin
  // (DTD/DBD) may produce a trade. Converted SBR/RBS zones remain context.
  return originClass !== 'pending'
    || name === 'QML A+'
    || name === 'QML A++'
    || name === 'DTD'
    || name === 'DBD';
}

export function wasTjl1ConfirmedBy(
  tjl1: StructureZone | null,
  formationTime: number,
): boolean {
  // Confirmation is historical evidence. A later invalidation can retire the
  // source zone, but it cannot retroactively turn a confirmed TJL1 into AIR.
  return Boolean(
    tjl1?.confirmationTime !== undefined
    && tjl1.confirmationTime <= formationTime
  );
}

export function findVipSupportTap(
  candles: StructureCandle[],
  zones: StructureZone[],
  chochTime: number,
  requiredIsBuy: boolean,
): { zone: StructureZone; tapTime: number } | undefined {
  let selected: { zone: StructureZone; tapTime: number } | undefined;
  for (const zone of zones) {
    // VIP support must agree with the direction after CHoCH. A bearish CHoCH
    // can use only sell zones; a bullish CHoCH can use only buy zones.
    if (zone.isBuy !== requiredIsBuy) continue;
    const activeFromTime = zone.activeFromTime ?? zone.startTime;
    const wasUsableAtChoch = zone.status !== 'rejected'
      && activeFromTime <= chochTime
      && zone.startTime < chochTime
      && (!zone.invalidatedAt || zone.invalidatedAt > chochTime)
      && (!requiresMappedConfirmation(zone) || (
        zone.confirmationTime !== undefined && zone.confirmationTime <= chochTime
      ));
    if (!wasUsableAtChoch) continue;

    // A visit can span several overlapping candles, but it is still one tap.
    // Leaving the zone and returning later creates a fresh tap event.
    let insideZone = false;
    let latestTapTime: number | undefined;
    for (const candle of candles) {
      const inEligibleWindow = candle.time > zone.startTime
        && candle.time >= activeFromTime
        && candle.time <= chochTime
        && (!zone.invalidatedAt || candle.time < zone.invalidatedAt);
      const overlaps = inEligibleWindow
        && candle.high >= zone.bottom
        && candle.low <= zone.top;
      if (overlaps && !insideZone) latestTapTime = candle.time;
      insideZone = overlaps;
    }
    if (latestTapTime !== undefined && (!selected || latestTapTime > selected.tapTime)) {
      selected = { zone, tapTime: latestTapTime };
    }
  }
  return selected;
}

export function findVipSupportTapAcrossContexts(
  candles: StructureCandle[],
  contexts: VipSupportContext[],
  chochTime: number,
  requiredIsBuy: boolean,
): { zone: StructureZone; tapTime: number; timeframe: string } | undefined {
  return contexts.reduce<{
    zone: StructureZone;
    tapTime: number;
    timeframe: string;
  } | undefined>((latest, context) => {
    const candidate = findVipSupportTap(candles, context.zones, chochTime, requiredIsBuy);
    if (!candidate) return latest;
    const withTimeframe = { ...candidate, timeframe: context.timeframe };
    return !latest || withTimeframe.tapTime > latest.tapTime ? withTimeframe : latest;
  }, undefined);
}

export function selectFreshVipSupportTap<T extends { tapTime: number }>(
  candidate: T | undefined,
  lastUsedTapTime: number | undefined,
): T | undefined {
  if (!candidate) return undefined;
  return lastUsedTapTime === undefined || candidate.tapTime > lastUsedTapTime
    ? candidate
    : undefined;
}

function createVipSupportTapResolver(candles: StructureCandle[], contexts: VipSupportContext[]) {
  const tapTimesByZone = new Map<StructureZone, number[]>();
  const ordered = candles.every((candle, index) => index === 0 || candle.time >= candles[index - 1].time);
  return (chochTime: number, requiredIsBuy: boolean) => {
    if (!ordered) return findVipSupportTapAcrossContexts(candles, contexts, chochTime, requiredIsBuy);
    let selected: ReturnType<typeof findVipSupportTapAcrossContexts>;
    for (const context of contexts) {
      for (const zone of context.zones) {
        const activeFromTime = zone.activeFromTime ?? zone.startTime;
        if (zone.isBuy !== requiredIsBuy || zone.status === 'rejected'
          || activeFromTime > chochTime || zone.startTime >= chochTime
          || (zone.invalidatedAt && zone.invalidatedAt <= chochTime)
          || (requiresMappedConfirmation(zone) && (zone.confirmationTime === undefined
            || zone.confirmationTime > chochTime))) continue;
        let tapTimes = tapTimesByZone.get(zone);
        if (!tapTimes) {
          tapTimes = [];
          let insideZone = false;
          for (const candle of candles) {
            const overlaps = candle.time > zone.startTime && candle.time >= activeFromTime
              && (!zone.invalidatedAt || candle.time < zone.invalidatedAt)
              && candle.high >= zone.bottom && candle.low <= zone.top;
            if (overlaps && !insideZone) tapTimes.push(candle.time);
            insideZone = overlaps;
          }
          tapTimesByZone.set(zone, tapTimes);
        }
        let low = 0;
        let high = tapTimes.length;
        while (low < high) {
          const middle = Math.floor((low + high) / 2);
          if (tapTimes[middle] <= chochTime) low = middle + 1;
          else high = middle;
        }
        const tapTime = tapTimes[low - 1];
        if (tapTime !== undefined && (!selected || tapTime > selected.tapTime)) {
          selected = { zone, tapTime, timeframe: context.timeframe };
        }
      }
    }
    return selected;
  };
}

export function analyzeMarketStructure(candles: StructureCandle[], options: {
  allowSupplyDemand?: boolean;
  sourceBarSeconds?: number;
  confirmationBarSeconds?: number;
  zoneVisualBars?: number;
  vipSupport?: VipSupportContext | VipSupportContext[];
} = {}): MarketStructureResult {
  if (candles.length < 12) {
    return { markers: [], issMarkers: [], internalMarkers: [], engulfingMarkers: [], zones: [], lines: [], trend: 'neutral' };
  }

  // MG Bhai: initialize on the lowest wick in the first 500 loaded bars.
  const genesisWindowEnd = Math.min(499, candles.length - 1);
  const genesis = extreme(candles, 0, genesisWindowEnd, 'low');
  const markers: SeriesMarker<UTCTimestamp>[] = [
    makeMarker(candles[genesis.index], 'GENESIS LOW', 'belowBar', '#7c3aed', 'arrowUp', 2),
  ];
  const lines: StructureLine[] = [];
  const zones: StructureZone[] = [];
  const issMarkers: IssMarker[] = [];
  const internalMarkers: SeriesMarker<UTCTimestamp>[] = [];
  const issAnchors: { direction: 'bullish' | 'bearish'; start: StructurePoint; boundary: StructurePoint }[] = [];
  let trend: 'bullish' | 'bearish' = 'bullish';
  let protectedPoint = genesis;
  let activeHigh: StructurePoint | null = null;
  let activeLow: StructurePoint | null = null;
  let lastHLConfirmIndex: number | null = null;
  let lastLHConfirmIndex: number | null = null;
  let bullishBreakCount = 0;
  let bearishBreakCount = 0;
  let pathStart: StructurePoint = genesis;
  let lastBullishHigh: StructurePoint | null = null;
  let lastBearishLow: StructurePoint | null = null;
  let currentTrendTjl1: StructureZone | null = null;
  let currentTrendTjl2: StructureZone | null = null;
  let currentTrendTjl2SweepTime: number | undefined;
  let currentTrendTjl2CoverageTime: number | undefined;
  let lastVipSupportTapTimeUsed: number | undefined;
  let pendingDouble: {
    direction: 'bullish' | 'bearish';
    qml: StructureZone;
    secondary: StructureZone;
    extreme: StructureZone;
    startedAt: number;
    context: ChochMetadata;
    originalPoint: StructurePoint;
    intermediateZones: StructureZone[];
  } | null = null;

  const sourceBarSeconds = options.sourceBarSeconds || 60;
  const zoneVisualBars = options.zoneVisualBars || 30;
  const resolveConfirmation = createTjl1ConfirmationResolver(candles);
  const hasStructureBreak = createStructureBreakResolver(resolveConfirmation, sourceBarSeconds, options.confirmationBarSeconds);
  const vipSupportContexts = !options.vipSupport
    ? [] : Array.isArray(options.vipSupport) ? options.vipSupport : [options.vipSupport];
  const resolveVipSupportTap = createVipSupportTapResolver(candles, vipSupportContexts);
  const addZone = (zone: Omit<StructureZone, 'id' | 'active' | 'endTime' | 'status'> & Partial<Pick<StructureZone, 'endTime' | 'status'>>) => {
    const status = zone.status || 'valid';
    const created: StructureZone = {
      ...zone,
      id: `${zone.name}-${zone.startTime}-${zone.top}`,
      endTime: zone.endTime || zone.startTime + sourceBarSeconds * zoneVisualBars,
      activeFromTime: zone.activeFromTime ?? zone.startTime,
      status,
      active: status === 'valid' || status === 'pending',
    };
    zones.push(created);
    return created;
  };

  const buildChochContext = (
    direction: 'bullish' | 'bearish',
    tjl1: StructureZone | null,
    tjl2: StructureZone | null,
    sourceChochTime: number,
  ): ChochMetadata => {
    const formationTime = sourceChochTime + sourceBarSeconds;
    const tjl1Confirmed = wasTjl1ConfirmedBy(tjl1, formationTime);
    const tjl2Confirmation = tjl2
      ? resolveConfirmation({
        confirmationDirection: direction === 'bullish' ? 'up' : 'down',
        bottom: tjl2.bottom,
        top: tjl2.top,
        formationTime,
        sourceBarSeconds,
        confirmationBarSeconds: options.confirmationBarSeconds,
      })
      : { status: 'pending' as const };
    const candidateVipTap = tjl2
      ? resolveVipSupportTap(
        sourceChochTime,
        direction === 'bullish',
      )
      : undefined;
    const vipTap = selectFreshVipSupportTap(candidateVipTap, lastVipSupportTapTimeUsed);
    // Reserve a tap for the first proper CHoCH after it, even while the TJL2
    // higher-timeframe close is pending. A later CHoCH needs a fresh retap.
    if (vipTap) lastVipSupportTapTimeUsed = vipTap.tapTime;
    const classification = classifyChoch({
      tjl1Confirmed,
      tjl2Confirmed: tjl2Confirmation.status === 'valid',
      vipZoneTapped: vipTap !== undefined,
    });
    return {
      ...classification,
      m15H1ChochClosePending: isM15H1ChochClosePending(
        sourceBarSeconds, options.confirmationBarSeconds, classification.chochClass,
      ),
      chochTime: sourceChochTime,
      chochConfirmationTime: tjl2Confirmation.confirmationTime,
      vipSupportTimeframe: vipTap?.timeframe,
      vipSupportZone: vipTap?.zone.name,
      vipSupportTapTime: vipTap?.tapTime,
      confirmationRouteDisabled: options.confirmationBarSeconds
        === DISABLED_HIGHER_TIMEFRAME_CONFIRMATION,
    };
  };

  const applyChochContext = (context: ChochMetadata, ...contextZones: Array<StructureZone | null>) => {
    for (const zone of contextZones) {
      if (zone) {
        applySingleChochMetadataToZone(zone, context);
        if (context.chochTime !== undefined) {
          activateZoneAfterChoch(zone, context.chochTime, sourceBarSeconds);
        }
      }
    }
  };

  const buildDoubleChochContext = (
    originContext: ChochMetadata,
    brokenZone: StructureZone,
    direction: 'bullish' | 'bearish',
    sourceDoubleChochTime: number,
  ): DoubleChochMetadata | undefined => {
    const confirmationDirection = direction === 'bullish' ? 'up' : 'down';
    const confirmation = resolveConfirmation({
      confirmationDirection,
      bottom: brokenZone.bottom,
      top: brokenZone.top,
      formationTime: sourceDoubleChochTime + sourceBarSeconds,
      sourceBarSeconds,
      confirmationBarSeconds: options.confirmationBarSeconds,
    });
    const classification = classifyDoubleChoch(
      originContext.chochClass,
      confirmation.status === 'valid',
    );
    if (!classification) return undefined;
    return {
      ...classification,
      doubleChochTime: sourceDoubleChochTime,
      doubleChochConfirmationTime: confirmation.confirmationTime,
      doubleChochConfirmationDirection: confirmationDirection,
      confirmationRouteDisabled: options.confirmationBarSeconds
        === DISABLED_HIGHER_TIMEFRAME_CONFIRMATION,
    };
  };

  const applyDoubleChochContext = (
    context: DoubleChochMetadata,
    ...contextZones: Array<StructureZone | null>
  ) => {
    for (const zone of contextZones) {
      if (zone) {
        Object.assign(zone, context);
        zone.tradeable = isDoubleChochZoneTradeable(
          context.doubleChochOriginClass,
          context.doubleChochStatus,
          zone.name,
        );
        if (context.doubleChochTime !== undefined) {
          activateZoneAfterChoch(zone, context.doubleChochTime, sourceBarSeconds);
        }
      }
    }
  };

  const convertZone = (
    source: StructureZone,
    name: Extract<StructureZone['name'], 'QML' | 'QML A+' | 'QML A++' | 'SBR' | 'RBS'>,
    isBuy: boolean,
    convertedAt: number,
  ) => {
    // MG creates a fresh valid conversion zone at CHoCH. We rename the same
    // object to avoid showing both TJL and its conversion, but reset validity
    // here so only candles after the CHoCH can invalidate QML/SBR/RBS.
    source.name = name;
    source.isBuy = isBuy;
    source.status = 'valid';
    source.active = true;
    source.activeFromTime = convertedAt;
    source.tapTime = undefined;
    source.tapBarsAgo = undefined;
    source.invalidatedAt = undefined;
    source.majorLiquidity = undefined;
    source.majorLiquiditySourceZoneId = undefined;
    source.majorLiquiditySweepTime = undefined;
    source.majorLiquidityCoverageTime = undefined;
    source.majorLiquidityBosTime = undefined;
    return source;
  };

  const addTjlZone = (
    point: StructurePoint,
    name: 'TJL1' | 'TJL2',
    isBuy: boolean,
    pivotSide: 'high' | 'low',
    formationTime: number,
  ) => {
    if (name === 'TJL1') {
      for (const candidate of zones) {
        if (candidate.category === 'mg' && candidate.name === 'TJL1'
          && candidate.isBuy === isBuy) {
          supersedePendingTjl1(candidate, formationTime);
        }
      }
    }
    const source = candles[point.index];
    const buffer = Math.abs(source.close - source.open) * 0.01;
    const lowerBody = Math.min(source.open, source.close);
    const upperBody = Math.max(source.open, source.close);
    const bottomWick = lowerBody - source.low;
    const topWick = source.high - upperBody;
    // Pivot geometry and trade direction are independent. A bullish TJL1 is
    // a BUY zone at a high pivot (extending below the high), while a bearish
    // TJL1 is a SELL zone at a low pivot (extending above the low).
    const highPivot = pivotSide === 'high';
    const bottom = highPivot ? point.price - (topWick + buffer) : point.price;
    const top = highPivot ? point.price : point.price + (bottomWick + buffer);
    const confirmation = name === 'TJL1'
      ? resolveConfirmation({
        confirmationDirection: isBuy ? 'up' : 'down', bottom, top, formationTime,
        sourceBarSeconds,
        confirmationBarSeconds: options.confirmationBarSeconds,
      })
      : { status: 'valid' as const };
    return addZone({
      name, category: 'mg', isBuy, startTime: point.time,
      tjlPairTime: formationTime,
      bottom, top,
      status: confirmation.status,
      tjl1ConfirmationAttempts: confirmation.tjl1ConfirmationAttempts,
      confirmationTime: confirmation.confirmationTime,
      confirmationWindowCloseTime: confirmation.confirmationWindowCloseTime,
      // A pending TJL1 is drawn from formation, but a VALID TJL1 only starts
      // looking for its first trade tap after the confirming higher-TF close.
      activeFromTime: confirmation.status === 'valid'
        ? confirmation.confirmationTime ?? formationTime
        : formationTime,
    });
  };

  const linkTjlPair = (tjl1: StructureZone, tjl2: StructureZone) => {
    const tjl1Midpoint = (tjl1.top + tjl1.bottom) / 2;
    const tjl2Midpoint = (tjl2.top + tjl2.bottom) / 2;
    tjl1.invalidationDirection = tjl2Midpoint > tjl1Midpoint ? 'up' : 'down';
    if (pendingDouble && tjl1.isBuy !== (pendingDouble.direction === 'bullish')) {
      pendingDouble.intermediateZones.push(tjl1, tjl2);
    }
  };

  const replaceIntermediateTjlZones = () => {
    if (!pendingDouble) return;
    for (const zone of pendingDouble.intermediateZones) {
      const zoneIndex = zones.indexOf(zone);
      if (zoneIndex >= 0) zones.splice(zoneIndex, 1);
    }
    // The original DB/DT was hidden when the first TJL pair formed. Restore
    // that same zone for the existing Double CHoCH conversion rules.
    if (!zones.includes(pendingDouble.extreme)) zones.push(pendingDouble.extreme);
  };

  const addDbDtZone = (point: StructurePoint, name: 'DB' | 'DT', isBuy: boolean) => {
    const source = candles[point.index];
    const buffer = Math.abs(source.close - source.open) * 0.01;
    const bottomWick = Math.min(source.open, source.close) - source.low;
    const topWick = source.high - Math.max(source.open, source.close);
    return addZone({
      name, category: 'mg', isBuy, startTime: point.time,
      bottom: name === 'DB' ? point.price : point.price - (topWick + buffer),
      top: name === 'DB' ? point.price + (bottomWick + buffer) : point.price,
    });
  };

  const addSwing = (point: StructurePoint, direction: 'bullish' | 'bearish') => {
    if (pathStart.time !== point.time || pathStart.price !== point.price) {
      lines.push({
        id: `swing-${pathStart.time}-${point.time}-${point.price}`,
        type: 'swing', direction,
        fromTime: pathStart.time, fromPrice: pathStart.price,
        toTime: point.time, toPrice: point.price,
      });
    }
    pathStart = point;
  };

  const addLevel = (
    type: 'bos' | 'choch',
    direction: 'bullish' | 'bearish',
    point: StructurePoint,
    breakIndex: number,
    label: string,
  ) => lines.push({
    id: `${type}-${point.time}-${candles[breakIndex].time}`,
    type, direction,
    fromTime: point.time, fromPrice: point.price,
    toTime: candles[breakIndex].time, toPrice: point.price,
    label,
  });

  const removeStandaloneSwingMarker = (point: StructurePoint) => {
    const markerIndex = markers.findIndex((marker) => (
      Number(marker.time) === point.time && (marker.text === 'SL' || marker.text === 'SH')
    ));
    if (markerIndex >= 0) markers.splice(markerIndex, 1);
  };
  const hasStructureMarkerAt = (point: StructurePoint, position: 'aboveBar' | 'belowBar') => (
    markers.some((marker) => Number(marker.time) === point.time && marker.position === position)
  );

  for (let index = genesis.index + 1; index < candles.length; index += 1) {
    const candle = candles[index];
    const previous = candles[index - 1];

    if (currentTrendTjl2SweepTime === undefined && currentTrendTjl2
      && isTjl2LiquiditySweep(currentTrendTjl2, candle)) {
      currentTrendTjl2SweepTime = candle.time;
    }
    if (currentTrendTjl2CoverageTime === undefined && currentTrendTjl2
      && isTjl2LiquidityCoverage(currentTrendTjl2, candle)) {
      currentTrendTjl2CoverageTime = candle.time;
    }

    for (const zone of zones) {
      if (!zone.active) continue;
      // TJL1 is protected until its first mapped higher-timeframe candle has
      // closed. Before that close, a source-chart move cannot mark it invalid.
      const invalidationStart = zone.name === 'TJL1'
        ? zone.confirmationWindowCloseTime
        : zone.activeFromTime ?? zone.startTime;
      if (invalidationStart === undefined || candle.time < invalidationStart) continue;
      // Unfinished candles do not cancel zones. The shared rule invalidates
      // when a completed candle's full body is outside the invalid side.
      if (doesInvalidateZone(zone, candle)) {
        zone.active = false;
        zone.status = 'invalidated';
        zone.invalidatedAt = candle.time;
      }
    }

    const twoRed = candle.close < candle.open
      && previous.close < previous.open
      && candle.close < previous.low;
    const twoGreen = candle.close > candle.open
      && previous.close > previous.open
      && candle.close > previous.high;

    if (pendingDouble?.direction === 'bullish'
      && candle.time > pendingDouble.startedAt
      && hasStructureBreak(candle, pendingDouble.extreme.bottom, 'down')) {
      const originContext = pendingDouble.context;
      const doubleContext = buildDoubleChochContext(
        originContext,
        pendingDouble.extreme,
        'bearish',
        candle.time,
      );
      const startIndex = candles.findIndex((item) => item.time === pendingDouble!.startedAt);
      const doubleHigh = extreme(candles, Math.max(0, startIndex), index, 'high');
      addLevel('choch', 'bearish', pendingDouble.originalPoint, index, 'DOUBLE CHoCH');
      removeStandaloneSwingMarker(doubleHigh);
      markers.push(makeMarker(candles[doubleHigh.index], 'PH', 'aboveBar', '#b91c1c'));
      replaceIntermediateTjlZones();
      const qmlA = convertZone(pendingDouble.qml, 'QML A+', false, candle.time);
      const qmlAA = convertZone(pendingDouble.secondary, 'QML A++', false, candle.time);
      const sbr = convertZone(pendingDouble.extreme, 'SBR', false, candle.time);
      const dtd = addDbDtZone(doubleHigh, 'DT', false);
      dtd.name = 'DTD';
      markMajorLiquidityZone(dtd, candle.time);
      if (doubleContext) applyDoubleChochContext(doubleContext, qmlA, qmlAA, sbr, dtd);
      pendingDouble = null;
      trend = 'bearish';
      protectedPoint = doubleHigh;
      currentTrendTjl1 = null;
      currentTrendTjl2 = null;
      currentTrendTjl2SweepTime = undefined;
      currentTrendTjl2CoverageTime = undefined;
      pathStart = doubleHigh;
      activeHigh = null;
      activeLow = null;
      bearishBreakCount = 0;
      lastLHConfirmIndex = null;
      continue;
    }
    if (pendingDouble?.direction === 'bearish'
      && candle.time > pendingDouble.startedAt
      && hasStructureBreak(candle, pendingDouble.extreme.top, 'up')) {
      const originContext = pendingDouble.context;
      const doubleContext = buildDoubleChochContext(
        originContext,
        pendingDouble.extreme,
        'bullish',
        candle.time,
      );
      const startIndex = candles.findIndex((item) => item.time === pendingDouble!.startedAt);
      const doubleLow = extreme(candles, Math.max(0, startIndex), index, 'low');
      addLevel('choch', 'bullish', pendingDouble.originalPoint, index, 'DOUBLE CHoCH');
      removeStandaloneSwingMarker(doubleLow);
      markers.push(makeMarker(candles[doubleLow.index], 'PL', 'belowBar', '#047857'));
      replaceIntermediateTjlZones();
      const qmlA = convertZone(pendingDouble.qml, 'QML A+', true, candle.time);
      const qmlAA = convertZone(pendingDouble.secondary, 'QML A++', true, candle.time);
      const rbs = convertZone(pendingDouble.extreme, 'RBS', true, candle.time);
      const dbd = addDbDtZone(doubleLow, 'DB', true);
      dbd.name = 'DBD';
      markMajorLiquidityZone(dbd, candle.time);
      if (doubleContext) applyDoubleChochContext(doubleContext, qmlA, qmlAA, rbs, dbd);
      pendingDouble = null;
      trend = 'bullish';
      protectedPoint = doubleLow;
      currentTrendTjl1 = null;
      currentTrendTjl2 = null;
      currentTrendTjl2SweepTime = undefined;
      currentTrendTjl2CoverageTime = undefined;
      pathStart = doubleLow;
      activeHigh = null;
      activeLow = null;
      bullishBreakCount = 0;
      lastHLConfirmIndex = null;
      continue;
    }
    if (trend === 'bullish') {
      // A close through PL without the full-body Double CHoCH break starts
      // a fresh bearish BOS using the usual TJL pair.
      if (pendingDouble?.direction === 'bullish'
        && candle.time > pendingDouble.startedAt
        && candle.complete !== false
        && candle.close < protectedPoint.price) {
        const confirmedLow = protectedPoint;
        const confirmedHigh = activeHigh
          ?? extreme(candles, confirmedLow.index, index, 'high');
        removeStandaloneSwingMarker(confirmedHigh);
        markers.push(
          makeMarker(candles[confirmedLow.index], 'LL', 'belowBar', '#dc2626'),
          makeMarker(candles[confirmedHigh.index], 'LH', 'aboveBar', '#dc2626'),
        );
        addSwing(confirmedLow, 'bearish');
        addSwing(confirmedHigh, 'bearish');
        addLevel('bos', 'bearish', confirmedLow, index, 'BOS');
        const oldExtremeIndex = zones.indexOf(pendingDouble.extreme);
        if (oldExtremeIndex >= 0) zones.splice(oldExtremeIndex, 1);
        currentTrendTjl1 = addTjlZone(confirmedLow, 'TJL1', false, 'low', candle.time + sourceBarSeconds);
        currentTrendTjl2 = addTjlZone(confirmedHigh, 'TJL2', false, 'high', candle.time + sourceBarSeconds);
        linkTjlPair(currentTrendTjl1, currentTrendTjl2);
        lastBearishLow = confirmedLow;
        if (options.allowSupplyDemand) {
          const originIndex = findOrderBlock(candles, confirmedLow.index, index, false);
          const origin = candles[originIndex];
          addZone({ name: 'SUPPLY', category: 'supplyDemand', isBuy: false, startTime: origin.time,
            activeFromTime: candle.time + sourceBarSeconds,
            top: origin.high, bottom: Math.min(origin.open, origin.close) });
        }
        // Keep the original CHoCH through this provisional TJL structure.
        trend = 'bearish';
        protectedPoint = confirmedHigh;
        activeHigh = null;
        activeLow = null;
        bearishBreakCount = 1;
        lastLHConfirmIndex = index;
        continue;
      }
      if (twoRed && activeHigh === null) {
        const leftBound = bullishBreakCount === 0
          ? protectedPoint.index
          : (lastHLConfirmIndex ?? protectedPoint.index);
        // The first red candle can own the SH wick. The second red candle only
        // confirms the retracement, so it cannot relocate the swing or zone.
        activeHigh = selectTwoCandleRetracementPivot(candles, leftBound, index, 'high');
        // This SH is the same candidate point that later becomes HH.
        if (!hasStructureMarkerAt(activeHigh, 'aboveBar')) {
          markers.push(makeMarker(candles[activeHigh.index], 'SH', 'aboveBar', '#64748b', 'circle', 0.55));
        }
        // External SH is Point 0 for a bearish internal ISS, bounded by PL.
        issAnchors.push({ direction: 'bearish', start: activeHigh, boundary: protectedPoint });
      }

      if (activeHigh && candle.complete !== false && candle.close > activeHigh.price) {
        const confirmedHigh = activeHigh;
        const confirmedLow = extreme(
          candles, confirmedHigh.index, index, 'low', lastHLConfirmIndex,
        );
        removeStandaloneSwingMarker(confirmedHigh);
        markers.push(
          // Once confirmed, the provisional SH/PL role is finished. Keep only
          // the permanent structure label so old candidate labels do not
          // accumulate across the chart.
          makeMarker(candles[confirmedHigh.index], 'HH', 'aboveBar', '#059669'),
          makeMarker(candles[confirmedLow.index], 'HL', 'belowBar', '#059669'),
        );
        addSwing(confirmedHigh, 'bullish');
        addSwing(confirmedLow, 'bullish');
        addLevel('bos', 'bullish', confirmedHigh, index, 'BOS');

        const sweptTjl2 = currentTrendTjl2;
        const sweepTime = currentTrendTjl2SweepTime;
        const coverageTime = currentTrendTjl2CoverageTime;
        currentTrendTjl1 = addTjlZone(confirmedHigh, 'TJL1', true, 'high', candle.time + sourceBarSeconds);
        currentTrendTjl2 = addTjlZone(confirmedLow, 'TJL2', true, 'low', candle.time + sourceBarSeconds);
        linkTjlPair(currentTrendTjl1, currentTrendTjl2);
        if (sweptTjl2 && (sweepTime !== undefined || coverageTime !== undefined)) {
          promoteTjl2ToMajorLiquidity(currentTrendTjl2, sweptTjl2,
            sweepTime ?? coverageTime!, candle.time, sweepTime === undefined ? 'coverage' : 'sweep');
        }
        currentTrendTjl2SweepTime = undefined;
        currentTrendTjl2CoverageTime = undefined;
        lastBullishHigh = confirmedHigh;
        if (options.allowSupplyDemand) {
          const originIndex = findOrderBlock(candles, confirmedHigh.index, index, true);
          const origin = candles[originIndex];
          addZone({ name: 'DEMAND', category: 'supplyDemand', isBuy: true, startTime: origin.time,
            activeFromTime: candle.time + sourceBarSeconds,
            top: Math.max(origin.open, origin.close), bottom: origin.low });
        }
        protectedPoint = confirmedLow;
        lastHLConfirmIndex = index;
        activeHigh = null;
        bullishBreakCount += 1;
        if (pendingDouble?.direction === 'bullish') pendingDouble = null;
      }

      if (index > 1 && hasFullBodyClosedBeyond(candle, protectedPoint.price, 'down')) {
        addLevel('choch', 'bearish', protectedPoint, index, 'CHoCH');
        // If the two-red retracement already confirmed an SH, CHoCH must
        // promote that exact wick. Re-scanning through the break candle can
        // move both the protected point and its DT zone to an unconfirmed wick.
        const newProtectedHigh = activeHigh
          ?? extreme(candles, protectedPoint.index, index, 'high');
        removeStandaloneSwingMarker(newProtectedHigh);
        markers.push(makeMarker(candles[newProtectedHigh.index], 'PH', 'aboveBar', '#b91c1c'));
        // Confirmed uptrend → downtrend: HH/TJL1 becomes QML, HL/TJL2 becomes
        // SBR, and the newly identified PH becomes the DT zone.
        const lastTjl1 = currentTrendTjl1;
        const lastTjl2 = currentTrendTjl2;
        for (const candidate of zones) {
          if (candidate !== lastTjl1 && candidate.category === 'mg' && candidate.name === 'TJL1') {
            supersedePendingTjl1(candidate, candle.time);
          }
        }
        const chochContext = buildChochContext('bearish', lastTjl1, lastTjl2, candle.time);
        const qml = lastTjl1 ? convertZone(lastTjl1, 'QML', false, candle.time) : null;
        const sbr = lastTjl2 ? convertZone(lastTjl2, 'SBR', false, candle.time) : null;
        const dt = addDbDtZone(newProtectedHigh, 'DT', false);
        applyChochContext(chochContext, qml, sbr, dt);
        pendingDouble = qml && sbr && classifyDoubleChoch(chochContext.chochClass, false)
          ? { direction: 'bearish', qml, secondary: sbr, extreme: dt, startedAt: candle.time, context: chochContext, originalPoint: newProtectedHigh, intermediateZones: [] }
          : null;
        trend = 'bearish';
        protectedPoint = newProtectedHigh;
        currentTrendTjl1 = null;
        currentTrendTjl2 = null;
        currentTrendTjl2SweepTime = undefined;
        currentTrendTjl2CoverageTime = undefined;
        pathStart = newProtectedHigh;
        activeHigh = null;
        activeLow = null;
        bearishBreakCount = 0;
        lastLHConfirmIndex = null;
      }
    } else {
      // A close through PH without the full-body Double CHoCH break starts
      // a fresh bullish BOS using the usual TJL pair.
      if (pendingDouble?.direction === 'bearish'
        && candle.time > pendingDouble.startedAt
        && candle.complete !== false
        && candle.close > protectedPoint.price) {
        const confirmedHigh = protectedPoint;
        const confirmedLow = activeLow
          ?? extreme(candles, confirmedHigh.index, index, 'low');
        removeStandaloneSwingMarker(confirmedLow);
        markers.push(
          makeMarker(candles[confirmedHigh.index], 'HH', 'aboveBar', '#059669'),
          makeMarker(candles[confirmedLow.index], 'HL', 'belowBar', '#059669'),
        );
        addSwing(confirmedHigh, 'bullish');
        addSwing(confirmedLow, 'bullish');
        addLevel('bos', 'bullish', confirmedHigh, index, 'BOS');
        const oldExtremeIndex = zones.indexOf(pendingDouble.extreme);
        if (oldExtremeIndex >= 0) zones.splice(oldExtremeIndex, 1);
        currentTrendTjl1 = addTjlZone(confirmedHigh, 'TJL1', true, 'high', candle.time + sourceBarSeconds);
        currentTrendTjl2 = addTjlZone(confirmedLow, 'TJL2', true, 'low', candle.time + sourceBarSeconds);
        linkTjlPair(currentTrendTjl1, currentTrendTjl2);
        lastBullishHigh = confirmedHigh;
        if (options.allowSupplyDemand) {
          const originIndex = findOrderBlock(candles, confirmedHigh.index, index, true);
          const origin = candles[originIndex];
          addZone({ name: 'DEMAND', category: 'supplyDemand', isBuy: true, startTime: origin.time,
            activeFromTime: candle.time + sourceBarSeconds,
            top: Math.max(origin.open, origin.close), bottom: origin.low });
        }
        // Keep the original CHoCH through this provisional TJL structure.
        trend = 'bullish';
        protectedPoint = confirmedLow;
        activeHigh = null;
        activeLow = null;
        bullishBreakCount = 1;
        lastHLConfirmIndex = index;
        continue;
      }
      if (twoGreen && activeLow === null) {
        const leftBound = bearishBreakCount === 0
          ? protectedPoint.index
          : (lastLHConfirmIndex ?? protectedPoint.index);
        // The first green candle can own the SL wick. The second green candle
        // only confirms the retracement, so the derived zone stays on this SL.
        activeLow = selectTwoCandleRetracementPivot(candles, leftBound, index, 'low');
        // This SL is the same candidate point that later becomes LL.
        if (!hasStructureMarkerAt(activeLow, 'belowBar')) {
          markers.push(makeMarker(candles[activeLow.index], 'SL', 'belowBar', '#64748b', 'circle', 0.55));
        }
        // External SL is Point 0 for a bullish internal ISS, bounded by PH.
        issAnchors.push({ direction: 'bullish', start: activeLow, boundary: protectedPoint });
      }

      if (activeLow && candle.complete !== false && candle.close < activeLow.price) {
        const confirmedLow = activeLow;
        const confirmedHigh = extreme(
          candles, confirmedLow.index, index, 'high', lastLHConfirmIndex,
        );
        removeStandaloneSwingMarker(confirmedLow);
        markers.push(
          // The active SL/PH has now been promoted to permanent structure.
          // Display only LL/LH; the next unconfirmed candidate keeps SL/PH.
          makeMarker(candles[confirmedLow.index], 'LL', 'belowBar', '#dc2626'),
          makeMarker(candles[confirmedHigh.index], 'LH', 'aboveBar', '#dc2626'),
        );
        addSwing(confirmedLow, 'bearish');
        addSwing(confirmedHigh, 'bearish');
        addLevel('bos', 'bearish', confirmedLow, index, 'BOS');

        const sweptTjl2 = currentTrendTjl2;
        const sweepTime = currentTrendTjl2SweepTime;
        const coverageTime = currentTrendTjl2CoverageTime;
        currentTrendTjl1 = addTjlZone(confirmedLow, 'TJL1', false, 'low', candle.time + sourceBarSeconds);
        currentTrendTjl2 = addTjlZone(confirmedHigh, 'TJL2', false, 'high', candle.time + sourceBarSeconds);
        linkTjlPair(currentTrendTjl1, currentTrendTjl2);
        if (sweptTjl2 && (sweepTime !== undefined || coverageTime !== undefined)) {
          promoteTjl2ToMajorLiquidity(currentTrendTjl2, sweptTjl2,
            sweepTime ?? coverageTime!, candle.time, sweepTime === undefined ? 'coverage' : 'sweep');
        }
        currentTrendTjl2SweepTime = undefined;
        currentTrendTjl2CoverageTime = undefined;
        lastBearishLow = confirmedLow;
        if (options.allowSupplyDemand) {
          const originIndex = findOrderBlock(candles, confirmedLow.index, index, false);
          const origin = candles[originIndex];
          addZone({ name: 'SUPPLY', category: 'supplyDemand', isBuy: false, startTime: origin.time,
            activeFromTime: candle.time + sourceBarSeconds,
            top: origin.high, bottom: Math.min(origin.open, origin.close) });
        }
        protectedPoint = confirmedHigh;
        lastLHConfirmIndex = index;
        activeLow = null;
        bearishBreakCount += 1;
        if (pendingDouble?.direction === 'bearish') pendingDouble = null;
      }

      if (index > 1 && hasFullBodyClosedBeyond(candle, protectedPoint.price, 'up')) {
        addLevel('choch', 'bullish', protectedPoint, index, 'CHoCH');
        // If the two-green retracement already confirmed an SL, CHoCH must
        // promote that exact wick. The DB zone therefore starts at the same
        // valid retracement point instead of a later arbitrary lower wick.
        const newProtectedLow = activeLow
          ?? extreme(candles, protectedPoint.index, index, 'low');
        removeStandaloneSwingMarker(newProtectedLow);
        markers.push(makeMarker(candles[newProtectedLow.index], 'PL', 'belowBar', '#047857'));
        // Confirmed downtrend → uptrend: LL/TJL1 becomes QML, LH/TJL2 becomes
        // RBS, and the newly identified PL becomes the DB zone.
        const lastTjl1 = currentTrendTjl1;
        const lastTjl2 = currentTrendTjl2;
        for (const candidate of zones) {
          if (candidate !== lastTjl1 && candidate.category === 'mg' && candidate.name === 'TJL1') {
            supersedePendingTjl1(candidate, candle.time);
          }
        }
        const chochContext = buildChochContext('bullish', lastTjl1, lastTjl2, candle.time);
        const qml = lastTjl1 ? convertZone(lastTjl1, 'QML', true, candle.time) : null;
        const rbs = lastTjl2 ? convertZone(lastTjl2, 'RBS', true, candle.time) : null;
        const db = addDbDtZone(newProtectedLow, 'DB', true);
        applyChochContext(chochContext, qml, rbs, db);
        pendingDouble = qml && rbs && classifyDoubleChoch(chochContext.chochClass, false)
          ? { direction: 'bullish', qml, secondary: rbs, extreme: db, startedAt: candle.time, context: chochContext, originalPoint: newProtectedLow, intermediateZones: [] }
          : null;
        trend = 'bullish';
        protectedPoint = newProtectedLow;
        currentTrendTjl1 = null;
        currentTrendTjl2 = null;
        currentTrendTjl2SweepTime = undefined;
        currentTrendTjl2CoverageTime = undefined;
        pathStart = newProtectedLow;
        activeHigh = null;
        activeLow = null;
        bullishBreakCount = 0;
        lastHLConfirmIndex = null;
      }
    }
  }

  const sortedMarkers = markers.sort((a, b) => Number(a.time) - Number(b.time));
  const visibleMarkers = sortedMarkers.length > 180
    ? [sortedMarkers[0], ...sortedMarkers.slice(-179)]
    : sortedMarkers;
  const iss = findIssFiveWaves(
    candles,
    issAnchors,
    sourceBarSeconds,
    zoneVisualBars,
    options.confirmationBarSeconds,
    // CHoCH ends the post-ISS run. A BOS ends it only when the same completed
    // break would otherwise also be reported as an internal BOS below.
    lines.filter((line) => line.type === 'choch').map((line) => line.toTime),
    options.vipSupport,
    lines.filter((line) => line.type === 'bos'),
  );
  issMarkers.push(...iss.markers);
  internalMarkers.push(...iss.internalMarkers);
  zones.push(...iss.zones);
  lines.push(...iss.lines);
  const uniqueZones = deduplicateStructureZones(zones);
  zones.splice(0, zones.length, ...uniqueZones);
  const uniqueLines = Array.from(new Map(lines.map((line) => [line.id, line])).values());
  lines.splice(0, lines.length, ...uniqueLines);
  const uniqueInternalMarkers = Array.from(new Map(internalMarkers.map((marker) => [
    `${String(marker.time)}:${marker.position}:${marker.text}`,
    marker,
  ])).values());
  internalMarkers.splice(0, internalMarkers.length, ...uniqueInternalMarkers);
  applyFibConfluence(candles, zones);
  const engulfingMarkers = applyEngulfingConfluence(candles, zones);
  const visibleLines = lines.length > 160
    ? [lines[0], ...lines.slice(-159)]
    : lines;
  // MG Bhai's getRightTime first uses the real timestamp at barIndex + width.
  // Using seconds alone crosses weekend/session gaps and can make a box render
  // to the chart edge, so every zone is capped at the actual 30th source bar.
  const candleIndicesByTime = new Map<number, number>();
  candles.forEach((candle, index) => {
    if (!candleIndicesByTime.has(candle.time)) candleIndicesByTime.set(candle.time, index);
  });
  const endTimeForZone = (startTime: number) => {
    const startIndex = candleIndicesByTime.get(startTime);
    if (startIndex === undefined) return startTime;
    return candles[Math.min(candles.length - 1, startIndex + zoneVisualBars)].time;
  };

  // MG Bhai tap rule: after a zone's creation candle, its first candle whose
  // high/low overlaps the complete price range is the one recorded as the tap.
  for (const zone of zones) {
    const tapIndices = findZoneTapIndices(candles, zone);
    if (tapIndices.length > 0) {
      const firstTapIndex = tapIndices[0];
      const lastTapIndex = tapIndices[tapIndices.length - 1];
      zone.tapTime = candles[firstTapIndex].time;
      zone.tapBarsAgo = candles.length - 1 - firstTapIndex;
      zone.lastTapTime = candles[lastTapIndex].time;
      zone.lastTapBarsAgo = candles.length - 1 - lastTapIndex;
      zone.tapCount = tapIndices.length;
    }

    // TJL1 uses the same fixed visual width as every other zone.
    zone.endTime = endTimeForZone(zone.startTime);
  }

  const visibleZones = [...zones].sort((a, b) => a.startTime - b.startTime);

  return {
    markers: visibleMarkers,
    issMarkers: issMarkers.slice(-36),
    internalMarkers: internalMarkers.slice(-80),
    engulfingMarkers,
    zones: visibleZones,
    lines: visibleLines,
    trend,
    genesis: { time: genesis.time, price: genesis.price },
  };
}

export function findIssFiveWaves(
  candles: StructureCandle[],
  anchors: { direction: 'bullish' | 'bearish'; start: StructurePoint; boundary: StructurePoint }[],
  sourceBarSeconds: number,
  zoneVisualBars: number,
  confirmationBarSeconds?: number,
  externalStructureTimes: number[] = [],
  vipSupport?: VipSupportContext | VipSupportContext[],
  externalBosLines: readonly StructureLine[] = [],
): {
  markers: IssMarker[];
  internalMarkers: SeriesMarker<UTCTimestamp>[];
  lines: StructureLine[];
  zones: StructureZone[];
} {
  // ISS uses only the current chart timeframe. Point 0 is an external SL/SH,
  // and the five internal points must remain inside its PH/PL boundary.
  const resolveConfirmation = createTjl1ConfirmationResolver(candles);
  const hasStructureBreak = createStructureBreakResolver(resolveConfirmation, sourceBarSeconds, confirmationBarSeconds);
  const markers: IssMarker[] = [];
  const internalMarkers: SeriesMarker<UTCTimestamp>[] = [];
  const lines: StructureLine[] = [];
  const zones: StructureZone[] = [];
  const patterns: { direction: 'bullish' | 'bearish'; points: StructurePoint[]; confirmedAt: number; anchor: typeof anchors[number]; wave3: StructureZone; wave4: StructureZone }[] = [];

  const complete = (
    points: StructurePoint[],
    direction: 'bullish' | 'bearish',
    confirmedAt: number,
    anchor: typeof anchors[number],
  ) => {
    const isBullish = direction === 'bullish';
    points.forEach((point, index) => {
      const text = index === 5 ? '⑤ ISS' : ['⓪', '①', '②', '③', '④'][index];
      const isHighPoint = isBullish ? index % 2 === 1 : index % 2 === 0;
      markers.push({
        ...makeMarker(
          candles[point.index], text, isHighPoint ? 'aboveBar' : 'belowBar', '#d97706',
          'circle', 2,
        ),
        pivotPrice: point.price,
      });
      if (index > 0) lines.push({
        id: `iss-${direction}-${points[index - 1].time}-${point.time}`,
        type: 'iss', direction,
        fromTime: points[index - 1].time, fromPrice: points[index - 1].price,
        toTime: point.time, toPrice: point.price,
      });
    });
    const point0 = points[0];
    const wave3 = points[3]; // second TJL1
    const wave4 = points[4]; // second TJL2
    const point5 = points[5];
    const candle3 = candles[wave3.index];
    const candle4 = candles[wave4.index];
    const buffer3 = Math.abs(candle3.close - candle3.open) * 0.01;
    const buffer4 = Math.abs(candle4.close - candle4.open) * 0.01;
    const wick3 = isBullish
      ? candle3.high - Math.max(candle3.open, candle3.close)
      : Math.min(candle3.open, candle3.close) - candle3.low;
    const wick4 = isBullish
      ? Math.min(candle4.open, candle4.close) - candle4.low
      : candle4.high - Math.max(candle4.open, candle4.close);
    const wave3Bottom = isBullish ? wave3.price - (wick3 + buffer3) : wave3.price;
    const wave3Top = isBullish ? wave3.price : wave3.price + (wick3 + buffer3);
    // Level 3 is the ISS equivalent of TJL1. The completed five-wave pattern
    // creates it, then the mapped higher timeframe must close through its
    // confirmation side before it becomes valid/tradeable.
    const wave3FormationTime = confirmedAt + sourceBarSeconds;
    const wave3Confirmation = resolveConfirmation({
      confirmationDirection: isBullish ? 'up' : 'down',
      bottom: wave3Bottom,
      top: wave3Top,
      formationTime: wave3FormationTime,
      sourceBarSeconds,
      confirmationBarSeconds,
    });
    const wave3Zone: StructureZone = {
        id: `iss-l3-${wave3.time}`, name: 'ISS L3', category: 'iss', isBuy: isBullish,
        startTime: wave3.time,
        endTime: wave3.time + sourceBarSeconds * zoneVisualBars,
        activeFromTime: wave3Confirmation.status === 'valid'
          ? wave3Confirmation.confirmationTime ?? wave3FormationTime
          : wave3FormationTime,
        bottom: wave3Bottom,
        top: wave3Top,
        active: wave3Confirmation.status === 'valid' || wave3Confirmation.status === 'pending',
        status: wave3Confirmation.status,
        tjl1ConfirmationAttempts: wave3Confirmation.tjl1ConfirmationAttempts,
        confirmationTime: wave3Confirmation.confirmationTime,
        confirmationWindowCloseTime: wave3Confirmation.confirmationWindowCloseTime,
        invalidationDirection: isBullish ? 'down' : 'up',
        issPoint0Time: point0.time,
        issPoint0Price: point0.price,
        issPoint5Time: point5.time,
        issPoint5Price: point5.price,
        issDirection: direction,
        issCompletionTime: confirmedAt,
      };
    const wave4Zone: StructureZone = {
        id: `iss-l4-${wave4.time}`, name: 'ISS L4', category: 'iss', isBuy: isBullish,
        startTime: wave4.time,
        endTime: wave4.time + sourceBarSeconds * zoneVisualBars,
        activeFromTime: confirmedAt,
        bottom: isBullish ? wave4.price : wave4.price - (wick4 + buffer4),
        top: isBullish ? wave4.price + (wick4 + buffer4) : wave4.price, active: true, status: 'valid',
        issPoint0Time: point0.time,
        issPoint0Price: point0.price,
        issPoint5Time: point5.time,
        issPoint5Price: point5.price,
        issDirection: direction,
        issCompletionTime: confirmedAt,
      };
    zones.push(wave3Zone, wave4Zone);
    patterns.push({ direction, points, confirmedAt, anchor, wave3: wave3Zone, wave4: wave4Zone });
  };

  const withinBoundary = (point: StructurePoint, anchor: typeof anchors[number]) => (
    anchor.direction === 'bullish'
      ? point.price <= anchor.boundary.price
      : point.price >= anchor.boundary.price
  );

  for (const anchor of anchors) {
    const points: StructurePoint[] = [anchor.start];
    let state = 1;
    for (let index = anchor.start.index + 2; index < candles.length; index += 1) {
      const candle = candles[index];
      const previous = candles[index - 1];
      // An ISS reversal needs two same-colour candles and a wick break by the
      // second close. Without the wick break, tiny continuation candles can
      // replace a valid wave pivot (for example Point 1) too early.
      const twoRed = candle.close < candle.open
        && previous.close < previous.open
        && candle.close < previous.low;
      const twoGreen = candle.close > candle.open
        && previous.close > previous.open
        && candle.close > previous.high;
      const reversal = anchor.direction === 'bullish' ? twoRed : twoGreen;
      const highOrLow = anchor.direction === 'bullish' ? 'high' : 'low';
      const lowOrHigh = anchor.direction === 'bullish' ? 'low' : 'high';
      const bodyBreaks = (point: StructurePoint) => (
        anchor.direction === 'bullish'
          ? candle.close > point.price
          : candle.close < point.price
      );

      // Point 0 is the external SL/SH. A body-close through it invalidates the
      // complete ISS immediately; the next external swing starts a fresh ISS.
      const pointZeroBroken = anchor.direction === 'bullish'
        ? candle.close < points[0].price
        : candle.close > points[0].price;
      if (pointZeroBroken) break;

      if (state === 1 && reversal) {
        // Same wick selection as TJL1: after the two-candle retracement, use
        // the full highest/lowest wick through its first candle. The second
        // retracement candle confirms the turn but is not part of the pivot.
        const point1 = selectTwoCandleRetracementPivot(candles, points[0].index + 1, index, highOrLow);
        if (withinBoundary(point1, anchor)) {
          points.push(point1);
          state = 2;
        }
      } else if (state === 2 && bodyBreaks(points[1])) {
        // Point 2 is the full pullback extreme between Point 1 and its
        // BOS-style body close, not merely the first two-green candle low.
        const point2 = extreme(candles, points[1].index + 1, index, lowOrHigh);
        if (withinBoundary(point2, anchor)) {
          points.push(point2);
          state = 3;
        }
      } else if (state === 2 && reversal) {
        // Like TJL1, Point 1 stays provisional until its BOS body-close. If a
        // later two-candle retracement makes a higher/lower wick, use that
        // latest extreme as Point 1.
        const replacement = selectTwoCandleRetracementPivot(candles, points[0].index + 1, index, highOrLow);
        const isMoreExtreme = anchor.direction === 'bullish'
          ? replacement.price > points[1].price
          : replacement.price < points[1].price;
        if (isMoreExtreme && withinBoundary(replacement, anchor)) points[1] = replacement;
      } else if (state === 3 && reversal) {
        const point3 = selectTwoCandleRetracementPivot(candles, points[2].index + 1, index, highOrLow);
        if (withinBoundary(point3, anchor)) {
          points.push(point3);
          state = 4;
        }
      } else if (state === 4 && bodyBreaks(points[3])) {
        // Point 4 mirrors Point 2: use the extreme wick between Point 3 and
        // the body-close that breaks Point 3.
        const point4 = extreme(candles, points[3].index, index, lowOrHigh);
        if (withinBoundary(point4, anchor)) {
          points.push(point4);
          state = 5;
        }
      } else if (state === 5 && reversal) {
        const point5 = selectTwoCandleRetracementPivot(candles, points[4].index + 1, index, highOrLow);
        if (withinBoundary(point5, anchor)) {
          complete([...points, point5], anchor.direction, candle.time, anchor);
        }
        break;
      }
    }
  }

  // Only external CHoCH timestamps are supplied here. Internal CHoCH events
  // deliberately remain inside the parent ISS lifecycle and do not reset L3.
  applyIssLevel3Lifecycle(zones, sourceBarSeconds, externalStructureTimes);

  const activateInternalZone = (
    zone: StructureZone,
    name: Extract<StructureZone['name'], 'Internal QML' | 'Internal QML A+' | 'Internal QML A++' | 'Internal SBR' | 'Internal RBS'>,
    isBuy: boolean,
    activeFromTime: number,
  ) => {
    zone.name = name;
    zone.category = 'internal';
    zone.isBuy = isBuy;
    zone.active = true;
    zone.status = 'valid';
    zone.activeFromTime = activeFromTime + sourceBarSeconds;
    zone.invalidationDirection = undefined;
    zone.invalidatedAt = undefined;
    zone.tapTime = undefined;
    zone.tapBarsAgo = undefined;
  };
  const addInternalExtremeZone = (
    point: StructurePoint,
    name: Extract<StructureZone['name'], 'Internal DT' | 'Internal DB'>,
    isBuy: boolean,
    activeFromTime: number,
  ) => {
    const candle = candles[point.index];
    const bodyLow = Math.min(candle.open, candle.close);
    const bodyHigh = Math.max(candle.open, candle.close);
    const buffer = Math.abs(candle.close - candle.open) * 0.01;
    const bottom = name === 'Internal DB'
      ? point.price
      : point.price - (candle.high - bodyHigh + buffer);
    const top = name === 'Internal DB'
      ? point.price + (bodyLow - candle.low + buffer)
      : point.price;
    const created: StructureZone = {
      id: `${name}-${point.time}-${point.price}`, name, category: 'internal', isBuy,
      startTime: point.time, activeFromTime,
      endTime: point.time + sourceBarSeconds * zoneVisualBars,
      bottom, top, active: true, status: 'valid',
    };
    zones.push(created);
    return created;
  };

  const addInternalTjlZone = (
    point: StructurePoint,
    name: 'Internal TJL1' | 'Internal TJL2',
    isBuy: boolean,
    pivotSide: 'high' | 'low',
    formationTime: number,
  ) => {
    if (name === 'Internal TJL1') {
      for (const candidate of zones) {
        if (candidate.category === 'internal' && candidate.name === 'Internal TJL1'
          && candidate.isBuy === isBuy) {
          supersedePendingTjl1(candidate, formationTime);
        }
      }
    }
    const source = candles[point.index];
    const buffer = Math.abs(source.close - source.open) * 0.01;
    const lowerBody = Math.min(source.open, source.close);
    const upperBody = Math.max(source.open, source.close);
    const bottomWick = lowerBody - source.low;
    const topWick = source.high - upperBody;
    const highPivot = pivotSide === 'high';
    const bottom = highPivot ? point.price - (topWick + buffer) : point.price;
    const top = highPivot ? point.price : point.price + (bottomWick + buffer);
    const confirmation = name === 'Internal TJL1'
      ? resolveConfirmation({
        confirmationDirection: isBuy ? 'up' : 'down',
        bottom,
        top,
        formationTime,
        sourceBarSeconds,
        confirmationBarSeconds,
      })
      : { status: 'valid' as const };
    const created: StructureZone = {
      id: `${name}-${point.time}-${point.price}`,
      name,
      category: 'internal',
      isBuy,
      startTime: point.time,
      tjlPairTime: formationTime,
      endTime: point.time + sourceBarSeconds * zoneVisualBars,
      activeFromTime: confirmation.status === 'valid'
        ? confirmation.confirmationTime ?? formationTime
        : formationTime,
      bottom,
      top,
      active: confirmation.status === 'valid' || confirmation.status === 'pending',
      status: confirmation.status,
      tjl1ConfirmationAttempts: confirmation.tjl1ConfirmationAttempts,
      confirmationTime: confirmation.confirmationTime,
      confirmationWindowCloseTime: confirmation.confirmationWindowCloseTime,
    };
    zones.push(created);
    return created;
  };

  const linkInternalTjlPair = (tjl1: StructureZone, tjl2: StructureZone) => {
    const tjl1Midpoint = (tjl1.top + tjl1.bottom) / 2;
    const tjl2Midpoint = (tjl2.top + tjl2.bottom) / 2;
    tjl1.invalidationDirection = tjl2Midpoint > tjl1Midpoint ? 'up' : 'down';
  };

  const addInternalLine = (
    type: Extract<StructureLine['type'], 'internal-swing' | 'internal-bos' | 'internal-choch'>,
    direction: 'bullish' | 'bearish',
    from: StructurePoint,
    to: StructurePoint,
    label?: string,
  ) => {
    if (type === 'internal-swing' && from.time === to.time && from.price === to.price) return;
    lines.push({
      id: `${type}-${from.time}-${to.time}-${to.price}`,
      type,
      direction,
      fromTime: from.time,
      fromPrice: from.price,
      toTime: to.time,
      toPrice: to.price,
      label,
    });
  };

  const internalVipSupportContexts = !vipSupport
    ? []
    : Array.isArray(vipSupport) ? vipSupport : [vipSupport];
  const resolveInternalVipSupportTap = createVipSupportTapResolver(candles, internalVipSupportContexts);
  let lastInternalVipSupportTapTimeUsed: number | undefined;
  const buildInternalChochContext = (
    direction: 'bullish' | 'bearish',
    tjl1: StructureZone | null,
    tjl2: StructureZone | null,
    sourceChochTime: number,
  ): ChochMetadata => {
    const formationTime = sourceChochTime + sourceBarSeconds;
    const tjl1Confirmed = wasTjl1ConfirmedBy(tjl1, formationTime);
    const tjl2Confirmation = tjl2
      ? resolveConfirmation({
        confirmationDirection: direction === 'bullish' ? 'up' : 'down',
        bottom: tjl2.bottom,
        top: tjl2.top,
        formationTime,
        sourceBarSeconds,
        confirmationBarSeconds,
      })
      : { status: 'pending' as const };
    const candidateVipTap = tjl2
      ? resolveInternalVipSupportTap(
        sourceChochTime,
        direction === 'bullish',
      )
      : undefined;
    const vipTap = selectFreshVipSupportTap(
      candidateVipTap,
      lastInternalVipSupportTapTimeUsed,
    );
    if (vipTap) lastInternalVipSupportTapTimeUsed = vipTap.tapTime;
    return {
      ...classifyChoch({
        tjl1Confirmed,
        tjl2Confirmed: tjl2Confirmation.status === 'valid',
        vipZoneTapped: vipTap !== undefined,
      }),
      chochTime: sourceChochTime,
      chochConfirmationTime: tjl2Confirmation.confirmationTime,
      vipSupportTimeframe: vipTap?.timeframe,
      vipSupportZone: vipTap?.zone.name,
      vipSupportTapTime: vipTap?.tapTime,
    };
  };
  const applyInternalChochContext = (
    context: ChochMetadata,
    ...contextZones: Array<StructureZone | null>
  ) => {
    for (const zone of contextZones) {
      if (zone) Object.assign(zone, context);
    }
  };
  const internalChochLabel = (context: ChochMetadata) => (
    `INT CHoCH · ${context.chochClass === 'pending' ? 'WAIT' : context.chochClass.toUpperCase()}`
  );

  for (const pattern of patterns) {
    const confirmedIndex = candles.findIndex((candle) => candle.time === pattern.confirmedAt);
    if (confirmedIndex < 0) continue;
    const point3 = pattern.points[3];
    const point4 = pattern.points[4];
    const point5 = pattern.points[5];
    const isBullishIss = pattern.direction === 'bullish';
    const stopTime = externalStructureTimes.find((time) => time > pattern.confirmedAt) ?? Infinity;
    // ISS L3/L4 remain the only visible zones at completion. Internal TJL1/2
    // begin only after price confirms continuation beyond Point 5. Point 3/4
    // are retained as a hidden seed pair solely for a direct Point-5 CHoCH.
    let pendingInternalDouble: {
      direction: 'bullish' | 'bearish'; qml: StructureZone; secondary: StructureZone;
      extreme: StructureZone; startedAt: number; context: ChochMetadata;
      originalPoint: StructurePoint; intermediateZones: StructureZone[];
    } | null = null;
    let internalTrend: 'bullish' | 'bearish' = pattern.direction;
    let protectedPoint = point4;
    let pathStart = point5;
    let activeHigh: StructurePoint | null = null;
    let activeLow: StructurePoint | null = null;
    let currentTjl1: StructureZone | null = null;
    let currentTjl2: StructureZone | null = null;
    let initialIssPairAvailable = true;
    const linkTrackedInternalTjlPair = (tjl1: StructureZone, tjl2: StructureZone) => {
      linkInternalTjlPair(tjl1, tjl2);
      if (pendingInternalDouble && tjl1.isBuy !== (pendingInternalDouble.direction === 'bullish')) {
        pendingInternalDouble.intermediateZones.push(tjl1, tjl2);
      }
    };
    const seedDirectChochPair = () => {
      if (!initialIssPairAvailable || currentTjl1 || currentTjl2) return;
      currentTjl1 = addInternalTjlZone(
        point3,
        'Internal TJL1',
        isBullishIss,
        isBullishIss ? 'high' : 'low',
        pattern.confirmedAt + sourceBarSeconds,
      );
      currentTjl2 = addInternalTjlZone(
        point4,
        'Internal TJL2',
        isBullishIss,
        isBullishIss ? 'low' : 'high',
        pattern.confirmedAt + sourceBarSeconds,
      );
      linkInternalTjlPair(currentTjl1, currentTjl2);
    };
    let lastBullishConfirmIndex: number | null = isBullishIss ? point5.index : null;
    let lastBearishConfirmIndex: number | null = isBullishIss ? null : point5.index;
    // Internal reversal structure is not established by ISS completion alone.
    // At least one continuation BOS after Point 5 must confirm the working
    // internal HH/HL or LL/LH pair before an opposite close can be CHoCH.
    let hasPostIssInternalBos = false;

    for (let index = point5.index + 1; index < candles.length; index += 1) {
      const candle = candles[index];
      const previous = candles[index - 1];
      if (candle.time >= stopTime) {
        if (currentTjl1) supersedePendingTjl1(currentTjl1, stopTime);
        break;
      }
      const twoRed = candle.close < candle.open
        && previous.close < previous.open
        && candle.close < previous.low;
      const twoGreen = candle.close > candle.open
        && previous.close > previous.open
        && candle.close > previous.high;

      if (pendingInternalDouble && candle.time > pendingInternalDouble.startedAt) {
        const pending = pendingInternalDouble;
        const isBuy = pending.direction === 'bearish';
        const direction = isBuy ? 'bullish' : 'bearish';
        const boundary = isBuy ? pending.extreme.top : pending.extreme.bottom;
        if (hasStructureBreak(candle, boundary, isBuy ? 'up' : 'down')) {
          const confirmation = resolveConfirmation({
            confirmationDirection: isBuy ? 'up' : 'down', bottom: pending.extreme.bottom,
            top: pending.extreme.top, formationTime: candle.time + sourceBarSeconds,
            sourceBarSeconds, confirmationBarSeconds,
          });
          const classification = classifyDoubleChoch(pending.context.chochClass, confirmation.status === 'valid');
          const startIndex = candles.findIndex(item => item.time === pending.startedAt);
          const newProtected = extreme(candles, Math.max(0, startIndex), index, isBuy ? 'low' : 'high');
          addInternalLine('internal-choch', direction, pending.originalPoint,
            { index, time: candle.time, price: pending.originalPoint.price }, 'INT DOUBLE CHoCH');
          for (const zone of pending.intermediateZones) {
            const zoneIndex = zones.indexOf(zone);
            if (zoneIndex >= 0) zones.splice(zoneIndex, 1);
          }
          // Restore the original DB/DT hidden by the intermediate TJL pair.
          if (!zones.includes(pending.extreme)) zones.push(pending.extreme);
          activateInternalZone(pending.qml, 'Internal QML A+', isBuy, candle.time);
          activateInternalZone(pending.secondary, 'Internal QML A++', isBuy, candle.time);
          activateInternalZone(pending.extreme, isBuy ? 'Internal RBS' : 'Internal SBR', isBuy, candle.time);
          const liquidity = addInternalExtremeZone(newProtected,
            isBuy ? 'Internal DB' : 'Internal DT', isBuy, candle.time + sourceBarSeconds);
          liquidity.name = isBuy ? 'Internal DBD' : 'Internal DTD';
          markMajorLiquidityZone(liquidity, candle.time);
          for (const zone of [pending.qml, pending.secondary, pending.extreme, liquidity]) {
            Object.assign(zone, classification, {
              doubleChochTime: candle.time,
              doubleChochConfirmationTime: confirmation.confirmationTime,
              doubleChochConfirmationDirection: isBuy ? 'up' : 'down',
              confirmationRouteDisabled: confirmationBarSeconds === DISABLED_HIGHER_TIMEFRAME_CONFIRMATION,
            });
            zone.tradeable = isDoubleChochZoneTradeable(zone.doubleChochOriginClass, zone.doubleChochStatus, zone.name);
            activateZoneAfterChoch(zone, candle.time, sourceBarSeconds);
          }
          internalMarkers.push(makeMarker(candles[newProtected.index], isBuy ? 'I PL' : 'I PH',
            isBuy ? 'belowBar' : 'aboveBar', isBuy ? '#047857' : '#be123c'));
          pendingInternalDouble = null;
          internalTrend = direction;
          protectedPoint = newProtected;
          pathStart = newProtected;
          currentTjl1 = null;
          currentTjl2 = null;
          activeHigh = null;
          activeLow = null;
          lastBullishConfirmIndex = null;
          lastBearishConfirmIndex = null;
          hasPostIssInternalBos = false;
          initialIssPairAvailable = false;
          continue;
        }
        // A partial-body close creates a TJL pair while the original CHoCH
        // boundary stays available for a later full-body Double CHoCH.
        if (internalTrend === pending.direction && candle.complete !== false
          && (isBuy ? candle.close > protectedPoint.price : candle.close < protectedPoint.price)) {
          const boundaryPoint = protectedPoint;
          const oppositePoint = (isBuy ? activeLow : activeHigh)
            ?? extreme(candles, boundaryPoint.index, index, isBuy ? 'low' : 'high');
          addInternalLine('internal-swing', direction, pathStart, boundaryPoint);
          addInternalLine('internal-swing', direction, boundaryPoint, oppositePoint);
          addInternalLine('internal-bos', direction, boundaryPoint,
            { index, time: candle.time, price: boundaryPoint.price }, 'INT BOS');
          internalMarkers.push(
            makeMarker(candles[boundaryPoint.index], isBuy ? 'I HH' : 'I LL', isBuy ? 'aboveBar' : 'belowBar', isBuy ? '#0d9488' : '#e11d48'),
            makeMarker(candles[oppositePoint.index], isBuy ? 'I HL' : 'I LH', isBuy ? 'belowBar' : 'aboveBar', isBuy ? '#0d9488' : '#e11d48'),
          );
          const oldExtremeIndex = zones.indexOf(pending.extreme);
          if (oldExtremeIndex >= 0) zones.splice(oldExtremeIndex, 1);
          currentTjl1 = addInternalTjlZone(boundaryPoint, 'Internal TJL1', isBuy, isBuy ? 'high' : 'low', candle.time + sourceBarSeconds);
          currentTjl2 = addInternalTjlZone(oppositePoint, 'Internal TJL2', isBuy, isBuy ? 'low' : 'high', candle.time + sourceBarSeconds);
          linkTrackedInternalTjlPair(currentTjl1, currentTjl2);
          internalTrend = direction;
          protectedPoint = oppositePoint;
          pathStart = oppositePoint;
          activeHigh = null;
          activeLow = null;
          if (isBuy) lastBullishConfirmIndex = index; else lastBearishConfirmIndex = index;
          hasPostIssInternalBos = true;
          initialIssPairAvailable = false;
          continue;
        }
      }

      if (internalTrend === 'bullish') {
        if (twoRed && activeHigh === null) {
          const from = lastBullishConfirmIndex ?? protectedPoint.index;
          activeHigh = selectTwoCandleRetracementPivot(candles, from, index, 'high');
        }
        if (activeHigh && candle.complete !== false && candle.close > activeHigh.price) {
          const confirmedHigh = activeHigh;
          // The same completed break cannot confirm both external and internal
          // structure. Stop this ISS run before it creates duplicate markers or TJLs.
          if (externalBosLines.some((line) => line.direction === 'bullish'
            && line.toTime === candle.time
            && line.fromTime === confirmedHigh.time
            && line.fromPrice === confirmedHigh.price)) {
            if (currentTjl1) supersedePendingTjl1(currentTjl1, candle.time);
            break;
          }
          const confirmedLow = extreme(candles, confirmedHigh.index, index, 'low', lastBullishConfirmIndex);
          internalMarkers.push(
            makeMarker(candles[confirmedHigh.index], 'I HH', 'aboveBar', '#0d9488'),
            makeMarker(candles[confirmedLow.index], 'I HL', 'belowBar', '#0d9488'),
          );
          addInternalLine('internal-swing', 'bullish', pathStart, confirmedHigh);
          addInternalLine('internal-swing', 'bullish', confirmedHigh, confirmedLow);
          addInternalLine('internal-bos', 'bullish', confirmedHigh, {
            index, time: candle.time, price: confirmedHigh.price,
          }, 'INT BOS');
          currentTjl1 = addInternalTjlZone(
            confirmedHigh, 'Internal TJL1', true, 'high', candle.time + sourceBarSeconds,
          );
          currentTjl2 = addInternalTjlZone(
            confirmedLow, 'Internal TJL2', true, 'low', candle.time + sourceBarSeconds,
          );
          linkTrackedInternalTjlPair(currentTjl1, currentTjl2);
          protectedPoint = confirmedLow;
          pathStart = confirmedLow;
          activeHigh = null;
          lastBullishConfirmIndex = index;
          if (pendingInternalDouble?.direction === 'bullish') pendingInternalDouble = null;
          hasPostIssInternalBos = true;
          initialIssPairAvailable = false;
        }
        // Internal CHoCH requires one completed candle whose entire body is
        // beyond the protected level. Its wick may cross back through it.
        if ((hasPostIssInternalBos || initialIssPairAvailable)
          && hasFullBodyClosedBeyond(candle, protectedPoint.price, 'down')) {
          seedDirectChochPair();
          const newProtectedHigh = activeHigh ?? extreme(candles, protectedPoint.index, index, 'high');
          const lastTjl1 = currentTjl1;
          const lastTjl2 = currentTjl2;
          const chochContext = buildInternalChochContext('bearish', lastTjl1, lastTjl2, candle.time);
          addInternalLine('internal-choch', 'bearish', protectedPoint, {
            index, time: candle.time, price: protectedPoint.price,
          }, internalChochLabel(chochContext));
          supersedePendingMappedConfirmationZone(pattern.wave3, candle.time + sourceBarSeconds);
          if (lastTjl1) activateInternalZone(lastTjl1, 'Internal QML', false, candle.time);
          if (lastTjl2) activateInternalZone(lastTjl2, 'Internal SBR', false, candle.time);
          internalMarkers.push(makeMarker(candles[newProtectedHigh.index], 'I PH', 'aboveBar', '#be123c'));
          const dt = addInternalExtremeZone(
            newProtectedHigh, 'Internal DT', false, candle.time + sourceBarSeconds,
          );
          applyInternalChochContext(chochContext, lastTjl1, lastTjl2, dt);
          pendingInternalDouble = lastTjl1 && lastTjl2
            ? { direction: 'bearish', qml: lastTjl1, secondary: lastTjl2, extreme: dt, startedAt: candle.time, context: chochContext,
              originalPoint: newProtectedHigh, intermediateZones: [] }
            : null;
          internalTrend = 'bearish';
          protectedPoint = newProtectedHigh;
          pathStart = newProtectedHigh;
          currentTjl1 = null;
          currentTjl2 = null;
          activeHigh = null;
          activeLow = null;
          lastBearishConfirmIndex = null;
          hasPostIssInternalBos = false;
          initialIssPairAvailable = false;
        }
      } else {
        if (twoGreen && activeLow === null) {
          const from = lastBearishConfirmIndex ?? protectedPoint.index;
          activeLow = selectTwoCandleRetracementPivot(candles, from, index, 'low');
        }
        if (activeLow && candle.complete !== false && candle.close < activeLow.price) {
          const confirmedLow = activeLow;
          if (externalBosLines.some((line) => line.direction === 'bearish'
            && line.toTime === candle.time
            && line.fromTime === confirmedLow.time
            && line.fromPrice === confirmedLow.price)) {
            if (currentTjl1) supersedePendingTjl1(currentTjl1, candle.time);
            break;
          }
          const confirmedHigh = extreme(candles, confirmedLow.index, index, 'high', lastBearishConfirmIndex);
          internalMarkers.push(
            makeMarker(candles[confirmedLow.index], 'I LL', 'belowBar', '#e11d48'),
            makeMarker(candles[confirmedHigh.index], 'I LH', 'aboveBar', '#e11d48'),
          );
          addInternalLine('internal-swing', 'bearish', pathStart, confirmedLow);
          addInternalLine('internal-swing', 'bearish', confirmedLow, confirmedHigh);
          addInternalLine('internal-bos', 'bearish', confirmedLow, {
            index, time: candle.time, price: confirmedLow.price,
          }, 'INT BOS');
          currentTjl1 = addInternalTjlZone(
            confirmedLow, 'Internal TJL1', false, 'low', candle.time + sourceBarSeconds,
          );
          currentTjl2 = addInternalTjlZone(
            confirmedHigh, 'Internal TJL2', false, 'high', candle.time + sourceBarSeconds,
          );
          linkTrackedInternalTjlPair(currentTjl1, currentTjl2);
          protectedPoint = confirmedHigh;
          pathStart = confirmedHigh;
          activeLow = null;
          lastBearishConfirmIndex = index;
          if (pendingInternalDouble?.direction === 'bearish') pendingInternalDouble = null;
          hasPostIssInternalBos = true;
          initialIssPairAvailable = false;
        }
        if ((hasPostIssInternalBos || initialIssPairAvailable)
          && hasFullBodyClosedBeyond(candle, protectedPoint.price, 'up')) {
          seedDirectChochPair();
          const newProtectedLow = activeLow ?? extreme(candles, protectedPoint.index, index, 'low');
          const lastTjl1 = currentTjl1;
          const lastTjl2 = currentTjl2;
          const chochContext = buildInternalChochContext('bullish', lastTjl1, lastTjl2, candle.time);
          addInternalLine('internal-choch', 'bullish', protectedPoint, {
            index, time: candle.time, price: protectedPoint.price,
          }, internalChochLabel(chochContext));
          supersedePendingMappedConfirmationZone(pattern.wave3, candle.time + sourceBarSeconds);
          if (lastTjl1) activateInternalZone(lastTjl1, 'Internal QML', true, candle.time);
          if (lastTjl2) activateInternalZone(lastTjl2, 'Internal RBS', true, candle.time);
          internalMarkers.push(makeMarker(candles[newProtectedLow.index], 'I PL', 'belowBar', '#047857'));
          const db = addInternalExtremeZone(
            newProtectedLow, 'Internal DB', true, candle.time + sourceBarSeconds,
          );
          applyInternalChochContext(chochContext, lastTjl1, lastTjl2, db);
          pendingInternalDouble = lastTjl1 && lastTjl2
            ? { direction: 'bullish', qml: lastTjl1, secondary: lastTjl2, extreme: db, startedAt: candle.time, context: chochContext,
              originalPoint: newProtectedLow, intermediateZones: [] }
            : null;
          internalTrend = 'bullish';
          protectedPoint = newProtectedLow;
          pathStart = newProtectedLow;
          currentTjl1 = null;
          currentTjl2 = null;
          activeHigh = null;
          activeLow = null;
          lastBullishConfirmIndex = null;
          hasPostIssInternalBos = false;
          initialIssPairAvailable = false;
        }
      }
    }
  }

  for (const zone of zones) {
    if (zone.status === 'rejected') continue;
    for (const candle of candles) {
      const invalidationStart = requiresMappedConfirmation(zone)
        ? zone.confirmationWindowCloseTime
        : zone.activeFromTime ?? zone.startTime;
      if (invalidationStart === undefined || candle.time < invalidationStart) continue;
      if (doesInvalidateZone(zone, candle)) {
        zone.active = false;
        zone.status = 'invalidated';
        zone.invalidatedAt = candle.time;
      }
      if (!zone.active) break;
    }
  }
  return {
    markers: markers.slice(-36),
    internalMarkers: internalMarkers.slice(-80),
    lines: lines.slice(-120),
    zones: zones.filter((zone, index) => zone.active || index >= zones.length - 60),
  };
}
