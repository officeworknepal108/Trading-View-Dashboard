// Offline historical comparison. Reads strategy code and archived prices;
// writes research reports only. Never imports server.ts or sends broker orders.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { build, transformSync } from 'esbuild';
import { runVolumeStudy } from '../src/services/volumeEngulfingStudy';
import { scalpOneToOnePullbackSignals } from '../src/services/scalpOneToOne';
import { analyzeMarketStructure } from '../src/services/marketStructure';
import { opposingFibProfitZones } from '../src/services/mt5Automation';
import { buildAlternatingSwingFibs, buildOneHourSwingFibs } from '../src/services/swingFib';
import { applySwingFibConfluence, applyPostChochH1SwingFibConfluence } from '../src/services/swingFibConfluence';
import { buildDayFibs, selectDayFibForTime } from '../src/services/dayFib';
import { applyDayFibConfluence } from '../src/services/dayFibConfluence';
import { isNepalTradingTime } from '../src/services/tradingTime';

const stem = 'reports/abhi-reference-comparison-2026-11-30';
const reference = JSON.parse(fs.readFileSync('reports/abhi-current-rules-results-2026-11-29.json', 'utf8'));
const sourceBytes = fs.readFileSync(reference.source);
const hash = (bytes: string | Buffer) => crypto.createHash('sha256').update(bytes).digest('hex');
assert.equal(hash(sourceBytes), reference.sourceSha256);
const market = JSON.parse(sourceBytes.toString()), sources = market.candles;
const beforeCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
assert.equal(beforeCommit, '9ab15a7fc29ca49adadef5d1740110db15cb911b');
const sourceFiles = execFileSync('git', ['ls-files', 'src'], { encoding: 'utf8' }).trim().split(/\r?\n/);
const workingSourceHash = hash(sourceFiles.map(file => `${file}:${hash(fs.readFileSync(file))}`).join('\n'));
const inputConfig = JSON.parse(fs.readFileSync('data/mt5-automation.json', 'utf8'));
const config = { maximumOpenTrades: inputConfig.maximumOpenTrades,
  maximumDailyLossPercent: inputConfig.maximumDailyLossPercent,
  tradingTimeEnabled: inputConfig.tradingTimeEnabled, mtfLtfFibRequired: inputConfig.mtfLtfFibRequired };
const initialBalance = 5000, riskPercent = inputConfig.scalpOneToOneRiskPercent;
assert.equal(riskPercent, .75); assert.equal(config.maximumOpenTrades, 2);
assert.equal(config.maximumDailyLossPercent, 2); assert.equal(config.tradingTimeEnabled, false);
const start = Date.parse('2026-10-07T00:00:00+05:45') / 1000;
const end = Date.parse('2026-11-26T00:00:00+05:45') / 1000;
const day = (t: number) => new Date((t + 20700) * 1000).toISOString().slice(0, 10);
const clock = (t: number) => new Date((t + 20700) * 1000).toISOString().replace('T', ' ').slice(0, 19);
const cutoff = Math.min(sources.M1.at(-1).time + 60, sources.M15.at(-1).time + 900);
const lookback = sources.M15.filter((c: any) => c.time >= start && c.time + 900 <= cutoff).length;
const save = (file: string, value: any) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');

// Build the pre-change Git version IN MEMORY. No checked-out code or locks are changed.
const baselineBundle = await build({ stdin: { contents: [
  "export {runVolumeStudy} from './src/services/volumeEngulfingStudy';",
  "export {scalpOneToOnePullbackSignals} from './src/services/scalpOneToOne';",
].join('\n'), resolveDir: process.cwd(), loader: 'ts' }, bundle: true, write: false,
  platform: 'node', format: 'esm', target: 'es2022', plugins: [{ name: 'read-git-baseline', setup(builder) {
    builder.onLoad({ filter: /\.(?:ts|tsx)$/ }, args => {
      const relative = path.relative(process.cwd(), args.path).replaceAll('\\', '/');
      if (!relative.startsWith('src/')) return;
      return { contents: execFileSync('git', ['show', `${beforeCommit}:${relative}`], { encoding: 'utf8' }),
        loader: relative.endsWith('.tsx') ? 'tsx' : 'ts' };
    });
  } }] });
const baseline = await import(`data:text/javascript;base64,${Buffer.from(baselineBundle.outputFiles[0].text).toString('base64')}`);
const candidateResults: Record<string, any> = {};
for (const variant of ['before', 'after']) {
  const cacheFile = `${stem}-${variant}-candidates.json`;
  let cache: any;
  try { cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); } catch { /* First run. */ }
  const codeHash = variant === 'before' ? beforeCommit : workingSourceHash;
  if (cache?.sourceHash === hash(sourceBytes) && cache?.codeHash === codeHash) {
    candidateResults[variant] = cache;
    console.log(JSON.stringify({ phase: 'cached-candidates', variant, setups: cache.candidates.length }));
    continue;
  }
  console.log(JSON.stringify({ phase: 'qualifying', variant, lookback }));
  let last = -500;
  const study = (variant === 'before' ? baseline.runVolumeStudy : runVolumeStudy)({
    symbol: 'XAUUSD', timeframe: 'M15', biasTimeframe: 'H4', h4EmaFilter: true,
    h1TrendlineFilter: true, cutoff, lookback, candles: sources,
  }, (done: number, total: number) => {
    if (done - last >= 500) { console.log(JSON.stringify({ phase: 'qualification', variant, done, total })); last = done; }
  });
  const signalFactory = variant === 'before' ? baseline.scalpOneToOnePullbackSignals : scalpOneToOnePullbackSignals;
  const candidates = study.records.filter((r: any) => r.signal.time >= start && r.confirmedAt < end)
    .flatMap((r: any) => {
      const signals = signalFactory(r, sources, r.confirmedAt, 60);
      return signals.length ? [{ at: r.confirmedAt, signalAt: r.signal.time, signals }] : [];
    }).sort((a: any, b: any) => a.at - b.at);
  candidateResults[variant] = { sourceHash: hash(sourceBytes), codeHash, scanned: study.scanned, candidates };
  save(cacheFile, candidateResults[variant]);
  console.log(JSON.stringify({ phase: 'qualified', variant, setups: candidates.length, scanned: study.scanned }));
}
assert.equal(candidateResults.before.candidates.length, reference.qualifiedCandidates);
const beforeIds = new Set(candidateResults.before.candidates.map((c: any) => c.signalAt));
const afterIds = new Set(candidateResults.after.candidates.map((c: any) => c.signalAt));
const candidateChanges = {
  retained: [...beforeIds].filter(t => afterIds.has(t)).length,
  removed: [...beforeIds].filter(t => !afterIds.has(t)).map(t => clock(t as number)),
  added: [...afterIds].filter(t => !beforeIds.has(t)).map(t => clock(t as number)),
};

const beforeSnapshots = new Map<number, any[]>(JSON.parse(fs.readFileSync(
  'reports/abhi-current-rules-results-2026-11-29-snapshots-9d85c2f4422d6837.json', 'utf8')));
const snapshotFile = `${stem}-after-snapshots-${workingSourceHash.slice(0, 16)}.json`;
let afterSnapshots: Map<number, any[]>;
try { afterSnapshots = new Map(JSON.parse(fs.readFileSync(snapshotFile, 'utf8'))); }
catch { afterSnapshots = new Map(); }
const analysisCache = new Map<string, any>();
const seconds: any = { M15: 900, M30: 1800, H1: 3600, H4: 14400, D: 86400 };
const confirmations: any = { M15: 3600, M30: 3600, H1: 14400, H4: 86400, D: 604800 };
const frames = ['M15', 'M30', 'H1', 'H4', 'D'];
const corridors = candidateResults.after.candidates.flatMap((setup: any) => setup.signals.map((s: any) => {
  const buy = s.direction === 'BUY';
  const entry = (buy ? Math.floor(s.entry * 100 + 1e-8) : Math.ceil(s.entry * 100 - 1e-8)) / 100;
  const stop = (buy ? Math.floor(s.stopLoss * 100 + 1e-8) : Math.ceil(s.stopLoss * 100 - 1e-8)) / 100;
  const target = (buy ? Math.ceil(s.takeProfit * 100 - 1e-8) : Math.floor(s.takeProfit * 100 + 1e-8)) / 100;
  const boundary = sources.M1.find((b: any) => b.complete !== false && b.time >= setup.at
    && (buy ? b.low <= stop || b.high >= target : b.high >= stop || b.low <= target));
  return { buy, entry, target, from: setup.at, until: boundary ? boundary.time + 60 : Infinity };
}));
function afterSnapshot(time: number): any[] {
  const at = Math.floor(time / 900) * 900;
  if (afterSnapshots.has(at)) return afterSnapshots.get(at)!;
  const bars: any = {}, raw: any = {};
  const analyze = (tf: string, vipSupport?: any[]) => {
    const key = [tf, bars[tf][0]?.time, bars[tf].at(-1)?.time, bars[tf].length,
      ...(vipSupport ?? []).map(s => `${s.timeframe}:${bars[s.timeframe].at(-1)?.time}`)].join(':');
    if (!analysisCache.has(key)) analysisCache.set(key, analyzeMarketStructure(bars[tf], {
      allowSupplyDemand: ['H1', 'H4', 'D'].includes(tf), sourceBarSeconds: seconds[tf],
      confirmationBarSeconds: confirmations[tf], zoneVisualBars: 30, vipSupport,
    }));
    return analysisCache.get(key);
  };
  for (const tf of frames) {
    bars[tf] = sources[tf].filter((b: any) => b.complete !== false && b.time + seconds[tf] <= at)
      .slice(-(['M15', 'M30'].includes(tf) ? 5000 : 1500));
    raw[tf] = analyze(tf);
  }
  const seed = raw.H4.lines.filter((l: any) => l.type === 'swing' && l.fromTime !== l.toTime && l.fromPrice !== l.toPrice)
    .sort((a: any, b: any) => a.toTime - b.toTime)[0];
  const swing = seed ? buildAlternatingSwingFibs(bars.H4, { sourceTime: seed.fromTime, sourcePrice: seed.fromPrice,
    zeroTime: seed.toTime, zeroPrice: seed.toPrice }) : [];
  const h1Swing = buildOneHourSwingFibs(bars.H1, raw.H1.markers);
  const supports: any = { M15: ['H1', 'H4'], M30: ['H1', 'H4'], H1: ['H4', 'D'] };
  const zones = frames.flatMap(tf => {
    let aligned = applySwingFibConfluence(bars[tf], analyze(tf,
      (supports[tf] ?? []).map((higher: string) => ({ timeframe: higher, zones: raw[higher].zones }))).zones, swing).zones;
    if (tf === 'M15' || tf === 'M30') aligned = applyDayFibConfluence(bars[tf], aligned,
      selectDayFibForTime(buildDayFibs(bars[tf]), at), 10, at).zones;
    if (tf === 'M15') aligned = applyPostChochH1SwingFibConfluence(bars.M15, aligned, raw.M15.lines, h1Swing);
    const possible = corridors.filter((c: any) => c.from <= at && c.until > at);
    aligned = aligned.filter(z => possible.some((c: any) => z.isBuy !== c.buy && (c.buy
      ? z.top > c.entry && z.bottom < c.target : z.bottom < c.entry && z.top > c.target)));
    return opposingFibProfitZones(aligned, tf as any, at, bars, {
      m15Structure: raw.M15, requireLtfFib: config.mtfLtfFibRequired,
    });
  });
  afterSnapshots.set(at, zones);
  if (afterSnapshots.size % 10 === 0) {
    save(snapshotFile, [...afterSnapshots]);
    console.log(JSON.stringify({ phase: 'after-exit-snapshots', snapshots: afterSnapshots.size, asOf: clock(at) }));
  }
  // Bound memory; full structure snapshots contain many display objects.
  if (analysisCache.size > 200) analysisCache.clear();
  return zones;
}

// Reuse the previously reconciled lot, risk, pending-fill and M1 path engine.
const engineSource = fs.readFileSync('reports/abhi-current-rules-results-2026-11-29.ts', 'utf8');
let engine = engineSource.slice(engineSource.indexOf('function simulate('), engineSource.indexOf('\nconst results = []'));
const replace = (from: string, to: string) => {
  assert.equal(engine.split(from).length, 2, `Expected exactly one injection: ${from}`);
  engine = engine.replace(from, to);
};
replace('function simulate(highFirst: boolean, costPerLot: number)', 'function simulate(highFirst: boolean, costPerLot: number, fibExits = true)');
replace('const zones = active().length ? snapshot(bar.time) : [];', 'const zones = fibExits && active().length ? snapshot(bar.time) : [];');
replace('const currentZones = zones.length ? zones : snapshot(bar.time);', 'const currentZones = fibExits ? (zones.length ? zones : snapshot(bar.time)) : [];');
const compiled = transformSync(engine, { loader: 'ts', target: 'es2022' }).code;
const quantize = (value: number, up: boolean) => (up ? Math.ceil(value * 100 - 1e-8) : Math.floor(value * 100 + 1e-8)) / 100;
const size = (cash: number, entry: number, stop: number) => Math.floor((cash / (Math.abs(entry - stop) * 100) + 1e-10) * 100) / 100;
const split80 = (volume: number) => {
  const units = Math.round(volume * 100), close = units * .8;
  return Math.abs(close - Math.round(close)) < 1e-8 && close >= 1 && units - close >= 1 ? Math.round(close) / 100 : volume;
};
const createEngine = new Function('sources', 'config', 'start', 'end', 'initialBalance', 'riskPercent',
  'candidates', 'snapshot', 'quantize', 'size', 'split80', 'day', 'clock', 'isNepalTradingTime', 'assert', `${compiled}\nreturn simulate;`);
const results: any[] = [];
for (const management of ['current-Fib-exits', 'fixed-TP-SL-only']) {
  for (const variant of ['before', 'after']) {
    const snapshot = variant === 'before' ? (time: number) => {
      const at = Math.floor(time / 900) * 900;
      assert.ok(beforeSnapshots.has(at), `Missing baseline exit snapshot ${clock(at)}`);
      return beforeSnapshots.get(at)!;
    } : afterSnapshot;
    const simulate = createEngine(sources, config, start, end, initialBalance, riskPercent,
      candidateResults[variant].candidates, snapshot, quantize, size, split80, day, clock, isNepalTradingTime, assert);
    for (const cost of [0, 27]) for (const highFirst of [true, false]) {
      console.log(JSON.stringify({ phase: 'replaying', management, variant, cost, highFirst }));
      const result = simulate(highFirst, cost, management === 'current-Fib-exits');
      assert.ok(Math.abs(result.setupsLedger.reduce((sum: number, g: any) => sum + g.cash, 0) - result.profitDollars) < 1e-6);
      if (variant === 'before' && management === 'current-Fib-exits') {
        const previous = reference.results.find((r: any) => r.model === result.model && r.costPerLot === cost);
        assert.ok(Math.abs(previous.profitDollars - result.profitDollars) < 1e-6, 'Must reproduce the pre-change report');
        assert.equal(previous.completedSetups, result.completedSetups);
      }
      const reasons: Record<string, { events: number; cash: number }> = {};
      for (const e of result.events) {
        reasons[e.reason] ??= { events: 0, cash: 0 };
        reasons[e.reason].events++; reasons[e.reason].cash += e.cash;
      }
      const setupR = result.setupsLedger.reduce((sum: number, g: any) => sum + g.cash / g.budget, 0);
      const positive = result.setupsLedger.filter((g: any) => g.cash > .005).reduce((n: number, g: any) => n + g.cash, 0);
      const negative = result.setupsLedger.filter((g: any) => g.cash < -.005).reduce((n: number, g: any) => n - g.cash, 0);
      results.push({ management, variant, qualifiedCandidates: candidateResults[variant].candidates.length,
        setupR, profitFactor: negative ? positive / negative : null, reasons,
        tpLegs: reasons.TP?.events ?? 0, slLegs: reasons.SL?.events ?? 0,
        fibExitEvents: result.events.filter((e: any) => e.reason.startsWith('Fib')).length, ...result });
      save(snapshotFile, [...afterSnapshots]);
      console.log(JSON.stringify({ phase: 'result', management, variant, model: result.model, cost,
        profit: result.profitDollars, completed: result.completedSetups, wins: result.wins,
        losses: result.losses, tp: reasons.TP?.events ?? 0, sl: reasons.SL?.events ?? 0 }));
    }
  }
}
const report = { generatedUTC: new Date().toISOString(), beforeCommit, workingSourceHash,
  source: reference.source, sourceSha256: hash(sourceBytes), dataSource: market.source,
  periodNepal: reference.periodNepal, startingBalance: initialBalance, setupRiskPercent: riskPercent,
  config, candidateChanges, engineSha256: hash(engineSource),
  methodology: 'Same archived broker bid prices, warmup, execution engine, dates, account risk and entry/exit settings. Before = Git HEAD immediately before Nov30 changes. After = current working source. Current-Fib-exits rebuilds changed opposing-zone engulfing exits. Fixed-TP-SL-only is a separate controlled scenario disabling Fib exits in BOTH versions, to isolate planned TP/SL outcomes.',
  definitions: 'Win rate is profitable completed setups / all completed setups; each setup may contain two legs. TP/SL counts are individual leg exits, not setups. Setup R sums cash / each accepted setup risk budget. Cash includes compounded equity, lot rounding, caps and overlap sizing. Never treat an unfilled setup as a win or loss.',
  limitations: reference.limitations,
  sourceFiles: Object.fromEntries(sourceFiles.map(file => [file, hash(fs.readFileSync(file))])),
  candidateCounts: Object.fromEntries(Object.entries(candidateResults).map(([k, v]) => [k, { scanned: v.scanned, qualified: v.candidates.length }])), results };
save(`${stem}.json`, report);
const summary = ['management,version,model,costPerLot,candidates,completedSetups,wins,losses,winPercent,tpLegs,slLegs,fibExitEvents,profitDollars,endingBalance,returnPercent,setupR,profitFactor,drawdownDollars'];
for (const r of results) summary.push([r.management, r.variant, r.model, r.costPerLot, r.qualifiedCandidates,
  r.completedSetups, r.wins, r.losses, r.winPercent, r.tpLegs, r.slLegs, r.fibExitEvents,
  r.profitDollars, r.endingBalance, r.returnPercent, r.setupR, r.profitFactor, r.maxRealizedDrawdownDollars].join(','));
fs.writeFileSync(`${stem}.csv`, summary.join('\n') + '\n');
const ledger = ['management,version,model,costPerLot,setupNepal,budget,cash,leg,lots,entry,stopLoss,takeProfit,status,filledAtUTC,closedAtUTC'];
for (const r of results) for (const g of r.setupsLedger) for (const l of g.legs) ledger.push([
  r.management, r.variant, r.model, r.costPerLot, g.signalNepal, g.budget, g.cash, l.leg, l.lot,
  l.entry, l.stop, l.target, l.status, l.filledAt === undefined ? '' : new Date(l.filledAt * 1000).toISOString(),
  l.closedAt === undefined ? '' : new Date(l.closedAt * 1000).toISOString(),
].join(','));
fs.writeFileSync(`${stem}-trades.csv`, ledger.join('\n') + '\n');
console.log(JSON.stringify({ phase: 'complete', candidateChanges,
  results: results.map(({ setupsLedger, events, ...summary }) => summary) }));
