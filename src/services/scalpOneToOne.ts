import { runVolumeStudy, type VolumeStudyRecord } from './volumeEngulfingStudy';
import type { StudyCandles } from './trendlineStudyHistory';
import { tradeToMt5Signal, scalpOneToOneVolumePasses, type Mt5SignalInput } from './mt5Automation';
import type { MarketTrend, TradeLevels, TradeTimeframe } from './tradeLevels';
import type { JournalTradeRecord } from '../components/TradeJournal';
import type { StructureCandle } from './marketStructure';
import { ABHI_SCALP_EXPIRY_SECONDS } from './pullbackExpiry';
import { abhiScalpM15FibDecision } from './abhiScalpM15Fib';
import { createOpposingFibSnapshot } from './opposingFibSnapshot';
import { scalpFibBarPaths, type ScalpFibPath } from './scalpFibExit';
import { sanitizeTradeExitMetadata } from './tradeLevels';
import { structureSnapshotsMatch } from './structureAnalysis';
import { VOLUME_STUDY_MAX_LOOKBACK } from './volumeEngulfingStudy';

/** Cache qualification facts only. Exits are always evaluated separately at the current Replay time. */
export class ScalpQualificationCache {
  private previous?: { candles: StudyCandles; now: number; records: VolumeStudyRecord[] };

  analyze(candles: StudyCandles, now: number, progress?: (done: number, total: number) => void): VolumeStudyRecord[] {
    const seconds = { M15: 900, H1: 3600, H4: 14400 };
    const frames = ['M15', 'H1', 'H4'] as const;
    const closed: StudyCandles = Object.fromEntries(frames.map(tf => [tf,
      (candles[tf] ?? []).filter(c => c.time + seconds[tf] <= now)]));
    const previous = this.previous;
    const added = closed.M15!.length - (previous?.candles.M15?.length ?? 0);
    const compatible = previous && now >= previous.now && added >= 0 && added <= 16 && frames.every(tf => {
      const before = previous.candles[tf] ?? [], after = closed[tf]!;
      return after.length >= before.length && structureSnapshotsMatch(before, after.slice(0, before.length))
        && !after.slice(before.length).some(c => c.time + seconds[tf] <= previous.now);
    });
    const lookback = Math.min(VOLUME_STUDY_MAX_LOOKBACK, candles.M15?.length ?? 0);
    const result = runVolumeStudy({ symbol: 'XAUUSD', timeframe: 'M15', biasTimeframe: 'H4',
      h4EmaFilter: true, h1TrendlineFilter: true, cutoff: now, lookback: compatible ? Math.min(32, lookback) : lookback,
      candles }, progress);
    const startTime = closed.M15![Math.max(1, closed.M15!.length - lookback)]?.time ?? Infinity;
    const rescannedFrom = closed.M15![Math.max(1, closed.M15!.length - Math.min(32, lookback))]?.time ?? Infinity;
    const records = new Map((compatible ? previous.records : []).filter(r => r.signal.time >= startTime
      && r.signal.time < rescannedFrom).map(r => [r.id, r]));
    for (const record of result.records) records.set(record.id, { ...record, outcome: 'active', filledAt: undefined,
      resolvedAt: undefined, returnR: undefined });
    const qualified = [...records.values()].sort((a, b) => a.signal.time - b.signal.time);
    this.previous = { now, records: qualified,
      candles: Object.fromEntries(frames.map(tf => [tf, closed[tf]!.map(c => ({ ...c }))])) };
    return qualified;
  }
}

/** Chart results are simulations, never broker fills. Pending/ambiguous rows are not results. */
export function scalpOneToOneChartRecord(r: VolumeStudyRecord): JournalTradeRecord | undefined {
  if (!scalpOneToOneVolumePasses(r.signal.type, r.v1, r.v2, r.v3)
    || r.filledAt === undefined || !['active', 'tp', 'sl'].includes(r.outcome)) return undefined;
  return {
    id: `SCALP_1_1:CHART:${r.signal.time}`, setupId: `SCALP_1_1:${r.signal.time}`,
    symbol: 'XAUUSD', zoneName: 'Scalp 1:1', zoneTimeframe: 'M15',
    source: 'ENGULFING', tradeStyle: 'SCALP_1_1',
    result: r.outcome === 'active' ? 'open' : r.outcome as 'tp' | 'sl',
    completedAt: r.resolvedAt ?? r.filledAt, openedAt: r.filledAt,
    signalAt: r.signal.time, signalTimeframe: 'M15', direction: r.signal.direction,
    engulfingType: r.signal.type, engulfingCandleCount: r.signal.candleCount,
    entry: r.levels.entry, stopLoss: r.levels.stopLoss, takeProfit: r.levels.takeProfit,
    rewardRisk: 1, riskPips: r.levels.riskPips,
    volumeLogicStatus: r.group === 'V3 < V2 and V1' ? 'best' : 'valid',
    volume1: r.v1, volume2: r.v2, volume3: r.v3, biasAtEntry: { H4: r.bias === 'none' ? 'neutral' : r.bias },
    autoReason: 'CHART ONLY result. Scalp 1:1: M15 volume confirmation with minimum 250-unit decrease, H4 bias and EMA20/50, H1 continuation/Far; fixed 1:1 SL/TP.',
  };
}

/** Live adapter shares confirmation-time history requirements with chart history. */
export function buildScalpOneToOneSignals(candles: StudyCandles, now: number,
  pendingExpiryMinutes: number, maximumAgeSeconds = 120): Mt5SignalInput[] {
  if (!candles.M15?.length || !candles.H1?.length || !candles.H4?.length) return [];
  const result = runVolumeStudy({ symbol: 'XAUUSD', timeframe: 'M15', biasTimeframe: 'H4',
    h4EmaFilter: true, h1TrendlineFilter: true, cutoff: now, lookback: 2, candles });
  return result.records.filter(r => scalpOneToOneVolumePasses(r.signal.type, r.v1, r.v2, r.v3)
    && r.confirmedAt >= now - maximumAgeSeconds
    && r.confirmedAt <= now && now < r.confirmedAt + 900)
    .flatMap(r => scalpOneToOnePullbackSignals(r, candles, now, pendingExpiryMinutes));
}

/** Abhi Scalp Logic: closed-candle anchor, original SL, separate 1.25R exits. */
export function scalpOneToOnePullbackSignals(r: VolumeStudyRecord, candles: StudyCandles,
  now: number, pendingExpiryMinutes: number): Mt5SignalInput[] {
  // The general study includes smaller volume decreases. Skip that row instead
  // of aborting an entire historical batch in the strict signal converter.
  if (!scalpOneToOneVolumePasses(r.signal.type, r.v1, r.v2, r.v3)) return [];
  const confirmation = candles.M15?.find(c => c.time === r.signal.time);
  if (!confirmation || confirmation.complete === false || now < r.confirmedAt
    || r.confirmedAt !== r.signal.time + 900) return [];
  const body = Math.abs(confirmation.close - confirmation.open);
  const range = confirmation.high - confirmation.low;
  if (![body, range, confirmation.close].every(v => Number.isFinite(v) && v > 0)
    || body > range + 1e-6 || body / range < .3 - 1e-10) return [];
  const base = scalpOneToOneSignal(r, candles, now, pendingExpiryMinutes);
  const sign = r.signal.direction === 'bullish' ? 1 : -1;
  const plans = ([10, 25] as const).map(leg => {
    const entry = confirmation.close - sign * body * leg / 100;
    return { leg, entry, risk: sign * (entry - base.stopLoss) };
  });
  if (plans.some(p => !(p.risk > 0 && p.risk <= 30.000001))) return [];
  const signals: Mt5SignalInput[] = plans.map(({ leg, entry, risk }) => {
    const takeProfit = entry + sign * risk * 1.25;
    const riskShare = leg === 10 ? 0.4 : 0.6;
    return { ...base, id: `${base.id}:P${leg}`, setupId: `${base.setupId}:P${leg}`,
      zoneName: 'Abhi Scalp Logic', zoneId: `${base.zoneId}-P${leg}`, orderType: 'LIMIT' as const, entry,
      takeProfit, riskFree: takeProfit, rewardRisk: 1.25, normalRewardRisk: 1.25,
      riskPips: risk * 10, calculatedAt: r.confirmedAt, expiresAt: r.confirmedAt + ABHI_SCALP_EXPIRY_SECONDS,
      scalpEntry: { version: 4 as const, leg, riskShare, referenceEntry: base.entry,
        nextOpen: confirmation.close, confirmationClose: confirmation.close, confirmationRange: range,
        confirmationBody: body, setupKey: `ABHI_SCALP:${r.signal.time}:${r.signal.direction}` },
      journalContext: { ...base.journalContext!, autoReason: `${base.journalContext!.autoReason.replace('fixed 1:1 target.', 'original pattern SL.')} `
        + `Abhi Scalp Logic: ${leg}% confirmation-body pullback from its close; ${Math.round(riskShare * 100)}% of setup risk. Body >=30% of range. Original SL; planned 1.25R TP; 60-minute expiry. MT5 closes 80% at an opposing Fib-zone touch and the remainder on confirmed engulfing; unsplittable lots close fully.` },
    };
  });
  return abhiScalpM15FibDecision(signals[0], candles).status === 'allowed' ? signals : [];
}

/** Every next-bar event order consistent with OHLC, including partial fills before TP. */
export function scalpPullbackBarStates(bar: StructureCandle, signals: Mt5SignalInput[], initialMask = 0,
  allowFills = true): Array<{ mask: number; exit: number }> {
  if (!signals.length) return [];
  const sign = signals[0].direction === 'BUY' ? 1 : -1, stop = signals[0].stopLoss;
  const x = (price: number) => sign * (price - stop);
  const open = x(bar.open), close = x(bar.close), target = x(signals[0].takeProfit);
  const low = Math.min(x(bar.low), x(bar.high)), high = Math.max(x(bar.low), x(bar.high));
  const entries = signals.map(s => x(s.entry));
  const prices = [...new Set([open, close, low, high,
    ...[0, target, ...entries].filter(p => p >= low && p <= high)])].sort((a, b) => a - b);
  type State = { position: number; mask: number; exit: number; seen: number };
  const arrive = (position: number, previous: State): State => {
    const price = prices[position];
    let { mask, exit, seen } = previous;
    if (price === high) seen |= 1;
    if (price === low) seen |= 2;
    if (!exit) {
      if (allowFills) entries.forEach((entry, i) => { if (price <= entry + 1e-8) mask |= 1 << i; });
      if (price <= 0) exit = -1;
      else if (price >= target) exit = 1;
    }
    return { position, mask, exit, seen };
  };
  // A gap opening beyond an original exit cancels unfilled limits before
  // any entry can occur; already filled legs retain their exit outcome.
  const start = arrive(prices.indexOf(open), { position: 0, mask: initialMask,
    exit: open <= 0 ? -1 : open >= target ? 1 : 0, seen: 0 });
  const key = (s: State) => `${s.position}:${s.mask}:${s.exit}:${s.seen}`;
  const visited = new Set([key(start)]), queue = [start], result = new Map<string, State>();
  for (let head = 0; head < queue.length; head++) {
    const state = queue[head];
    if (prices[state.position] === close && state.seen === 3) result.set(`${state.mask}:${state.exit}`, state);
    for (const position of [state.position - 1, state.position + 1]) {
      if (position < 0 || position >= prices.length) continue;
      const next = arrive(position, state), id = key(next);
      if (!visited.has(id)) { visited.add(id); queue.push(next); }
    }
  }
  return [...result.values()].map(({ mask, exit }) => ({ mask, exit }));
}

export interface ScalpOneToOneChartFill {
  signal?: Mt5SignalInput;
  id: string;
  setupId?: string;
  leg: 10 | 25;
  trade: TradeLevels;
  outcome: 'active' | 'tp' | 'sl' | 'closed' | 'uncertain';
}

/** Fill facts survive uncertain exits; only established results enter performance. */
export function scalpOneToOneChartHistory(r: VolumeStudyRecord, candles: StudyCandles,
  asOf: number, fibSnapshot = createOpposingFibSnapshot(candles)): { records: JournalTradeRecord[]; fills: ScalpOneToOneChartFill[] } {
  const records: JournalTradeRecord[] = [], fills: ScalpOneToOneChartFill[] = [];
  const signals = scalpOneToOnePullbackSignals(r, candles, r.confirmedAt, 15);
  const next = candles.M15?.find(c => c.time === r.confirmedAt);
  if (!next || next.complete === false || next.time + 900 > asOf) return { records, fills };
  if (!signals.length) return { records, fills };
  const base = scalpOneToOneChartRecord({ ...r, outcome: 'active', filledAt: next.time });
  if (!base) return { records, fills };
  // Replay each leg independently: the second TP must not close the first leg.
  for (const signal of signals) {
  let states: ScalpFibPath[] = [{ mask: 0, exit: 0 }];
  let expected = next.time;
  for (const bar of (candles.M15 ?? []).filter(c => c.time >= next.time && c.complete !== false && c.time + 900 <= asOf)) {
    if (bar.time !== expected) {
      // A missing candle cannot establish a new fill or a final outcome.
      states = states.map(state => state.exit ? state : { ...state, exit: 2 });
      break;
    }
    expected += 900;
    const openingZones = fibSnapshot(bar.time), closingZones = fibSnapshot(bar.time + 900);
    const paths = states.flatMap(previous => scalpFibBarPaths(bar, signal, previous, openingZones, closingZones));
    states = [...new Map(paths.map(state => [JSON.stringify(state), state])).values()];
    if (states.every(state => state.exit || !state.mask && bar.time + 900 >= signal.expiresAt)) break;
  }
    if (!states.every(state => state.mask !== 0)) continue;
    const possibilities = states.map(state => !state.mask ? 'unfilled'
      : String(state.exit));
    const established = new Set(possibilities).size === 1 && possibilities[0] !== '2'
      && new Set(states.map(s => JSON.stringify([s.chartFibPartial, s.exitZone?.id, s.realizedReturnR, s.closePrice]))).size === 1;
    const exit = established ? Number(possibilities[0]) : undefined;
    const filledAt = Math.max(...states.map(state => state.filledAt!));
    const resolvedAt = states.every(state => state.exit !== 0 && state.resolvedAt !== undefined)
      ? Math.max(...states.map(state => state.resolvedAt!)) : undefined;
    const outcome = exit === 1 ? 'tp' : exit === -1 ? 'sl' : exit === 3 ? 'closed' : established ? 'active' : 'uncertain';
    const metadata = established ? sanitizeTradeExitMetadata(states[0]) : {};
    fills.push({ id: `SCALP_1_1:FILL:${r.signal.time}:P${signal.scalpEntry!.leg}`,
      setupId: signal.setupId, signal, leg: signal.scalpEntry!.leg, outcome,
      trade: { ...metadata, entry: signal.entry, stopLoss: signal.stopLoss, takeProfit: signal.takeProfit,
        riskFree: signal.takeProfit, riskFreeEnabled: false, riskPips: signal.riskPips, rewardRisk: signal.rewardRisk,
        status: outcome === 'tp' ? 'tp-hit' : outcome === 'sl' ? 'sl-hit' : outcome === 'closed' ? 'closed' : 'active',
        result: outcome === 'tp' || outcome === 'sl' || outcome === 'closed' ? outcome : undefined,
        calculatedAt: filledAt, filledAt, resolvedAt, pendingAtCreation: true,
        signal: { ...r.signal, timeframe: 'M15' } } });
    if (!established) continue;
    records.push({ ...base, ...metadata, id: `SCALP_1_1:CHART:${r.signal.time}:P${signal.scalpEntry!.leg}`,
      setupId: signal.setupId, scalpEntry: signal.scalpEntry,
      result: exit === 1 ? 'tp' as const : exit === -1 ? 'sl' as const : exit === 3 ? 'closed' as const : 'open' as const,
      completedAt: resolvedAt ?? filledAt, openedAt: filledAt,
      zoneName: 'Abhi Scalp Logic', entry: signal.entry, takeProfit: signal.takeProfit,
      rewardRisk: signal.rewardRisk, riskPips: signal.riskPips,
      autoReason: `CHART ONLY. ${signal.journalContext!.autoReason}` });
  }
  return { records, fills };
}

export function scalpOneToOneChartRecords(r: VolumeStudyRecord, candles: StudyCandles,
  asOf: number): JournalTradeRecord[] {
  return scalpOneToOneChartHistory(r, candles, asOf).records;
}

/** Convert an already-qualified study record without changing entry, SL or TP. */
export function scalpOneToOneSignal(r: VolumeStudyRecord, candles: StudyCandles,
  now: number, pendingExpiryMinutes: number): Mt5SignalInput {
    if (!scalpOneToOneVolumePasses(r.signal.type, r.v1, r.v2, r.v3)) {
      throw new Error('Scalp 1:1 requires a minimum 250-unit candle-volume decrease.');
    }
    const trade: TradeLevels = { ...r.levels, signal: { ...r.signal, timeframe: 'M15' } };
    const signal = tradeToMt5Signal({ source: 'ENGULFING', setupId: `SCALP_1_1:${r.signal.time}`,
      zoneName: 'Scalp 1:1', zoneTimeframe: 'M15', trade, now, pendingExpiryMinutes });
    // Namespace the strategy so an existing intraday signal cannot consume this setup.
    signal.id = `SCALP_1_1:${signal.id}`;
    signal.tradeStyle = 'SCALP_1_1';
    signal.zoneId = `SCALP_1_1-${r.signal.time}`;
    const biasAtEntry = Object.fromEntries(['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D']
      .map(tf => [tf, tf === 'H4' ? r.bias : 'neutral'])) as Record<TradeTimeframe, MarketTrend>;
    signal.journalContext = { biasAtEntry,
      autoReason: 'Scalp 1:1: M15 T1/T2/T3 + minimum 250-unit volume decrease, closed H4 structure and EMA20/50 agreement, confirmed H1 continuation/Far. 30-pip pattern buffer; fixed 1:1 target.',
      volumeLogicStatus: r.group === 'V3 < V2 and V1' ? 'best' : 'valid',
      volume1: r.v1, volume2: r.v2, volume3: r.v3,
      entrySnapshotCandles: (candles.M15 ?? []).filter(c => c.time <= r.signal.time).slice(-25) };
    return signal;
}
