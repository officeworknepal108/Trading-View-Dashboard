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
  assert.equal(h1ZoneNoEntryExpired(zone, candles, 900, 1800), false, 'the touch candle is excluded');
  assert.equal(h1ZoneNoEntryExpired(zone, candles, 900, 5400), false, 'only four following candles closed');
  assert.equal(h1ZoneNoEntryExpired(zone, candles, 900, 6299), false, 'the fifth candle has not closed');
  assert.equal(h1ZoneNoEntryExpired(zone, candles, 900, 6300), true);
});

test('a filled entry bypasses only the no-entry timeout and preserves its existing trade lifecycle', () => {
  const before = JSON.stringify([zone, candles]);
  assert.equal(h1ZoneNoEntryExpired(zone, candles, 900, 7200), true);
  assert.equal(h1ZoneNoEntryExpired(zone, candles, 900, 7200, true), false);
  assert.equal(JSON.stringify([zone, candles]), before);
});

test('refines an H1 timestamp to the actual M15 touch and never resets expiry on a later visit', () => {
  const laterTouch = { ...zone, activeFromTime: 3600, tapTime: 3600, lastTapTime: 9000 };
  const bars = [bar(3600), bar(4500), bar(5400, { high: 101 }),
    ...[6300, 7200, 8100, 9000, 9900].map(time => bar(time, { high: time === 9000 ? 102 : 99 }))];
  assert.equal(h1ZoneNoEntryExpired(laterTouch, bars, 900, 9900), false,
    'four candles after the actual 5400 touch, rather than five after the H1 opening');
  assert.equal(h1ZoneNoEntryExpired(laterTouch, bars, 900, 10800), true,
    'a later retouch does not restart the first-touch display window');
});

test('forming, duplicate and missing candles cannot substitute for five completed chart candles', () => {
  const sparse = [candles[1], candles[2], candles[2], candles[4], bar(7200, { complete: false })];
  assert.equal(h1ZoneNoEntryExpired(zone, sparse, 900, 20000), false);
  assert.equal(h1ZoneNoEntryExpired(zone, [...sparse, bar(18000), bar(18900), bar(19800)], 900, 20700), true);
});

test('untouched zones and future replay touches remain visible', () => {
  assert.equal(h1ZoneNoEntryExpired({ ...zone, tapTime: undefined }, candles.filter(c => c.time !== 900), 900, 7200), false);
  assert.equal(h1ZoneNoEntryExpired(zone, candles, 900, 899), false);
  assert.equal(h1ZoneNoEntryExpired(zone, [bar(0, { high: 105 })], 900, 10000), false,
    'the zone creation candle does not count as a later touch');
  assert.equal(h1ZoneNoEntryExpired(zone, [bar(900, { high: 102 })], 900, 950), false,
    'a future completed candle cannot expose its wick before closing');
});

test('older recorded touches remain expired after their candles leave the loaded window', () => {
  const later = [10000, 10900, 11800, 12700, 13600].map(time => bar(time));
  assert.equal(h1ZoneNoEntryExpired(zone, later, 900, 14500), true);
});
