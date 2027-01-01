import { buildChartPullbackSetups, chartArrowRecordLinks } from '../src/services/chartEntryData';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPullbackChartSetups, buildLiveScalpTableSignals, belongsToPullbackSetup, chartSignalFromRecord, chartSignalFromHistoryFill } from '../src/services/pullbackChartSetup';
import type { ScalpOneToOneChartFill } from '../src/services/scalpOneToOne';
import type { PullbackTableSignal } from '../src/services/pullbackEntryDisplay';
import type { StructureCandle, StructureZone } from '../src/services/marketStructure';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EngulfingAccuracyTable, PullbackSetupRows } from '../src/components/OandaProChart';
import type { JournalTradeRecord } from '../src/components/TradeJournal';
import { retireFibExitedPullbackSetups } from '../src/services/pullbackChartSetup';
import { createFibExitDisplayGate } from '../src/services/tradeOverlayIdentity';
import { scalpHistoryFillDisplays } from '../src/services/scalpChartDisplay';

const first: PullbackTableSignal = { id: 'setup:P10', setupId: 'setup:P10', symbol: 'XAUUSD',
  source: 'ENGULFING', tradeStyle: 'INTRADAY', direction: 'BUY', orderType: 'LIMIT', zoneName: 'TJL1',
  zoneTimeframe: 'M15', signalTimeframe: 'M15', signalAt: 900, calculatedAt: 1800, engulfingType: 'T1',
  entry: 3009, stopLoss: 2990, takeProfit: 3050, riskFree: 3030, riskPips: 190, rewardRisk: 41 / 19,
  expiresAt: 2700, status: 'REJECTED', createdAt: 1800, updatedAt: 1800,
  intradayEntry: { version: 2, leg: 10, riskShare: .6, referenceEntry: 3010,
    nextOpen: 3010, confirmationBody: 10, setupKey: 'setup' } };
const second: PullbackTableSignal = { ...first, id: 'setup:P25', setupId: 'setup:P25',
  entry: 3007.5, riskPips: 175, rewardRisk: 42.5 / 17.5,
  intradayEntry: { ...first.intradayEntry!, leg: 25, riskShare: .4 } };
const candle = (time: number, low: number, high = 3012, open = 3010): StructureCandle =>
  ({ time, open, high, low, close: 3011, complete: true });
const build = (signals: PullbackTableSignal[], bars: StructureCandle[], asOf = 3600) =>
  buildPullbackChartSetups({ signals, candles: { M15: bars }, asOf });

test('Abhi table keeps rejected and executed siblings together when the broker rounds its stop', () => {
  const signals: PullbackTableSignal[] = [first, second].map((s, index) => ({ ...s,
    tradeStyle: 'SCALP_1_1', intradayEntry: undefined, account: 'account-one', server: 'server-one', brokerSymbol: 'GOLD',
    scalpEntry: { ...s.intradayEntry!, version: 4, confirmationClose: 3010, confirmationRange: 20,
      setupKey: 'ABHI_SCALP:900:bullish', riskShare: index === 0 ? .4 : .6 },
    takeProfit: s.entry + (s.entry - s.stopLoss) * 1.25,
    ...(index === 1 ? { status: 'ACTIVE', openedAt: 1800, executionPrice: s.entry,
      initialStopLoss: 2989.995, brokerTicket: 123 } : {}),
  }));
  const before = JSON.stringify(signals);
  const render = (rows: PullbackTableSignal[]) => renderToStaticMarkup(React.createElement(PullbackSetupRows, {
    signals: rows, style: 'SCALP_1_1', asOf: 2700, entryCandles: { M15: [candle(1800, 3007)] }, timeZone: 'UTC',
  }));
  const html = render(signals);
  assert.equal((html.match(/ABHI SCALP LOGIC/g) ?? []).length, 1);
  assert.match(html, /1st ENTRY/); assert.match(html, /2nd ENTRY/);
  assert.match(html, /1st: CHART: Filled.*MT5: Not executed/);
  assert.match(html, /2nd: CHART: Filled.*MT5: Executed/);
  assert.equal(JSON.stringify(signals), before, 'display grouping preserves both broker records');
  const secondary = signals.map(s => ({ ...s, account: 'account-two', initialStopLoss: undefined, status: 'REJECTED' as const,
    openedAt: undefined, executionPrice: undefined, brokerTicket: undefined }));
  assert.equal((render(secondary).match(/ABHI SCALP LOGIC/g) ?? []).length, 1);
  assert.equal((render([...signals, ...secondary]).match(/ABHI SCALP LOGIC/g) ?? []).length, 2,
    'different accounts remain separate');
  const revised = signals.map(s => s.scalpEntry?.leg === 25 ? { ...s, stopLoss: 2980 } : s);
  assert.equal((render(revised).match(/ABHI SCALP LOGIC/g) ?? []).length, 2,
    'different planned stops remain separate');
});

test('Abhi simulated Fib closures reach live and Replay rows without closing rejected broker orders', () => {
  const signals = [first, second].map((s, i) => ({ ...s, tradeStyle: 'SCALP_1_1' as const,
    zoneName: 'Abhi Scalp Logic', intradayEntry: undefined,
    scalpEntry: { ...s.intradayEntry!, version: 4 as const, confirmationClose: 3010, confirmationRange: 20,
      riskShare: i === 0 ? .4 : .6 }, takeProfit: s.entry + (s.entry - s.stopLoss) * 1.25 }));
  const [active] = build(signals, [candle(1800, 3007), candle(2700, 3008)]);
  const fills: ScalpOneToOneChartFill[] = signals.map(s => ({ id: s.id, signal: s, leg: s.scalpEntry.leg,
    outcome: 'closed', trade: { ...active.trade, entry: s.entry, takeProfit: s.takeProfit,
      filledAt: 1800, resolvedAt: 2700, status: 'closed', result: 'closed',
      exitReason: 'FIB_ENGULFING', closePrice: 3020, realizedReturnR: .5,
      exitZone: { id: 'opposing', name: 'Internal QML', timeframe: 'M15', bottom: 3019, top: 3021 } } }));
  const rows = buildLiveScalpTableSignals({ brokerSignals: [], records: [], previews: [], fills, asOf: 3600 });
  const [closed] = build(rows, [candle(1800, 3007), candle(2700, 3008)]);
  assert.equal(closed.trade.result, 'closed'); assert.equal(closed.drawing, false);
  assert.equal(closed.markerText, 'FIB EXIT'); assert.equal(closed.netReturnR, .5);
  assert.ok(closed.legs.every(l => l.outcome === 'closed' && l.exitZone?.name === 'Internal QML'));
  const render = (signals: PullbackTableSignal[], asOf: number, replay: boolean) => renderToStaticMarkup(React.createElement(PullbackSetupRows,
    { signals, asOf, replay, style: 'SCALP_1_1', entryCandles: { M15: [candle(1800, 3007), candle(2700, 3008)] }, timeZone: 'UTC' }));
  assert.doesNotMatch(render(rows, 2700, true), /FIB EXIT|FIB CLOSED/);
  assert.match(render(rows, 3600, true), /REPLAY: FIB EXIT/);
  assert.match(render(rows, 3600, false), /CHART: FIB EXIT.*MT5: Not executed/);
  const rejected = buildLiveScalpTableSignals({ brokerSignals: signals, records: [], previews: [], fills, asOf: 3600 });
  assert.ok(rejected.every(s => s.status === 'REJECTED' && !s.closedAt && !s.realizedReturnR));
  assert.match(render(rejected, 3600, false), /CHART: FIB EXIT.*MT5: Not executed/);
});

test('a chart partial Fib exit shows 80% closed only after the touch candle closes', () => {
  const signal = { ...first, tradeStyle: 'SCALP_1_1' as const, intradayEntry: undefined, scalpEntry: first.intradayEntry };
  const [active] = build([signal], [candle(1800, 3008), candle(2700, 3008)]);
  const fill: ScalpOneToOneChartFill = { id: signal.id, signal, leg: 10, outcome: 'active',
    trade: { ...active.trade, filledAt: 1800, chartFibPartial: { at: 2700, observedAt: 3600, price: 3020, fraction: .8, zoneId: 'fib' } } };
  const row = chartSignalFromHistoryFill(fill)!;
  const render = (asOf: number) => renderToStaticMarkup(React.createElement(PullbackSetupRows, { signals: [row], asOf,
    replay: true, style: 'SCALP_1_1', entryCandles: { M15: [candle(1800, 3008), candle(2700, 3008)] }, timeZone: 'UTC' }));
  assert.doesNotMatch(render(2700), /80% FIB EXIT/);
  assert.match(render(3600), /80% FIB EXIT.*20% REMAINING/);
  assert.equal(row.status, 'SIMULATED'); assert.equal(row.closedAt, undefined);
});

test('intraday rows show their source zone, Fib bands, zone range and engulfing direction', () => {
  const zone: StructureZone = { id: 'intraday-zone', name: 'TJL1', category: 'mg', isBuy: true,
    startTime: 900, endTime: 3600, top: 3015, bottom: 3010, active: true, status: 'valid',
    tapCount: 1, lastTapBarsAgo: 2, fibStatus: 'a-plus', fibBand: '0.5-0.618',
    dayFibStatus: 'a-plus', dayFibBand: '0.71-0.79' };
  const signals = [first, second].map(signal => ({ ...signal, zoneId: zone.id }));
  const options = { signals, style: 'INTRADAY' as const, asOf: 3600,
    entryCandles: { M15: [candle(1800, 3007), candle(2700, 3008)] }, timeZone: 'UTC' as const,
    zoneSources: { M15: [zone] }, pipSize: .1 };
  const html = renderToStaticMarkup(React.createElement(PullbackSetupRows, options));
  assert.match(html, /TJL1/);
  assert.match(html, /TAP 1/);
  assert.match(html, /A\+ FIB 0\.5-0\.618/);
  assert.match(html, /DAY FIB A\+ 0\.71-0\.79/);
  assert.match(html, /3,010\.000 – 3,015\.000/);
  assert.match(html, /50 PIPS/);
  assert.match(html, /T1 BULL/);
  assert.match(html, /CHART: Filled/);
  assert.doesNotMatch(html, /INTRADAY/);
  const missing = renderToStaticMarkup(React.createElement(PullbackSetupRows, { ...options, zoneSources: {} }));
  assert.match(missing, /TJL1/);
  assert.match(missing, /Source zone price range is unavailable/);
  assert.doesNotMatch(missing, /DAY FIB|A\+ FIB|3,010\.000 – 3,015\.000/);
});

test('live Abhi rows retain both proven chart fills after previews expire, without broker execution', () => {
  const signals = [first, second].map(signal => ({ ...signal, tradeStyle: 'SCALP_1_1' as const,
    intradayEntry: undefined, scalpEntry: signal.intradayEntry }));
  const [setup] = build(signals, [candle(1800, 3007), candle(2700, 3008)]);
  const fills: ScalpOneToOneChartFill[] = signals.map(signal => ({
    id: signal.id, setupId: signal.setupId, signal, leg: signal.scalpEntry!.leg, outcome: 'active',
    trade: { ...setup.trade, entry: signal.entry, filledAt: 1800 },
  }));
  const options = { brokerSignals: [], records: [], fills, previews: [], asOf: 5400 };
  const rows = buildLiveScalpTableSignals(options);
  assert.equal(rows.length, 2);
  assert.ok(rows.every(row => row.preview && row.simulatedFill && row.expiresAt < options.asOf));
  const html = renderToStaticMarkup(React.createElement(PullbackSetupRows, {
    signals: rows, style: 'SCALP_1_1', asOf: options.asOf, entryCandles: {}, timeZone: 'UTC',
  }));
  assert.match(html, /SCALP 1:1/);
  assert.match(html, /CHART: Entry filled · outcome uncertain · MT5: Not executed/);
  assert.equal((html.match(/<tr /g) ?? []).length, 2, 'one setup row and its entry details');
  assert.equal(buildLiveScalpTableSignals({ ...options, asOf: 2699 }).length, 0,
    'a forming fill candle cannot create a row');
  const broker = { ...signals[0], status: 'ACTIVE' as const, openedAt: 1900, brokerTicket: 88, entry: 3009.1 };
  const merged = buildLiveScalpTableSignals({ ...options, brokerSignals: [broker], previews: signals });
  assert.equal(merged.length, 2);
  assert.equal(merged.find(row => row.scalpEntry?.leg === 10)?.brokerTicket, 88);
  assert.equal(merged.find(row => row.scalpEntry?.leg === 25)?.preview, true);
  const expired = buildLiveScalpTableSignals({ ...options, fills: [], previews: signals });
  assert.equal(expired.length, 0, 'expired unfilled previews stay absent');
});

test('live chart results retain two-bar expiry without future outcomes or private records', () => {
  const signal = { ...first, tradeStyle: 'SCALP_1_1' as const,
    intradayEntry: undefined, scalpEntry: first.intradayEntry };
  const record: JournalTradeRecord = { id: 'chart-result', symbol: 'XAUUSD', tradeStyle: 'SCALP_1_1',
    source: 'ENGULFING', zoneName: 'Abhi Scalp Logic', zoneTimeframe: 'M15', signalTimeframe: 'M15',
    signalAt: 900, openedAt: 1800, completedAt: 2700, result: 'tp', direction: 'bullish',
    engulfingType: 'T1', entry: signal.entry, stopLoss: signal.stopLoss, takeProfit: signal.takeProfit,
    rewardRisk: signal.rewardRisk, riskPips: signal.riskPips, scalpEntry: signal.scalpEntry };
  const records = [record, { ...record, id: 'MT5:9', brokerTicket: 9 }];
  const options = { brokerSignals: [], records, fills: [], previews: [], asOf: 3600 };
  assert.equal(buildLiveScalpTableSignals(options).length, 1);
  const render = (asOf: number) => renderToStaticMarkup(React.createElement(PullbackSetupRows, {
    signals: buildLiveScalpTableSignals({ ...options, asOf }), style: 'SCALP_1_1', asOf,
    entryCandles: { M15: [1800, 2700, 3600, 4500, 5400, 6300, 7200].map(t => candle(t, 3008)) }, timeZone: 'UTC',
  }));
  assert.doesNotMatch(render(2700), /TP HIT/);
  assert.match(render(3600), /CHART: TP HIT · MT5: Not executed/);
  assert.match(render(5399), /TP HIT/);
  assert.equal(render(5400), '', 'completed chart results leave after two completed bars following the hit');
});

test('Fib closure removes trade boxes while the independent entry-arrow source stays intact', () => {
  const connection = { account: 'a', server: 's', brokerSymbol: 'XAUUSD' };
  const signals = [first, second].map(s => ({ ...s, ...connection, zoneId: 'TJL1-1795757400-3000' }));
  const setups = build(signals, [candle(1800, 3007), candle(2700, 3008)]);
  assert.equal(setups.length, 1);
  const snapshot = JSON.stringify(setups);
  const closed = { ...signals[0], brokerTicket: 77, openedAt: 1800, closedAt: 2800,
    status: 'CLOSED', exitReason: 'FIB_TOUCH' };
  const gate = createFibExitDisplayGate({ connection, signals: [closed], positions: [], asOf: 3600 });
  assert.deepEqual(retireFibExitedPullbackSetups(setups, gate), []);
  assert.equal(setups[0].markerTime, 1800, 'closure cannot delete the independent entry arrow');
  assert.equal(JSON.stringify(setups), snapshot);
  const partial = createFibExitDisplayGate({ connection, signals: [closed,
    { ...signals[1], brokerTicket: 78, status: 'ACTIVE' }], positions: [{ ticket: 78 }], asOf: 3600 });
  const [remaining] = retireFibExitedPullbackSetups(setups, partial);
  assert.deepEqual(remaining.legs.map(l => l.leg), [25]);
  assert.equal(remaining.trade.entry, second.entry);
  assert.equal(remaining.markerTime, 1800);
});

test('a later chart-only setup from a Fib-closed zone loses its boxes but keeps independent arrows', () => {
  const connection = { account: 'a', server: 's', brokerSymbol: 'XAUUSD' };
  const zoneId = 'TJL1-1795757400-3000';
  const closed = { ...first, ...connection, zoneId, brokerTicket: 77,
    openedAt: 1800, closedAt: 2800, status: 'CLOSED', exitReason: 'FIB_TOUCH' };
  const laterSignals = [first, second].map(signal => ({ ...signal, zoneId, signalAt: 3600,
    calculatedAt: 4500, expiresAt: 5400, createdAt: 4500, updatedAt: 4500 }));
  const later = build(laterSignals, [candle(4500, 3007)], 5400);
  assert.equal(later.length, 1);
  assert.equal(later[0].drawing, true);
  assert.equal(later[0].markerTime, 4500);
  const gate = createFibExitDisplayGate({ connection, signals: [closed], positions: [], asOf: 5400 });
  assert.deepEqual(retireFibExitedPullbackSetups(later, gate), []);
  assert.equal(later[0].drawing, true, 'saved research history remains unchanged');
  assert.equal(later[0].markerTime, 4500, 'the original chart setup still supplies its arrow');
});

test('SL/TP closure retires only completed drawing legs, preserving the remaining position and arrow', () => {
  const [setup] = build([first, second], [candle(1800, 3007), candle(2700, 3008)]);
  const gate = createFibExitDisplayGate({ signals: [], positions: [], connection: {}, asOf: 3600 });
  for (const outcome of ['tp', 'sl'] as const) {
    const partial = { ...setup, legs: setup.legs.map(leg => leg.leg === 10 ? { ...leg, outcome } : leg) };
    const [drawing] = retireFibExitedPullbackSetups([partial], gate);
    assert.deepEqual(drawing.legs.map(leg => leg.leg), [25]);
    assert.equal(drawing.trade.entry, second.entry);
    assert.equal(partial.markerTime, 1800);
    const closed = { ...setup, legs: setup.legs.map(leg => ({ ...leg, outcome })) };
    assert.deepEqual(retireFibExitedPullbackSetups([closed], gate), []);
    const stillOpen = { ...closed, legs: closed.legs.map(leg => ({ ...leg, brokerRunning: true })) };
    assert.equal(retireFibExitedPullbackSetups([stillOpen], gate)[0].legs.length, 2,
      'chart prices cannot hide confirmed open broker positions');
  }
});

test('an old uncertain chart fill cannot remain an active table row, but its entry arrow remains', () => {
  const signal = { ...first, tradeStyle: 'SCALP_1_1' as const,
    intradayEntry: undefined, scalpEntry: first.intradayEntry };
  const [setup] = build([signal], [candle(1800, 3007), candle(2700, 3008)]);
  const fill: ScalpOneToOneChartFill = { id: 'uncertain', signal, setupId: signal.setupId,
    leg: 10, outcome: 'uncertain', trade: { ...setup.trade, filledAt: 1800 } };
  const signals = buildLiveScalpTableSignals({ brokerSignals: [], records: [], fills: [fill], previews: [], asOf: 5400 });
  const html = renderToStaticMarkup(React.createElement(PullbackSetupRows, {
    signals, style: 'SCALP_1_1', asOf: 5400, entryCandles: {}, timeZone: 'UTC',
  }));
  assert.equal(html, '');
  assert.equal(fill.trade.filledAt, 1800, 'saved fill evidence is preserved');
  assert.equal(scalpHistoryFillDisplays([fill], 5400).length, 1, 'the independent arrow still appears');
});

test('completed SL/TP entry arrows remain long after trade drawings and table results expire', () => {
  for (const outcome of ['sl', 'tp'] as const) {
    const [setup] = build([first, second], [candle(1800, 3007), candle(2700, 3008)]);
    const fill: ScalpOneToOneChartFill = { id: `arrow-${outcome}`, leg: 10, outcome,
      trade: { ...setup.trade, result: outcome, status: outcome === 'tp' ? 'tp-hit' : 'sl-hit',
        filledAt: 1800, resolvedAt: 2700 } };
    const arrows = scalpHistoryFillDisplays([fill], 27000);
    assert.equal(arrows.length, 1);
    assert.equal(arrows[0].markerTime, 1800);
    assert.match(arrows[0].markerText, new RegExp(outcome.toUpperCase()));
  }
});

test('accuracy links both pullback legs to one rendered chart arrow and excludes broker history', () => {
  const [setup] = build([first, second], [candle(1800, 3007), candle(2700, 3008)]);
  const records = [{ id: first.id }, { id: second.id }, { id: 'MT5:77', brokerTicket: 77 }];
  const arrows = [{ id: setup.id, memberIds: setup.memberIds }, { id: 'MT5:77' }];
  const before = JSON.stringify(records);
  const links = chartArrowRecordLinks(arrows, records);
  assert.deepEqual([...links.keys()].sort(), [first.id, second.id].sort());
  assert.equal(new Set([...links.values()].flatMap(ids => [...ids])).size, 1,
    'the arrow count represents the actual grouped marker, not the two filled entries');
  assert.equal(chartArrowRecordLinks(arrows, [records[1]]).get(second.id)?.has(setup.id), true,
    'a result filter retaining one leg still links it to the same visible arrow');
  assert.equal(chartArrowRecordLinks([], records).size, 0, 'no ARROW label when no marker is rendered');
  assert.equal(JSON.stringify(records), before, 'journal records are never rewritten by display mapping');
  const completed: JournalTradeRecord[] = [first, second].map(signal => ({
    id: signal.id, symbol: 'XAUUSD', zoneName: signal.zoneName, zoneTimeframe: signal.zoneTimeframe,
    source: 'ENGULFING', tradeStyle: 'INTRADAY', signalTimeframe: signal.signalTimeframe,
    signalAt: signal.signalAt, openedAt: 1800, completedAt: 2700, result: 'tp', direction: 'bullish',
    engulfingType: signal.engulfingType, entry: signal.entry, stopLoss: signal.stopLoss,
    takeProfit: signal.takeProfit, riskPips: signal.riskPips, rewardRisk: signal.rewardRisk,
    intradayEntry: signal.intradayEntry,
  }));
  const html = renderToStaticMarkup(React.createElement(EngulfingAccuracyTable, {
    records: completed, allRecords: completed, mt5Records: [], entryArrows: arrows,
    timeframe: 'M15', showAllTrades: true, historyAsOf: 3600, timeZone: 'UTC', marketSymbol: 'XAUUSD',
    entryArrowsVisible: true, selectedStrategies: ['INTRADAY'], onStrategiesChange: () => {}, onClose: () => {},
  }));
  assert.match(html, /trade accuracy · 1 setup · 1 arrow/);
  assert.equal((html.match(/>ARROW</g) ?? []).length, 1, 'the combined accuracy setup links both filled legs to one chart marker');
});

for (const style of ['INTRADAY', 'SCALP_1_1'] as const) test(`${style}: one setup anchored to first fill with two distinct entries and fixed exits`, () => {
  const signals = [first, second].map(s => style === 'INTRADAY' ? s : ({ ...s, tradeStyle: style,
    scalpEntry: s.intradayEntry, intradayEntry: undefined }));
  const setups = build(signals, [candle(1800, 3007), candle(2700, 3008)]);
  assert.equal(setups.length, 1);
  const [setup] = setups;
  assert.equal(setup.trade.entry, 3009); assert.equal(setup.trade.calculatedAt, 1800);
  assert.equal(setup.trade.stopLoss, 2990); assert.equal(setup.trade.takeProfit, 3050);
  assert.deepEqual(setup.legs.map(s => s.entry), [3009, 3007.5]);
  assert.deepEqual(setup.legs.map(s => s.riskPips), [190, 175]);
  assert.deepEqual(setup.legs.map(s => s.filled), [true, true]);
  assert.deepEqual(setup.legs.map(s => s.executed), [false, false]);
  assert.equal(setup.markerTime, 1800); assert.equal(setup.markerText, ''); assert.equal(setup.drawing, true);
  assert.ok(belongsToPullbackSetup(setup, { ...setup.trade, entry: 3007.5 }, style));
});

test('only first entry fills; sibling remains not filled after its window expires', () => {
  const [setup] = build([first, second], [candle(1800, 3008), candle(2700, 3006)]);
  assert.deepEqual(setup.legs.map(s => s.filled), [true, false]);
  assert.equal(setup.legs[1].uncertain, false);
  assert.equal(setup.markerTime, 1800); assert.equal(setup.drawing, true);
});

test('completed setup keeps one historical TP arrow while removing the drawing', () => {
  const bars = [candle(1800, 3007), candle(2700, 3008, 3051)];
  const [closed] = build([second, first], bars);
  assert.equal(closed.markerText, 'TP'); assert.equal(closed.drawing, false);
  assert.equal(closed.markerTime, 1800); assert.equal(closed.alwaysVisible, false);
  const [replay] = build([first, second], bars, 2700);
  assert.equal(replay.markerText, ''); assert.equal(replay.drawing, true);
});

test('SL result labels the single arrow without retaining the risk box', () => {
  const [setup] = build([first, second], [candle(1800, 3007), candle(2700, 2989)]);
  assert.equal(setup.markerText, 'SL'); assert.equal(setup.drawing, false);
});

test('original TP reached at the opening before either limit cancels the drawing and arrow', () => {
  const [setup] = build([first, second], [candle(1800, 3050, 3052, 3051)], 2700);
  assert.equal(setup.markerTime, undefined); assert.equal(setup.drawing, false);
});

test('moving a broker SL to breakeven does not move the original shared display stop', () => {
  const [setup] = build([{ ...first, stopLoss: 3009, initialStopLoss: 2990, brokerTicket: 123 }], [candle(1800, 3008)]);
  assert.equal(setup.trade.stopLoss, 2990); assert.equal(setup.legs[0].riskPips, 190);
  assert.ok(belongsToPullbackSetup(setup, { ...setup.trade, stopLoss: 3009 }, undefined, { id: 'MT5:123' }),
    'the known broker position must use the shared drawing even after its live SL moves');
  assert.equal(belongsToPullbackSetup(setup, { ...setup.trade, stopLoss: 3009 }, undefined, { id: 'MT5:999' }), false);
});

test('no entry arrow before confirmed fill, or for an expired unfilled setup', () => {
  const bars = [candle(1800, 3010), candle(2700, 3007)];
  const [pending] = build([first, second], bars, 2000);
  assert.equal(pending.markerTime, undefined); assert.equal(pending.drawing, true);
  const [expired] = build([first, second], bars);
  assert.equal(expired.markerTime, undefined); assert.equal(expired.drawing, false);
});

test('missing sibling plan is reconstructed without claiming a broker execution or a fill', () => {
  const [setup] = build([{ ...first, status: 'ACTIVE', openedAt: 1850 }], []);
  assert.deepEqual(setup.legs.map(s => s.entry), [3009, 3007.5]);
  assert.deepEqual(setup.legs.map(s => s.executed), [true, false]);
  assert.deepEqual(setup.legs.map(s => s.filled), [true, false]);
  assert.equal(setup.legs[1].uncertain, true);
  assert.equal(setup.trade.calculatedAt, 1850);
});

test('separate setups and exits never merge even on the same candle', () => {
  const other = { ...first, intradayEntry: { ...first.intradayEntry!, setupKey: 'different' } };
  assert.equal(build([first, second, other], [candle(1800, 3007)]).length, 2);
  assert.equal(build([first, { ...second, takeProfit: 3040 }], [candle(1800, 3007)]).length, 2);
});

test('selected account filters stale broker signals', () => {
  const setups = buildPullbackChartSetups({ signals: [{ ...first, account: 'other' }],
    candles: { M15: [candle(1800, 3007)] }, asOf: 3600, context: { account: 'current' } });
  assert.equal(setups.length, 0);
});

test('saved simulation remains chart only and a future close does not leak into replay', () => {
  const signal = chartSignalFromRecord({ id: first.id, setupId: first.setupId, symbol: 'XAUUSD',
    source: 'ENGULFING', tradeStyle: 'INTRADAY', zoneName: 'TJL1', zoneTimeframe: 'M15',
    signalTimeframe: 'M15', signalAt: 900, engulfingType: 'T1', direction: 'bullish',
    entry: 3009, stopLoss: 2990, takeProfit: 3050, riskPips: 190, rewardRisk: 41 / 19,
    intradayEntry: first.intradayEntry, result: 'tp', openedAt: 1800, completedAt: 5000 })!;
  const [setup] = build([signal], [], 3000);
  assert.equal(setup.legs[0].filled, true); assert.equal(setup.legs[0].executed, false);
  assert.equal(setup.markerText, ''); assert.equal(setup.drawing, false, 'old fill proof cannot establish a currently running trade without candles');
});

test('Abhi 3572.665 retains bounded SL/TP references through gaps without claiming execution or an exit', () => {
  const start = Date.parse('2026-12-31T21:00:00Z') / 1000;
  const signals: PullbackTableSignal[] = [first, second].map((s, i) => ({ ...s,
    tradeStyle: 'SCALP_1_1', intradayEntry: undefined, direction: 'SELL',
    signalAt: start - 900, calculatedAt: start, expiresAt: start + 3600,
    createdAt: start, updatedAt: start,
    entry: i === 0 ? 3573.189 : 3573.998, stopLoss: 3582.025,
    takeProfit: i === 0 ? 3562.144 : 3563.963,
    scalpEntry: { version: 4, leg: i === 0 ? 10 : 25, riskShare: i === 0 ? .4 : .6,
      referenceEntry: 3572.665, nextOpen: 3572.65, confirmationClose: 3572.65,
      confirmationBody: 5.395, confirmationRange: 7, setupKey: 'ABHI_SCALP:3572.665' },
  }));
  const bar: StructureCandle = { time: start, open: 3572.665, high: 3574.5,
    low: 3571, close: 3572.8, complete: true };
  const before = JSON.stringify(signals);
  for (const bars of [[bar], [bar, { ...bar, time: start + 1800 }]]) {
    const [setup] = build(signals, bars, start + 21600);
    assert.equal(setup.drawing, true);
    assert.equal(setup.drawingEndAt, start, 'stop at the last candle before missing history');
    assert.equal(setup.referenceOnly, true);
    assert.equal(setup.alwaysVisible, false);
    assert.match(setup.label, /OUTCOME UNCONFIRMED/);
    assert.equal(setup.trade.result, undefined);
    assert.equal(setup.trade.resolvedAt, undefined, 'the drawing boundary is not an exit');
    assert.deepEqual(setup.legs.map(s => s.executed), [false, false]);
    assert.deepEqual(setup.legs.map(s => s.filled), [true, true]);
    assert.deepEqual(setup.legs.map(s => s.takeProfit), [3562.144, 3563.963]);
    const [retained] = retireFibExitedPullbackSetups([setup], createFibExitDisplayGate({
      signals: [], positions: [], connection: {}, asOf: start + 21600,
    }));
    assert.equal(retained.drawingEndAt, start);
  }
  const history = signals.map(s => ({ ...s, preview: true, simulatedFill: true, openedAt: start,
    chartEvidence: { observedAt: start + 900, outcome: 'uncertain' as const } }));
  const [historyOnly] = build(history, [], start + 21600);
  assert.equal(historyOnly.drawing, true, 'saved chart fill evidence keeps its original levels visible');
  assert.equal(historyOnly.drawingEndAt, start);
  assert.equal(historyOnly.referenceOnly, true);
  assert.ok(historyOnly.legs.every(leg => !leg.executed && leg.outcome === undefined));
  const [resumed] = build(signals, [bar, { ...bar, time: start + 900 }], start + 1800);
  assert.equal(resumed.drawing, true);
  assert.equal(resumed.drawingEndAt, undefined);
  assert.equal(resumed.referenceOnly, false);
  const [closed] = build(signals, [bar, { ...bar, time: start + 900, low: 3561 }], start + 1800);
  assert.equal(closed.trade.result, 'tp');
  assert.equal(closed.drawing, false);
  assert.equal(closed.drawingEndAt, undefined);
  assert.equal(JSON.stringify(signals), before);
});

test('old fills survive data gaps as arrows without creating chart-wide active boxes', () => {
  const gap = [candle(1800, 3007), candle(5400, 3007)];
  const [missingMiddle] = build([first, second], gap, 6300);
  assert.deepEqual(missingMiddle.legs.map(s => s.filled), [true, true]);
  assert.equal(missingMiddle.markerTime, 1800);
  assert.equal(missingMiddle.markerText, '', 'unknown exit must not become TP or SL');
  assert.equal(missingMiddle.drawing, false); assert.equal(missingMiddle.alwaysVisible, false);
  const [staleTail] = build([first, second], [candle(1800, 3007)], 100000);
  assert.equal(staleTail.markerTime, 1800); assert.equal(staleTail.drawing, false);
  const html = renderToStaticMarkup(React.createElement(PullbackSetupRows, {
    signals: [first, second], style: 'INTRADAY', asOf: 6300,
    entryCandles: { M15: gap }, timeZone: 'UTC',
  }));
  assert.match(html, /Entry filled · outcome uncertain/);
  assert.doesNotMatch(html, /CHART: Filled|TP HIT|SL HIT/);
});

for (const style of ['INTRADAY', 'SCALP_1_1'] as const) test(`${style}: Christmas exits retire drawings and table rows`, () => {
  const start = Date.parse('2026-12-24T18:30:00Z') / 1000;
  const reopen = Date.parse('2026-12-27T23:00:00Z') / 1000;
  const signals = [first, second].map(s => ({ ...s, tradeStyle: style,
    calculatedAt: start, signalAt: start - 900, expiresAt: start + 900,
    ...(style === 'SCALP_1_1' ? { intradayEntry: undefined,
      scalpEntry: { ...s.intradayEntry!, version: 4 as const, confirmationClose: 3010 } } : {}),
  }));
  const bars = [candle(start, 3007), candle(reopen, 3008, 3051),
    candle(reopen + 900, 3008), candle(reopen + 1800, 3008)];
  const [closed] = build(signals, bars, reopen + 900);
  assert.equal(closed.trade.result, 'tp');
  assert.equal(closed.trade.resolvedAt, reopen);
  assert.equal(closed.drawing, false);
  assert.ok(closed.legs.every(leg => !leg.executed && leg.chartOutcome === 'tp'));
  const render = (asOf: number) => renderToStaticMarkup(React.createElement(PullbackSetupRows, {
    signals, style, asOf, entryCandles: { M15: bars }, timeZone: 'UTC',
  }));
  assert.match(render(reopen + 900), /CHART: TP HIT · MT5: Not executed/);
  assert.match(render(reopen + 2699), /TP HIT/);
  assert.equal(render(reopen + 2700), '', 'remove the result after two completed candles following the exit');
});

for (const date of ['2026-11-16T21:45:00Z', '2026-07-13T20:45:00Z']) {
  test(`filled sell resolves after the New York gold break (${date})`, () => {
    const start = Date.parse(date) / 1000;
    const signals = [first, second].map((signal, index) => ({ ...signal,
      direction: 'SELL' as const, signalAt: start - 900, calculatedAt: start, expiresAt: start + 900,
      entry: index === 0 ? 3874.1855 : 3874.89875, stopLoss: 3890.955, takeProfit: 3839.22,
    }));
    const bars: StructureCandle[] = [
      { time: start, open: 3873.71, high: 3876.005, low: 3863.84, close: 3865.105, complete: true },
      { time: start + 4500, open: 3865, high: 3870, low: 3836.96, close: 3846.49, complete: true },
    ];
    const [closed] = build(signals, bars, start + 5400);
    assert.equal(closed.trade.result, 'tp');
    assert.equal(closed.trade.resolvedAt, start + 4500);
    assert.deepEqual(closed.legs.map(leg => leg.chartOutcome), ['tp', 'tp']);
    assert.equal(closed.drawing, false);
    assert.equal(closed.markerText, 'TP');
    assert.equal(build(signals, bars, start + 4500)[0].trade.result, undefined,
      'a future completed candle must not leak into replay');

    const stopped = build(signals, [bars[0], { ...bars[1], high: 3891, low: 3860 }], start + 5400)[0];
    assert.equal(stopped.trade.result, 'sl');

    const missingTradingBar = build(signals, [bars[0], { ...bars[1], time: start + 5400 }], start + 6300)[0];
    assert.equal(missingTradingBar.trade.result, undefined, 'missing open-session candles remain uncertain');
    const pending = build(signals, [{ ...bars[0], high: 3874 }, bars[1]], start + 5400)[0];
    assert.equal(pending.chartFilled, false, 'the closure cannot prove a pending entry filled');
  });
}

test('a matched open broker position retains its drawing when chart candles are missing', () => {
  const signal = { ...first, status: 'ACTIVE' as const, brokerTicket: 123, brokerSymbol: 'GOLD', openedAt: 1850 };
  const position = { ticket: 123, symbol: 'GOLD', direction: 'BUY' as const, volume: .01, priceOpen: 3009,
    priceCurrent: 3010, stopLoss: 2990, takeProfit: 3050, profit: 1, swap: 0, openedAt: 1850 };
  const options = { signals: [signal], candles: {}, asOf: 100000, context: { brokerSymbol: 'GOLD' } };
  assert.equal(buildPullbackChartSetups({ ...options, positions: [position] })[0].drawing, true);
  assert.equal(buildPullbackChartSetups({ ...options, positions: [{ ...position, ticket: 999 }] })[0].drawing, false);
});

test('known historical TP/SL survives conversion, reload and missing candle history', () => {
  for (const outcome of ['tp', 'sl'] as const) {
    const active = build([first], [candle(1800, 3008)], 2700)[0];
    const signal = { ...first, tradeStyle: 'SCALP_1_1' as const, intradayEntry: undefined, scalpEntry: first.intradayEntry };
    const fill: ScalpOneToOneChartFill = { id: 'old-fill', signal, setupId: signal.setupId, leg: 10, outcome,
      trade: { ...active.trade, filledAt: 1800, resolvedAt: 2700, result: outcome,
        status: outcome === 'tp' ? 'tp-hit' : 'sl-hit' } };
    const evidence = chartSignalFromHistoryFill(fill)!;
    const [completed] = build([evidence], [], 100000);
    assert.equal(completed.markerTime, 1800); assert.equal(completed.markerText, outcome.toUpperCase());
    assert.equal(completed.drawing, false); assert.equal(completed.legs[0].executed, false);
    const [withRejection] = build([evidence, { ...signal, status: 'REJECTED' }], [], 100000);
    assert.equal(withRejection.markerText, outcome.toUpperCase(), 'broker rejection must not erase chart result evidence');
    assert.equal(withRejection.drawing, false); assert.equal(withRejection.legs[0].executed, false);
    const [beforeExitClose] = build([evidence], [], 3000);
    assert.equal(beforeExitClose.markerText, '', 'future exit candle must not leak into replay');
    const [beforeFillClose] = build([evidence], [], 2000);
    assert.equal(beforeFillClose.markerTime, undefined, 'an unfinished historical fill candle must not create an arrow');
  }
});


for (const style of ['INTRADAY', 'SCALP_1_1'] as const) test(`${style}: chart arrows and both entry legs cannot be overridden by broker records`, () => {
  const signals = [first, second].map(s => style === 'INTRADAY' ? s : ({ ...s, tradeStyle: style,
    scalpEntry: s.intradayEntry, intradayEntry: undefined }));
  const broker = signals.map((s, i) => ({ ...s, id: `MT5:${i + 1}`, brokerTicket: i + 1,
    status: 'SL' as const, openedAt: 1800, closedAt: 2700 }));
  for (const bars of [[candle(1800, 3008)], [candle(1800, 3007), candle(2700, 3008, 3051)],
    [candle(1800, 3007), candle(2700, 2989)]]) for (const asOf of [1800, 2700, 3600]) {
    const client = buildChartPullbackSetups({ signals, candles: { M15: bars }, asOf });
    const admin = buildChartPullbackSetups({ signals: [...signals, ...broker], candles: { M15: bars }, asOf,
      context: { account: 'private', server: 'private', brokerSymbol: 'XAUUSD' } });
    assert.deepEqual(admin, client);
    for (const setup of client) assert.ok(setup.legs.every(leg => !leg.executed));
  }
});
