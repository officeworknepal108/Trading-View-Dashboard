import { pullbackExpirySeconds } from './pullbackExpiry';
import { nepalTradingSessionEnd } from './tradingTime';
import { isAbhi15OneTrade, controlledTradeStyle, scalpingRouteEnabled, type ScalpingControls, type ControlledTrade } from './scalpingControls';
import { BOLLINGER_M5_MAX_SL_PIPS } from './bollingerM5';
import {
  hasOppositeOpenPosition,
  isGoldZoneTargetExitMode,
  type EngulfingVolumeStatus,
  type MarketTrend,
  type TradeLevels,
  type TradeTimeframe,
  type TradeExitMetadata,
} from './tradeLevels';
import { createEngulfingPatternDetector, isZoneEligibleForEngulfingEntry, goldZoneMoveLimitPips, findZoneEngulfingPattern,
  type MarketStructureResult, type StructureCandle, type StructureLine, type StructureZone } from './marketStructure';
import { buildGoldIntradayMtfHistoryRows } from './mtf';
import { structureSnapshotsMatch } from './structureAnalysis';
import { intradayPullbackSignalError, sameIntradayPullbackSetup } from './intradayPullback';

export interface GoldOpposingZone extends StructureZone {
  opposingEngulfingConfirmedAt?: number;
  opposingZoneTimeframe?: TradeTimeframe;
  opposingEngulfingTimeframe?: TradeTimeframe;
  opposingEngulfingType?: string;
  opposingConfirmationRoute?: 'MTF_CHOCH';
}

export interface GoldOpposingConfirmationOptions {
  m15Structure?: MarketStructureResult;
  requireLtfFib?: boolean;
  confirmationCache?: GoldOpposingConfirmationCache;
}

interface OpposingConfirmation {
  confirmedAt: number;
  timeframe: TradeTimeframe;
  type: string;
}

/** Scan-local reference rules are causal. Reuse an already scanned prefix only
 * after comparing every candle fact; corrected, rewound or unordered feeds rescan.
 */
export class GoldOpposingConfirmationCache {
  private entries = new Map<string, { candles: StructureCandle[]; confirmation?: OpposingConfirmation }>();
  private snapshots = new WeakMap<StructureCandle[], StructureCandle[]>();

  snapshot(candles: StructureCandle[]) {
    const previous = this.snapshots.get(candles);
    if (previous && structureSnapshotsMatch(previous, candles)) return previous;
    const snapshot = candles.map(candle => ({ ...candle }));
    this.snapshots.set(candles, snapshot);
    return snapshot;
  }

  key(zone: StructureZone, timeframe: TradeTimeframe) {
    return JSON.stringify([timeframe, zone.isBuy, zone.bottom, zone.top, zone.startTime,
      zone.activeFromTime, zone.confirmationTime]);
  }

  resume(key: string, candles: StructureCandle[], ordered: boolean) {
    const previous = this.entries.get(key);
    return previous && ordered && candles.length >= previous.candles.length
      && structureSnapshotsMatch(previous.candles, candles.slice(0, previous.candles.length))
      ? { fromIndex: previous.candles.length, confirmation: previous.confirmation }
      : { fromIndex: 0, confirmation: undefined as OpposingConfirmation | undefined };
  }

  save(key: string, snapshot: StructureCandle[], confirmation: OpposingConfirmation | undefined) {
    this.entries.delete(key);
    this.entries.set(key, { candles: snapshot, confirmation });
    while (this.entries.size > 512) this.entries.delete(this.entries.keys().next().value!);
  }
}

const OPPOSING_CONFIRMATION_SECONDS: Record<TradeTimeframe, number> = {
  M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D: 86400,
};

/** An opposing zone needs its own completed reversal, not merely a zone label.
 * Confirmation touches the aligned zone; it need not touch the exact Fib 50% line.
 * Retain the close time so a later reversal cannot veto an earlier entry.
 */
export function prepareGoldOpposingZones(
  zones: readonly StructureZone[],
  zoneTimeframe: TradeTimeframe,
  candles: Partial<Record<TradeTimeframe, StructureCandle[]>>,
  options: GoldOpposingConfirmationOptions = {},
): GoldOpposingZone[] {
  if (zoneTimeframe === 'H4') {
    // An H4 zone is confirmed only by its actual M15 MTF setup, including
    // source-pair overlap, first CHoCH, LTF zone tap and qualified engulfing.
    const lower = candles.M15 ?? [];
    const rows = options.m15Structure ? buildGoldIntradayMtfHistoryRows({
      H4: { candles: candles.H4 ?? [], structure: {
        markers: [], issMarkers: [], internalMarkers: [], engulfingMarkers: [],
        zones: [...zones], lines: [], trend: 'neutral',
      } },
      M15: { candles: lower, structure: options.m15Structure },
    }, options.requireLtfFib, Number.POSITIVE_INFINITY) : [];
    return zones.filter(isZoneEligibleForEngulfingEntry).map(zone => {
      const row = rows.filter(row => row.higherTimeframeZoneId === zone.id
        && row.confirmationKind === 'choch' && (row.chochSequence ?? 1) === 1
        && row.sourcePairOverlapsHigherZone === true
        && row.direction === (zone.isBuy ? 'bullish' : 'bearish')
        && row.engulfingType && row.engulfingTime !== undefined
        && lower.some(candle => candle.time === row.engulfingTime && candle.complete !== false))
        .sort((a, b) => a.engulfingTime! - b.engulfingTime!)[0];
      return { ...zone, opposingZoneTimeframe: zoneTimeframe,
        opposingEngulfingConfirmedAt: row ? row.engulfingTime! + 900 : undefined,
        opposingEngulfingTimeframe: row ? 'M15' as const : undefined,
        opposingEngulfingType: row?.engulfingType,
        opposingConfirmationRoute: row ? 'MTF_CHOCH' as const : undefined };
    });
  }
  const routes: TradeTimeframe[] = zoneTimeframe === 'M15' ? ['M15', 'M30']
    : zoneTimeframe === 'H1' ? ['H1', 'M15', 'M30'] : [zoneTimeframe];
  const eligible = zones.filter(isZoneEligibleForEngulfingEntry);
  if (!eligible.length) return [];
  const sources = routes.map(timeframe => {
    const source = candles[timeframe] ?? [];
    return { timeframe, source, snapshot: options.confirmationCache ? options.confirmationCache.snapshot(source) : source,
      patternCache: new Map<string, ReturnType<ReturnType<typeof createEngulfingPatternDetector>>>(), ordered: source.every((candle, index) =>
      index === 0 || candle.time >= source[index - 1].time) };
  });
  return eligible.map(zone => {
    const validFrom = Math.max(zone.startTime, zone.activeFromTime ?? zone.startTime,
      zone.confirmationTime ?? zone.startTime);
    // Reference resets depend on the touched zone, so a shared list of
    // patterns cannot decide confirmations for every opposing zone.
    let confirmation: OpposingConfirmation | undefined;
    for (const { timeframe, source, snapshot, ordered, patternCache } of sources) {
      const cacheKey = options.confirmationCache?.key(zone, timeframe);
      const resume = cacheKey ? options.confirmationCache!.resume(cacheKey, source, ordered)
        : { fromIndex: 0, confirmation: undefined as OpposingConfirmation | undefined };
      let routeConfirmation = resume.confirmation;
      let patternAt: ReturnType<typeof createEngulfingPatternDetector> | undefined;
      for (let index = resume.fromIndex; index < source.length; index += 1) {
        const candle = source[index];
        // Only the earliest qualified reversal is used. Later ordered bars
        // cannot replace it; unordered input retains the full original search.
        const candidateTime = candle.time + OPPOSING_CONFIRMATION_SECONDS[timeframe];
        if (ordered && routeConfirmation !== undefined && candidateTime >= routeConfirmation.confirmedAt) break;
        if (candle.complete === false || candle.time < validFrom) continue;
        if (zone.isBuy ? !(candle.close > candle.open) : !(candle.close < candle.open)) continue;
        patternAt ??= createEngulfingPatternDetector(source, { zone }, 10, patternCache);
        const pattern = patternAt(index);
        if (!pattern || pattern.direction !== (zone.isBuy ? 'bullish' : 'bearish')) continue;
        const touchesZone = source.slice(pattern.startIndex, pattern.endIndex + 1).some(bar => (
          bar.time > zone.startTime && bar.time >= validFrom
          && bar.high >= zone.bottom && bar.low <= zone.top
        ));
        if (touchesZone && (!routeConfirmation || candidateTime < routeConfirmation.confirmedAt)) {
          routeConfirmation = { confirmedAt: candidateTime, timeframe, type: pattern.type };
        }
      }
      if (cacheKey) options.confirmationCache!.save(cacheKey, snapshot, routeConfirmation);
      if (routeConfirmation && (!confirmation || routeConfirmation.confirmedAt < confirmation.confirmedAt)) confirmation = routeConfirmation;
    }
    return { ...zone, opposingZoneTimeframe: zoneTimeframe, opposingEngulfingConfirmedAt: confirmation?.confirmedAt,
      opposingEngulfingTimeframe: confirmation?.timeframe, opposingEngulfingType: confirmation?.type };
  });
}

export function goldOpposingZoneBlockLabel(block: { zone: GoldOpposingZone; rewardRisk: number }): string {
  const zone = block.zone;
  const confirmation = zone.opposingEngulfingTimeframe && zone.opposingEngulfingType
    ? `CONFIRMED BY ${zone.opposingEngulfingTimeframe} ${zone.opposingConfirmationRoute === 'MTF_CHOCH' ? 'MTF CHoCH + ' : ''}${zone.opposingEngulfingType}` : 'ENGULFING CONFIRMED';
  return `NO ENTRY · ${zone.opposingZoneTimeframe ? `${zone.opposingZoneTimeframe} ` : ''}${zone.name} `
    + `${zone.isBuy ? 'BUY' : 'SELL'} ${confirmation} · ${block.rewardRisk.toFixed(2)}R`;
}

export interface Mt5FibProfitEvent {
  ticket: number;
  direction: 'BUY' | 'SELL';
  originalVolume: number;
  remainingVolume: number;
  phase: 'touch' | 'engulfing';
  status: 'partial' | 'closed';
  zoneTimeframe?: TradeTimeframe;
  zoneName?: string;
  updatedAt: number;
}

export function sanitizeMt5FibProfitEvents(value: unknown): Mt5FibProfitEvent[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 25).flatMap(raw => {
    if (!raw || !Number.isInteger(raw.ticket) || raw.ticket <= 0 || !['BUY', 'SELL'].includes(raw.direction)
      || !Number.isFinite(raw.originalVolume) || raw.originalVolume <= 0
      || !Number.isFinite(raw.remainingVolume) || raw.remainingVolume < 0 || raw.remainingVolume >= raw.originalVolume
      || !Number.isFinite(raw.updatedAt) || raw.updatedAt <= 0
      || !['touch', 'engulfing'].includes(raw.phase)
      || (raw.status !== 'partial' || raw.remainingVolume <= 0) && (raw.status !== 'closed' || raw.remainingVolume !== 0)) return [];
    return [{ ticket: raw.ticket, direction: raw.direction, originalVolume: raw.originalVolume,
      remainingVolume: raw.remainingVolume, phase: raw.phase, status: raw.status, updatedAt: raw.updatedAt,
      zoneTimeframe: Object.hasOwn(OPPOSING_CONFIRMATION_SECONDS, raw.zoneTimeframe) ? raw.zoneTimeframe : undefined,
      zoneName: typeof raw.zoneName === 'string' ? raw.zoneName.slice(0, 50) : undefined }];
  });
}

export function mt5FibProfitEventLabel(event: Mt5FibProfitEvent): string {
  if (event.status === 'closed') return event.phase === 'engulfing'
    ? 'FULLY CLOSED · Opposing engulfing confirmed' : 'FULLY CLOSED · Fib zone touch';
  const remaining = Number((event.remainingVolume / event.originalVolume * 100).toFixed(1));
  const closed = Number((100 - remaining).toFixed(1));
  return `${closed}% CLOSED · ${remaining}% RUNNING`;
}

export const MT5_RISK_PERCENT_OPTIONS = [
  0.25, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5,
] as const;
export const SCALP_ONE_TO_ONE_RISK_OPTIONS = [0.25, 0.5, 0.75, 1, 1.5, 2] as const;
export const SCALP_ONE_TO_ONE_MINIMUM_VOLUME_GAP = 250;

/** Raw candle-volume units: T1 compares V1/V2; T2/T3 compare V2/V3. */
export function scalpOneToOneVolumePasses(type: string | undefined,
  v1: number | undefined, v2: number | undefined, v3?: number): boolean {
  if (!type || !['T1', 'T2', 'T3'].includes(type)) return false;
  const volumes = type === 'T1' ? [v1, v2] : [v1, v2, v3];
  if (volumes.some(value => typeof value !== 'number' || !Number.isFinite(value) || value < 0)) return false;
  const reference = type === 'T1' ? v1! : v2!;
  const confirming = type === 'T1' ? v2! : v3!;
  return reference - confirming >= SCALP_ONE_TO_ONE_MINIMUM_VOLUME_GAP;
}
export const MT5_DEFAULT_RISK_SETTINGS = {
  scalpingRiskPercent: 0.25,
  intradayRiskPercent: 0.5,
  scalpOneToOneRiskPercent: 0.5,
  bollingerM5RiskPercent: 0.25,
  maximumDailyLossPercent: 2,
} as const;

export function normalizeScalpOneToOneRisk(value: unknown, fallback: number = MT5_DEFAULT_RISK_SETTINGS.scalpOneToOneRiskPercent): number {
  return SCALP_ONE_TO_ONE_RISK_OPTIONS.includes(value as typeof SCALP_ONE_TO_ONE_RISK_OPTIONS[number])
    ? value as number : fallback;
}

export const MT5_ENTRY_TIMEFRAME_OPTIONS = ['M1', 'M5', 'M15', 'M30', 'H1'] as const;
export type Mt5EntryTimeframe = typeof MT5_ENTRY_TIMEFRAME_OPTIONS[number];
export const MT5_DEFAULT_ENABLED_TIMEFRAMES: readonly Mt5EntryTimeframe[] = ['M5', 'M15', 'M30', 'H1'];

export function normalizeMt5EnabledTimeframes(
  value: unknown,
  fallback: readonly Mt5EntryTimeframe[] = MT5_DEFAULT_ENABLED_TIMEFRAMES,
): Mt5EntryTimeframe[] {
  if (!Array.isArray(value)) return [...fallback];
  const selected = new Set(value.map(String));
  return MT5_ENTRY_TIMEFRAME_OPTIONS.filter((timeframe) => selected.has(timeframe));
}

export function isMt5EntryTimeframeEnabled(
  enabledTimeframes: readonly Mt5EntryTimeframe[] | undefined,
  signalTimeframe: string,
): boolean {
  return (enabledTimeframes ?? MT5_DEFAULT_ENABLED_TIMEFRAMES)
    .includes(signalTimeframe as Mt5EntryTimeframe);
}

export function isMt5SignalAllowedByTimeframes(
  enabledTimeframes: readonly Mt5EntryTimeframe[] | undefined,
  signal: Pick<Mt5SignalInput, 'zoneTimeframe' | 'signalTimeframe'>,
): boolean {
  const enabled = enabledTimeframes ?? MT5_DEFAULT_ENABLED_TIMEFRAMES;
  const controlled = new Set<string>(MT5_ENTRY_TIMEFRAME_OPTIONS);
  return (!controlled.has(signal.zoneTimeframe) || enabled.includes(signal.zoneTimeframe as Mt5EntryTimeframe))
    && (!controlled.has(signal.signalTimeframe) || enabled.includes(signal.signalTimeframe as Mt5EntryTimeframe));
}

/** The dashboard, alerts and execution use the same trade-style switches. */
export function isTradeStyleEnabled(
  config: ScalpingControls & { scalpingEnabled: boolean; intradayEnabled: boolean; scalpOneToOneEnabled?: boolean; bollingerM5Enabled?: boolean },
  trade: ControlledTrade,
): boolean {
  const style = controlledTradeStyle(trade)
    ?? (trade.zoneTimeframe === 'M1' || trade.zoneTimeframe === 'M5' ? 'SCALPING' : 'INTRADAY');
  if (isAbhi15OneTrade(trade)) return config.abhi15OneEnabled
    ?? (config.scalpingEnabled && scalpingRouteEnabled(config, trade));
  if (style === 'SCALP_1_1') return config.scalpOneToOneEnabled === true;
  if (style === 'BOLLINGER_M5') return config.bollingerM5Enabled === true;
  return style === 'SCALPING' ? config.scalpingEnabled && scalpingRouteEnabled(config, trade) : config.intradayEnabled;
}

export function mt5SignalDisabledReason(
  config: ScalpingControls & {
    enabledTimeframes: readonly Mt5EntryTimeframe[];
    scalpingEnabled: boolean;
    intradayEnabled: boolean;
    scalpOneToOneEnabled?: boolean;
    bollingerM5Enabled?: boolean;
    mtfLtfFibRequired?: boolean;
  },
  signal: Pick<Mt5SignalInput, 'zoneTimeframe' | 'signalTimeframe' | 'tradeStyle'>
    & Partial<Pick<Mt5SignalInput, 'symbol' | 'source' | 'mtfLtfFibRequiredAtSignal' | 'engulfingType' | 'journalContext'>>,
): string | undefined {
  if (signal.source === 'MTF' && typeof config.mtfLtfFibRequired === 'boolean'
    && signal.mtfLtfFibRequiredAtSignal !== config.mtfLtfFibRequired) {
    return 'MTF LTF Fib setting changed after this signal was created.';
  }
  if (!isMt5SignalAllowedByTimeframes(config.enabledTimeframes, signal)) {
    return `${signal.zoneTimeframe} setup / ${signal.signalTimeframe} entry automatic trading is disabled.`;
  }
  if (isTradeStyleEnabled(config, signal)) {
    if (signal.tradeStyle === 'BOLLINGER_M5') {
      if (signal.source !== 'BOLLINGER' || signal.zoneTimeframe !== 'H4' || signal.signalTimeframe !== 'M5') return 'Invalid Bollinger M5 route.';
      if ('entry' in signal) return bollingerM5SignalError(signal as Mt5SignalInput);
      return undefined;
    }
    if ('intradayEntry' in signal && signal.intradayEntry) {
      const error = intradayPullbackSignalError(signal as Mt5SignalInput);
      if (error) return error;
    }
    if (signal.tradeStyle === 'SCALP_1_1' && 'scalpEntry' in signal && signal.scalpEntry) {
      const error = scalpPullbackSignalError(signal as Mt5SignalInput);
      if (error) return error;
    }
    if (signal.tradeStyle === 'SCALP_1_1' && !scalpOneToOneVolumePasses(signal.engulfingType,
      signal.journalContext?.volume1, signal.journalContext?.volume2, signal.journalContext?.volume3)) {
      return 'Scalp 1:1 requires a minimum 250-unit candle-volume decrease.';
    }
    return undefined;
  }
  if (isAbhi15OneTrade(signal)) return 'Abhi 15/1 Strategy automatic trading is disabled.';
  if (signal.tradeStyle === 'SCALP_1_1') return 'Scalp 1:1 automatic trading is disabled.';
  if (signal.tradeStyle === 'BOLLINGER_M5') return 'Bollinger M5 automatic trading is disabled.';
  const scalping = controlledTradeStyle(signal) === 'SCALPING' || (signal.tradeStyle === undefined
    && (signal.zoneTimeframe === 'M1' || signal.zoneTimeframe === 'M5'));
  return `${scalping ? 'Scalping' : 'Intraday'} automatic trading is disabled.`;
}

export function normalizeMt5RiskPercent(value: unknown, fallback = 0.25): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return MT5_RISK_PERCENT_OPTIONS.reduce((nearest, option) => (
    Math.abs(option - numeric) < Math.abs(nearest - numeric) ? option : nearest
  ));
}

export function calculateXauUsdLotSize(cashRisk: number, stopLossPips: number): number {
  if (!Number.isFinite(cashRisk) || cashRisk <= 0) throw new Error('Cash risk must be positive.');
  if (!Number.isFinite(stopLossPips) || stopLossPips <= 0) {
    throw new Error('SL pip distance must be positive.');
  }
  return cashRisk / (stopLossPips * 10);
}

export function mt5ClosedReturnR(options: {
  direction: 'BUY' | 'SELL';
  entry: number;
  stopLoss: number;
  closePrice: number;
  initialVolume?: number;
  partialClosedVolume?: number;
  partialClosePrice?: number;
}): number {
  const risk = Math.abs(options.entry - options.stopLoss);
  if (risk <= 0) return 0;
  const direction = options.direction === 'BUY' ? 1 : -1;
  const initialVolume = options.initialVolume ?? 0;
  if (initialVolume <= 0) {
    return (options.closePrice - options.entry) * direction / risk;
  }
  const partialVolume = options.partialClosePrice === undefined ? 0
    : Math.min(Math.max(options.partialClosedVolume ?? 0, 0), initialVolume);
  return ((options.partialClosePrice !== undefined
    ? (options.partialClosePrice - options.entry) * direction * partialVolume : 0)
    + (options.closePrice - options.entry) * direction * (initialVolume - partialVolume))
    / (risk * initialVolume);
}

export type Mt5SignalStatus = 'QUEUED' | 'CLAIMED' | 'PLACED' | 'ACTIVE'
  | 'RISK_FREE' | 'TP' | 'SL' | 'RF' | 'CLOSED' | 'CANCELLED' | 'REJECTED' | 'EXPIRED' | 'SIMULATED';

const MT5_PRE_EXECUTION_STATUSES = new Set<Mt5SignalStatus>(['QUEUED', 'CLAIMED', 'PLACED']);
const MT5_TERMINAL_WITHOUT_RESULT_STATUSES = new Set<Mt5SignalStatus>([
  'CANCELLED', 'REJECTED', 'EXPIRED', 'SIMULATED',
]);

export function canMt5SignalExpireBeforeExecution(status: Mt5SignalStatus): boolean {
  return MT5_PRE_EXECUTION_STATUSES.has(status);
}

export function shouldRemoveOpenMt5JournalRecord(status: Mt5SignalStatus): boolean {
  return MT5_TERMINAL_WITHOUT_RESULT_STATUSES.has(status);
}

export interface Mt5AutomationConfig extends ScalpingControls {
  /** New entries use half at 3R and the remainder at their own timeframe's opposing zone. */
  zoneEngulfingExitMode?: TradeLevels['zoneExitMode'];
  manualTradeTimeframes?: Record<string, TradeTimeframe>;
  enabled: boolean;
  tradingTimeEnabled: boolean;
  telegramMessagesEnabled: boolean;
  dryRun: boolean;
  scalpingEnabled: boolean;
  intradayEnabled: boolean;
  scalpOneToOneEnabled?: boolean;
  scalpOneToOneRiskPercent?: number;
  bollingerM5Enabled?: boolean;
  bollingerM5RiskPercent?: number;
  intradayRiskPercent?: number;
  scalpingRiskPercent?: number;
  abhi15OneRiskPercent?: number;
  mtfLtfFibRequired: boolean;
  symbol: string;
  brokerSymbol: string;
  brokerSymbolAccount?: string;
  brokerSymbolServer?: string;
  enabledTimeframes: Mt5EntryTimeframe[];
  riskPercent: number;
  maximumOpenTrades: number;
  maximumDailyLossPercent: number;
  maximumSpreadPoints: number;
  signalMaxAgeSeconds: number;
  pendingExpiryMinutes: number;
  moveStopToBreakEvenAtR: number;
}

/** Legacy shared risk initializes each new strategy field independently. */
export function mt5StrategyRiskPercent(config: Partial<Pick<Mt5AutomationConfig,
  'riskPercent' | 'intradayRiskPercent' | 'scalpingRiskPercent' | 'abhi15OneRiskPercent' | 'scalpOneToOneRiskPercent' | 'bollingerM5RiskPercent'>>,
  style?: Mt5SignalInput['tradeStyle'] | 'ABHI_15_1'): number {
  if (style === 'ABHI_15_1') return normalizeMt5RiskPercent(config.abhi15OneRiskPercent,
    mt5StrategyRiskPercent(config, 'SCALPING'));
  if (style === 'SCALP_1_1') return normalizeScalpOneToOneRisk(config.scalpOneToOneRiskPercent);
  if (style === 'BOLLINGER_M5') return normalizeMt5RiskPercent(config.bollingerM5RiskPercent, MT5_DEFAULT_RISK_SETTINGS.bollingerM5RiskPercent);
  const value = style === 'INTRADAY' ? config.intradayRiskPercent
    : style === 'SCALPING' ? config.scalpingRiskPercent : config.riskPercent;
  const fallback = style === 'INTRADAY' ? MT5_DEFAULT_RISK_SETTINGS.intradayRiskPercent
    : MT5_DEFAULT_RISK_SETTINGS.scalpingRiskPercent;
  return normalizeMt5RiskPercent(value, normalizeMt5RiskPercent(config.riskPercent, fallback));
}

export interface ScalpPullbackEntry {
  /** v1 capped, v2 next-open/one candle, v3 next-open/75min, v4 Abhi close/60min. */
  version: 1 | 2 | 3 | 4;
  leg: 10 | 25;
  riskShare: number;
  referenceEntry: number;
  nextOpen: number;
  confirmationBody: number;
  /** v4 Abhi: closed confirmation anchor; nextOpen is a compatibility mirror only. */
  confirmationClose?: number;
  confirmationRange?: number;
  setupKey?: string;
}

export function scalpEntryRiskShare(version: number, leg: 10 | 25): number {
  return version === 4 ? (leg === 10 ? .4 : .6) : (leg === 10 ? .6 : .4);
}

/** Group independent targets by immutable setup geometry, not by TP price. */
export function sameScalpPullbackSetup(a: Mt5SignalInput, b: Mt5SignalInput): boolean {
  const x = a.scalpEntry, y = b.scalpEntry;
  return !!x && !!y && a.tradeStyle === 'SCALP_1_1' && b.tradeStyle === 'SCALP_1_1'
    && a.symbol === b.symbol && a.direction === b.direction && a.signalAt === b.signalAt
    && a.signalTimeframe === b.signalTimeframe && x.version === y.version
    && a.stopLoss === b.stopLoss && x.referenceEntry === y.referenceEntry
    && x.confirmationBody === y.confirmationBody && x.nextOpen === y.nextOpen
    && (x.version === 4 ? !!x.setupKey && x.setupKey === y.setupKey
      && x.confirmationClose === y.confirmationClose && x.confirmationRange === y.confirmationRange
      : a.takeProfit === b.takeProfit);
}

/** Validate the two fixed-exit entries independently of the scanner/UI. */
export function scalpPullbackSignalError(signal: Pick<Mt5SignalInput,
  'scalpEntry' | 'entry' | 'stopLoss' | 'takeProfit' | 'direction' | 'orderType'
  | 'signalAt' | 'calculatedAt' | 'expiresAt' | 'rewardRisk' | 'riskPips'>): string | undefined {
  const leg = signal.scalpEntry;
  if (!leg) return undefined; // Existing single-entry executions retain their exits.
  const abhi = leg.version === 4;
  const expectedShare = [10, 25].includes(leg.leg) ? scalpEntryRiskShare(leg.version, leg.leg) : 0;
  const sign = signal.direction === 'BUY' ? 1 : -1;
  const raw = (abhi ? leg.confirmationClose! : leg.nextOpen) - sign * leg.confirmationBody * leg.leg / 100;
  const entry = leg.version >= 2 ? raw : sign === 1 ? Math.min(raw, leg.referenceEntry) : Math.max(raw, leg.referenceEntry);
  const maximumRisk = leg.version >= 2 ? 30 : 20;
  const risk = sign * (signal.entry - signal.stopLoss);
  const reward = sign * (signal.takeProfit - signal.entry);
  if (![1, 2, 3, 4].includes(leg.version) || !expectedShare || leg.riskShare !== expectedShare
    || ![signal.entry, signal.stopLoss, signal.takeProfit, signal.rewardRisk,
      signal.signalAt, signal.calculatedAt, signal.expiresAt, signal.riskPips].every(v => Number.isFinite(v) && v > 0)
    || ![leg.referenceEntry, leg.nextOpen, leg.confirmationBody].every(v => Number.isFinite(v) && v > 0)
    || signal.orderType !== 'LIMIT' || Math.abs(entry - signal.entry) > 1e-6
    || (abhi ? ![leg.confirmationClose, leg.confirmationRange].every(v => Number.isFinite(v) && v! > 0)
      || leg.nextOpen !== leg.confirmationClose || !leg.setupKey || leg.setupKey.length > 300
      || leg.confirmationBody > leg.confirmationRange! + 1e-6
      || leg.confirmationBody / leg.confirmationRange! < .3 - 1e-10
      || Math.abs(signal.riskPips-risk*10)>1e-5
      || Math.abs(reward / risk - 1.25) > 1e-6
      : Math.abs((signal.stopLoss + signal.takeProfit) / 2 - leg.referenceEntry) > 1e-6
        || sign * (leg.referenceEntry - signal.stopLoss) <= 0
        || sign * (leg.referenceEntry - signal.stopLoss) > 20.000001)
    || risk <= 0 || risk > maximumRisk + 0.000001 || reward <= 0
    || Math.abs(signal.rewardRisk - reward / risk) > 1e-6
    || signal.calculatedAt !== signal.signalAt + 900
    || signal.expiresAt !== signal.calculatedAt + pullbackExpirySeconds(leg.version, 900)) {
    return 'Invalid Scalp 1:1 pullback entry, risk allocation or original fixed exits.';
  }
  return undefined;
}

export function bollingerM5SignalError(signal: Mt5SignalInput): string | undefined {
  const sign = signal.direction === 'BUY' ? 1 : -1;
  const risk = sign * (signal.entry - signal.stopLoss);
  if (risk * 10 > BOLLINGER_M5_MAX_SL_PIPS + 1e-8) return 'Bollinger M5 SL exceeds the 80-pip maximum.';
  if (signal.source !== 'BOLLINGER' || signal.tradeStyle !== 'BOLLINGER_M5' || signal.orderType !== 'MARKET'
    || signal.symbol !== 'XAUUSD' || signal.zoneTimeframe !== 'H4' || signal.signalTimeframe !== 'M5'
    || signal.scalpEntry || signal.intradayEntry
    || ![signal.entry, signal.stopLoss, signal.takeProfit, signal.signalAt, signal.calculatedAt, signal.expiresAt, signal.riskPips].every(v => Number.isFinite(v) && v > 0)
    || !(risk > 0) || Math.abs(sign * (signal.takeProfit - signal.entry) / risk - 1.5) > 1e-6
    || signal.rewardRisk !== 1.5 || Math.abs(signal.riskPips - risk * 10) > 1e-5
    || signal.calculatedAt !== signal.signalAt + 300 || signal.expiresAt <= signal.calculatedAt
    || signal.expiresAt > signal.calculatedAt + 299) return 'Invalid Bollinger M5 single entry or fixed 1.5R exits.';
  return undefined;
}

export interface Mt5SignalInput {
  /** Scanner-owned allocation: preferred zone or numerical Fib = 1, other zone = 0.5. */
  zoneRiskMultiplier?: 1 | 0.5;
  zoneExitMode?: TradeLevels['zoneExitMode'];
  zoneTarget?: TradeLevels['zoneTarget'];
  zoneEntry?: TradeLevels['zoneEntry'];
  id: string;
  /** Frozen favorable zone-move limit; server-owned execution metadata. */
  intradayZoneLimitPrice?: number;
  intradayLegReleasedAt?: number;
  intradayZoneReleasedAt?: number;
  setupId?: string;
  zoneId?: string;
  symbol: string;
  direction: 'BUY' | 'SELL';
  orderType: 'MARKET' | 'LIMIT';
  source: 'ENGULFING' | 'MTF' | 'BOLLINGER';
  mtfLtfFibRequiredAtSignal?: boolean;
  tradeStyle?: 'SCALPING' | 'INTRADAY' | 'SCALP_1_1' | 'BOLLINGER_M5';
  scalpEntry?: ScalpPullbackEntry;
  /** Frozen full-setup cash allowance, shared by both broker entries. */
  scalpSetupRiskBudget?: number;
  /** Frozen at setup creation; overlapping setups use half the selected risk. */
  scalpSetupRiskMultiplier?: 1 | 0.5;
  scalpOverlapSignalId?: string;
  intradayEntry?: import('./intradayPullback').IntradayPullbackEntry;
  intradaySetupRiskBudget?: number;
  /** Server-owned setup allocation after a broker-confirmed scalp TP/SL. */
  intradaySetupRiskMultiplier?: 1 | 0.5;
  intradayAfterScalpSignalId?: string;
  zoneName: string;
  zoneTimeframe: TradeTimeframe;
  signalTimeframe: TradeTimeframe;
  engulfingType: string;
  signalAt: number;
  calculatedAt: number;
  entry: number;
  stopLoss: number;
  takeProfit: number;
  riskFree: number;
  rewardRisk: number;
  normalRewardRisk?: number;
  riskPips: number;
  expiresAt: number;
  confluenceZones?: string[];
  journalContext?: {
    mtfContext?: import('./mtf').MtfRow;
    biasAtEntry: Record<TradeTimeframe, MarketTrend>;
    autoReason: string;
    fibSource?: string;
    fibBand?: string;
    fibLevels?: Array<{ label: string; price: number }>;
    volumeLogicStatus: EngulfingVolumeStatus;
    volume1?: number;
    volume2?: number;
    volume3?: number;
    entrySnapshotCandles: StructureCandle[];
  };
}

/** Only a completed higher-timeframe bias may veto a one-minute reversal entry. */
export function goldM1BuyCountertrendBlocked(
  signalTimeframe: TradeTimeframe,
  direction: 'BUY' | 'SELL',
  m15Trend: MarketTrend | undefined,
  h1Trend: MarketTrend | undefined,
): boolean {
  return signalTimeframe === 'M1' && direction === 'BUY'
    && m15Trend === 'bearish' && h1Trend === 'bearish';
}

export function goldM5ScalpingBuyCountertrendBlocked(
  signalTimeframe: TradeTimeframe,
  direction: 'BUY' | 'SELL',
  m15Trend: MarketTrend | undefined,
  h1Trend: MarketTrend | undefined,
): boolean {
  return signalTimeframe === 'M5' && direction === 'BUY'
    && m15Trend === 'bearish' && h1Trend === 'bearish';
}

export function goldAutomationCountertrendBlocked(signal: Mt5SignalInput): boolean {
  const bias = signal.journalContext?.biasAtEntry;
  if (signal.zoneRiskMultiplier !== undefined) return bias?.H1 !== (signal.direction === 'BUY' ? 'bullish' : 'bearish');
  return goldM1BuyCountertrendBlocked(
    signal.signalTimeframe, signal.direction, bias?.M15, bias?.H1,
  ) || (signal.source === 'ENGULFING' && signal.tradeStyle === 'SCALPING'
    && goldM5ScalpingBuyCountertrendBlocked(
      signal.signalTimeframe, signal.direction, bias?.M15, bias?.H1,
    ));
}

export interface OpposingFibProfitZone {
  id: string; timeframe: TradeTimeframe; isBuy: boolean; bottom: number; top: number;
  name?: string;
  engulfingConfirmedAt?: number;
  confirmationRoute?: 'MTF_CHOCH';
  fibQualifications?: NonNullable<import('./tradeLevels').TradeExitMetadata['exitZone']>['fibQualifications'];
}

export type OpposingFibProfitSnapshot = { available: false; error: string } | {
  available: true; account: string; server: string; brokerSymbol: string; asOf: number;
  zones: OpposingFibProfitZone[];
};

export function opposingFibProfitZones(zones: readonly StructureZone[], timeframe: TradeTimeframe, asOf: number,
  candles: Partial<Record<TradeTimeframe, StructureCandle[]>> = {},
  options: GoldOpposingConfirmationOptions = {}): OpposingFibProfitZone[] {
  const qualified = zones.filter(zone => zone.active && zone.status === 'valid' && zone.startTime <= asOf
    && (zone.activeFromTime === undefined || zone.activeFromTime <= asOf)
    && (zone.invalidatedAt === undefined || zone.invalidatedAt > asOf)
    && ((zone.fibStatus === 'a-plus' && !!zone.fibBand && zone.fibDeepInvalidatedAt === undefined)
      || (zone.swingFibStatus === 'a-plus' && !!zone.swingFibBand)
      || (zone.h1SwingFibStatus === 'aligned' && !!zone.h1SwingFibBand)
      || (zone.dayFibStatus === 'a-plus' && !!zone.dayFibBand))
    && Number.isFinite(zone.bottom) && Number.isFinite(zone.top) && zone.bottom > 0 && zone.top > zone.bottom);
  // Ordinary confirmations are independent per zone. Do not scan dead or
  // non-Fib zones whose confirmations can never appear in the snapshot.
  // H4 retains the complete higher-zone context used by the MTF CHoCH route.
  const confirmations = new Map(prepareGoldOpposingZones(timeframe === 'H4' ? zones : qualified, timeframe, candles, options)
    .map(zone => [zone.id, zone]));
  return qualified.map(zone => {
      const confirmation = confirmations.get(zone.id);
      const confirmedAt = confirmation?.opposingEngulfingConfirmedAt;
      const fibQualifications: NonNullable<OpposingFibProfitZone['fibQualifications']> = [];
      if (zone.fibStatus === 'a-plus' && zone.fibBand && zone.fibDeepInvalidatedAt === undefined)
        fibQualifications.push({ source: 'structure', band: zone.fibBand, level50: zone.fibLevel50,
          sourcePrice: zone.fibSourcePrice, zeroPrice: zone.fibZeroPrice });
      if (zone.swingFibStatus === 'a-plus' && zone.swingFibBand)
        fibQualifications.push({ source: 'swing', band: zone.swingFibBand });
      if (zone.dayFibStatus === 'a-plus' && zone.dayFibBand)
        fibQualifications.push({ source: 'day', band: zone.dayFibBand });
      if (zone.h1SwingFibStatus === 'aligned' && zone.h1SwingFibBand)
        fibQualifications.push({ source: 'h1Swing', band: zone.h1SwingFibBand,
          sourcePrice: zone.h1SwingSourcePrice, zeroPrice: zone.h1SwingZeroPrice });
      return { id: zone.id, ...(zone.name ? { name: zone.name } : {}), timeframe, isBuy: zone.isBuy, bottom: zone.bottom, top: zone.top,
        fibQualifications,
        ...(confirmedAt !== undefined && confirmedAt <= asOf ? { engulfingConfirmedAt: confirmedAt,
          ...(confirmation?.opposingConfirmationRoute ? { confirmationRoute: confirmation.opposingConfirmationRoute } : {}) } : {}) };
    });
}

/** Only an already-confirmed opposing zone can block entry before one full stop distance. */
export function goldOpposingZoneBeforeOneR(
  signal: Pick<Mt5SignalInput, 'direction' | 'entry' | 'stopLoss' | 'signalAt'>
    & { calculatedAt?: number; tradeStyle?: Mt5SignalInput['tradeStyle']; zoneRiskMultiplier?: 1 | 0.5 },
  zones: readonly GoldOpposingZone[],
): { zone: GoldOpposingZone; rewardRisk: number } | undefined {
  // These strategies enter normally and manage opposing Fib zones after the fill.
  if (signal.tradeStyle === 'INTRADAY' || signal.tradeStyle === 'SCALP_1_1'
    || signal.zoneRiskMultiplier !== undefined) return undefined;
  const risk = Math.abs(signal.entry - signal.stopLoss);
  if (!Number.isFinite(risk) || risk <= 0 || !Number.isFinite(signal.entry)) return undefined;
  let nearest: { zone: GoldOpposingZone; rewardRisk: number } | undefined;
  for (const zone of zones) {
    if (!Number.isFinite(zone.opposingEngulfingConfirmedAt)
      || (zone.opposingZoneTimeframe === 'H4' && zone.opposingConfirmationRoute !== 'MTF_CHOCH')
      || zone.opposingEngulfingConfirmedAt! > (signal.calculatedAt ?? signal.signalAt)
      || !zone.active || zone.status !== 'valid' || zone.isBuy === (signal.direction === 'BUY')
      || zone.startTime > signal.signalAt
      || (zone.activeFromTime !== undefined && zone.activeFromTime > signal.signalAt)
      || (zone.invalidatedAt !== undefined && zone.invalidatedAt <= signal.signalAt)) continue;
    const bottom = Math.min(zone.bottom, zone.top);
    const top = Math.max(zone.bottom, zone.top);
    if (!Number.isFinite(bottom) || !Number.isFinite(top)) continue;
    const inTradePath = signal.direction === 'BUY' ? top >= signal.entry : bottom <= signal.entry;
    if (!inTradePath) continue;
    const distance = signal.direction === 'BUY'
      ? Math.max(0, bottom - signal.entry)
      : Math.max(0, signal.entry - top);
    if (distance >= risk) continue;
    const rewardRisk = distance / risk;
    if (!nearest || rewardRisk < nearest.rewardRisk) nearest = { zone, rewardRisk };
  }
  return nearest;
}

export function goldAutomationOpposingZoneBlocked(
  signal: Mt5SignalInput,
  zones: readonly StructureZone[],
): boolean {
  return signal.tradeStyle !== 'INTRADAY' && signal.tradeStyle !== 'SCALP_1_1'
    && signal.tradeStyle !== 'BOLLINGER_M5' && goldOpposingZoneBeforeOneR(signal, zones) !== undefined;
}

/** One unusually large completed minute must not consume the whole planned stop. */
export function goldAutomationFastMoveBlocked(signal: Mt5SignalInput): boolean {
  if (signal.signalTimeframe !== 'M1') return false;
  const candles = (signal.journalContext?.entrySnapshotCandles ?? [])
    .filter((candle) => candle.complete !== false && candle.time + 60 <= signal.calculatedAt)
    .slice(-23);
  if (candles.length < 23) return false;
  const ranges = candles.map((candle) => candle.high - candle.low);
  const baseline = ranges.slice(0, 20).sort((a, b) => a - b);
  const median = (baseline[9] + baseline[10]) / 2;
  const stopDistance = Math.abs(signal.entry - signal.stopLoss);
  return median > 0 && ranges.slice(-3).some((range) => (
    range >= stopDistance && range >= 2 * median
  ));
}

/** A stopped price area stays unavailable until a new completed M15 CHoCH. */
export function goldAutomationRepeatAreaBlocked(
  signal: Mt5SignalInput,
  previous: readonly Mt5StoredSignal[],
  m15Lines: readonly StructureLine[],
): boolean {
  if (signal.tradeStyle === 'SCALP_1_1' || signal.tradeStyle === 'BOLLINGER_M5') return false;
  const lower = Math.min(signal.entry, signal.stopLoss);
  const upper = Math.max(signal.entry, signal.stopLoss);
  return previous.some((prior) => {
    if (isClosedScalpForIntraday(signal, prior)) return false;
    if (prior.status !== 'SL' || prior.symbol !== signal.symbol
      || prior.direction !== signal.direction || !prior.closedAt
      || prior.closedAt >= signal.signalAt) return false;
    const priorLower = Math.min(prior.entry, prior.stopLoss);
    const priorUpper = Math.max(prior.entry, prior.stopLoss);
    if (lower > priorUpper || upper < priorLower) return false;
    const direction = signal.direction === 'BUY' ? 'bullish' : 'bearish';
    return !m15Lines.some((line) => line.type === 'choch' && line.direction === direction
      && line.toTime + 900 > prior.closedAt && line.toTime + 900 <= signal.signalAt);
  });
}

/** Forex Factory weekly export carries timezone offsets in each event date. */
export function goldAutomationHighImpactUsdNewsTimes(payload: unknown): number[] {
  if (!Array.isArray(payload) || payload.length === 0) {
    throw new Error('Forex Factory calendar is empty or invalid.');
  }
  let datedEvents = 0;
  const events = payload.flatMap((event: unknown) => {
    if (!event || typeof event !== 'object') return [];
    const row = event as Record<string, unknown>;
    if (typeof row.date !== 'string' || !Number.isFinite(Date.parse(row.date))) return [];
    datedEvents += 1;
    return row.country === 'USD' && row.impact === 'High'
      ? [Date.parse(row.date) / 1000] : [];
  });
  if (datedEvents === 0) throw new Error('Forex Factory calendar contains no valid dates.');
  return [...new Set(events)].sort((a, b) => a - b);
}

export function goldAutomationNewsPauseUntil(
  events: readonly number[], now: number, blackoutSeconds = 15 * 60,
): number | undefined {
  const event = events.find((time) => Math.abs(time - now) <= blackoutSeconds);
  return event === undefined ? undefined : event + blackoutSeconds;
}

/** One structure origin stays the same zone when its quoted price is revised. */
export function tradeZoneExecutionKey(signal: {
  symbol?: string; zoneTimeframe: string; zoneId?: string; setupId?: string;
}): string | undefined {
  const direct = signal.setupId?.match(/^(?:GOLD_SCALP|DIRECT):(M1|M5|M15|M30|H1|H4|D):(.+)$/);
  const zoneId = signal.zoneId ?? direct?.[2];
  if (!zoneId) return undefined;
  const origin = zoneId.replace(/^(.+-\d{9,})-\d+(?:\.\d+)?$/, '$1');
  return `${signal.symbol ?? 'XAUUSD'}:${direct?.[1] ?? signal.zoneTimeframe}:${origin}`;
}

export interface ZoneTradeRecord {
  id: string;
  symbol?: string;
  zoneTimeframe?: string;
  zoneId?: string;
  setupId?: string;
  signalAt?: number;
  signalTimeframe?: TradeTimeframe;
  openedAt?: number;
  outsideTradingTime?: boolean;
  mt5Managed?: boolean;
  brokerTicket?: number;
  brokerPosition?: number;
  tradeStyle?: Mt5SignalInput['tradeStyle'];
  intradayZoneReleasedAt?: number;
  account?: string;
  server?: string;
  brokerSymbol?: string;
  source?: string;
  direction?: string;
  status?: string;
  result?: string;
  closedAt?: number;
  calculatedAt?: number;
  intradayEntry?: Mt5SignalInput['intradayEntry'];
}

/** A later, independent M15 or M30 Intraday confirmation may reuse this scalp's M15 zone. */
export type ZoneEntryCandidate = Omit<ZoneTradeRecord, 'id'> & { id?: string };
export function isClosedScalpForIntraday(candidate: ZoneEntryCandidate, prior: ZoneTradeRecord): boolean {
  const key = tradeRecordZoneExecutionKey({ ...candidate, id: candidate.id ?? '' });
  const direction = (value?: string) => value === 'bullish' ? 'BUY' : value === 'bearish' ? 'SELL' : value;
  return candidate.symbol === 'XAUUSD' && candidate.tradeStyle === 'INTRADAY'
    && !!candidate.intradayEntry
    && candidate.source === 'ENGULFING' && candidate.zoneTimeframe === 'M15'
    && (candidate.signalTimeframe === 'M15' || candidate.signalTimeframe === 'M30')
    && !!key && key === tradeRecordZoneExecutionKey(prior)
    && mt5ConnectionMatches(candidate, prior) && confirmedBrokerZoneEntry(prior)
    && prior.tradeStyle === 'SCALPING' && (prior.status === 'TP' || prior.status === 'SL'
      || prior.status === undefined && (prior.result === 'tp' || prior.result === 'sl'))
    && direction(candidate.direction) !== undefined && direction(candidate.direction) === direction(prior.direction)
    && Number.isFinite(prior.closedAt) && prior.closedAt! >= prior.openedAt!
    && Number.isFinite(candidate.signalAt) && Number.isFinite(prior.signalAt) && prior.signalAt! < candidate.signalAt!
    && prior.closedAt! <= (candidate.calculatedAt ?? candidate.signalAt!);
}

export function intradaySetupRiskAllocation(candidate: Mt5SignalInput, signals: readonly Mt5StoredSignal[],
  connection: { account?: string; server?: string; brokerSymbol?: string; equity?: number } | undefined,
  normalRiskPercent: number): Pick<Mt5SignalInput,
    'intradaySetupRiskBudget' | 'intradaySetupRiskMultiplier' | 'intradayAfterScalpSignalId'> {
  if (candidate.tradeStyle !== 'INTRADAY' || !candidate.intradayEntry) return {};
  const sibling = signals.find(s => sameIntradayPullbackSetup(candidate, s) && mt5ConnectionMatches(connection, s));
  if (sibling) return { intradaySetupRiskBudget: sibling.intradaySetupRiskBudget,
    intradaySetupRiskMultiplier: sibling.intradaySetupRiskMultiplier ?? 1,
    intradayAfterScalpSignalId: sibling.intradayAfterScalpSignalId };
  const scoped = { ...candidate, account: connection?.account, server: connection?.server, brokerSymbol: connection?.brokerSymbol };
  const prior = signals.filter(s => isClosedScalpForIntraday(scoped, s)).sort((a, b) => b.closedAt! - a.closedAt!)[0];
  const multiplier = prior ? 0.5 : 1;
  return { intradaySetupRiskMultiplier: multiplier, intradayAfterScalpSignalId: prior?.id,
    intradaySetupRiskBudget: Number(connection?.equity) * normalRiskPercent / 100 * multiplier };
}

/** A simulated chart fill or an MT5 label alone is not proof of broker execution. */
export function confirmedBrokerZoneEntry(record: ZoneTradeRecord): boolean {
  return Number.isFinite(record.openedAt) && record.openedAt! > 0
    && [record.brokerTicket, record.brokerPosition].some(ticket => Number.isSafeInteger(ticket) && ticket! > 0);
}

/** Read explicit zone identity and migrate older direct/scalp journal IDs. */
export function tradeRecordZoneExecutionKey(record: ZoneTradeRecord): string | undefined {
  if (!record.zoneTimeframe) return undefined;
  const parts = record.id.split(':');
  const legacyZoneId = parts[0] === 'DIRECT' ? parts.slice(
    /^(M1|M5|M15|M30|H1|H4|D)$/.test(parts[1]) ? 2 : 1, -2,
  ).join(':')
    : parts[0] === 'GOLD_SCALP' ? parts.slice(2, -2).join(':') : undefined;
  return tradeZoneExecutionKey({
    ...record, zoneTimeframe: record.zoneTimeframe,
    zoneId: record.zoneId ?? legacyZoneId,
  });
}

export function findEarlierZoneEntry(
  candidate: ZoneEntryCandidate & { symbol: string; zoneTimeframe: string; signalAt: number },
  records: readonly ZoneTradeRecord[],
): ZoneTradeRecord | undefined {
  const key = tradeZoneExecutionKey(candidate);
  if (!key) return undefined;
  return records.find((record) => confirmedBrokerZoneEntry(record)
    && !isClosedScalpForIntraday(candidate, record)
    && Number.isFinite(record.signalAt) && record.signalAt! < candidate.signalAt
    && !(candidate.tradeStyle === 'INTRADAY' && record.tradeStyle === 'INTRADAY'
      && record.intradayZoneReleasedAt !== undefined && record.intradayZoneReleasedAt <= candidate.signalAt)
    && tradeRecordZoneExecutionKey(record) === key);
}

/** Different confirmation timeframes can describe the same completed entry event. */
export function isSameZoneEntryConfirmation(
  candidate: { symbol: string; zoneTimeframe: string; zoneId: string;
    signalAt: number; signalTimeframe: TradeTimeframe },
  record: ZoneTradeRecord,
): boolean {
  if (!record.signalTimeframe || !Number.isFinite(record.signalAt)) return false;
  const seconds = (timeframe: TradeTimeframe) => timeframe === 'D' ? 86400
    : Number(timeframe.slice(1)) * (timeframe.startsWith('H') ? 3600 : 60);
  return tradeZoneExecutionKey(candidate) === tradeRecordZoneExecutionKey(record)
    && candidate.signalAt + seconds(candidate.signalTimeframe)
      === record.signalAt! + seconds(record.signalTimeframe);
}

/** Scalp, Major Liquidity and intraday routes consume the same Gold zone. */
export function goldMt5ZoneExecutionKey(signal: Pick<Mt5SignalInput,
  'symbol' | 'zoneTimeframe' | 'zoneId' | 'setupId'>): string | undefined {
  if (signal.symbol !== 'XAUUSD') return undefined;
  return tradeZoneExecutionKey(signal);
}

export function priorGoldMt5ZoneExecution<T extends Pick<Mt5SignalInput,
  'symbol' | 'zoneTimeframe' | 'zoneId' | 'setupId'> & Partial<Mt5SignalInput> & { status: Mt5SignalStatus }>(
  candidate: Pick<Mt5SignalInput, 'symbol' | 'zoneTimeframe' | 'zoneId' | 'setupId'> & Partial<Mt5SignalInput>,
  signals: readonly T[],
  consumedStatuses: ReadonlySet<Mt5SignalStatus>,
): T | undefined {
  const zoneKey = goldMt5ZoneExecutionKey(candidate);
  return zoneKey === undefined ? undefined : signals.find((signal) => (
    consumedStatuses.has(signal.status)
    && goldMt5ZoneExecutionKey(signal) === zoneKey
    && !isClosedScalpForIntraday(candidate as ZoneTradeRecord, signal as ZoneTradeRecord)
    && !(candidate.tradeStyle === 'INTRADAY' && signal.tradeStyle === 'INTRADAY'
      && signal.intradayZoneReleasedAt !== undefined && candidate.signalAt !== undefined
      && signal.intradayZoneReleasedAt <= candidate.signalAt
      && !sameIntradayPullbackSetup(candidate as Mt5SignalInput, signal as Mt5SignalInput))
    && !(sameIntradayPullbackSetup(candidate as Mt5SignalInput, signal as Mt5SignalInput)
      && candidate.intradayEntry!.leg !== signal.intradayEntry!.leg
      && ['QUEUED', 'CLAIMED', 'PLACED', 'ACTIVE', 'RISK_FREE'].includes(signal.status))
  ));
}

/** Freeze the existing zone distance from the tap that qualified this setup. */
export function intradayZoneLimitPrice(zone: StructureZone, timeframe: TradeTimeframe,
  candles: readonly StructureCandle[]): number | undefined {
  const limit = goldZoneMoveLimitPips(timeframe);
  if (limit === undefined) return undefined;
  const tap = candles.find(c => c.time === zone.tapTime);
  const anchor = tap ? Math.max(zone.bottom, Math.min(zone.top, zone.isBuy ? tap.low : tap.high))
    : zone.isBuy ? zone.bottom : zone.top;
  return anchor + (zone.isBuy ? 1 : -1) * limit * .1;
}

/** Broker M1 bars must start after the fill: an earlier wick cannot release a zone. */
export function updateIntradayZoneReleases(signals: Mt5StoredSignal[], candles: readonly StructureCandle[], now: number): void {
  const intraday = signals.filter(s => s.symbol === 'XAUUSD' && s.tradeStyle === 'INTRADAY' && s.intradayEntry);
  for (const signal of intraday) {
    if (signal.intradayLegReleasedAt !== undefined || !confirmedBrokerZoneEntry(signal)
      || !['ACTIVE', 'RISK_FREE', 'TP', 'SL', 'RF', 'CLOSED'].includes(signal.status)) continue;
    const entry = signal.executionPrice ?? signal.entry, stop = signal.initialStopLoss ?? signal.stopLoss;
    const sign = signal.direction === 'BUY' ? 1 : -1;
    const risk = sign * (entry - stop);
    if (!(risk > 0)) continue;
    const zoneLimit = signal.intradayZoneLimitPrice;
    const bar = candles.find(c => c.complete !== false && c.time >= signal.openedAt! && c.time + 60 <= now
      && (sign * ((sign === 1 ? c.high : c.low) - entry) >= risk
        || zoneLimit !== undefined && sign * ((sign === 1 ? c.high : c.low) - zoneLimit) >= 0));
    if (bar) signal.intradayLegReleasedAt = bar.time + 60;
  }
  for (const signal of intraday) {
    if (signal.intradayZoneReleasedAt !== undefined) continue;
    const peers = intraday.filter(s => mt5ConnectionMatches(signal, s) && sameIntradayPullbackSetup(signal, s));
    const filled = peers.filter(s => confirmedBrokerZoneEntry(s)
      && ['ACTIVE', 'RISK_FREE', 'TP', 'SL', 'RF', 'CLOSED'].includes(s.status));
    if (!filled.length || peers.some(s => ['QUEUED', 'CLAIMED', 'PLACED'].includes(s.status))
      || filled.some(s => s.intradayLegReleasedAt === undefined)) continue;
    const release = Math.max(...filled.map(s => s.intradayLegReleasedAt!));
    for (const peer of peers) peer.intradayZoneReleasedAt = release;
  }
}

/** Start a fresh opportunity only after the most recent setup has released the zone. */
export function resetIntradayZone(zone: StructureZone, timeframe: TradeTimeframe,
  signals: readonly Mt5StoredSignal[], candles: StructureCandle[]): StructureZone {
  const key = tradeZoneExecutionKey({ symbol: 'XAUUSD', zoneTimeframe: timeframe, zoneId: zone.id });
  const previous = signals.filter(s => s.tradeStyle === 'INTRADAY' && s.intradayEntry
    && tradeZoneExecutionKey(s) === key && (['QUEUED', 'CLAIMED', 'PLACED', 'ACTIVE', 'RISK_FREE', 'TP', 'SL', 'RF', 'CLOSED'].includes(s.status)
      || s.intradayZoneReleasedAt !== undefined)).sort((a, b) => b.signalAt - a.signalAt)[0];
  const release = previous?.intradayZoneReleasedAt;
  if (release === undefined || !zone.active || zone.status !== 'valid') return zone;
  const result = { ...zone, activeFromTime: Math.max(zone.activeFromTime ?? zone.startTime, release) };
  const tap = candles.find(c => c.time >= result.activeFromTime && c.high >= zone.bottom && c.low <= zone.top);
  result.tapTime = tap?.time; result.lastTapTime = tap?.time; result.tapCount = tap ? 1 : 0;
  for (const prefix of ['', 'fallback', 'swing', 'day', 'h1Swing'] as const) {
    const fields = prefix ? [`${prefix}EngulfingType`, `${prefix}EngulfingDirection`, `${prefix}EngulfingTime`, `${prefix}EngulfingCandleCount`]
      : ['engulfingType', 'engulfingDirection', 'engulfingTime', 'engulfingCandleCount'];
    for (const field of fields) delete (result as unknown as Record<string, unknown>)[field];
  }
  result.fallbackEngulfingTimeframe = undefined;
  const pattern = findZoneEngulfingPattern(candles, result);
  if (pattern) Object.assign(result, { engulfingType: pattern.type, engulfingDirection: pattern.direction,
    engulfingTime: candles[pattern.endIndex].time, engulfingCandleCount: pattern.candleCount });
  return result;
}

export function goldEntryPolicyConflict(a: Mt5StoredSignal, b: Mt5StoredSignal): boolean {
  if (!mt5ConnectionMatches(a, b) || a.symbol !== 'XAUUSD' || b.symbol !== a.symbol || a.id === b.id) return false;
  const crossStrategy = a.tradeStyle === 'INTRADAY' && b.tradeStyle === 'SCALP_1_1'
    || b.tradeStyle === 'INTRADAY' && a.tradeStyle === 'SCALP_1_1';
  if (crossStrategy) return ['QUEUED', 'CLAIMED', 'PLACED', 'ACTIVE', 'RISK_FREE'].includes(b.status)
    && Math.round(a.entry * 100) === Math.round(b.entry * 100);
  if (a.tradeStyle !== 'INTRADAY' || b.tradeStyle !== 'INTRADAY'
    || !tradeZoneExecutionKey(a) || tradeZoneExecutionKey(a) !== tradeZoneExecutionKey(b)) return false;
  if (sameIntradayPullbackSetup(a, b)) return a.intradayEntry!.leg === b.intradayEntry!.leg;
  return !(b.intradayZoneReleasedAt !== undefined && b.intradayZoneReleasedAt <= a.signalAt);
}

function abhiScalpSetupKey(signal: Mt5SignalInput): string {
  return JSON.stringify([signal.symbol, signal.signalTimeframe, signal.signalAt, signal.direction,
    signal.scalpEntry?.setupKey ?? '']);
}

/** Pending orders reserve a setup slot; both pullbacks share the same slot. */
export function abhiScalpSetupLimitReached(candidate: Mt5StoredSignal, signals: readonly Mt5StoredSignal[]): boolean {
  if (candidate.symbol !== 'XAUUSD' || candidate.tradeStyle !== 'SCALP_1_1') return false;
  const occupied = new Set(signals.filter(signal => signal.symbol === candidate.symbol
    && signal.tradeStyle === 'SCALP_1_1' && mt5ConnectionMatches(candidate, signal)
    && ['QUEUED', 'CLAIMED', 'PLACED', 'ACTIVE', 'RISK_FREE'].includes(signal.status)).map(abhiScalpSetupKey));
  return !occupied.has(abhiScalpSetupKey(candidate)) && occupied.size >= 2;
}

/** Same-price strategy priority never suppresses the other planned Intraday leg. */
export function enforceGoldEntryPolicy(signals: Mt5StoredSignal[], now: number): void {
  const live = ['CLAIMED', 'PLACED', 'ACTIVE', 'RISK_FREE'];
  const accepted = signals.filter(s => live.includes(s.status) || s.tradeStyle === 'INTRADAY' && ['TP', 'SL', 'RF', 'CLOSED'].includes(s.status));
  const queued = signals.filter(s => s.status === 'QUEUED').sort((a, b) =>
    Number(b.tradeStyle === 'INTRADAY') - Number(a.tradeStyle === 'INTRADAY') || a.createdAt - b.createdAt);
  for (const signal of queued) {
    if (signal.expiresAt <= now) continue;
    const conflict = accepted.find(other => goldEntryPolicyConflict(signal, other));
    if (abhiScalpSetupLimitReached(signal, accepted)) {
      signal.status = 'REJECTED'; signal.updatedAt = now;
      signal.message = 'Maximum two concurrent Abhi Scalp setups; a third setup is blocked.';
    } else if (conflict) {
      signal.status = 'REJECTED'; signal.updatedAt = now;
      signal.message = conflict.tradeStyle === 'INTRADAY' && signal.tradeStyle === 'SCALP_1_1'
        ? 'Intraday has priority at this entry price.'
        : 'This zone is reserved by an Intraday setup until its zone limit or 1R is reached.';
    } else accepted.push(signal);
  }
}

export interface Mt5StoredSignal extends Mt5SignalInput, TradeExitMetadata {
  pullbackFallback?: 'SECOND_ONLY';
  /** Set only by the server scanner after all strategy and execution prechecks pass. */
  entryQualifiedAt?: number;
  account?: string;
  server?: string;
  brokerSymbol?: string;
  status: Mt5SignalStatus;
  createdAt: number;
  updatedAt: number;
  claimedAt?: number;
  bridgeId?: string;
  brokerTicket?: number;
  brokerPosition?: number;
  executionPrice?: number;
  executionTakeProfit?: number;
  initialStopLoss?: number;
  volume?: number;
  initialVolume?: number;
  partialClosedVolume?: number;
  remainingVolume?: number;
  partialClosePrice?: number;
  partialCloseTicket?: number;
  partialClosedAt?: number;
  openedAt?: number;
  closedAt?: number;
  closePrice?: number;
  realizedProfit?: number;
  message?: string;
}

/** Allocation can change only before either leg has reached the broker. */
export function selectSecondOnlyPullback(signals: Mt5StoredSignal[], id: string, account: string, server: string, bridgeId: string, now: number): Mt5StoredSignal {
  const current = signals.find(s => s.id === id);
  if (!current || current.account !== account || current.server !== server || current.bridgeId !== bridgeId
    || current.status !== 'CLAIMED' || current.expiresAt <= now) throw new Error('Pullback allocation requires the current unexpired bridge claim.');
  const meta = current.intradayEntry ?? current.scalpEntry;
  if (!meta || meta.version < 3) throw new Error('Minimum-lot fallback requires a new layered setup.');
  const peers = signals.filter(s => s.account === account && s.server === server && s.brokerSymbol === current.brokerSymbol
    && s.symbol === current.symbol && s.tradeStyle === current.tradeStyle && s.signalAt === current.signalAt
    && s.signalTimeframe === current.signalTimeframe && s.direction === current.direction
    && s.stopLoss === current.stopLoss && (current.scalpEntry?.version === 4
      ? sameScalpPullbackSetup(current, s) : s.takeProfit === current.takeProfit)
    && (current.intradayEntry ? s.intradayEntry?.setupKey === current.intradayEntry.setupKey
      : s.scalpEntry?.referenceEntry === current.scalpEntry?.referenceEntry));
  if (current.scalpEntry?.version === 4 && peers.some(s=>scalpPullbackSignalError(s)))
    throw new Error('Invalid Abhi pullback geometry before minimum-lot allocation.');
  if (peers.some(s => s.brokerTicket || s.executionPrice || s.openedAt || ['PLACED', 'ACTIVE', 'RISK_FREE', 'TP', 'SL', 'RF', 'CLOSED'].includes(s.status)))
    throw new Error('Cannot transfer setup risk after either entry has reached the broker.');
  if (peers.some(s => !['QUEUED', 'CLAIMED'].includes(s.status) && !(s.status === 'CANCELLED' && s.pullbackFallback === 'SECOND_ONLY')))
    throw new Error('Cannot change allocation after a rejected or uncertain submission.');
  if (!peers.some(s => (s.intradayEntry ?? s.scalpEntry)?.leg === 25 && ['QUEUED', 'CLAIMED'].includes(s.status)))
    throw new Error('Second entry is unavailable for the minimum-lot fallback.');
  for (const peer of peers) {
    peer.pullbackFallback = 'SECOND_ONLY'; peer.updatedAt = now;
    if ((peer.intradayEntry ?? peer.scalpEntry)?.leg === 10) {
      peer.status = 'CANCELLED'; peer.message = 'First entry skipped: split lot below broker minimum; full setup risk reserved for second entry.';
    }
  }
  return current;
}

/** Only a verified, unfilled opportunity can retire a zone as ENTRY MISSED. */
export function findMissedZoneEntry(
  candidate: Pick<Mt5SignalInput, 'symbol' | 'zoneTimeframe' | 'zoneId' | 'setupId'>
    & Partial<Pick<Mt5SignalInput, 'tradeStyle' | 'signalAt'>>,
  signals: readonly Mt5StoredSignal[],
  connection: { account?: string; server?: string; brokerSymbol?: string },
): Mt5StoredSignal | undefined {
  const key = tradeZoneExecutionKey(candidate);
  return key === undefined ? undefined : signals.find(signal => signal.status === 'EXPIRED'
    && Number.isFinite(signal.entryQualifiedAt) && signal.entryQualifiedAt! > 0
    && !confirmedBrokerZoneEntry(signal)
    && mt5ConnectionMatches(connection, signal) && tradeZoneExecutionKey(signal) === key
    && !(candidate.tradeStyle === 'INTRADAY' && candidate.signalAt !== undefined
      && signals.some(peer => sameIntradayPullbackSetup(signal, peer) && mt5ConnectionMatches(signal, peer)
        && peer.intradayZoneReleasedAt !== undefined && peer.intradayZoneReleasedAt <= candidate.signalAt!)));
}

/** Require the exact account, broker server and resolved contract before reusing execution data. */
export function mt5ConnectionMatches(
  expected: { account?: string; server?: string; brokerSymbol?: string } | undefined,
  candidate: { account?: string; server?: string; brokerSymbol?: string },
): boolean {
  return !!expected?.account && !!expected.server && !!expected.brokerSymbol
    && expected.account === candidate.account && expected.server === candidate.server
    && expected.brokerSymbol === candidate.brokerSymbol;
}

/** Count broker-confirmed open positions, never the other pullback leg or a pending order. */
export function scalpSetupRiskAllocation(
  candidate: Mt5SignalInput, signals: readonly Mt5StoredSignal[],
  connection: { account?: string; server?: string; brokerSymbol?: string; equity?: number;
    positions?: readonly { ticket: number; identifier?: number; symbol: string }[] } | undefined,
  riskPercent: number,
): Pick<Mt5SignalInput, 'scalpSetupRiskBudget' | 'scalpSetupRiskMultiplier' | 'scalpOverlapSignalId'> {
  if (candidate.tradeStyle !== 'SCALP_1_1' || !candidate.scalpEntry) return {};
  const sibling = signals.find(signal => signal.tradeStyle === 'SCALP_1_1' && signal.scalpEntry
    && signal.symbol === candidate.symbol && signal.signalAt === candidate.signalAt
    && signal.direction === candidate.direction && mt5ConnectionMatches(connection, signal));
  if (sibling?.scalpSetupRiskBudget !== undefined) return {
    scalpSetupRiskBudget: sibling.scalpSetupRiskBudget,
    scalpSetupRiskMultiplier: sibling.scalpSetupRiskMultiplier ?? 1,
    scalpOverlapSignalId: sibling.scalpOverlapSignalId,
  };
  const earlier = signals.find(signal => signal.tradeStyle === 'SCALP_1_1'
    && signal.symbol === candidate.symbol && signal.signalAt < candidate.signalAt
    && ['PLACED', 'ACTIVE', 'RISK_FREE'].includes(signal.status)
    && mt5ConnectionMatches(connection, signal)
    && connection?.positions?.some(position => position.symbol === connection.brokerSymbol
      && [position.ticket, position.identifier].some(ticket => Number.isSafeInteger(ticket) && ticket! > 0
        && (signal.brokerTicket === ticket || signal.brokerPosition === ticket))));
  const multiplier = earlier ? 0.5 : 1;
  return {
    scalpSetupRiskBudget: Number(connection?.equity) * riskPercent / 100 * multiplier,
    scalpSetupRiskMultiplier: multiplier,
    scalpOverlapSignalId: earlier?.id,
  };
}

export type Mt5DailyRisk = { available: false; error: string } | {
  available: true;
  date: string;
  startingBalance: number;
  limitPercent: number;
  limitMoney: number;
  realizedLossMoney: number;
  floatingLossMoney: number;
  usedMoney: number;
  usedPercent: number;
  remainingMoney: number;
  remainingPercent: number;
  reservedRiskMoney: number;
  availableRiskMoney: number;
  availableRiskPercent: number;
  limitReached: boolean;
  riskUnbounded: boolean;
};

export type Mt5OverallProfit = { available: false; error: string } | {
  available: true;
  realizedProfitMoney: number;
  realizedLossMoney: number;
  netRealizedMoney: number;
  floatingMoney: number;
  netMoney: number;
};

export function sanitizeMt5OverallProfit(value: any): Mt5OverallProfit | undefined {
  if (!value || typeof value !== 'object') return undefined;
  if (value.available !== true) return { available: false,
    error: String(value.error || 'Overall profit/loss is unavailable.').slice(0, 300) };
  const fields = ['realizedProfitMoney', 'realizedLossMoney', 'netRealizedMoney', 'floatingMoney', 'netMoney'] as const;
  if (fields.some(key => typeof value[key] !== 'number' || !Number.isFinite(value[key]))
    || value.realizedProfitMoney < 0 || value.realizedLossMoney < 0
    || Math.abs(value.netRealizedMoney - (value.realizedProfitMoney - value.realizedLossMoney)) > 0.01
    || Math.abs(value.netMoney - (value.netRealizedMoney + value.floatingMoney)) > 0.01) {
    return { available: false, error: 'Invalid overall profit/loss data.' };
  }
  return { available: true, ...Object.fromEntries(fields.map(key => [key, value[key]])) } as Mt5OverallProfit;
}

export function normalizeMt5DailyLossPercent(value: unknown, fallback = 2): number {
  const number = Number(value);
  return Math.min(5, Math.max(0.1, Number.isFinite(number) ? number : fallback));
}

export function sanitizeMt5DailyRisk(value: any): Mt5DailyRisk | undefined {
  if (!value || typeof value !== 'object') return undefined;
  if (value.available !== true) return { available: false, error: String(value.error || 'Daily risk is unavailable.').slice(0, 300) };
  const fields = ['startingBalance', 'limitPercent', 'limitMoney', 'realizedLossMoney', 'floatingLossMoney',
    'usedMoney', 'usedPercent', 'remainingMoney', 'remainingPercent', 'reservedRiskMoney',
    'availableRiskMoney', 'availableRiskPercent'] as const;
  if (fields.some((key) => typeof value[key] !== 'number' || !Number.isFinite(value[key]) || value[key] < 0)
    || value.startingBalance <= 0 || value.limitPercent < 0.1 || value.limitPercent > 5
    || !/^\d{4}-\d{2}-\d{2}$/.test(value.date)) {
    return { available: false, error: 'Invalid daily risk data; new automated trades are paused.' };
  }
  return { available: true, date: value.date, ...Object.fromEntries(fields.map((key) => [key, value[key]])),
    limitReached: value.limitReached === true, riskUnbounded: value.riskUnbounded === true } as Mt5DailyRisk;
}

export function mt5DailyRiskAllowsEntry(risk: Mt5DailyRisk | undefined): boolean {
  return risk?.available === true && !risk.limitReached && !risk.riskUnbounded
    && risk.usedMoney < risk.limitMoney && risk.availableRiskMoney > 1e-8;
}

export interface Mt5AutomationStatus {
  ok: boolean;
  newsCalendar?: { available: boolean; error?: string; pausedUntil?: number };
  entryChecks?: Array<Pick<Mt5SignalInput, 'zoneId' | 'setupId' | 'zoneTimeframe' | 'signalTimeframe'
    | 'signalAt' | 'symbol' | 'direction'> & {
    checkedAt: number; account?: string; server?: string; brokerSymbol?: string;
    mode: 'WAIT' | 'BLOCKED' | 'DISABLED'; reasons: string[];
  }>;
  config: Mt5AutomationConfig;
  bridge: {
    fibProfitEvents?: Mt5FibProfitEvent[];
    connected: boolean;
    bridgeId?: string;
    processId?: number;
    managedByServer?: boolean;
    processRunning?: boolean;
    processStartedAt?: number;
    processExitCode?: number | null;
    account?: string;
    server?: string;
    balance?: number;
    equity?: number;
    freeMargin?: number;
    currency?: string;
    brokerSymbol?: string;
    terminalConnected?: boolean;
    terminalTradeAllowed?: boolean;
    terminalTradeApiDisabled?: boolean;
    accountTradeAllowed?: boolean;
    accountTradeExpert?: boolean;
    symbolResolved?: boolean;
    symbolCandidates?: string[];
    dailyRisk?: Mt5DailyRisk;
    overallProfit?: Mt5OverallProfit;
    capital?: import('./mt5Capital').CapitalView;
    lastHeartbeatAt?: number;
    message?: string;
    logs?: string[];
  };
  positions: Array<{
    ticket: number;
    identifier?: number;
    openedAtMsc?: number;
    fibExitTimeframe?: TradeTimeframe;
    symbol: string;
    direction: 'BUY' | 'SELL';
    volume: number;
    priceOpen: number;
    priceCurrent: number;
    stopLoss: number;
    takeProfit: number;
    profit: number;
    swap: number;
    openedAt: number;
    comment?: string;
    magic?: number;
    signalTimeframe?: TradeTimeframe;
    zoneTimeframe?: TradeTimeframe;
    source?: Mt5SignalInput['source'];
    zoneName?: string;
    engulfingType?: string;
    signalAt?: number;
    setupId?: string;
    rewardRisk?: number;
    riskFree?: number;
    signalStatus?: Mt5SignalStatus;
  }>;
  marketData: {
    source: 'MT5_BROKER';
    fresh: boolean;
    lastUpdateAt: number;
    timeframes: Partial<Record<TradeTimeframe, {
      updatedAt?: number;
      count: number;
      latestCandleTime?: number;
      latestCompletedTime?: number;
    }>>;
  };
  counts: Record<string, number>;
  recentSignals: Mt5StoredSignal[];
  scalpingHistorySignals?: import('./scalpingHistory').ScalpingExecutionSnapshot[];
  fibExitDisplaySignals?: import('./tradeOverlayIdentity').FibExitDisplaySignal[];
  missedEntries?: Mt5StoredSignal[];
}

export const MT5_FIB_EXIT_TIMEFRAMES: readonly TradeTimeframe[] = ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D'];

/** A manual assignment belongs to one exact position, not the currently viewed chart. */
export function manualTradeTimeframeKey(
  connection: { account?: string; server?: string; brokerSymbol?: string },
  position: { ticket: number; symbol: string; identifier?: number; openedAtMsc?: number },
): string | undefined {
  if (!connection.account || !connection.server || !connection.brokerSymbol
    || position.symbol !== connection.brokerSymbol
    || ![position.ticket, position.identifier, position.openedAtMsc].every(value => (
      Number.isSafeInteger(value) && value! > 0
    ))) return undefined;
  return JSON.stringify([connection.account, connection.server, position.symbol,
    position.ticket, position.identifier, position.openedAtMsc]);
}

export function positionFibExitTimeframe(
  connection: { account?: string; server?: string; brokerSymbol?: string },
  position: { ticket: number; symbol: string; magic?: number; identifier?: number; openedAtMsc?: number },
  config: Pick<Mt5AutomationConfig, 'manualTradeTimeframes'>, signals: readonly Mt5StoredSignal[],
): TradeTimeframe | undefined {
  if (position.magic === 0) {
    const key = manualTradeTimeframeKey(connection, position);
    const value = key ? config.manualTradeTimeframes?.[key] : undefined;
    return value && MT5_FIB_EXIT_TIMEFRAMES.includes(value) ? value : undefined;
  }
  const matches = signals.filter(signal => mt5ConnectionMatches(connection, signal)
    && [position.ticket, position.identifier].some(ticket => ticket !== undefined
      && (signal.brokerPosition === ticket || signal.brokerTicket === ticket)));
  if (matches.some(signal => signal.tradeStyle === 'BOLLINGER_M5' || signal.zoneRiskMultiplier !== undefined)) return undefined;
  const timeframes = new Set(matches.map(signal => signal.zoneTimeframe));
  const value = timeframes.size === 1 ? [...timeframes][0] : undefined;
  return value && MT5_FIB_EXIT_TIMEFRAMES.includes(value) ? value : undefined;
}

function stablePrice(value: number): string {
  return Number(value).toFixed(3);
}

export function buildMt5SignalId(options: {
  source: Mt5SignalInput['source'];
  signalTimeframe: TradeTimeframe;
  signalAt: number;
  direction: Mt5SignalInput['direction'];
  entry: number;
  stopLoss: number;
  takeProfit: number;
}): string {
  return [
    options.signalTimeframe,
    Math.floor(options.signalAt),
    options.direction,
    stablePrice(options.entry),
    stablePrice(options.stopLoss),
    stablePrice(options.takeProfit),
  ].join(':');
}

export function applySignalOppositePositionTarget(
  signal: Mt5SignalInput,
  positions: readonly { direction: 'BUY' | 'SELL' }[] | undefined,
): Mt5SignalInput {
  if (signal.tradeStyle === 'SCALP_1_1' || signal.tradeStyle === 'BOLLINGER_M5' || signal.intradayEntry
    || isGoldZoneTargetExitMode(signal.zoneExitMode)) return signal;
  const requestedNormalRewardRisk = signal.normalRewardRisk ?? signal.rewardRisk;
  const normalRewardRisk = Number.isFinite(requestedNormalRewardRisk)
    && requestedNormalRewardRisk > 0
    ? requestedNormalRewardRisk
    : signal.rewardRisk;
  const signalDirection = signal.direction === 'BUY' ? 'bullish' : 'bearish';
  const oppositePositionOpen = signal.tradeStyle === undefined
    && hasOppositeOpenPosition(positions, signalDirection);
  const rewardRisk = oppositePositionOpen ? 1 : normalRewardRisk;
  const riskDistance = Math.abs(signal.entry - signal.stopLoss);
  const takeProfit = signal.direction === 'BUY'
    ? signal.entry + riskDistance * rewardRisk
    : signal.entry - riskDistance * rewardRisk;
  const adjusted = { ...signal, normalRewardRisk, rewardRisk, takeProfit };
  return {
    ...adjusted,
    id: buildMt5SignalId(adjusted),
  };
}

export function tradeToMt5Signal(options: {
  source: Mt5SignalInput['source'];
  setupId?: string;
  zoneName: string;
  zoneTimeframe: TradeTimeframe;
  trade: TradeLevels;
  now: number;
  pendingExpiryMinutes: number;
  confluenceZones?: string[];
}): Mt5SignalInput {
  const { trade } = options;
  const direction = trade.signal.direction === 'bullish' ? 'BUY' : 'SELL';
  const orderType = trade.status === 'pending'
    || isGoldZoneTargetExitMode(trade.zoneExitMode) && trade.pendingAtCreation ? 'LIMIT' : 'MARKET';
  const id = buildMt5SignalId({
    source: options.source,
    signalTimeframe: trade.signal.timeframe,
    signalAt: trade.signal.time,
    direction,
    entry: trade.entry,
    stopLoss: trade.stopLoss,
    takeProfit: trade.takeProfit,
  });
  return {
    id,
    setupId: options.setupId,
    symbol: 'XAUUSD',
    direction,
    orderType,
    source: options.source,
    zoneName: options.zoneName,
    zoneTimeframe: options.zoneTimeframe,
    signalTimeframe: trade.signal.timeframe,
    engulfingType: trade.signal.type,
    signalAt: trade.signal.time,
    calculatedAt: trade.calculatedAt,
    entry: trade.entry,
    stopLoss: trade.stopLoss,
    takeProfit: trade.takeProfit,
    riskFree: trade.riskFree,
    rewardRisk: trade.rewardRisk,
    normalRewardRisk: trade.rewardRisk,
    riskPips: trade.riskPips,
    zoneRiskMultiplier: trade.zoneRiskMultiplier,
    zoneExitMode: trade.zoneExitMode,
    zoneTarget: trade.zoneTarget, zoneEntry: trade.zoneEntry,
    expiresAt: isGoldZoneTargetExitMode(trade.zoneExitMode)
      ? Math.min(options.now + options.pendingExpiryMinutes * 60, nepalTradingSessionEnd(trade.calculatedAt) ?? options.now)
      : options.now + options.pendingExpiryMinutes * 60,
    confluenceZones: options.confluenceZones,
  };
}

export function isExecutableTrade(trade: TradeLevels): boolean {
  return !trade.zoneOutcomeUncertain && (trade.status === 'pending' || trade.status === 'active');
}
