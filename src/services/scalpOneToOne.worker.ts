import { buildScalpOneToOneSignals, scalpOneToOneChartHistory, ScalpQualificationCache } from './scalpOneToOne';
import { runVolumeStudy } from './volumeEngulfingStudy';
import type { StudyCandles } from './trendlineStudyHistory';
import { OpposingFibSnapshotCache } from './opposingFibSnapshot';

const snapshots = new OpposingFibSnapshotCache();
const qualifications = new ScalpQualificationCache();
const finished = new Map<string, { asOf: number; row: ReturnType<typeof scalpOneToOneChartHistory> }>();

self.onmessage = (event: MessageEvent<{ taskId: number;
  input: { candles: StudyCandles; now: number; pendingExpiryMinutes: number; requireLtfFib?: boolean } }>) => {
  const { taskId, input } = event.data;
  const post = (result: object) => self.postMessage({ taskId, now: input.now, ...result });
  try {
    const { candles, now, pendingExpiryMinutes } = input;
    if (!candles.M15?.length || !candles.H1?.length || !candles.H4?.length) {
      post({ signals: [], records: [], fills: [], error: 'Waiting for M15, H1 and H4 history.' });
      return;
    }
    // Publish recent confirmations before the longer historical scan.
    post({ signals: buildScalpOneToOneSignals(candles, now, pendingExpiryMinutes, 1800), progress: 0 });
    if (!snapshots.update(candles, input.requireLtfFib === true)) finished.clear();
    const fibSnapshot = (asOf: number) => snapshots.at(asOf);
    const history: ReturnType<typeof scalpOneToOneChartHistory>[] = [];
    const processed = new Set<string>();
    const analyze = (record: Parameters<typeof scalpOneToOneChartHistory>[0]) => {
      const key = JSON.stringify([record.signal, record.levels, record.v1, record.v2, record.v3, record.bias]);
      const cached = finished.get(key);
      const row = cached && cached.asOf <= now ? cached.row : scalpOneToOneChartHistory(record, candles, now, fibSnapshot);
      if (row.fills.length === 2 && row.fills.every(f => ['tp', 'sl', 'closed'].includes(f.outcome))) {
        finished.set(key, { asOf: now, row });
        if (finished.size > 512) finished.delete(finished.keys().next().value!);
      }
      history.push(row); processed.add(record.id);
    };
    const publish = (progress?: number) => post({ records: history.flatMap(row => row.records),
      fills: history.flatMap(row => row.fills), ...(progress === undefined ? {} : { progress }) });
    // Recent positions/results reach the chart before the full archive is analyzed.
    const recent = runVolumeStudy({ symbol: 'XAUUSD', timeframe: 'M15', biasTimeframe: 'H4',
      h4EmaFilter: true, h1TrendlineFilter: true, cutoff: now, lookback: Math.min(32, candles.M15.length), candles });
    recent.records.slice().reverse().forEach(analyze);
    publish(10);
    const records = qualifications.analyze(candles, now,
      (done, total) => post({ progress: 10 + Math.round(done / Math.max(1, total) * 60) }));
    records.slice().reverse().forEach((record, index) => {
      if (!processed.has(record.id)) analyze(record);
      if (index % 10 === 0) publish(70 + Math.round((index + 1) / Math.max(1, records.length) * 30));
    });
    publish();
  } catch (error) {
    post({ signals: [], records: [], fills: [], error: error instanceof Error ? error.message : 'Scalp 1:1 history unavailable.' });
  } finally {
    post({ done: true });
  }
};
