import { analyzeMarketStructure, type MarketStructureResult, type StructureCandle, type StructureLine } from './marketStructure';
import { structureSnapshotsMatch, type StructureAnalysisCache } from './structureAnalysis';
import type { MarketTrend, TradeTimeframe } from './tradeLevels';

export const GOLD_COUNTERTREND_WAIT = '15M CHoCH BEFORE COUNTERTREND ENTRY';
export const GOLD_COUNTERTREND_DATA_WAIT = 'COUNTERTREND STRUCTURE DATA';
const seconds: Record<TradeTimeframe, number> = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D: 86400 };
const requiredTimeframes = ['D', 'H4', 'H1', 'M15'] as const;
type Bias = Partial<Record<TradeTimeframe, MarketTrend>>;
type StructureFacts = Pick<MarketStructureResult, 'trend' | 'lines'>;

/** Retain only the trend/structure events needed by the entry guard, sharing one
 * verified candle snapshot per timeframe instead of copying it for every signal. */
export class GoldCountertrendHistoryCache {
  private frames = new Map<string, { candles: StructureCandle[]; options: string; facts: Map<number, StructureFacts> }>();

  prepare(timeframe: string, candles: StructureCandle[], options: Parameters<typeof analyzeMarketStructure>[1]) {
    const optionsKey = JSON.stringify(options);
    let frame = this.frames.get(timeframe);
    const overlap = Math.min(frame?.candles.length ?? 0, candles.length);
    if (!frame || frame.options !== optionsKey
      || !structureSnapshotsMatch(frame.candles.slice(0, overlap), candles.slice(0, overlap))) {
      frame = { candles: candles.map(c => ({ ...c })), options: optionsKey, facts: new Map() };
      this.frames.set(timeframe, frame);
    } else if (frame.candles.length !== candles.length) {
      frame = { candles: candles.map(c => ({ ...c })), options: optionsKey,
        facts: new Map([...frame.facts].filter(([length]) => length <= candles.length)) };
      this.frames.set(timeframe, frame);
    }
    const prepared = frame;
    return (length: number): StructureFacts | undefined => {
      if (!length) return undefined;
      let facts = prepared.facts.get(length);
      if (!facts) {
        const result = analyzeMarketStructure(prepared.candles.slice(0, length), options);
        facts = { trend: result.trend, lines: result.lines };
        prepared.facts.set(length, facts);
        if (prepared.facts.size > 256) prepared.facts.delete(prepared.facts.keys().next().value!);
      }
      return facts;
    };
  }
}
export interface GoldCountertrendSignal {
  symbol?: string;
  tradeStyle?: string;
  source?: string;
  direction: 'BUY' | 'SELL';
  signalAt: number;
  signalTimeframe: TradeTimeframe;
}
export interface GoldCountertrendDecision {
  blocked: boolean;
  reason?: typeof GOLD_COUNTERTREND_WAIT | typeof GOLD_COUNTERTREND_DATA_WAIT;
}

/** External M15 structure must reverse before the engulfing's final candle opens.
 * An internal CHoCH, a BOS alone, or a future break cannot authorize reversal.
 */
export function goldCountertrendDecision(signal: GoldCountertrendSignal, bias: Bias,
  m15Lines: readonly StructureLine[]): GoldCountertrendDecision {
  if (signal.symbol !== 'XAUUSD' || signal.tradeStyle === 'BOLLINGER_M5' || signal.source === 'BOLLINGER') return { blocked: false };
  if (requiredTimeframes.some(tf => bias[tf] === undefined)) return { blocked: true, reason: GOLD_COUNTERTREND_DATA_WAIT };
  const direction = signal.direction === 'BUY' ? 'bullish' : 'bearish';
  const opposite = signal.direction === 'BUY' ? 'bearish' : 'bullish';
  if (!(['D', 'H4', 'H1'] as const).every(tf => bias[tf] === opposite)) return { blocked: false };
  const confirmationAt = signal.signalAt + seconds[signal.signalTimeframe];
  const events = m15Lines.filter(line => (line.type === 'choch' || line.type === 'bos')
    && line.toTime + 900 <= confirmationAt).sort((a, b) => a.toTime - b.toTime);
  const choch = events.filter(line => line.type === 'choch').at(-1);
  const allowed = bias.M15 === direction && choch?.direction === direction
    && choch.toTime + 900 <= signal.signalAt && events.at(-1)?.direction === direction;
  return allowed ? { blocked: false } : { blocked: true, reason: GOLD_COUNTERTREND_WAIT };
}

/** Build historical bias from completed candles only; shared by chart and server.
 * Cache by each timeframe's completed-bar boundary for repeated signals/legs.
 */
export function createGoldCountertrendGuard(candles: Partial<Record<TradeTimeframe, readonly StructureCandle[]>>,
  historicalCache?: StructureAnalysisCache | GoldCountertrendHistoryCache) {
  const cache = new Map<string, StructureFacts | undefined>();
  const sources = Object.fromEntries(requiredTimeframes.map(tf => [tf,
    (candles[tf] ?? []).filter(bar => bar.complete !== false).slice().sort((a, b) => a.time - b.time),
  ])) as Record<typeof requiredTimeframes[number], StructureCandle[]>;
  const optionsFor = (tf: typeof requiredTimeframes[number]) => ({
    sourceBarSeconds: seconds[tf], allowSupplyDemand: tf !== 'M15', zoneVisualBars: 30,
    confirmationBarSeconds: { M15: 3600, H1: 14400, H4: 86400, D: 604800 }[tf],
  });
  const histories = historicalCache instanceof GoldCountertrendHistoryCache
    ? Object.fromEntries(requiredTimeframes.map(tf => [tf, historicalCache.prepare(tf, sources[tf], optionsFor(tf))])) : undefined;
  const structureAt = (tf: typeof requiredTimeframes[number], cutoff: number) => {
    const source = sources[tf];
    let left = 0, right = source.length;
    while (left < right) {
      const middle = (left + right) >>> 1;
      if (source[middle].time + seconds[tf] <= cutoff) left = middle + 1;
      else right = middle;
    }
    const key = `${tf}:${left}`;
    if (cache.has(key)) return cache.get(key);
    const options = optionsFor(tf);
    const result = histories ? histories[tf](left) : left ? historicalCache && !(historicalCache instanceof GoldCountertrendHistoryCache)
      ? historicalCache.analyze(`countertrend:${tf}:${left}`, source.slice(0, left), options)
      : analyzeMarketStructure(source.slice(0, left), options) : undefined;
    const facts = result ? { trend: result.trend, lines: result.lines } : undefined;
    cache.set(key, facts);
    return facts;
  };
  return (signal: GoldCountertrendSignal): GoldCountertrendDecision => {
    if (signal.symbol !== 'XAUUSD' || signal.tradeStyle === 'BOLLINGER_M5' || signal.source === 'BOLLINGER') return { blocked: false };
    const cutoff = signal.signalAt + seconds[signal.signalTimeframe];
    const structures = Object.fromEntries(requiredTimeframes.map(tf => [tf, structureAt(tf, cutoff)]));
    const bias: Bias = Object.fromEntries(requiredTimeframes.map(tf => [tf, structures[tf]?.trend]));
    return goldCountertrendDecision(signal, bias, structures.M15?.lines ?? []);
  };
}

/** Recheck queued entries without modifying any position already accepted by MT5. */
export function enforceGoldCountertrendQueue<T extends GoldCountertrendSignal & {
  id: string; status: string; updatedAt: number; message?: string;
}>(signals: T[], guard: ReturnType<typeof createGoldCountertrendGuard>, now: number): Set<string> {
  const awaitingHistory = new Set<string>();
  for (const signal of signals) {
    if (signal.status !== 'QUEUED') continue;
    const decision = guard(signal);
    if (decision.reason === GOLD_COUNTERTREND_DATA_WAIT) awaitingHistory.add(signal.id);
    else if (decision.blocked) {
      signal.status = 'REJECTED'; signal.updatedAt = now; signal.message = decision.reason;
    }
  }
  return awaitingHistory;
}

/** Rejected/unexecuted broker submissions cannot resurrect a disqualified chart
 * setup. Keep accepted broker orders and actual positions visible as facts.
 */
export function goldCountertrendSignalVisible(signal: GoldCountertrendSignal & { preview?: boolean; status?: string },
  guard: ReturnType<typeof createGoldCountertrendGuard>): boolean {
  if (!signal.preview && ['CLAIMED', 'PLACED', 'ACTIVE', 'RISK_FREE', 'TP', 'SL', 'RF', 'CLOSED'].includes(signal.status ?? '')) return true;
  return !guard(signal).blocked;
}
