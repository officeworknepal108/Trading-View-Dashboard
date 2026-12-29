import test from 'node:test';
import assert from 'node:assert/strict';
import { OpposingFibSnapshotCache, opposingFibSnapshot } from '../src/services/opposingFibSnapshot';
import type { StructureCandle } from '../src/services/marketStructure';

const bars: StructureCandle[] = Array.from({ length: 14 }, (_, i) => ({ time: i * 900,
  open: 100 + i, high: 102 + i, low: 99 + i, close: 101 + i, complete: true }));

test('Fib snapshots reuse verified completed prefixes and invalidate corrected bars, rewinds, settings and late data', () => {
  const cache = new OpposingFibSnapshotCache();
  cache.update({ M15: bars.slice(0, 12) });
  const first = cache.at(10800);
  assert.deepEqual(first, opposingFibSnapshot({ M15: bars.slice(0, 12) }, 10800));
  assert.equal(cache.update({ M15: bars.slice(0, 13) }), true);
  assert.equal(cache.at(10800), first, 'later bar cannot change an earlier qualified snapshot');
  const corrected = bars.slice(0, 13).map(c => ({ ...c }));
  corrected[3].low -= 5;
  assert.equal(cache.update({ M15: corrected }), false);
  assert.notEqual(cache.at(10800), first);
  assert.equal(cache.update({ M15: corrected.slice(0, 12) }), false, 'rewinds reset cached final outcomes');
  assert.equal(cache.update({ M15: corrected.slice(0, 12) }, true), false);
  cache.at(10800);
  assert.equal(cache.update({ M15: corrected.slice(0, 12), H1: [bars[0]] }, true), false,
    'newly available higher history must invalidate previously incomplete snapshots');
  cache.at(12600);
  assert.equal(cache.update({ M15: corrected, H1: [bars[0]] }, true), false,
    'a delayed completed candle that belongs to a cached snapshot invalidates it');
});

test('forming and future candles cannot qualify an earlier Fib exit', () => {
  const baseline = opposingFibSnapshot({ M15: bars }, 10800);
  const changed = bars.map((c, i) => i < 12 ? c : { ...c, high: 10000, low: 1, close: 9999 });
  assert.deepEqual(opposingFibSnapshot({ M15: changed }, 10800), baseline);
  assert.deepEqual(opposingFibSnapshot({ M15: [...bars.slice(0, 12), { ...bars[12], complete: false }] }, 11700),
    opposingFibSnapshot({ M15: bars.slice(0, 12) }, 11700));
});
