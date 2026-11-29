import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { abhiScalpM15FibDecision, abhiScalpM15FibPathBlock, abhiScalpM15FibZones, type AbhiScalpFibPathEntry } from '../src/services/abhiScalpM15Fib';
import { scalpOneToOnePullbackSignals, scalpOneToOneChartHistory, scalpOneToOneChartRecord } from '../src/services/scalpOneToOne';
import { buildChartEntryHistory } from '../src/services/chartEntryData';
import { buildCanonicalTradeRecords, selectAccuracyChartEntries } from '../src/services/tradeRecordFilters';
import { mergeTradeRecordAnnotations } from '../src/services/tradeRecordDeduplication';
import { combineJournalTradeSetups } from '../src/components/TradeJournal';
import type { StructureZone } from '../src/services/marketStructure';
import type { Mt5SignalInput } from '../src/services/mt5Automation';
import type { StudyCandles } from '../src/services/trendlineStudyHistory';
import type { VolumeStudyRecord } from '../src/services/volumeEngulfingStudy';

const buy: AbhiScalpFibPathEntry = { direction: 'BUY', signalAt: 900, calculatedAt: 1800, entry: 100, takeProfit: 112.5, leg: 10 };
const sell: AbhiScalpFibPathEntry = { ...buy, direction: 'SELL', takeProfit: 87.5 };
const zone = (fields: Partial<StructureZone> = {}): StructureZone => ({ id: 'opposing', name: 'DB', category: 'mg',
  isBuy: true, startTime: 0, endTime: 900, active: true, status: 'valid', bottom: 91, top: 94,
  fibStatus: 'a-plus', ...fields });

test('M15 Fib obstacle analysis identifies supply/demand paths independently of entry permission', () => {
  assert.equal(abhiScalpM15FibPathBlock([sell], [zone()])?.entryLeg, 10);
  const supply = zone({ isBuy: false, name: 'DT', bottom: 106, top: 109 });
  assert.ok(abhiScalpM15FibPathBlock([buy], [supply]));
  const entries: AbhiScalpFibPathEntry[] = [{ ...buy, entry: 99, takeProfit: 110.25 },
    { ...buy, entry: 97.5, takeProfit: 106.875, leg: 25 }];
  assert.equal(abhiScalpM15FibPathBlock(entries, [zone({ isBuy: false, bottom: 108, top: 109 })])?.entryLeg, 10);
  assert.equal(abhiScalpM15FibPathBlock([entries[1]], [zone({ isBuy: false, bottom: 108, top: 109 })]), undefined);
});

test('obstacle analysis includes entry overlaps and excludes zones beyond TP, behind entry or on the same side', () => {
  assert.ok(abhiScalpM15FibPathBlock([sell], [zone({ bottom: 99, top: 101 })]));
  for (const candidate of [zone({ bottom: 85, top: 87.5 }), zone({ bottom: 70, top: 80 }),
    zone({ bottom: 101, top: 105 }), zone({ isBuy: false })])
    assert.equal(abhiScalpM15FibPathBlock([sell], [candidate]), undefined);
  assert.equal(abhiScalpM15FibPathBlock([buy], [zone({ isBuy: false, bottom: 112.5, top: 115 })]), undefined);
});

test('obstacle analysis uses only active valid Fib zones available at confirmation', () => {
  for (const candidate of [zone({ active: false }), zone({ status: 'pending' }), zone({ status: 'invalidated' }),
    zone({ fibStatus: undefined }), zone({ fibDeepInvalidatedAt: 1000 }), zone({ startTime: 901 }),
    zone({ activeFromTime: 1801 }), zone({ confirmationTime: 1801 }), zone({ invalidatedAt: 1800 })])
    assert.equal(abhiScalpM15FibPathBlock([sell], [candidate]), undefined);
  for (const confluence of [{ swingFibStatus: 'a-plus' as const }, { dayFibStatus: 'a-plus' as const },
    { h1SwingFibStatus: 'aligned' as const }])
    assert.ok(abhiScalpM15FibPathBlock([sell], [zone({ fibStatus: undefined, ...confluence })]));
});

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/abhi-m15-fib-path-2026-11-25.json', import.meta.url), 'utf8')) as {
  candles: StudyCandles;
  cases: Array<{ time: string; blocked: boolean; signal: Mt5SignalInput; record: VolumeStudyRecord }>;
};

test('real Nov25 setups allow both entries despite opposing Fib obstacles at 06:00/08:30/12:30', () => {
  for (const entry of fixture.cases) {
    assert.equal(abhiScalpM15FibDecision(entry.signal, fixture.candles).status,
      'allowed', entry.time);
    const pair = scalpOneToOnePullbackSignals(entry.record, fixture.candles, entry.record.confirmedAt, 60);
    assert.equal(pair.length, 2, `${entry.time}: opposing Fib zones are handled after entry`);
  }
});

test('future candles and unfinished higher bars cannot change an original entry decision', () => {
  const entry = fixture.cases.find(c => c.time === '06:00')!;
  const asOf = entry.record.confirmedAt;
  const seconds = { M15: 900, H1: 3600, H4: 14400 };
  const truncated: StudyCandles = {}, poisoned: StudyCandles = {};
  for (const tf of ['M15', 'H1', 'H4'] as const) {
    truncated[tf] = fixture.candles[tf]!.filter(c => c.complete !== false && c.time + seconds[tf] <= asOf);
    poisoned[tf] = fixture.candles[tf]!.map(c => c.time + seconds[tf] > asOf
      ? { ...c, high: 100000, low: 1, close: 50000, volume: 999999, complete: true } : c);
  }
  const expected = abhiScalpM15FibDecision(entry.signal, truncated);
  assert.equal(expected.status, 'allowed');
  assert.deepEqual(abhiScalpM15FibDecision(entry.signal, fixture.candles), expected);
  assert.deepEqual(abhiScalpM15FibDecision(entry.signal, poisoned), expected);
});

test('missing history waits instead of admitting a setup, and legacy/other strategies are unchanged', () => {
  const entry = fixture.cases[0];
  assert.equal(abhiScalpM15FibDecision(entry.signal, {}).status, 'unavailable');
  assert.equal(abhiScalpM15FibZones({ M15: fixture.candles.M15 }, entry.record.confirmedAt), undefined);
  assert.deepEqual(scalpOneToOnePullbackSignals(entry.record, { M15: fixture.candles.M15 }, entry.record.confirmedAt, 60), []);
  assert.equal(abhiScalpM15FibDecision({ ...entry.signal, tradeStyle: 'INTRADAY' }, {}).status, 'allowed');
  assert.equal(abhiScalpM15FibDecision({ ...entry.signal, scalpEntry: { ...entry.signal.scalpEntry!, version: 3 } }, {}).status, 'allowed');
});

test('qualified chart entries survive Fib obstacles while broker executions remain separately identifiable', () => {
  const entry = fixture.cases.find(c => c.time === '12:30')!;
  const history = scalpOneToOneChartHistory(entry.record, fixture.candles, entry.record.confirmedAt + 14400);
  const stale = scalpOneToOneChartRecord({ ...entry.record, outcome: 'tp', resolvedAt: entry.record.confirmedAt + 1800 })!;
  assert.ok(stale);
  const options = { marketSymbol: 'XAUUSD', pipSize: .1, requireLtfFib: false,
    timeframeData: {}, qualifyMtf: () => undefined };
  const canonical = buildChartEntryHistory([stale], history.records, options);
  assert.deepEqual(canonical.map(record => record.id).sort(), history.records.map(record => record.id).sort());
  assert.equal(canonical.length, 2);
  assert.equal(selectAccuracyChartEntries(canonical, null, 'M15').length, 2);
  assert.equal(combineJournalTradeSetups(mergeTradeRecordAnnotations(canonical, [{ ...stale, reason: 'Old saved note' }])).length, 1);
  const broker = { ...stale, id: 'MT5:actual-execution', mt5Managed: true, brokerTicket: 123 };
  assert.equal(buildCanonicalTradeRecords([broker], [], options).length, 1);
});
