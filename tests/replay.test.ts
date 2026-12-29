import assert from 'node:assert/strict';
import test from 'node:test';
import { findReplayIndexAtOrBefore, ReplayStepScheduler } from '../src/services/replay';

const candles = [100, 200, 300, 400].map((time) => ({ time }));

test('keeps an exact replay timestamp on the matching candle', () => {
  assert.equal(findReplayIndexAtOrBefore(candles, 300), 2);
});

test('maps a replay timestamp to the containing lower-timeframe candle', () => {
  assert.equal(findReplayIndexAtOrBefore(candles, 350), 2);
});

test('does not silently jump when the replay date is outside loaded history', () => {
  assert.equal(findReplayIndexAtOrBefore(candles, 50), null);
  assert.equal(findReplayIndexAtOrBefore([], 300), null);
});
test('replay publishes only prepared steps and refuses a backlog while one step is running', async () => {
  const scheduler = new ReplayStepScheduler();
  const published: number[] = [];
  let finish!: () => void;
  const running = scheduler.step(() => new Promise<void>(resolve => { finish = resolve; }), () => published.push(1));
  assert.equal(scheduler.busy, true);
  assert.deepEqual(published, []);
  assert.equal(await scheduler.step(async () => {}, () => published.push(2)), false);
  finish();
  assert.equal(await running, true);
  assert.deepEqual(published, [1]);
  assert.equal(scheduler.busy, false);
  await scheduler.step(async () => {}, () => published.push(2));
  assert.deepEqual(published, [1, 2]);
});

test('timeframe changes, rewind and exit cancel late replay results without releasing a newer step', async () => {
  const scheduler = new ReplayStepScheduler();
  const published: string[] = [];
  let finishOld!: () => void;
  const old = scheduler.step(() => new Promise<void>(resolve => { finishOld = resolve; }), () => published.push('old'));
  scheduler.cancel();
  let finishNew!: () => void;
  const fresh = scheduler.step(() => new Promise<void>(resolve => { finishNew = resolve; }), () => published.push('new'));
  finishOld();
  assert.equal(await old, false);
  assert.equal(scheduler.busy, true);
  finishNew();
  assert.equal(await fresh, true);
  assert.deepEqual(published, ['new']);
  await assert.rejects(scheduler.step(async () => { throw Error('worker failed'); }, () => published.push('failed')));
  assert.equal(scheduler.busy, false);
  assert.deepEqual(published, ['new']);
});
