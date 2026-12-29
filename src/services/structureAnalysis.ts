import { analyzeMarketStructure, type StructureCandle } from './marketStructure';

export interface ChartCandleContext {
  granularity: string;
  symbol: string;
  dataSource: string;
}

export interface ChartCandleSnapshot<T> extends ChartCandleContext {
  candles: T[];
}

/** Candle data and its identity are published atomically. A new selection must
 * never interpret the preceding selection's candles while its feed is loading.
 */
export function matchingChartCandles<T>(snapshot: ChartCandleSnapshot<T> | null,
  selection: ChartCandleContext): T[] {
  return snapshot && snapshot.granularity === selection.granularity
    && snapshot.symbol === selection.symbol && snapshot.dataSource === selection.dataSource
    ? snapshot.candles : [];
}

export interface StructureAnalysisTask {
  key: string;
  candles: StructureCandle[];
  options: Omit<Parameters<typeof analyzeMarketStructure>[1], 'vipSupport'>;
  support?: Array<{ key: string; timeframe: string }>;
}

export interface PreparedStructureAnalysis {
  key: string;
  candles: StructureCandle[];
  optionsKey: string;
  dependencies: Array<{ key: string; timeframe: string; revision: number }>;
  revision: number;
  result: ReturnType<typeof analyzeMarketStructure>;
}

export function structureSnapshotsMatch(first: StructureCandle[], second: StructureCandle[]): boolean {
  return first.length === second.length && first.every((candle, index) => {
    const other = second[index];
    return candle.time === other.time && candle.open === other.open
      && candle.high === other.high && candle.low === other.low
      && candle.close === other.close && candle.complete === other.complete
      && candle.volume === other.volume;
  });
}

/** Incremental chart writes are safe only when the preceding bars are intact.
 * Rewinds, feed changes, historical corrections and large jumps replace history.
 */
export function chartCandleUpdatePlan(previous: StructureCandle[], incoming: StructureCandle[]):
  { kind: 'replace' | 'none'; fromIndex?: never } | { kind: 'update'; fromIndex: number } {
  if (!previous.length || incoming.length < previous.length || incoming.length - previous.length > 8) return { kind: 'replace' };
  if (!structureSnapshotsMatch(previous.slice(0, -1), incoming.slice(0, previous.length - 1))) return { kind: 'replace' };
  const lastIndex = previous.length - 1;
  if (previous[lastIndex].time !== incoming[lastIndex].time) return { kind: 'replace' };
  const sameLast = structureSnapshotsMatch([previous[lastIndex]], [incoming[lastIndex]]);
  if (sameLast && previous.length === incoming.length) return { kind: 'none' };
  return { kind: 'update', fromIndex: sameLast ? previous.length : lastIndex };
}

/** Bounded reuse across replay steps. Copies input facts so even in-place
 * historical corrections invalidate a cached result; no trading inputs are omitted.
 */
export class StructureAnalysisCache {
  private entries = new Map<string, {
    candles: StructureCandle[];
    optionsKey: string;
    result: ReturnType<typeof analyzeMarketStructure>;
  }>();

  constructor(private maximumEntries = 32) {}

  analyze(key: string, candles: StructureCandle[], options: Parameters<typeof analyzeMarketStructure>[1]) {
    const optionsKey = JSON.stringify(options);
    const previous = this.entries.get(key);
    if (previous && previous.optionsKey === optionsKey && structureSnapshotsMatch(previous.candles, candles)) {
      this.entries.delete(key);
      this.entries.set(key, previous);
      return previous.result;
    }
    const result = analyzeMarketStructure(candles, options);
    this.entries.delete(key);
    this.entries.set(key, { candles: candles.map(candle => ({ ...candle })), optionsKey, result });
    while (this.entries.size > this.maximumEntries) this.entries.delete(this.entries.keys().next().value!);
    return result;
  }
}

/** Avoid copying unchanged histories to the worker. Support changes propagate
 * through the ordered tasks even when the consuming chart's candles match.
 * This reads the last acknowledged worker cache without changing it.
 */
export function selectChangedStructureTasks(
  tasks: StructureAnalysisTask[],
  cache: ReadonlyMap<string, PreparedStructureAnalysis>,
): StructureAnalysisTask[] {
  const changed = new Set<string>();
  return tasks.filter(task => {
    const previous = cache.get(task.key);
    const dependencies = (task.support ?? []).map(({ key, timeframe }) => ({
      key, timeframe, revision: cache.get(key)?.revision,
    }));
    const unchanged = previous && previous.optionsKey === JSON.stringify(task.options)
      && !(task.support ?? []).some(({ key }) => changed.has(key))
      && JSON.stringify(previous.dependencies) === JSON.stringify(dependencies)
      && structureSnapshotsMatch(previous.candles, task.candles);
    if (unchanged) return false;
    changed.add(task.key);
    return true;
  });
}

// Tasks are ordered: support timeframes precede the chart that consumes them.
// The cache holds only the latest snapshot for each of the fixed task keys.
export function prepareStructureAnalysis(
  tasks: StructureAnalysisTask[],
  cache = new Map<string, PreparedStructureAnalysis>(),
  history?: StructureAnalysisCache,
): PreparedStructureAnalysis[] {
  const updates: PreparedStructureAnalysis[] = [];
  for (const task of tasks) {
    const dependencies = (task.support ?? []).map(({ key, timeframe }) => {
      const support = cache.get(key);
      if (!support) throw new Error(`Missing support analysis: ${key}`);
      return { key, timeframe, revision: support.revision };
    });
    const optionsKey = JSON.stringify(task.options);
    const previous = cache.get(task.key);
    if (previous && previous.optionsKey === optionsKey
      && JSON.stringify(previous.dependencies) === JSON.stringify(dependencies)
      && structureSnapshotsMatch(previous.candles, task.candles)) continue;
    const options = {
      ...task.options,
      ...(task.support ? { vipSupport: task.support.map(({ key, timeframe }) => ({
        timeframe, zones: cache.get(key)!.result.zones,
      })) } : {}),
    };
    const result = history
      ? history.analyze(`${task.key}:${task.candles.length}`, task.candles, options)
      : analyzeMarketStructure(task.candles, options);
    const prepared: PreparedStructureAnalysis = {
      key: task.key, candles: task.candles, optionsKey, dependencies,
      revision: (previous?.revision ?? 0) + 1, result,
    };
    cache.set(task.key, prepared);
    updates.push(prepared);
  }
  return updates;
}
