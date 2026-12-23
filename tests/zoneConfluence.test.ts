import assert from 'node:assert/strict';
import test from 'node:test';
import type { StructureCandle, StructureLine, StructureZone } from '../src/services/marketStructure';
import {
  consolidateZonesForDisplay,
  displayZoneMembers,
  redundantStandaloneLiquidityZoneIds,
  selectLtfChochContext,
  selectRecentComparisonZones,
  selectExtremeAPlusTjl2Zones,
  tappedZoneDrawingEndIndex,
} from '../src/services/zoneConfluence';

function zone(overrides: Partial<StructureZone>): StructureZone {
  return {
    id: 'zone',
    name: 'TJL2',
    category: 'mg',
    isBuy: true,
    startTime: 100,
    endTime: 500,
    bottom: 4154.82,
    top: 4160.491,
    active: true,
    status: 'valid',
    ...overrides,
  };
}

test('a tapped zone extends 20 candles ahead until its own timeframe pip limit, then restores its endpoint', () => {
  for (const [timeframe, limit] of Object.entries({ M1: 60, M5: 150, M15: 300, M30: 350, H1: 700, H4: 1000 })) {
    for (const isBuy of [true, false]) {
      const tapped = zone({ bottom: 100, top: 102, startTime: 100,
        endTime: 3100, tapTime: 200 });
      const candles: StructureCandle[] = [
        { time: 200, open: 101, high: 102, low: 100, close: 101, complete: true },
        { time: 300, open: 104, high: 100 + limit * 0.1 - 0.1, low: 103, close: 104, complete: true },
        { time: 400, open: 104, high: 100 + limit * 0.1, low: 103, close: 104, complete: true },
      ];
      if (!isBuy) {
        Object.assign(tapped, { isBuy: false, bottom: 118, top: 120 });
        for (const item of candles) {
          const { open, high, low, close } = item;
          Object.assign(item, { open: 220 - open, high: 220 - low,
            low: 220 - high, close: 220 - close });
        }
      }
      assert.equal(tappedZoneDrawingEndIndex(tapped, candles.slice(0, 2), timeframe, 0.1), 21,
        `${timeframe}: extend from the latest candle, not the zone origin`);
      assert.equal(tappedZoneDrawingEndIndex(tapped, candles, timeframe, 0.1), undefined,
        `${timeframe}: use the original endpoint at the pip limit`);
      assert.equal(tapped.endTime, 3100, 'the stored 30-bar endpoint is never changed');
    }
  }
});

test('a later tap can extend the same zone again and live distance crossing retracts its drawing', () => {
  const tapped = zone({ bottom: 100, top: 102, tapTime: 200 });
  const candles: StructureCandle[] = [
    { time: 200, open: 101, high: 102, low: 100, close: 101, complete: true },
    { time: 300, open: 104, high: 130, low: 103, close: 104, complete: true },
    { time: 400, open: 104, high: 105, low: 103, close: 104, complete: true },
    { time: 500, open: 101, high: 102, low: 100, close: 101, complete: true },
    { time: 600, open: 104, high: 105, low: 103, close: 104, complete: false },
  ];
  assert.equal(tappedZoneDrawingEndIndex(tapped, candles.slice(0, 3), 'M15', 0.1), undefined);
  assert.equal(tappedZoneDrawingEndIndex(tapped, candles, 'M15', 0.1), 24);
  candles[4].high = 130;
  assert.equal(tappedZoneDrawingEndIndex(tapped, candles, 'M15', 0.1), undefined);
  assert.equal(candles[4].complete, false, 'drawing evaluation never completes the real live candle');
  assert.equal(tappedZoneDrawingEndIndex({ ...tapped, tapTime: undefined }, candles, 'M15', 0.1), undefined);
  assert.equal(tappedZoneDrawingEndIndex({ ...tapped, active: false, status: 'invalidated' }, candles, 'M15', 0.1), undefined);
  assert.equal(tappedZoneDrawingEndIndex({ ...tapped, status: 'pending' }, candles, 'M15', 0.1), undefined);
  assert.equal(tappedZoneDrawingEndIndex(tapped, candles, 'D', 0.1), undefined);
});

test('comparison shows five recent valid source zones and identifies price overlap', () => {
  const chartZone = zone({ id: 'm15-tjl2', bottom: 4150, top: 4155 });
  const h1IssL4 = zone({
    id: 'h1-iss-l4', name: 'ISS L4', category: 'iss',
    startTime: 600, endTime: 1200, bottom: 4153, top: 4158,
  });
  const recent = [
    zone({ id: 'z1', startTime: 100, tapTime: 800, bottom: 4200, top: 4202 }),
    zone({ id: 'z2', startTime: 200, bottom: 4200, top: 4202 }),
    zone({ id: 'z3', startTime: 300, bottom: 4200, top: 4202 }),
    zone({ id: 'z4', startTime: 400, bottom: 4200, top: 4202 }),
    zone({ id: 'z5', startTime: 500, bottom: 4200, top: 4202 }),
    h1IssL4,
    zone({ id: 'invalid', startTime: 700, active: false, status: 'invalidated' }),
    zone({ id: 'pending', startTime: 750, active: false, status: 'pending' }),
    zone({ id: 'inactive-valid', startTime: 800, active: false, status: 'valid' }),
    zone({ id: 'future', startTime: 2000 }),
  ];
  const selected = selectRecentComparisonZones(recent, [chartZone], 900);
  assert.equal(selected.length, 5);
  assert.equal(selected[0].zone.id, 'h1-iss-l4');
  assert.equal(selected.some((entry) => entry.zone.id === 'z1'), false);
  assert.equal(selected[0].overlapsCurrentZone, true);
  assert.equal(selected[1].overlapsCurrentZone, false);
  assert.equal(selected.some((entry) => entry.zone.id === 'future'), false);
  assert.equal(selected.some((entry) => ['invalid', 'pending', 'inactive-valid'].includes(entry.zone.id)), false);
});

test('comparison keeps the most recent buy and sell zones independently', () => {
  const sourceZones = [
    ...Array.from({ length: 6 }, (_, index) => zone({
      id: `buy-${index}`, startTime: 100 + index * 10, isBuy: true,
    })),
    ...Array.from({ length: 6 }, (_, index) => zone({
      id: `sell-${index}`, startTime: 200 + index * 10, isBuy: false,
    })),
  ];
  const selected = selectRecentComparisonZones(sourceZones, [], 300);
  assert.equal(selected.filter(({ zone: item }) => item.isBuy).length, 5);
  assert.equal(selected.filter(({ zone: item }) => !item.isBuy).length, 5);
  assert.equal(selected.some(({ zone: item }) => item.id === 'buy-0' || item.id === 'sell-0'), false);
});

test('LTF CHoCH shows the newest TJL pair, then all valid or pending CHoCH zones', () => {
  const higher = zone({ id: 'm15-buy', tapTime: 500 });
  const lowerZones = [
    zone({ id: 'old-tjl1', name: 'TJL1', isBuy: false, tjlPairTime: 200 }),
    zone({ id: 'old-tjl2', name: 'TJL2', isBuy: false, tjlPairTime: 200 }),
    zone({ id: 'm1-tjl1', name: 'TJL1', isBuy: false, status: 'pending', tjlPairTime: 480 }),
    zone({ id: 'm1-tjl2', name: 'TJL2', isBuy: false, tjlPairTime: 480 }),
    zone({ id: 'other-side', name: 'TJL2', isBuy: true, tjlPairTime: 490 }),
  ];
  const lines: StructureLine[] = [
    { id: 'early', type: 'choch', direction: 'bullish', fromTime: 100,
      fromPrice: 4150, toTime: 450, toPrice: 4150 },
    { id: 'confirmed', type: 'choch', direction: 'bullish', fromTime: 500,
      fromPrice: 4150, toTime: 600, toPrice: 4150 },
  ];
  const candles = [{ time: 500, open: 4155, high: 4156, low: 4154, close: 4155, complete: true }];
  const select = (zones: StructureZone[], time: number) => selectLtfChochContext(
    [higher], zones, lines, time, candles,
  );
  assert.deepEqual(select(lowerZones, 499),
    { zones: [], confirmations: [] });
  const waiting = select(lowerZones, 550);
  assert.deepEqual(waiting.zones.map(({ zone: item }) => item.id), ['m1-tjl1', 'm1-tjl2']);
  assert.equal(waiting.zones[0]?.visibleFromTime, 500);
  assert.equal(waiting.confirmations.length, 0);
  const qml = zone({ id: 'm1-qml', name: 'QML', isBuy: true,
    tjlPairTime: 480, chochTime: 600, activeFromTime: 601 });
  const rbs = zone({ id: 'm1-rbs', name: 'RBS', isBuy: true,
    tjlPairTime: 480, status: 'pending', chochTime: 600, activeFromTime: 601 });
  const db = zone({ id: 'm1-db', name: 'DB', isBuy: true,
    chochTime: 600, activeFromTime: 601 });
  const confirmed = select([...lowerZones, qml, rbs, db], 650);
  assert.deepEqual(confirmed.zones.map(({ zone: item }) => item.id),
    ['m1-qml', 'm1-rbs', 'm1-db']);
  assert.ok(confirmed.zones.every(({ visibleFromTime }) => visibleFromTime === 601));
  assert.equal(confirmed.confirmations[0]?.line.id, 'confirmed');
  const oneInvalidated = select([...lowerZones, qml, {
    ...rbs, active: false, status: 'invalidated' as const,
  }, db], 700);
  assert.deepEqual(oneInvalidated.zones.map(({ zone: item }) => item.id), ['m1-qml', 'm1-db']);
  const invalidated = select([...lowerZones, ...[qml, rbs, db].map((item) => ({
    ...item, active: false, status: 'invalidated' as const,
  }))], 700);
  assert.deepEqual(invalidated.zones, []);
  assert.equal(invalidated.confirmations[0]?.line.id, 'confirmed');
});

test('LTF CHoCH retains the current TJL2 after TJL1 invalidates without reviving an old pair', () => {
  for (const isBuy of [true, false]) {
    const higher = zone({ id: 'higher', isBuy, tapTime: 500 });
    const levels = [
      zone({ id: 'old-tjl1', name: 'TJL1', isBuy: !isBuy, tjlPairTime: 200 }),
      zone({ id: 'old-tjl2', name: 'TJL2', isBuy: !isBuy, tjlPairTime: 200 }),
      zone({ id: 'current-tjl1', name: 'TJL1', isBuy: !isBuy, tjlPairTime: 480,
        active: false, status: 'invalidated', invalidatedAt: 520 }),
      zone({ id: 'current-tjl2', name: 'TJL2', isBuy: !isBuy, tjlPairTime: 480 }),
      zone({ id: 'future-tjl2', name: 'TJL2', isBuy: !isBuy, tjlPairTime: 900 }),
      zone({ id: 'other-side', name: 'TJL2', isBuy, tjlPairTime: 490 }),
    ];
    const original = structuredClone(levels);
    for (const ordered of [levels, [...levels].reverse()]) {
      const selected = selectLtfChochContext([higher], ordered, [], 550, []);
      assert.deepEqual(selected.zones.map(item => item.zone.id), ['current-tjl2']);
      assert.equal(selected.zones[0].visibleFromTime, 500);
      assert.deepEqual(selected.confirmations, [], 'invalid TJL1 alone never confirms CHoCH');
    }
    assert.deepEqual(levels, original, 'display selection must not mutate trading structure');
    const withoutTjl1 = levels.filter(item => item.id !== 'current-tjl1');
    assert.deepEqual(selectLtfChochContext([higher], withoutTjl1, [], 550, [])
      .zones.map(item => item.zone.id), ['current-tjl2']);
  }
});

test('LTF CHoCH does not fall back to old levels after the latest structure has no valid levels', () => {
  const higher = zone({ id: 'higher', tapTime: 500 });
  const old = ['TJL1', 'TJL2'].map(name => zone({
    id: `old-${name}`, name: name as StructureZone['name'], isBuy: false, tjlPairTime: 200,
  }));
  for (const status of ['invalidated', 'superseded', 'rejected'] as const) {
    const current = ['TJL1', 'TJL2'].map(name => zone({
      id: `current-${name}`, name: name as StructureZone['name'], isBuy: false,
      tjlPairTime: 480, active: false, status,
    }));
    assert.deepEqual(selectLtfChochContext([higher], [...old, ...current], [], 550, []),
      { zones: [], confirmations: [] });
  }
});

test('LTF CHoCH badges count repeated structures in the same zone without resetting on a retap', () => {
  const higher = zone({ id: 'm15-buy', tapTime: 500, lastTapTime: 850 });
  const lines: StructureLine[] = [600, 700, 900].map((time) => ({
    id: `choch-${time}`, type: 'choch', direction: 'bullish',
    fromTime: time - 50, fromPrice: 4150, toTime: time, toPrice: 4150,
  }));
  const zones = [600, 700, 900].flatMap((time) => (['QML', 'RBS'] as const).map((name) => zone({
    id: `${name}-${time}`, name, chochTime: time, tjlPairTime: time - 100,
    activeFromTime: time + 1,
    ...(time === 600 ? { active: false, status: 'invalidated' as const } : {}),
  })));
  const candles = [{ time: 500, open: 4155, high: 4156, low: 4154, close: 4155, complete: true }];
  const beforeThird = selectLtfChochContext([higher], zones, lines, 800, candles);
  assert.deepEqual(beforeThird.confirmations.map((item) => item.chochSequence), [1, 2]);
  const afterThird = selectLtfChochContext([higher], zones, lines, 950, candles);
  assert.deepEqual(afterThird.confirmations.map((item) => item.chochSequence), [1, 2, 3]);
  assert.deepEqual(afterThird.zones.map((item) => item.zone.id), ['QML-900', 'RBS-900']);
  const unrelated = zone({ id: 'unrelated-qml', name: 'QML', chochTime: 550,
    bottom: 4200, top: 4205 });
  const withUnrelated = selectLtfChochContext([higher], [...zones, unrelated], [{
    ...lines[0], id: 'unrelated-line', toTime: 550,
  }, ...lines], 950, candles);
  assert.equal(withUnrelated.confirmations.length, 3);
});

test('same-direction TJL2 and Internal DB display as one TJL2 confluence zone', () => {
  const tjl2 = zone({ id: 'external-tjl2' });
  const internalDb = zone({
    id: 'internal-db',
    name: 'Internal DB',
    category: 'internal',
    bottom: 4154.87,
    top: 4160.44,
    chochClass: 'vip',
  });

  const displayed = consolidateZonesForDisplay([internalDb, tjl2]);
  assert.equal(displayed.length, 1);
  assert.equal(displayed[0].id, tjl2.id);
  assert.equal(displayed[0].name, 'TJL2');
  assert.deepEqual(displayZoneMembers(displayed[0]).map((member) => member.id), [
    'external-tjl2',
    'internal-db',
  ]);
});

test('opposite, materially different, and non-overlapping zones stay separate', () => {
  const base = zone({ id: 'base' });
  const opposite = zone({ id: 'opposite', name: 'Internal DB', category: 'internal', isBuy: false });
  const differentRange = zone({
    id: 'different-range', name: 'Internal DB', category: 'internal', bottom: 4153,
  });
  const later = zone({
    id: 'later', name: 'Internal DB', category: 'internal', startTime: 600, endTime: 900,
  });

  assert.equal(consolidateZonesForDisplay([base, opposite]).length, 2);
  assert.equal(consolidateZonesForDisplay([base, differentRange]).length, 2);
  assert.equal(consolidateZonesForDisplay([base, later]).length, 2);
});

test('forex display consolidation uses the pair pip size instead of the Gold tolerance', () => {
  const base = zone({
    id: 'forex-tjl2',
    bottom: 1.08500,
    top: 1.08600,
  });
  const separateForexZone = zone({
    id: 'forex-internal-db',
    name: 'Internal DB',
    category: 'internal',
    bottom: 1.08550,
    top: 1.08650,
  });
  const matchingForexZone = zone({
    id: 'forex-matching-db',
    name: 'Internal DB',
    category: 'internal',
    bottom: 1.08505,
    top: 1.08605,
  });

  assert.equal(consolidateZonesForDisplay([base, separateForexZone], 0.0001).length, 2);
  assert.equal(consolidateZonesForDisplay([base, matchingForexZone], 0.0001).length, 1);
  assert.equal(consolidateZonesForDisplay([base, separateForexZone]).length, 1);
});

test('standalone DB at a TJL2 and Internal DB pivot is one zone, not a second entry', () => {
  const tjl2 = zone({ id: 'tjl2', startTime: 100, bottom: 4154.82, top: 4160.491 });
  const internalDb = zone({
    id: 'internal-db',
    name: 'Internal DB',
    category: 'internal',
    startTime: 100,
    bottom: 4154.87,
    top: 4160.44,
  });
  const duplicateDb = zone({
    id: 'standalone-db',
    name: 'DB',
    startTime: 100,
    bottom: 4155.95,
    top: 4156.25,
  });
  const independentDb = zone({
    id: 'independent-db',
    name: 'DB',
    startTime: 200,
    bottom: 4155.95,
    top: 4156.25,
  });

  const redundant = redundantStandaloneLiquidityZoneIds([
    tjl2, internalDb, duplicateDb, independentDb,
  ]);
  assert.deepEqual([...redundant], ['standalone-db']);
});

test('Extreme A+ permits only the lower of two structural BUY TJL2 zones within 50 pips', () => {
  const lower = zone({ id: 'lower-tjl2', bottom: 4150, top: 4152 });
  const higher = zone({ id: 'higher-tjl2', bottom: 4156.9, top: 4160 });
  const higherInternalDb = zone({
    id: 'higher-internal-db',
    name: 'Internal DB',
    category: 'internal',
    bottom: 4156.95,
    top: 4160.05,
  });

  const selection = selectExtremeAPlusTjl2Zones([higherInternalDb, higher, lower], 0.1);
  assert.deepEqual([...selection.extremeZoneIds], ['lower-tjl2']);
  assert.deepEqual([...selection.blockedZoneIds], ['higher-tjl2']);
});

test('Extreme A+ does not pair TJL2 zones separated by more than 50 pips', () => {
  const lower = zone({ id: 'lower-tjl2', bottom: 4150, top: 4152 });
  const higher = zone({ id: 'higher-tjl2', bottom: 4157.1, top: 4160 });

  const selection = selectExtremeAPlusTjl2Zones([lower, higher], 0.1);
  assert.equal(selection.extremeZoneIds.size, 0);
  assert.equal(selection.blockedZoneIds.size, 0);
});

test('Extreme A+ permits only the higher SELL TJL2 and leaves Internal DT independent', () => {
  const lowerSell = zone({ id: 'lower-sell', isBuy: false, bottom: 4150, top: 4152 });
  const higherSell = zone({ id: 'higher-sell', isBuy: false, bottom: 4157, top: 4160 });
  const internalDt = zone({ ...lowerSell, id: 'lower-internal-dt', name: 'Internal DT', category: 'internal' });

  const selection = selectExtremeAPlusTjl2Zones([internalDt, lowerSell, higherSell], 0.1);
  assert.deepEqual([...selection.extremeZoneIds], ['higher-sell']);
  assert.deepEqual([...selection.blockedZoneIds], ['lower-sell']);
  const distant = selectExtremeAPlusTjl2Zones([lowerSell, { ...higherSell, bottom: 4157.1 }], 0.1);
  assert.equal(distant.extremeZoneIds.size, 0);
  assert.equal(distant.blockedZoneIds.size, 0);
});

test('Extreme A+ does not pair opposite directions or use internal or inactive TJL2 zones', () => {
  const buy = zone({ id: 'buy', bottom: 4150, top: 4152 });
  const sell = zone({ id: 'sell', isBuy: false, bottom: 4156, top: 4160 });
  const internal = zone({ id: 'internal', name: 'Internal TJL2', category: 'internal', bottom: 4145, top: 4148 });
  const inactive = zone({ id: 'inactive', active: false, bottom: 4145, top: 4148 });
  const selection = selectExtremeAPlusTjl2Zones([buy, sell, internal, inactive], 0.1);
  assert.equal(selection.extremeZoneIds.size, 0);
  assert.equal(selection.blockedZoneIds.size, 0);
});
