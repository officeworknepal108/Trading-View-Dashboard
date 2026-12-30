import assert from 'node:assert/strict';
import test from 'node:test';
import { scalpHistoryReady, ScalpHistoryPublication } from '../src/services/scalpHistoryPublication';
import { LatestWorkerTask } from '../src/services/latestWorkerTask';
import { scalpHistoryFillDisplays } from '../src/services/scalpChartDisplay';
import type { ScalpOneToOneChartFill } from '../src/services/scalpOneToOne';
import type { StudyCandles } from '../src/services/trendlineStudyHistory';

const now = 900000;
const bars = (count: number, seconds: number) => Array.from({ length: count }, (_, index) => ({
  time: now - (count - index) * seconds, open: 100, high: 101, low: 99, close: 100, complete: true,
}));

test('refresh waits for closed M15, H1 and H4 history and becomes ready when late feeds arrive', () => {
  const candles: StudyCandles = { M15: bars(2, 900) };
  assert.equal(scalpHistoryReady(candles, now), false);
  candles.H1 = bars(9, 3600);
  assert.equal(scalpHistoryReady(candles, now), false);
  candles.H4 = bars(49, 14400);
  assert.equal(scalpHistoryReady(candles, now), false);
  candles.H4.push({ ...bars(1, 14400)[0], time: now, complete: false });
  assert.equal(scalpHistoryReady(candles, now), false, 'a forming bar cannot satisfy the history requirement');
  candles.H4 = bars(50, 14400);
  assert.equal(scalpHistoryReady(candles, now), true);
  assert.equal(scalpHistoryReady(candles, now - 1), false, 'replay only counts candles closed at its cutoff');
});

test('a fresh enabled history scan publishes real arrow fills before its final done message', () => {
  const state = new ScalpHistoryPublication<{ id: string }, ScalpOneToOneChartFill>();
  const fill: ScalpOneToOneChartFill = { id: 'refresh-fill', leg: 10, outcome: 'tp', trade: {
    entry: 100, stopLoss: 90, takeProfit: 112.5, riskFree: 112.5, riskPips: 100,
    rewardRisk: 1.25, calculatedAt: now - 3600, filledAt: now - 2700, resolvedAt: now - 1800,
    status: 'tp-hit', result: 'tp', pendingAtCreation: true,
    signal: { time: now - 4500, timeframe: 'M15', type: 'T1', candleCount: 2, direction: 'bullish' },
  } };
  assert.equal(state.receive({ taskId: 1, now }, now), undefined, 'progress alone does not redraw the chart');
  const first = state.receive({ taskId: 1, now, records: [{ id: 'first' }], fills: [fill] }, now)!;
  assert.equal(scalpHistoryFillDisplays(first.fills, now).length, 1,
    'initial refresh displays the arrow without toggling its checkbox or waiting for done');
  const second = state.receive({ taskId: 1, now, records: [{ id: 'first' }, { id: 'second' }],
    fills: [fill, { ...fill, id: 'second-fill' }] }, now)!;
  assert.equal(scalpHistoryFillDisplays(second.fills, now).length, 2);
  assert.equal(first.fills.length, 1, 'published snapshots remain immutable');
  assert.equal(state.receive({ taskId: 1, now, done: true }, now)!.fills.length, 2);
});

test('background refresh retains prior arrows while scanning and removes obsolete entries only on success', () => {
  const state = new ScalpHistoryPublication({ records: [{ id: 'old', result: 'tp' }],
    fills: [{ id: 'old-fill', result: 'tp' }] });
  const partial = state.receive({ taskId: 2, now, records: [{ id: 'new', result: 'sl' }],
    fills: [{ id: 'new-fill', result: 'sl' }] }, now)!;
  assert.deepEqual(partial.records.map(row => row.id), ['old', 'new']);
  assert.deepEqual(partial.fills.map(row => row.id), ['old-fill', 'new-fill']);
  const done = state.receive({ taskId: 2, now, done: true }, now)!;
  assert.deepEqual(done.records.map(row => row.id), ['new']);
  assert.deepEqual(done.fills.map(row => row.id), ['new-fill']);
});

test('waiting and failed scans cannot erase existing arrows or commit a partial batch as complete', () => {
  const state = new ScalpHistoryPublication({ records: [{ id: 'old' }], fills: [{ id: 'old-fill' }] });
  assert.equal(state.receive({ taskId: 1, now, records: [], fills: [], error: 'Waiting for history' }, now), undefined);
  assert.equal(state.receive({ taskId: 1, now, done: true }, now), undefined);
  const partial = state.receive({ taskId: 2, now, records: [{ id: 'new' }], fills: [{ id: 'new-fill' }] }, now)!;
  assert.equal(partial.fills.length, 2);
  assert.equal(state.receive({ taskId: 2, now, records: [], fills: [], error: 'Scan failed' }, now), undefined);
  assert.equal(state.receive({ taskId: 2, now, done: true }, now), undefined);
  assert.deepEqual(partial.fills.map(row => row.id), ['old-fill', 'new-fill']);
});

test('the newest queued snapshot publishes automatically after startup data arrives, without a checkbox toggle', () => {
  const requests: Array<{ taskId: number; input: number }> = [];
  const queue = new LatestWorkerTask<number>(request => requests.push(request));
  const state = new ScalpHistoryPublication<{ id: string }, { id: string }>();
  queue.submit(now); queue.submit(now + 900); queue.submit(now + 1800);
  const receive = (batch: Parameters<typeof state.receive>[0], asOf: number) => {
    if (!queue.accepts(batch.taskId)) return;
    const snapshot = state.receive(batch, asOf);
    if (batch.done) queue.complete(batch.taskId);
    return snapshot;
  };
  assert.equal(receive({ taskId: 1, now, records: [{ id: 'future' }], fills: [{ id: 'future-fill' }] }, now - 900), undefined);
  assert.equal(receive({ taskId: 1, now, done: true }, now - 900), undefined);
  assert.deepEqual(requests.map(request => request.input), [now, now + 1800]);
  const current = requests[1];
  const visible = receive({ taskId: current.taskId, now: current.input,
    records: [{ id: 'latest' }], fills: [{ id: 'latest-fill' }] }, current.input)!;
  assert.deepEqual(visible.fills, [{ id: 'latest-fill' }]);
  assert.equal(receive({ taskId: 1, now, records: [{ id: 'late' }] }, current.input), undefined);
});
