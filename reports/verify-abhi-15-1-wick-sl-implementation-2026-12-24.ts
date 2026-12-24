// Production-planner parity against the approved, independently audited SL study.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { goldScalpingEntryLevels, goldScalpingSetupWick } from '../src/services/goldScalping';
import type { StructureCandle, StructureZone } from '../src/services/marketStructure';
import type { EngulfingTradeSignal } from '../src/services/tradeLevels';

const approved = JSON.parse(fs.readFileSync('reports/abhi-15-1-zone-visit-sl-2026-12-24.json', 'utf8'));
const raw = fs.readFileSync(approved.method.source, 'utf8');
assert.equal(crypto.createHash('sha256').update(raw).digest('hex'), approved.method.sourceSHA256);
const until = Date.parse(approved.method.untilExclusiveUTC) / 1000;
const bars = [...new Map<number, StructureCandle>((JSON.parse(raw).candles.M1 as StructureCandle[])
  .filter(b => b.complete !== false && b.time + 60 <= until).map(b => [b.time, b])).values()]
  .sort((a, b) => a.time - b.time);
const near = (a: number, b: number, label: string) => assert.ok(Math.abs(a - b) < 1e-7, `${label}: ${a} != ${b}`);
const evidence = [];
for (const r of approved.candidatesByMode.CURRENT_VISIT_WICKS) {
  const zone: StructureZone = { id: r.zoneKey.slice(4), name: r.zoneName, category: r.zoneCategory,
    isBuy: r.sign === 1, bottom: r.zoneBottom, top: r.zoneTop, startTime: r.zoneStart,
    activeFromTime: r.zoneActivated, endTime: r.plannedAt + 900, active: true, status: 'valid',
    ...(r.fibConfluence ? { fibStatus: 'a-plus' as const, fibBand: '0.5-0.618' as const,
      fibSourceTime: r.zoneStart, fibZeroTime: r.zoneStart } : {}) };
  const opposing: StructureZone[] = r.opposingEvidence.map((z: any) => ({ ...z,
    name: z.id.startsWith('Internal') ? 'Internal TJL1' : 'TJL1',
    category: z.id.startsWith('Internal') ? 'internal' : 'mg', endTime: r.plannedAt + 900,
    isBuy: r.sign !== 1, active: true, status: 'valid' }));
  const next = bars.find(b => b.time === r.plannedAt)!;
  assert.ok(next);
  const known = [...bars.filter(b => b.time < r.plannedAt),
    { ...next, high: next.open, low: next.open, close: next.open, complete: false }];
  const signal: EngulfingTradeSignal = { time: r.signalAt, timeframe: 'M1', type: r.engulfingType,
    candleCount: r.pattern.length, direction: r.sign === 1 ? 'bullish' : 'bearish', choch: r.choch };
  const wick = goldScalpingSetupWick(zone, known, signal)!;
  assert.ok(wick, r.id);
  near(wick.price, r.slRange.wick, 'wick');
  assert.equal(wick.time, r.slRange.extremeTime);
  assert.equal(wick.rangeStartTime, r.slRange.startTime);
  assert.equal(wick.rangeEndTime, r.signalAt);
  assert.equal(wick.candleCount, r.slRange.count);
  const trade = goldScalpingEntryLevels(zone, 'M15', known, signal, 'STAGED_1R_3R_ZONE',
    { opposingZones: opposing, h1Zones: [] })!;
  assert.ok(trade, r.id);
  near(trade.entry, r.entry, 'entry'); near(trade.stopLoss, r.stop, 'SL');
  near(trade.takeProfit, r.target, 'target'); near(trade.riskPips, r.riskPips, 'pips');
  near(trade.zoneRiskMultiplier!, r.multiplier, 'risk allocation');
  assert.equal(trade.zoneTarget?.id, r.zoneTarget.id);
  assert.equal(trade.pendingAtCreation, r.orderType === 'LIMIT');
  assert.ok(trade.riskPips <= 50 + 1e-8);
  evidence.push({ id: r.id, entry: trade.entry, stopLoss: trade.stopLoss, riskPips: trade.riskPips,
    target: trade.takeProfit, wick: wick.price, wickTime: wick.time, rangeStart: wick.rangeStartTime });
}
assert.equal(evidence.length, 11);
const result = { passed: true, candidatesChecked: evidence.length,
  productionPlannerMatchesApprovedBacktest: true, nextOpenOnlyAtPlanning: true, evidence };
fs.writeFileSync('reports/abhi-15-1-wick-sl-implementation-verification-2026-12-24.json', JSON.stringify(result, null, 2));
console.log('PASS: production SL ranges, limit entries, risk sizing and opposing targets match all 11 approved backtest candidates.');
