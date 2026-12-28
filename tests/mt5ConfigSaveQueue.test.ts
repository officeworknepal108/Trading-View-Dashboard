import assert from 'node:assert/strict';
import test from 'node:test';
import { Mt5ConfigSaveQueue } from '../src/services/mt5ConfigSaveQueue';
import { mt5StrategyRiskPercent } from '../src/services/mt5Automation';

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test('risk selection and cash preview change before a delayed save, without changing confirmed execution risk', async () => {
  const response = deferred<{ abhi15OneRiskPercent: number }>();
  let confirmed = { abhi15OneRiskPercent: .5 };
  const queue = new Mt5ConfigSaveQueue(() => response.promise);
  const beforeSave = queue.revision;
  const saving = queue.save({ abhi15OneRiskPercent: 2 }, config => { confirmed = config; });
  const preview = { ...confirmed, ...queue.snapshot().riskPreview };
  assert.equal(mt5StrategyRiskPercent(preview, 'ABHI_15_1'), 2);
  assert.equal(10000 * mt5StrategyRiskPercent(preview, 'ABHI_15_1') / 100, 200);
  assert.equal(mt5StrategyRiskPercent(confirmed, 'ABHI_15_1'), .5);
  assert.equal(queue.snapshot().pendingCount, 1);
  assert.equal(queue.acceptsPoll(beforeSave), false);
  response.resolve({ abhi15OneRiskPercent: 2 }); await saving;
  assert.equal(confirmed.abhi15OneRiskPercent, 2);
  assert.deepEqual(queue.snapshot(), { pendingCount: 0, riskPreview: {} });
  assert.equal(queue.acceptsPoll(beforeSave), false, 'a pre-save poll cannot revert a completed save');
  assert.equal(queue.acceptsPoll(queue.revision), true);
});

test('rapid risk choices save in order and keep the newest preview until its own confirmation', async () => {
  const first = deferred<{ abhi15OneRiskPercent: number }>(), second = deferred<{ abhi15OneRiskPercent: number }>();
  const sent: number[] = [];
  const queue = new Mt5ConfigSaveQueue(patch => {
    sent.push(patch.abhi15OneRiskPercent as number);
    return sent.length === 1 ? first.promise : second.promise;
  });
  const one = queue.save({ abhi15OneRiskPercent: 1 });
  const two = queue.save({ abhi15OneRiskPercent: 3 });
  assert.equal(queue.snapshot().riskPreview.abhi15OneRiskPercent, 3);
  await Promise.resolve(); assert.deepEqual(sent, [1]);
  first.resolve({ abhi15OneRiskPercent: 1 }); await one;
  assert.equal(queue.snapshot().riskPreview.abhi15OneRiskPercent, 3);
  await Promise.resolve(); assert.deepEqual(sent, [1, 3]);
  second.resolve({ abhi15OneRiskPercent: 3 }); await two;
  assert.equal(queue.snapshot().pendingCount, 0);
});

test('a failed save rolls back to the last confirmed risk and does not block later changes', async () => {
  const failure = deferred<{ abhi15OneRiskPercent: number }>();
  let confirmed = { abhi15OneRiskPercent: .5 }, calls = 0;
  const queue = new Mt5ConfigSaveQueue(patch => ++calls === 1 ? failure.promise
    : Promise.resolve({ abhi15OneRiskPercent: patch.abhi15OneRiskPercent as number }));
  const save = queue.save({ abhi15OneRiskPercent: 5 }, config => { confirmed = config; });
  const rejected = assert.rejects(save, /Save rejected/);
  failure.reject(new Error('Save rejected')); await rejected;
  assert.equal(mt5StrategyRiskPercent({ ...confirmed, ...queue.snapshot().riskPreview }, 'ABHI_15_1'), .5);
  await queue.save({ abhi15OneRiskPercent: 1.5 }, config => { confirmed = config; });
  assert.equal(confirmed.abhi15OneRiskPercent, 1.5);
});

test('an earlier failure cannot discard a newer pending selection', async () => {
  const first = deferred<object>(), second = deferred<object>();
  let calls = 0;
  const queue = new Mt5ConfigSaveQueue(() => ++calls === 1 ? first.promise : second.promise);
  const one = queue.save({ abhi15OneRiskPercent: 1 });
  const failure = assert.rejects(one);
  const two = queue.save({ abhi15OneRiskPercent: 2, intradayRiskPercent: .5 });
  first.reject(new Error('First failed')); await failure;
  assert.deepEqual(queue.snapshot().riskPreview, { abhi15OneRiskPercent: 2, intradayRiskPercent: .5 });
  second.resolve({ abhi15OneRiskPercent: 2, intradayRiskPercent: .5 }); await two;
});

test('preview and save queues belong to their own account, and execution switches are never previewed', async () => {
  const first = deferred<object>(), second = deferred<object>();
  const primary = new Mt5ConfigSaveQueue(() => first.promise), secondary = new Mt5ConfigSaveQueue(() => second.promise);
  const one = primary.save({ abhi15OneRiskPercent: 2, enabled: true });
  const two = secondary.save({ abhi15OneRiskPercent: .25 });
  assert.deepEqual(primary.snapshot().riskPreview, { abhi15OneRiskPercent: 2 });
  assert.deepEqual(secondary.snapshot().riskPreview, { abhi15OneRiskPercent: .25 });
  first.resolve({}); await one;
  assert.equal(secondary.snapshot().pendingCount, 1);
  second.resolve({}); await two;
});
