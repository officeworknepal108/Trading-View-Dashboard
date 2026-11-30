// Offline policy research only. No broker/server imports and no production edits.
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { transformSync } from 'esbuild';
import { analyzeMarketStructure, type StructureCandle } from '../src/services/marketStructure';
import { opposingFibProfitZones } from '../src/services/mt5Automation';
import { buildAlternatingSwingFibs, buildOneHourSwingFibs } from '../src/services/swingFib';
import { applySwingFibConfluence, applyPostChochH1SwingFibConfluence } from '../src/services/swingFibConfluence';
import { buildDayFibs, selectDayFibForTime } from '../src/services/dayFib';
import { applyDayFibConfluence } from '../src/services/dayFibConfluence';
import { isNepalTradingTime } from '../src/services/tradingTime';

const stem = 'reports/abhi-m15-h4-conflict-study-2026-11-30';
const prior = JSON.parse(fs.readFileSync('reports/abhi-reference-comparison-2026-11-30.json', 'utf8'));
const hash = (bytes: Buffer | string) => crypto.createHash('sha256').update(bytes).digest('hex');
for (const [file, expected] of Object.entries(prior.sourceFiles)) assert.equal(hash(fs.readFileSync(file)), expected);
const sourceBytes = fs.readFileSync(prior.source); assert.equal(hash(sourceBytes), prior.sourceSha256);
const sources = JSON.parse(sourceBytes.toString()).candles;
const config = prior.config, workingSourceHash = prior.workingSourceHash;
const initialBalance = prior.startingBalance, riskPercent = prior.setupRiskPercent;
const start = Date.parse('2026-10-07T00:00:00+05:45') / 1000;
const end = Date.parse('2026-11-26T00:00:00+05:45') / 1000;
const day = (t: number) => new Date((t + 20700) * 1000).toISOString().slice(0, 10);
const clock = (t: number) => new Date((t + 20700) * 1000).toISOString().replace('T', ' ').slice(0, 19);
const save = (file: string, value: any) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
const candidates = JSON.parse(fs.readFileSync('reports/abhi-reference-comparison-2026-11-30-after-candidates.json', 'utf8')).candidates;
assert.equal(candidates.length, 87);
const trendFile = `${stem}-trends-${workingSourceHash.slice(0, 16)}.json`;
let trendCache = new Map<number, string>();
try { trendCache = new Map(JSON.parse(fs.readFileSync(trendFile, 'utf8'))); } catch { /* New cache. */ }
function trendAt(time: number): string {
  const at = Math.floor(time / 900) * 900;
  if (trendCache.has(at)) return trendCache.get(at)!;
  // Match the dashboard's M15 structure options and maximum loaded history.
  // A candle is available only after its own close; no forming-bar evidence.
  const closed: StructureCandle[] = sources.M15.filter((c: StructureCandle) => c.complete !== false && c.time + 900 <= at).slice(-5000);
  const trend = closed.length >= 12 ? analyzeMarketStructure(closed, {
    sourceBarSeconds: 900, confirmationBarSeconds: 3600, allowSupplyDemand: false, zoneVisualBars: 30,
  }).trend : 'neutral';
  trendCache.set(at, trend);
  if (trendCache.size % 20 === 0) {
    save(trendFile, [...trendCache]);
    console.log(JSON.stringify({ phase: 'M15-closed-trends', snapshots: trendCache.size, asOf: clock(at) }));
  }
  return trend;
}

// Reuse the complete causal Fib snapshot builder from the previous study.
// Already computed snapshots are shared read-only; new ones go into this report's cache.
const snapshotFile = `${stem}-exit-snapshots-${workingSourceHash.slice(0, 16)}.json`;
const afterSnapshots = new Map<number, any[]>(JSON.parse(fs.readFileSync(
  `reports/abhi-reference-comparison-2026-11-30-after-snapshots-${workingSourceHash.slice(0, 16)}.json`, 'utf8')));
try { for (const [at, rows] of JSON.parse(fs.readFileSync(snapshotFile, 'utf8'))) afterSnapshots.set(at, rows); }
catch { /* New cache. */ }
const previousStudy = fs.readFileSync('reports/abhi-reference-comparison-2026-11-30.ts', 'utf8');
const snapshotSource = previousStudy.slice(previousStudy.indexOf('const analysisCache ='), previousStudy.indexOf('// Reuse the previously reconciled'));
assert.ok(snapshotSource.includes('function afterSnapshot'));
const snapshotBuilder = new Function('sources', 'candidateResults', 'config', 'afterSnapshots', 'snapshotFile',
  'analyzeMarketStructure', 'buildAlternatingSwingFibs', 'buildOneHourSwingFibs', 'applySwingFibConfluence',
  'applyPostChochH1SwingFibConfluence', 'applyDayFibConfluence', 'selectDayFibForTime', 'buildDayFibs',
  'opposingFibProfitZones', 'save', 'clock', `${transformSync(snapshotSource, { loader: 'ts', target: 'es2022' }).code}\nreturn afterSnapshot;`);
const snapshot = snapshotBuilder(sources, { after: { candidates } }, config, afterSnapshots, snapshotFile,
  analyzeMarketStructure, buildAlternatingSwingFibs, buildOneHourSwingFibs, applySwingFibConfluence,
  applyPostChochH1SwingFibConfluence, applyDayFibConfluence, selectDayFibForTime, buildDayFibs,
  opposingFibProfitZones, save, clock);

const engineSource = fs.readFileSync('reports/abhi-current-rules-results-2026-11-29.ts', 'utf8');
assert.equal(hash(engineSource), prior.engineSha256);
let engine = engineSource.slice(engineSource.indexOf('function simulate('), engineSource.indexOf('\nconst results = []'));
const replace = (from: string, to: string) => {
  assert.equal(engine.split(from).length, 2, `Expected one policy injection: ${from}`);
  engine = engine.replace(from, to);
};
replace('function simulate(highFirst: boolean, costPerLot: number)', 'function simulate(highFirst: boolean, costPerLot: number, policy: any)');
replace('oppositePosition: 0 };', 'oppositePosition: 0, m15EntryBlocked: 0, m15PendingCancelled: 0 };');
replace('for (const p of orders) {\n      if (p.status === \'PENDING\') {', `for (const p of orders) {
      const requiredTrend = p.sign === 1 ? 'bullish' : 'bearish';
      if (policy.cancelPending && p.status === 'PENDING' && trendAt(at) !== requiredTrend) {
        p.status = 'CANCELLED'; skipped.m15PendingCancelled++; continue;
      }
      if (p.status === 'PENDING') {`);
replace("if (p.sign * (price - p.target) >= -1e-8) { book(p, p.remaining, p.target, at, 'TP'); continue; }", `if (p.sign * (price - p.target) >= -1e-8) { book(p, p.remaining, p.target, at, 'TP'); continue; }
      if (policy.closeOpen && trendAt(at) !== requiredTrend) {
        book(p, p.remaining, price, at, 'M15 opposite trend'); continue;
      }`);
replace("const direction = setup.signals[0].direction === 'BUY' ? 1 : -1;", `const direction = setup.signals[0].direction === 'BUY' ? 1 : -1;
      if (policy.requireAlignment && trendAt(setup.at) !== (direction === 1 ? 'bullish' : 'bearish')) {
        skipped.m15EntryBlocked++; continue;
      }`);
const quantize = (value: number, up: boolean) => (up ? Math.ceil(value * 100 - 1e-8) : Math.floor(value * 100 + 1e-8)) / 100;
const size = (cash: number, entry: number, stop: number) => Math.floor((cash / (Math.abs(entry - stop) * 100) + 1e-10) * 100) / 100;
const split80 = (volume: number) => {
  const units = Math.round(volume * 100), close = units * .8;
  return Math.abs(close - Math.round(close)) < 1e-8 && close >= 1 && units - close >= 1 ? Math.round(close) / 100 : volume;
};
const createEngine = new Function('sources', 'config', 'start', 'end', 'initialBalance', 'riskPercent',
  'candidates', 'snapshot', 'quantize', 'size', 'split80', 'day', 'clock', 'isNepalTradingTime', 'assert', 'trendAt',
  `${transformSync(engine, { loader: 'ts', target: 'es2022' }).code}\nreturn simulate;`);
const simulate = createEngine(sources, config, start, end, initialBalance, riskPercent, candidates,
  snapshot, quantize, size, split80, day, clock, isNepalTradingTime, assert, trendAt);
const policies = [
  { name: 'current', requireAlignment: false, cancelPending: false, closeOpen: false },
  { name: 'align-at-confirmation', requireAlignment: true, cancelPending: false, closeOpen: false },
  { name: 'cancel-opposed-pending', requireAlignment: false, cancelPending: true, closeOpen: false },
  { name: 'align-and-cancel-pending', requireAlignment: true, cancelPending: true, closeOpen: false },
  { name: 'align-cancel-and-close-open', requireAlignment: true, cancelPending: true, closeOpen: true },
];
const candidateTrends = candidates.map((c: any) => ({ signalNepal: clock(c.signalAt), at: c.at,
  signalAt: c.signalAt, direction: c.signals[0].direction, m15Trend: trendAt(c.at),
  h4Direction: c.signals[0].direction === 'BUY' ? 'bullish' : 'bearish' }));
save(trendFile, [...trendCache]);
console.log(JSON.stringify({ phase: 'candidate-alignment', aligned: candidateTrends.filter((c: any) => c.m15Trend === c.h4Direction).length,
  opposed: candidateTrends.filter((c: any) => c.m15Trend !== c.h4Direction).length }));
const results: any[] = [];
for (const policy of policies) for (const cost of [27, 0]) for (const highFirst of [true, false]) {
  console.log(JSON.stringify({ phase: 'replaying', policy: policy.name, cost, highFirst }));
  const result = simulate(highFirst, cost, policy);
  if (policy.name === 'current') {
    const old = prior.results.find((r: any) => r.variant === 'after' && r.management === 'current-Fib-exits'
      && r.costPerLot === cost && r.model === result.model);
    assert.ok(Math.abs(old.profitDollars - result.profitDollars) < 1e-6);
    assert.equal(old.completedSetups, result.completedSetups);
  }
  const reasons: Record<string, { events: number; cash: number }> = {};
  for (const e of result.events) {
    reasons[e.reason] ??= { events: 0, cash: 0 }; reasons[e.reason].events++; reasons[e.reason].cash += e.cash;
  }
  assert.ok(Math.abs(result.setupsLedger.reduce((n: number, g: any) => n + g.cash, 0) - result.profitDollars) < 1e-6);
  const cohorts: any = {};
  for (const g of result.setupsLedger) {
    if (!g.legs.some((l: any) => l.filledAt !== undefined) || g.legs.some((l: any) => ['OPEN', 'PENDING'].includes(l.status))) continue;
    const c = candidateTrends.find((c: any) => c.signalAt === g.id)!;
    const alignment = c.m15Trend === c.h4Direction ? 'aligned' : 'opposed';
    for (const key of [alignment, `${c.direction}-${alignment}`]) {
      cohorts[key] ??= { setups: 0, wins: 0, losses: 0, cash: 0 };
      cohorts[key].setups++; cohorts[key].wins += Number(g.cash > .005);
      cohorts[key].losses += Number(g.cash < -.005); cohorts[key].cash += g.cash;
    }
  }
  results.push({ policy, reasons, cohorts, tpLegs: reasons.TP?.events ?? 0, slLegs: reasons.SL?.events ?? 0,
    earlyM15Exits: reasons['M15 opposite trend']?.events ?? 0, ...result });
  save(trendFile, [...trendCache]); save(snapshotFile, [...afterSnapshots]);
  console.log(JSON.stringify({ phase: 'result', policy: policy.name, cost, model: result.model,
    setups: result.completedSetups, wins: result.wins, losses: result.losses, winRate: result.winPercent,
    net: result.profitDollars, tp: reasons.TP?.events ?? 0, sl: reasons.SL?.events ?? 0,
    earlyExits: reasons['M15 opposite trend']?.events ?? 0 }));
}
for (const [file, expected] of Object.entries(prior.sourceFiles)) assert.equal(hash(fs.readFileSync(file)), expected);
const report = { generatedUTC: new Date().toISOString(), periodNepal: prior.periodNepal, source: prior.source,
  sourceSha256: prior.sourceSha256, workingSourceHash, initialBalance, setupRiskPercent: riskPercent,
  config, candidateTrends, policies,
  definition: 'M15 trend = dashboard structural trend from at most 5000 completed M15 candles, source 900s and confirmation 3600s. Re-evaluated only after a candle closes. A green candle alone is not a trend change. H4 agreement is the existing entry filter, not a newly tested counter-H4 strategy.',
  methodology: 'Same 87 post-reference-rule candidates and archived M1 paths, fixed risk/entry/SL/TP and current Fib exits. Full account replay for each policy; capacity, lot rounding, pending expiry and compounding recalculated. SL/TP gap protection takes priority over a new trend-exit decision. No production behavior changed.',
  limitations: [...prior.limitations, 'One historical sample and multiple exploratory policies; no out-of-sample validation of the M15 filter.'],
  results };
save(`${stem}.json`, report);
const csv = ['policy,model,costPerLot,completedSetups,wins,losses,winPercent,netProfit,endingBalance,tpLegs,slLegs,earlyM15Exits,entryBlocked,pendingCancelled,realizedDrawdown'];
for (const r of results) csv.push([r.policy.name, r.model, r.costPerLot, r.completedSetups, r.wins,
  r.losses, r.winPercent, r.profitDollars, r.endingBalance, r.tpLegs, r.slLegs, r.earlyM15Exits,
  r.skipped.m15EntryBlocked, r.skipped.m15PendingCancelled, r.maxRealizedDrawdownDollars].join(','));
fs.writeFileSync(`${stem}.csv`, csv.join('\n') + '\n');
console.log(JSON.stringify({ phase: 'complete', results: results.filter(r => r.costPerLot === 27)
  .map(({ events, setupsLedger, ...summary }) => summary) }));
