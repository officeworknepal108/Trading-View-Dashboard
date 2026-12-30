import assert from 'node:assert/strict';
import test from 'node:test';
import { h1ZoneNoEntryExpired } from '../src/services/h1ZoneTouchVisibility';
import type { StructureCandle, StructureZone } from '../src/services/marketStructure';

const zone: StructureZone = { id: 'h1-zone', name: 'QML', category: 'mg', isBuy: false,
  bottom: 100, top: 105, startTime: 0, activeFromTime: 900, endTime: 18000,
  active: true, status: 'valid', tapTime: 900 };
const bar = (time: number, updates: Partial<StructureCandle> = {}): StructureCandle => ({
  time, open: 98, high: 99, low: 97, close: 98, complete: true, ...updates,
});
const candles = [bar(0, { high: 105 }), bar(900, { high: 102 }),
  ...[1800, 2700, 3600, 4500, 5400, 6300].map(time => bar(time))];

test('an H1 zone without entry disappears when the fifth candle after its touch closes', () => {
  assert.equal(h1ZoneNoEntryExpired(zone, candles, 1800), false, 'the touch candle is excluded');
  assert.equal(h1ZoneNoEntryExpired(zone, candles, 5400), false, 'only four following candles closed');
  assert.equal(h1ZoneNoEntryExpired(zone, candles, 6299), false, 'the fifth M15 candle has not closed');
  assert.equal(h1ZoneNoEntryExpired(zone, candles, 6300), true);
});

test('a filled entry bypasses only the no-entry timeout and preserves its existing trade lifecycle', () => {
  const before = JSON.stringify([zone, candles]);
  assert.equal(h1ZoneNoEntryExpired(zone, candles, 7200), true);
  assert.equal(h1ZoneNoEntryExpired(zone, candles, 7200, true), false);
  assert.equal(JSON.stringify([zone, candles]), before);
});

test('refines the H1 timestamp to M15 and resets the count on each later touch', () => {
  const laterTouch = { ...zone, activeFromTime: 3600, tapTime: 3600, lastTapTime: 9000 };
  const bars = [bar(3600), bar(4500), bar(5400, { high: 101 }),
    ...[6300, 7200, 8100, 9000, 9900].map(time => bar(time, { high: time === 9000 ? 102 : 99 }))];
  assert.equal(h1ZoneNoEntryExpired(laterTouch, bars, 9900), false,
    'the 9000 retouch resets the earlier count');
  assert.equal(h1ZoneNoEntryExpired(laterTouch, bars, 10800), false,
    'only one candle has closed after the latest touch');
  const afterRetouch = [...bars, ...[10800, 11700, 12600, 13500].map(time => bar(time))];
  assert.equal(h1ZoneNoEntryExpired(laterTouch, afterRetouch, 14399), false);
  assert.equal(h1ZoneNoEntryExpired(laterTouch, afterRetouch, 14400), true);
});

test('sell zones count red, green and doji candles fully below the zone, excluding the wrong side', () => {
  const bars = [candles[1], bar(1800, { open: 98, close: 97.5 }),
    bar(2700, { open: 97.5, close: 98.5 }), bar(3600),
    bar(4500, { open: 108, high: 110, low: 107, close: 109 }), bar(5400)];
  assert.equal(h1ZoneNoEntryExpired(zone, bars, 6300), false, 'the above-zone candle does not count');
  assert.equal(h1ZoneNoEntryExpired(zone, [...bars, bar(6300)], 7200), true);
});

test('buy zones count either colour fully above the zone, excluding candles below it', () => {
  const buy = { ...zone, isBuy: true };
  const above = (time: number) => bar(time, { open: 108, high: 110, low: 107, close: time % 1800 ? 107.5 : 109 });
  const bars = [candles[1], ...[1800, 2700, 3600, 4500].map(above), bar(5400)];
  assert.equal(h1ZoneNoEntryExpired(buy, bars, 6300), false);
  assert.equal(h1ZoneNoEntryExpired(buy, [...bars, above(6300)], 7200), true);
});

test('an expired zone reappears immediately on a forming wick touch and expires after a fresh five candles', () => {
  assert.equal(h1ZoneNoEntryExpired(zone, candles, 7200), true);
  const retouch = bar(7200, { high: zone.bottom, complete: false });
  const bars = [...candles, retouch];
  assert.equal(h1ZoneNoEntryExpired(zone, bars, 7250), false, 'a live boundary touch restores the zone');
  assert.equal(h1ZoneNoEntryExpired(zone, bars, 7199), true, 'a future touch cannot change replay');
  const after = [...candles, { ...retouch, complete: true },
    ...[8100, 9000, 9900, 10800, 11700].map(time => bar(time))];
  assert.equal(h1ZoneNoEntryExpired(zone, after, 12599), false);
  assert.equal(h1ZoneNoEntryExpired(zone, after, 12600), true);
});

test('a wick overlapping the zone resets the count even when its body closes outside', () => {
  const bars = [...candles.slice(0, 6), bar(5400, { high: 100, close: 98 }), bar(6300)];
  assert.equal(h1ZoneNoEntryExpired(zone, bars, 7200), false);
  const buy = { ...zone, isBuy: true };
  const above = [candles[1], ...[1800, 2700, 3600, 4500, 5400].map(time =>
    bar(time, { open: 108, high: 110, low: time === 5400 ? 105 : 107, close: 109 }))];
  assert.equal(h1ZoneNoEntryExpired(buy, above, 6300), false);
});

test('a recorded latest touch before M15 coverage replaces the older first-touch timestamp', () => {
  const latest = { ...zone, lastTapTime: 9000 };
  const bars = [bar(1800), bar(2700), bar(3600), bar(10000), bar(10900), bar(11800), bar(12700)];
  // No M15 wick evidence exists for a recorded touch inside loaded coverage.
  // Only timestamps strictly before the coverage window can seed the count.
  assert.equal(h1ZoneNoEntryExpired(latest, bars.slice(3), 13600), false);
  assert.equal(h1ZoneNoEntryExpired(latest, [...bars.slice(3), bar(13600)], 14500), true);
});

test('unsorted duplicated candles do not alter the latest-touch count or mutate the input', () => {
  const bars = [...candles].reverse();
  bars.push(candles[2], candles[2]);
  const before = JSON.stringify(bars);
  assert.equal(h1ZoneNoEntryExpired(zone, bars, 6300), true);
  assert.equal(JSON.stringify(bars), before);
});

test('forming, duplicate and missing candles cannot substitute for five completed chart candles', () => {
  const sparse = [candles[1], candles[2], candles[2], candles[4], bar(7200, { complete: false })];
  assert.equal(h1ZoneNoEntryExpired(zone, sparse, 20000), false);
  assert.equal(h1ZoneNoEntryExpired(zone, [...sparse, bar(18000), bar(18900), bar(19800)], 20700), true);
});

test('untouched zones and future replay touches remain visible', () => {
  assert.equal(h1ZoneNoEntryExpired({ ...zone, tapTime: undefined }, candles.filter(c => c.time !== 900), 7200), false);
  assert.equal(h1ZoneNoEntryExpired(zone, candles, 899), false);
  assert.equal(h1ZoneNoEntryExpired(zone, [bar(0, { high: 105 })], 10000), false,
    'the zone creation candle does not count as a later touch');
  assert.equal(h1ZoneNoEntryExpired(zone, [bar(900, { high: 102 })], 950), false,
    'a future completed candle cannot expose its wick before closing');
});

test('older recorded touches remain expired after their candles leave the loaded window', () => {
  const later = [10000, 10900, 11800, 12700, 13600].map(time => bar(time));
  assert.equal(h1ZoneNoEntryExpired(zone, later, 14500), true);
});
