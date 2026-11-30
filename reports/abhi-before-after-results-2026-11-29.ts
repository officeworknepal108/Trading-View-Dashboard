// Offline comparison of historical Git source. No server imports or trading calls.
// Prepare the baseline using git archive 095d83d src package.json in the temp folder below.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { transformSync } from 'esbuild';
import { runVolumeStudy } from '../src/services/volumeEngulfingStudy';
import { scalpOneToOnePullbackSignals } from '../src/services/scalpOneToOne';
import { detectEngulfingPatternAt } from '../src/services/marketStructure';
import { isNepalTradingTime } from '../src/services/tradingTime';

const stem = 'reports/abhi-before-after-results-2026-11-29';
const reference = JSON.parse(fs.readFileSync('reports/abhi-current-rules-results-2026-11-29.json', 'utf8'));
const sourceBytes = fs.readFileSync(reference.source);
const sourceHash = crypto.createHash('sha256').update(sourceBytes).digest('hex');
assert.equal(sourceHash, reference.sourceSha256);
const sources = JSON.parse(sourceBytes.toString()).candles;
const beforeCommit = '095d83da8f4c011a84ab623ffd2c02a9dd69b875';
const afterCommit = '9ab15a7fc29ca49adadef5d1740110db15cb911b';
const baselineRoot = path.join(os.tmpdir(), 'codex-abhi-before-after-095d83d');
const oldStudy = await import(pathToFileURL(path.join(baselineRoot, 'src/services/volumeEngulfingStudy.ts')).href);
const oldScalp = await import(pathToFileURL(path.join(baselineRoot, 'src/services/scalpOneToOne.ts')).href);
const oldStructure = await import(pathToFileURL(path.join(baselineRoot, 'src/services/marketStructure.ts')).href);
const invalidSell = [
  { time: 1, open: 10, high: 13, low: 9, close: 12, complete: true },
  { time: 2, open: 12, high: 14, low: 7.5, close: 11, complete: true },
  { time: 3, open: 11, high: 11.2, low: 8, close: 8.5, complete: true },
];
assert.equal(oldStructure.detectEngulfingPatternAt(invalidSell, 2)?.type, 'T2');
assert.equal(detectEngulfingPatternAt(invalidSell, 2), undefined);

const start = Date.parse('2026-10-07T00:00:00+05:45') / 1000;
const end = Date.parse('2026-11-26T00:00:00+05:45') / 1000;
const initialBalance = reference.startingBalance, riskPercent = reference.setupRiskPercent;
const config = { maximumOpenTrades: reference.maximumBrokerTickets,
  maximumDailyLossPercent: reference.maximumDailyLossPercent, tradingTimeEnabled: false };
const day = (t: number) => new Date((t + 20700) * 1000).toISOString().slice(0, 10);
const clock = (t: number) => new Date((t + 20700) * 1000).toISOString().replace('T', ' ').slice(0, 19);
const cutoff = Math.min(sources.M1.at(-1).time + 60, sources.M15.at(-1).time + 900);
const lookback = sources.M15.filter((c: any) => c.time >= start && c.time + 900 <= cutoff).length;

const candidateResults: any = {};
for (const variant of ['before', 'after']) {
  const cacheFile = `${stem}-${variant}-candidates.json`;
  let cache: any;
  try { cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); } catch { /* First run. */ }
  if (cache?.sourceHash === sourceHash && cache?.commit === (variant === 'before' ? beforeCommit : afterCommit)) {
    candidateResults[variant] = cache;
    console.log(JSON.stringify({ phase: 'candidate-cache', variant, setups: cache.candidates.length }));
    continue;
  }
  const runStudy = variant === 'before' ? oldStudy.runVolumeStudy : runVolumeStudy;
  const buildSignals = variant === 'before' ? oldScalp.scalpOneToOnePullbackSignals : scalpOneToOnePullbackSignals;
  console.log(JSON.stringify({ phase: 'qualifying', variant, lookback }));
  let last = -500;
  const study = runStudy({ symbol: 'XAUUSD', timeframe: 'M15', biasTimeframe: 'H4',
    h4EmaFilter: true, h1TrendlineFilter: true, cutoff, lookback, candles: sources }, (done: number, total: number) => {
    if (done - last >= 500) { console.log(JSON.stringify({ phase: 'qualification', variant, done, total })); last = done; }
  });
  const candidates = study.records.filter((r: any) => r.signal.time >= start && r.confirmedAt < end)
    .flatMap((r: any) => {
      const signals = buildSignals(r, sources, r.confirmedAt, 60);
      return signals.length ? [{ at: r.confirmedAt, signalAt: r.signal.time, signals }] : [];
    }).sort((a: any, b: any) => a.at - b.at);
  const record = { sourceHash, commit: variant === 'before' ? beforeCommit : afterCommit,
    scanned: study.scanned, candidates };
  candidateResults[variant] = record;
  fs.writeFileSync(cacheFile, JSON.stringify(record));
  console.log(JSON.stringify({ phase: 'qualified', variant, candidates: candidates.length, scanned: study.scanned }));
}

const snapshots = new Map<number, any[]>(JSON.parse(fs.readFileSync(
  'reports/abhi-current-rules-results-2026-11-29-snapshots-9d85c2f4422d6837.json', 'utf8')));
const snapshot = (time: number) => {
  const key = Math.floor(time / 900) * 900;
  assert.ok(snapshots.has(key), `Missing after-rule snapshot ${clock(key)}`);
  return snapshots.get(key);
};
const quantize = (value: number, up: boolean) => (up ? Math.ceil(value * 100 - 1e-8) : Math.floor(value * 100 + 1e-8)) / 100;
const size = (cash: number, entry: number, stop: number) => Math.floor((cash / (Math.abs(entry - stop) * 100) + 1e-10) * 100) / 100;
const split80 = (volume: number) => {
  const units = Math.round(volume * 100), close = units * .8;
  return Math.abs(close - Math.round(close)) < 1e-8 && close >= 1 && units - close >= 1 ? Math.round(close) / 100 : volume;
};

// Use the SAME previously verified cash/lot/OHLC engine for both versions.
// Only the historical signal factory, Abhi Fib exits and new setup cap differ.
const originalEngine = fs.readFileSync('reports/abhi-current-rules-results-2026-11-29.ts', 'utf8');
let engine = originalEngine.slice(originalEngine.indexOf('function simulate('), originalEngine.indexOf('\nconst results = []'));
const replacement = (from: string, to: string) => {
  assert.equal(engine.split(from).length, 2, `Expected one policy injection: ${from}`);
  engine = engine.replace(from, to);
};
replacement('function simulate(highFirst: boolean, costPerLot: number)',
  'function simulate(highFirst: boolean, costPerLot: number, policy: any)');
replacement('const zones = active().length ? snapshot(bar.time) : [];',
  'const zones = policy.fibExits && active().length ? snapshot(bar.time) : [];');
replacement('const currentZones = zones.length ? zones : snapshot(bar.time);',
  'const currentZones = policy.fibExits ? (zones.length ? zones : snapshot(bar.time)) : [];');
replacement('if (reserved.size >= 2)', 'if (reserved.size >= policy.setupCap)');
const compiled = transformSync(engine, { loader: 'ts', target: 'es2022' }).code;
const buildEngine = new Function('sources', 'config', 'start', 'end', 'initialBalance', 'riskPercent',
  'candidates', 'snapshot', 'quantize', 'size', 'split80', 'day', 'clock', 'isNepalTradingTime', 'assert',
  `${compiled}\nreturn simulate;`);

const results: any[] = [];
for (const variant of ['before', 'after']) {
  const simulate = buildEngine(sources, config, start, end, initialBalance, riskPercent,
    candidateResults[variant].candidates, snapshot, quantize, size, split80, day, clock, isNepalTradingTime, assert);
  const policy = variant === 'before' ? { fibExits: false, setupCap: Infinity } : { fibExits: true, setupCap: 2 };
  for (const cost of [0, 27]) for (const highFirst of [true, false]) {
    console.log(JSON.stringify({ phase: 'replaying', variant, cost, highFirst }));
    const result = simulate(highFirst, cost, policy);
    assert.ok(Math.abs(result.setupsLedger.reduce((sum: number, g: any) => sum + g.cash, 0) - result.profitDollars) < 1e-6);
    if (variant === 'after') {
      const prior = reference.results.find((r: any) => r.model === result.model && r.costPerLot === cost);
      assert.ok(Math.abs(prior.profitDollars - result.profitDollars) < 1e-6, 'After result must reproduce the prior report exactly');
      assert.equal(prior.completedSetups, result.completedSetups);
    } else assert.equal(result.fibTouches + result.engulfingExits, 0);
    results.push({ variant, qualifiedCandidates: candidateResults[variant].candidates.length, ...result });
  }
}

const report = { generatedUTC: new Date().toISOString(), beforeCommit, afterCommit,
  periodNepal: reference.periodNepal, startingBalance: initialBalance, setupRiskPercent: riskPercent,
  maximumBrokerTickets: config.maximumOpenTrades, maximumDailyLossPercent: config.maximumDailyLossPercent,
  source: reference.source, sourceSha256: sourceHash, dataSource: reference.dataSource,
  engineSourceSha256: crypto.createHash('sha256').update(originalEngine).digest('hex'),
  beforeRules: 'Git 095d83d: previous T2 detector; opposing M15 Fib zone before either TP vetoes the entire Abhi setup; original SL/planned 1.25R exits; no opposing-Fib exit and no Abhi-specific two-setup cap.',
  afterRules: reference.rules,
  commonAssumptions: 'Same dates, archived broker candles, $5000 initial capital, 0.75% equity risk, 40/60 legs, second-only minimum-lot fallback, overlap half-risk, 2 ticket cap, 2% daily-risk model, tick/lot assumptions and two M1 price paths. Both are Abhi-only simulations; Intraday competition is not modelled.',
  limitations: reference.limitations, results };
fs.writeFileSync(`${stem}.json`, JSON.stringify(report, null, 2) + '\n');
const csv = ['version,model,costPerLot,profitDollars,returnPercent,endingBalance,closedSetups,wins,losses,winPercent'];
for (const r of results) csv.push([r.variant, r.model, r.costPerLot, r.profitDollars, r.returnPercent,
  r.endingBalance, r.completedSetups, r.wins, r.losses, r.winPercent].join(','));
fs.writeFileSync(`${stem}.csv`, csv.join('\n') + '\n');
console.log(JSON.stringify({ phase: 'complete', results: results.map(({ setupsLedger, events, ...summary }) => summary) }));
