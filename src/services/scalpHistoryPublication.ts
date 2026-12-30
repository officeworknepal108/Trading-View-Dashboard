import type { StudyCandles } from './trendlineStudyHistory';

export function scalpHistoryReady(candles: StudyCandles, asOf: number): boolean {
  return ([['M15', 900, 2], ['H1', 3600, 9], ['H4', 14400, 50]] as const).every(
    ([timeframe, seconds, minimum]) => (candles[timeframe] ?? []).filter(candle =>
      candle.complete !== false && candle.time + seconds <= asOf).length >= minimum,
  );
}

export interface ScalpHistoryBatch<R, F> {
  taskId: number;
  now: number;
  records?: R[];
  fills?: F[];
  done?: boolean;
  error?: string;
}

export interface ScalpHistorySnapshot<R, F> { records: R[]; fills: F[] }

/** Publish confirmed batches immediately; remove superseded history only on success. */
export class ScalpHistoryPublication<R extends { id: string }, F extends { id: string }> {
  private staged?: { taskId: number; records?: R[]; fills?: F[]; failed?: boolean };

  constructor(private published: ScalpHistorySnapshot<R, F> = { records: [], fills: [] }) {}

  receive(batch: ScalpHistoryBatch<R, F>, asOf: number): ScalpHistorySnapshot<R, F> | undefined {
    if (batch.now > asOf) return;
    if (batch.error) {
      this.staged = { taskId: batch.taskId, failed: true };
      return;
    }
    if (batch.done) {
      const staged = this.staged;
      this.staged = undefined;
      if (!staged || staged.taskId !== batch.taskId || staged.failed) return;
      this.published = { records: staged.records ?? this.published.records,
        fills: staged.fills ?? this.published.fills };
      return this.published;
    }
    if (!batch.records && !batch.fills) return;
    const staged = this.staged?.taskId === batch.taskId ? this.staged : { taskId: batch.taskId };
    if (staged.failed) return;
    if (batch.records) staged.records = batch.records;
    if (batch.fills) staged.fills = batch.fills;
    this.staged = staged;
    const merge = <T extends { id: string }>(before: T[], next: T[] | undefined): T[] =>
      next ? [...new Map([...before, ...next].map(row => [row.id, row])).values()] : before;
    this.published = { records: merge(this.published.records, batch.records),
      fills: merge(this.published.fills, batch.fills) };
    return this.published;
  }
}
