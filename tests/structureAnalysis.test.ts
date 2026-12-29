import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeMarketStructure, detectEngulfingPatternAt, type StructureCandle } from '../src/services/marketStructure';
import { chartCandleUpdatePlan, matchingChartCandles, prepareStructureAnalysis, selectChangedStructureTasks, StructureAnalysisCache, type PreparedStructureAnalysis, type StructureAnalysisTask } from '../src/services/structureAnalysis';
import { AutoTrendlineHistoryCache, detectAutoTrendlines, prepareAutoTrendlines, type PreparedAutoTrendlines } from '../src/services/autoTrendlines';

test('historical badge trendlines reuse shared prefixes while preserving corrections, options and rewinds', () => {
  const candles = Array.from({ length: 45 }, (_, i) => ({ time: i * 900, open: 100 + i / 5,
    close: 101 + i / 5, high: 103 + i / 5 + i % 4, low: 99 + i / 5 - i % 5, complete: true }));
  const cache = new AutoTrendlineHistoryCache();
  const initial = cache.analyze('M15', candles.slice(0, 30), .1);
  assert.deepEqual(initial, detectAutoTrendlines(candles.slice(0, 30), .1));
  assert.equal(cache.analyze('M15', candles.slice(0, 30), .1), initial);
  assert.deepEqual(cache.analyze('M15', candles, .1), detectAutoTrendlines(candles, .1));
  assert.equal(cache.analyze('M15', candles.slice(0, 30), .1), initial, 'rewind reuses the verified earlier prefix');
  const corrected = candles.map(c => ({ ...c })); corrected[10].low -= 3;
  const changed = cache.analyze('M15', corrected, .1);
  assert.deepEqual(changed, detectAutoTrendlines(corrected, .1));
  assert.notEqual(cache.analyze('M15', corrected.slice(0, 30), .1), initial);
  corrected[40].complete = false;
  assert.deepEqual(cache.analyze('M15', corrected, .01, true), detectAutoTrendlines(corrected, .01, true));
  assert.deepEqual(cache.analyze('H1', candles, .1), detectAutoTrendlines(candles, .1));
});

test('timeframe switching never interprets the preceding candle batch using the new timeframe', () => {
  // These are the actual one-minute T3 candles behind the incorrectly saved M15 entry.
  const oneMinute = [
    { time: 1794493200, open: 3903.825, high: 3907.655, low: 3903.825, close: 3906.825, complete: true },
    { time: 1794493260, open: 3906.83, high: 3909.285, low: 3904.78, close: 3906.24, complete: true },
    { time: 1794493320, open: 3906.19, high: 3907.155, low: 3904.025, close: 3904.09, complete: true },
  ];
  assert.equal(detectEngulfingPatternAt(oneMinute, 2)?.type, 'T3');
  const snapshot = { granularity: 'M1', symbol: 'XAUUSD', dataSource: 'OANDA', candles: oneMinute };
  const selected = { granularity: 'M15', symbol: 'XAUUSD', dataSource: 'OANDA' };
  const loading = matchingChartCandles(snapshot, selected);
  assert.deepEqual(loading, []);
  assert.equal(detectEngulfingPatternAt(loading, 2), undefined);
  assert.deepEqual(analyzeMarketStructure(loading, { sourceBarSeconds: 900 }).zones, []);
  const fifteenMinute = [{ time: 1794492900, open: 3891.075, high: 3909.285, low: 3890.805,
    close: 3903.565, complete: true }];
  const loaded = { ...selected, candles: fifteenMinute };
  assert.equal(matchingChartCandles(loaded, selected), fifteenMinute);
  assert.deepEqual(matchingChartCandles(snapshot, selected), [], 'a late old response is still rejected');
  assert.equal(matchingChartCandles(snapshot, { ...selected, granularity: 'M1' }), oneMinute,
    'switching back can use only the batch matching that selection');
  assert.deepEqual(matchingChartCandles(loaded, { ...selected, symbol: 'EURUSD' }), []);
  assert.deepEqual(matchingChartCandles(loaded, { ...selected, dataSource: 'MT5' }), []);
  assert.deepEqual(matchingChartCandles<StructureCandle>(null, selected), []);
});

function history(): StructureCandle[] {
  return Array.from({ length: 120 }, (_, index) => {
    const open = 100 + Math.sin(index / 3) * 12;
    const close = 100 + Math.sin((index + 1) / 3) * 12;
    return { time: index * 900, open, close, high: Math.max(open, close) + 2,
      low: Math.min(open, close) - 2, complete: index !== 119 };
  });
}

test('background chart and support analysis matches the synchronous trading result', () => {
  const candles = history();
  const supportOptions = { sourceBarSeconds: 900, confirmationBarSeconds: 3600, zoneVisualBars: 30 };
  const chartOptions = { ...supportOptions, allowSupplyDemand: false };
  const tasks: StructureAnalysisTask[] = [
    { key: 'support', candles: candles.slice(0, 100), options: supportOptions },
    { key: 'chart', candles, options: chartOptions, support: [{ key: 'support', timeframe: '1h' }] },
  ];
  const updates = prepareStructureAnalysis(structuredClone(tasks));
  const support = analyzeMarketStructure(tasks[0].candles, supportOptions);
  assert.deepEqual(updates[0].result, support);
  assert.deepEqual(updates[1].result, analyzeMarketStructure(candles, {
    ...chartOptions, vipSupport: [{ timeframe: '1h', zones: support.zones }],
  }));
});

test('worker reuses unchanged feeds and invalidates support dependencies and historical corrections', () => {
  const tasks: StructureAnalysisTask[] = [
    { key: 'support', candles: history(), options: { sourceBarSeconds: 900, confirmationBarSeconds: 3600 } },
    { key: 'chart', candles: history(), options: { sourceBarSeconds: 900, confirmationBarSeconds: 3600 },
      support: [{ key: 'support', timeframe: '1h' }] },
  ];
  const cache = new Map<string, PreparedStructureAnalysis>();
  assert.equal(prepareStructureAnalysis(structuredClone(tasks), cache).length, 2);
  assert.deepEqual(prepareStructureAnalysis(structuredClone(tasks), cache), []);
  tasks[0].candles[20].high += 25;
  const correction = prepareStructureAnalysis(structuredClone(tasks), cache);
  assert.deepEqual(correction.map(({ key }) => key), ['support', 'chart']);
  assert.equal(cache.get('chart')!.revision, 2);
  tasks[1].candles[119].complete = true;
  assert.deepEqual(prepareStructureAnalysis(structuredClone(tasks), cache).map(({ key }) => key), ['chart']);
  tasks[1].options.confirmationBarSeconds = -1;
  assert.deepEqual(prepareStructureAnalysis(structuredClone(tasks), cache).map(({ key }) => key), ['chart']);
});

test('sending only changed tasks preserves full-worker results across candle and rule-input changes', () => {
  const tasks: StructureAnalysisTask[] = [
    { key: 'support', candles: history(), options: { sourceBarSeconds: 900 } },
    { key: 'chart', candles: history(), options: { sourceBarSeconds: 60 },
      support: [{ key: 'support', timeframe: '15m' }] },
    { key: 'table', candles: history(), options: { sourceBarSeconds: 3600 } },
  ];
  const fullWorker = new Map<string, PreparedStructureAnalysis>();
  const selectiveWorker = new Map<string, PreparedStructureAnalysis>();
  const acknowledged = new Map<string, PreparedStructureAnalysis>();
  const compare = () => {
    const selected = selectChangedStructureTasks(tasks, acknowledged);
    const updates = prepareStructureAnalysis(structuredClone(selected), selectiveWorker);
    for (const prepared of structuredClone(updates)) acknowledged.set(prepared.key, prepared);
    prepareStructureAnalysis(structuredClone(tasks), fullWorker);
    assert.deepEqual(selectiveWorker, fullWorker);
    return selected.map(({ key }) => key);
  };
  assert.deepEqual(compare(), ['support', 'chart', 'table']);
  assert.deepEqual(compare(), [], 'unchanged refresh copies no histories');
  for (const field of ['time', 'open', 'high', 'low', 'close', 'volume'] as const) {
    tasks[0].candles[20][field] = (tasks[0].candles[20][field] ?? 0) + 1;
    assert.deepEqual(compare(), ['support', 'chart'], `${field} correction invalidates its consumer`);
  }
  tasks[0].candles[119].complete = true;
  assert.deepEqual(compare(), ['support', 'chart']);
  tasks[1].candles.push({ ...tasks[1].candles[119], time: 120 * 900 });
  assert.deepEqual(compare(), ['chart']);
  tasks[1].candles = tasks[1].candles.slice(20, 100);
  assert.deepEqual(compare(), ['chart'], 'replay and shortened histories update');
  tasks[1].options.confirmationBarSeconds = 3600;
  assert.deepEqual(compare(), ['chart']);
  tasks[1].support![0].timeframe = '1h';
  assert.deepEqual(compare(), ['chart']);
  tasks[1].support = [];
  assert.deepEqual(compare(), ['chart']);
  assert.deepEqual(selectChangedStructureTasks(tasks, new Map()), tasks,
    'a fresh worker needs all tasks even when the old worker was up to date');
});

test('changed support propagates through every consumer without mutating the acknowledged cache', () => {
  const tasks: StructureAnalysisTask[] = ['support', 'middle', 'chart'].map((key, index, keys) => ({
    key, candles: history(), options: { sourceBarSeconds: 900 },
    ...(index ? { support: [{ key: keys[index - 1], timeframe: '15m' }] } : {}),
  }));
  const cache = new Map<string, PreparedStructureAnalysis>();
  prepareStructureAnalysis(structuredClone(tasks), cache);
  const before = structuredClone(cache);
  tasks[0].candles[10].close += 1;
  assert.deepEqual(selectChangedStructureTasks(tasks, cache).map(({ key }) => key),
    ['support', 'middle', 'chart']);
  assert.deepEqual(cache, before);
});

test('bounded replay cache preserves calculations across corrections, options, support changes and eviction', () => {
  const cache = new StructureAnalysisCache(2);
  const candles = history();
  const options = { sourceBarSeconds: 900, confirmationBarSeconds: 3600 };
  const original = cache.analyze('chart', candles, options);
  assert.equal(cache.analyze('chart', structuredClone(candles), options), original);
  for (const field of ['time', 'open', 'high', 'low', 'close', 'volume'] as const) {
    candles[20][field] = (candles[20][field] ?? 0) + 1;
    assert.deepEqual(cache.analyze('chart', candles, options), analyzeMarketStructure(candles, options));
  }
  candles.at(-1)!.complete = true;
  assert.deepEqual(cache.analyze('chart', candles, options), analyzeMarketStructure(candles, options));
  options.confirmationBarSeconds = 14400;
  assert.deepEqual(cache.analyze('chart', candles, options), analyzeMarketStructure(candles, options));
  const support = analyzeMarketStructure(history(), options);
  const supported = { ...options, vipSupport: [{ timeframe: '1h', zones: support.zones }] };
  cache.analyze('chart', candles, supported);
  if (support.zones.length) support.zones[0].top += 5;
  assert.deepEqual(cache.analyze('chart', candles, supported), analyzeMarketStructure(candles, supported));
  const first = cache.analyze('first', candles, options);
  cache.analyze('second', candles, options);
  assert.equal(cache.analyze('first', candles, options), first, 'recent results remain reusable');
  cache.analyze('third', candles, options);
  const evicted = cache.analyze('second', candles, options);
  assert.deepEqual(evicted, analyzeMarketStructure(candles, options));
  const rewound = candles.slice(0, 70);
  assert.deepEqual(cache.analyze('chart', rewound, options), analyzeMarketStructure(rewound, options));
});

test('worker history reuse keeps full structure identical through replay advance, rewind and correction', () => {
  const direct = new Map<string, PreparedStructureAnalysis>();
  const cached = new Map<string, PreparedStructureAnalysis>();
  const historyCache = new StructureAnalysisCache();
  const candles = history();
  for (const length of [80, 81, 82, 83, 82, 81, 80, 120]) {
    const tasks: StructureAnalysisTask[] = [
      { key: 'support', candles: candles.slice(0, length - 10), options: { sourceBarSeconds: 3600 } },
      { key: 'chart', candles: candles.slice(0, length), options: { sourceBarSeconds: 900 }, support: [{ key: 'support', timeframe: '1h' }] },
    ];
    prepareStructureAnalysis(structuredClone(tasks), direct);
    prepareStructureAnalysis(structuredClone(tasks), cached, historyCache);
    assert.deepEqual(cached, direct);
    candles[20].low -= .01;
  }
});

test('prepared trendlines match the original detector for live bars, replay, corrections and pip sizes', () => {
  const cache = new Map<string, PreparedAutoTrendlines>();
  const candles = history();
  for (const length of [100, 101, 102, 100, 120]) {
    for (const allowLiveTouches of [false, true]) for (const pipSize of [.1, .0001]) {
      const task = { key: 'drawing', candles: candles.slice(0, length), pipSize, allowLiveTouches };
      prepareAutoTrendlines(structuredClone([task]), cache);
      assert.deepEqual(cache.get('drawing')!.result, detectAutoTrendlines(task.candles, pipSize, allowLiveTouches));
      assert.deepEqual(prepareAutoTrendlines(structuredClone([task]), cache), []);
    }
  }
  candles[20].high += 3;
  const task = { key: 'drawing', candles, pipSize: .1, allowLiveTouches: false };
  assert.equal(prepareAutoTrendlines([task], cache).length, 1);
  assert.deepEqual(cache.get('drawing')!.result, detectAutoTrendlines(candles, .1));
});

test('incremental price and volume updates rebuild the same history and replace every corrected or rewound batch', () => {
  const source = history();
  const previous = source.slice(0, 70);
  assert.deepEqual(chartCandleUpdatePlan([], previous), { kind: 'replace' });
  assert.deepEqual(chartCandleUpdatePlan(previous, structuredClone(previous)), { kind: 'none' });
  const editedLast = structuredClone(previous);
  editedLast.at(-1)!.close += 1;
  editedLast.at(-1)!.volume = 900;
  editedLast.at(-1)!.complete = false;
  assert.deepEqual(chartCandleUpdatePlan(previous, editedLast), { kind: 'update', fromIndex: 69 });
  const appended = [...editedLast, ...source.slice(70, 72)];
  const plan = chartCandleUpdatePlan(previous, appended);
  assert.deepEqual(plan, { kind: 'update', fromIndex: 69 });
  const simulatedSeries = structuredClone(previous);
  if (plan.kind === 'update') for (const candle of appended.slice(plan.fromIndex)) {
    if (candle.time === simulatedSeries.at(-1)!.time) simulatedSeries[simulatedSeries.length - 1] = candle;
    else simulatedSeries.push(candle);
  }
  assert.deepEqual(simulatedSeries, appended);
  assert.deepEqual(chartCandleUpdatePlan(previous, source.slice(0, 71)), { kind: 'update', fromIndex: 70 });
  assert.deepEqual(chartCandleUpdatePlan(previous, source.slice(0, 69)), { kind: 'replace' });
  assert.deepEqual(chartCandleUpdatePlan(previous, source.slice(0, 100)), { kind: 'replace' });
  for (const field of ['time', 'open', 'high', 'low', 'close', 'volume', 'complete'] as const) {
    const corrected = structuredClone(previous);
    if (field === 'complete') corrected[20].complete = false;
    else corrected[20][field] = (corrected[20][field] ?? 0) + 1;
    assert.deepEqual(chartCandleUpdatePlan(previous, corrected), { kind: 'replace' }, field);
  }
});
