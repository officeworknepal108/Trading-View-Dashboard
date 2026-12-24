// Offline analysis of frozen qualified candidates. Never changes strategy rules or sends orders.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { analyzeMarketStructure, DISABLED_HIGHER_TIMEFRAME_CONFIRMATION,
  type StructureCandle } from '../src/services/marketStructure';
import { isNepalTradingTime } from '../src/services/tradingTime';

const stem = 'reports/abhi-15-1-internal-choch-2026-12-24';
const frozenStem = process.argv[2] ?? 'reports/gold-zone-entry-audit-2026-12-23';
const frozen = JSON.parse(fs.readFileSync(frozenStem + '.json', 'utf8'));
const candidateFile = JSON.parse(fs.readFileSync(frozenStem + '-candidates.json', 'utf8'));
const candidates: any[] = candidateFile.candidates;
const sha = (path: string) => crypto.createHash('sha256').update(fs.readFileSync(path)).digest('hex');
assert.equal(sha(frozen.method.source), frozen.method.sourceSHA256);
assert.equal(sha('src/services/marketStructure.ts'), frozen.method.sourceFiles['src/services/marketStructure.ts']);
const archive = JSON.parse(fs.readFileSync(frozen.method.source, 'utf8'));
const until = Date.parse(frozen.method.untilExclusiveUTC) / 1000;
const steps: Record<string, number> = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D: 86400 };
const confirmations: Record<string, number> = { M1: 300, M5: DISABLED_HIGHER_TIMEFRAME_CONFIRMATION,
  M15: 3600, M30: 3600, H1: 14400, H4: 86400, D: 604800 };
const data = Object.fromEntries(Object.entries(steps).map(([tf, step]) => [tf,
  [...new Map<number, StructureCandle>((archive.candles[tf] as StructureCandle[])
    .filter(b => b.complete !== false && b.time + step <= until
      && [b.time, b.open, b.high, b.low, b.close].every(Number.isFinite)
      && b.high >= Math.max(b.open, b.close) && b.low <= Math.min(b.open, b.close))
    .map(b => [b.time, b])).values()].sort((a, b) => a.time - b.time)])) as Record<string, StructureCandle[]>;
function endAt(bars: StructureCandle[], step: number, at: number) {
  let lo = 0, hi = bars.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (bars[mid].time + step <= at) lo = mid + 1; else hi = mid; }
  return lo;
}
type Direction = 'bullish' | 'bearish' | 'neutral' | 'unknown' | 'ambiguous';
const snapshotCache = new Map<string, any>();
function snapshot(tf: 'M15' | 'M1', at: number) {
  const end = endAt(data[tf], steps[tf], at), key = tf + ':' + end;
  if (snapshotCache.has(key)) return snapshotCache.get(key);
  assert.ok(end >= 1500);
  const bars = data[tf].slice(end - 1500, end);
  assert.ok(bars.every(b => b.time + steps[tf] <= at));
  const result = analyzeMarketStructure(bars, { sourceBarSeconds: steps[tf],
    confirmationBarSeconds: confirmations[tf], allowSupplyDemand: false, zoneVisualBars: 30 });
  // The public line list is truncated for drawing. Recover retained CHoCH events
  // from zone metadata as well; no full-history reconstruction or future bars.
  const externalTimes = [...result.lines.filter(l => l.type === 'choch').map(l => l.toTime),
    ...result.zones.filter(z => z.category !== 'internal').flatMap(z => [z.chochTime, z.doubleChochTime])]
    .filter((t): t is number => t !== undefined && t + steps[tf] <= at);
  const resetAt = externalTimes.length ? Math.max(...externalTimes) : undefined;
  const events: Array<{ time: number; direction: Direction; source: string }> = result.lines
    .filter(l => l.type === 'internal-choch').map(l => ({ time: l.toTime, direction: l.direction, source: l.label ?? l.type }));
  for (const zone of result.zones.filter(z => z.category === 'internal')) {
    const time = zone.doubleChochTime ?? zone.chochTime;
    if (time !== undefined) events.push({ time, direction: zone.isBuy ? 'bullish' : 'bearish', source: zone.name });
  }
  const active = events.filter(e => e.time + steps[tf] <= at && (resetAt === undefined || e.time > resetAt));
  const latestTime = active.length ? Math.max(...active.map(e => e.time)) : undefined;
  const latest = active.filter(e => e.time === latestTime);
  const directions = [...new Set(latest.map(e => e.direction))];
  const internal: Direction = directions.length === 1 ? directions[0] : directions.length > 1 ? 'ambiguous' : 'unknown';
  const structureEvents = [...active,
    ...result.lines.filter(l => l.type === 'internal-bos').map(l => ({ time: l.toTime,
      direction: l.direction as Direction, source: 'internal-bos' })),
    ...result.zones.filter(z => z.category === 'iss' && z.issCompletionTime !== undefined && z.issDirection)
      .map(z => ({ time: z.issCompletionTime!, direction: z.issDirection! as Direction, source: 'ISS completion' }))]
    .filter(e => e.time + steps[tf] <= at && (resetAt === undefined || e.time > resetAt));
  const latestStructureAt = structureEvents.length ? Math.max(...structureEvents.map(e => e.time)) : undefined;
  const structureEvidence = structureEvents.filter(e => e.time === latestStructureAt);
  const structureDirections = [...new Set(structureEvidence.map(e => e.direction))];
  const internalStructure: Direction = structureDirections.length === 1 ? structureDirections[0]
    : structureDirections.length > 1 ? 'ambiguous' : 'unknown';
  const value = { timeframe: tf, main: result.trend, internal, resetAt, latestInternalChochAt: latestTime,
    latestInternalEvidence: latest, internalStructure, latestStructureAt, structureEvidence,
    lastClosedBar: bars.at(-1)!.time, bars: bars.length };
  snapshotCache.set(key, value);
  return value;
}

type Path = 'HL' | 'LH';
type Gap = 'OBSERVED_BARS' | 'STRICT_GAP_STOP';
function replay(r: any, path: Path, gapPolicy: Gap) {
  let filled = r.orderType === 'MARKET', filledAt: number | undefined = filled ? r.plannedAt : undefined;
  let partial = false, threeRHit = false, oneRHit = false, netR = 0, remaining = 1;
  let status = 'OPEN_AT_END', endTime = until, gapCrossings = 0, done = false;
  const close = (price: number, fraction: number) => { netR += fraction * r.sign * (price - r.entry) / r.risk; remaining -= fraction; };
  const visit = (price: number, time: number, opening = false) => {
    if (!filled) {
      if (time >= r.expiresAt || !isNepalTradingTime(time)) { status = 'CANCELLED_SESSION'; endTime = Math.min(time, r.expiresAt); done = true; return; }
      if (r.sign * (price - r.target) >= -1e-9) { status = 'CANCELLED_TARGET'; endTime = time + 60; done = true; return; }
      if (r.sign * (price - r.entry) > 1e-9) return;
      filled = true; filledAt = time;
    }
    const stop = partial ? r.entry : r.stop;
    if (r.sign * (price - stop) <= 1e-9) {
      close(opening ? price : stop, remaining);
      status = partial ? threeRHit ? 'THREE_R_THEN_BE' : 'ONE_R_THEN_BE' : 'SL';
      endTime = time + 60; done = true; return;
    }
    if (!partial && r.sign * (price - r.oneR) >= -1e-9) { close(r.oneR, .5); partial = true; oneRHit = true; }
    if (!threeRHit && r.sign * (price - r.threeR) >= -1e-9) { close(r.threeR, .3); threeRHit = true; }
    if (r.sign * (price - r.target) >= -1e-9) { close(r.target, remaining); status = 'TP2'; endTime = time + 60; done = true; }
  };
  assert.equal(data.M1[r.executionIndex]?.time, r.plannedAt);
  for (let i = r.executionIndex; i < data.M1.length && !done; i++) {
    const b = data.M1[i]; if (b.time >= until) break;
    if (i > r.executionIndex && b.time !== data.M1[i - 1].time + 60) {
      gapCrossings++;
      if (gapPolicy === 'STRICT_GAP_STOP') { status = 'HISTORY_GAP'; endTime = until; break; }
    }
    visit(b.open, b.time, true);
    const points = path === 'HL' ? [b.open, b.high, b.low, b.close] : [b.open, b.low, b.high, b.close];
    for (let j = 1; j < points.length && !done; j++) {
      const a = points[j - 1], z = points[j];
      const levels = [r.entry, r.stop, r.oneR, r.threeR, r.target]
        .filter(p => p >= Math.min(a, z) && p <= Math.max(a, z)).sort((x, y) => z >= a ? x - y : y - x);
      for (const price of [...levels, z]) { visit(price, b.time); if (done) break; }
    }
  }
  const closed = filled && remaining < 1e-8;
  return { ...r, filled, filledAt, remaining, netR, status, endTime, gapCrossings, oneRHit, threeRHit,
    grossUSD: closed ? netR * r.cashRisk : undefined,
    cost020USD: closed ? netR * r.cashRisk - .2 / r.risk * r.cashRisk : undefined,
    cost050USD: closed ? netR * r.cashRisk - .5 / r.risk * r.cashRisk : undefined };
}
function schedule(pool: any[], path: Path, gap: Gap) {
  const rows: any[] = [], used = new Set<string>(); let busy = -Infinity;
  for (const r of pool) {
    if (r.plannedAt < busy || used.has(r.zoneKey)) continue;
    const outcome = replay(r, path, gap); busy = outcome.endTime; used.add(r.zoneKey); rows.push(outcome);
  }
  return rows;
}
function summarize(rows: any[]) {
  const closed = rows.filter(r => r.filled && r.remaining < 1e-8);
  const sum = (key: string) => closed.reduce((s, r) => s + (r[key] ?? 0), 0);
  let equity = 0, peak = 0, drawdown = 0;
  for (const r of [...closed].sort((a, b) => a.endTime - b.endTime)) {
    equity += r.grossUSD; peak = Math.max(peak, equity); drawdown = Math.max(drawdown, peak - equity);
  }
  const positive = closed.filter(r => r.grossUSD > 1e-7), negative = closed.filter(r => r.grossUSD < -1e-7);
  const profit = positive.reduce((s, r) => s + r.grossUSD, 0), loss = negative.reduce((s, r) => s - r.grossUSD, 0);
  return { admitted: rows.length, closed: closed.length, unfilled: rows.filter(r => !r.filled).length,
    unresolved: rows.filter(r => r.filled && r.remaining >= 1e-8).length,
    TP2: closed.filter(r => r.status === 'TP2').length, SL: closed.filter(r => r.status === 'SL').length,
    oneRThenBE: closed.filter(r => r.status === 'ONE_R_THEN_BE').length,
    threeRThenBE: closed.filter(r => r.status === 'THREE_R_THEN_BE').length,
    wins: positive.length, winPercent: closed.length ? positive.length / closed.length * 100 : null,
    grossUSD: sum('grossUSD'), cost020USD: sum('cost020USD'), cost050USD: sum('cost050USD'),
    netR: sum('netR'), averageR: closed.length ? sum('netR') / closed.length : null,
    profitFactor: loss > 0 ? profit / loss : null, closedDrawdownUSD: drawdown,
    gapExposed: closed.filter(r => r.gapCrossings > 0).length };
}

// Reproduce the prior chronological ledger independently before changing any admission rule.
for (const gap of ['OBSERVED_BARS', 'STRICT_GAP_STOP'] as const) for (const path of ['HL', 'LH'] as const) {
  const actual = schedule(candidates, path, gap), expected = frozen.results[gap][path].rows;
  assert.deepEqual(actual.map(r => r.id), expected.map((r: any) => r.id));
  for (let i = 0; i < actual.length; i++) {
    for (const key of ['status', 'filledAt', 'endTime', 'gapCrossings']) assert.equal(actual[i][key], expected[i][key]);
    assert.ok(Math.abs(actual[i].netR - expected[i].netR) < 1e-8);
  }
}
const annotated = candidates.map(r => ({ ...r,
  m15: snapshot('M15', r.plannedAt), m1: snapshot('M1', r.plannedAt) }));
const known = (d: Direction) => d === 'bullish' || d === 'bearish';
const direction = (r: any) => r.sign === 1 ? 'bullish' : 'bearish';
const filters: Record<string, (r: any) => boolean> = {
  'Baseline': () => true,
  'Block M15 internal against entry; keep unknown': r => !known(r.m15.internal) || r.m15.internal === direction(r),
  'Require M15 internal with entry; exclude unknown': r => r.m15.internal === direction(r),
  'Block M1 internal against entry; keep unknown': r => !known(r.m1.internal) || r.m1.internal === direction(r),
  'Require M1 internal with entry; exclude unknown': r => r.m1.internal === direction(r),
  'Block M15 main/internal conflict; keep unknown': r => !known(r.m15.internal) || !known(r.m15.main) || r.m15.internal === r.m15.main,
  'Block M15 internal structure against entry; keep unknown': r => !known(r.m15.internalStructure) || r.m15.internalStructure === direction(r),
  'Block M15 main/internal structure conflict; keep unknown': r => !known(r.m15.internalStructure) || !known(r.m15.main) || r.m15.internalStructure === r.m15.main,
};
const runs: any = {};
for (const gap of ['OBSERVED_BARS', 'STRICT_GAP_STOP'] as const) {
  runs[gap] = {};
  for (const path of ['HL', 'LH'] as const) {
    runs[gap][path] = {};
    for (const [name, accept] of Object.entries(filters)) {
      const pool = annotated.filter(r => r.route === 'M15/M1' && accept(r));
      const rows = schedule(pool, path, gap);
      runs[gap][path][name] = { candidates: pool.length, summary: summarize(rows), rows };
    }
  }
}
const existingRows = schedule(annotated, 'HL', 'OBSERVED_BARS').filter(r => r.route === 'M15/M1');
const cohorts: any = {};
for (const field of ['m15', 'm1']) {
  cohorts[field] = {};
  for (const group of ['with_entry', 'against_entry', 'no_current_internal_choch', 'ambiguous']) {
    const rows = existingRows.filter(r => {
      const d = r[field].internal;
      return group === 'with_entry' ? d === direction(r) : group === 'against_entry' ? known(d) && d !== direction(r)
        : group === 'ambiguous' ? d === 'ambiguous' : d === 'unknown';
    });
    cohorts[field][group] = summarize(rows);
  }
}
const entryEvidence = existingRows.map(r => ({ plannedNepal: r.plannedNepal, direction: r.direction, zone: r.zoneName,
  mainM15: r.m15.main, internalM15: r.m15.internal, internalM1: r.m1.internal,
  internalStructureM15: r.m15.internalStructure, internalStructureM1: r.m1.internalStructure,
  latestM15InternalChochAt: r.m15.latestInternalChochAt, latestM1InternalChochAt: r.m1.latestInternalChochAt,
  atFillM15: r.filledAt === undefined ? undefined : snapshot('M15', r.filledAt),
  atFillM1: r.filledAt === undefined ? undefined : snapshot('M1', r.filledAt),
  outcome: r.status, grossUSD: r.grossUSD, netR: r.netR, id: r.id }));
const mainInternalCohorts = Object.fromEntries(['bearish/bullish', 'bullish/bearish', 'bearish/bearish', 'bullish/bullish', 'unknown'].map(key => [key,
  summarize(existingRows.filter(r => key === 'unknown' ? !known(r.m15.internalStructure)
    : r.m15.main + '/' + r.m15.internalStructure === key)),
]));
const sourceChanges = Object.entries(frozen.method.sourceFiles).filter(([path, hash]) => sha(path) !== hash).map(([path]) => path);
const fresh = sourceChanges.length === 0;
const method = { createdUTC: new Date().toISOString(), strategy: 'Abhi 15/1 Stratgy',
  scope: fresh ? 'Offline internal-CHoCH ablation after a fresh production-rule qualification scan of the saved three-month bars.'
    : 'Offline ablation of the saved qualified candidate universe, not a fresh exhaustive qualification scan.',
  periodNepal: frozen.method.periodNepal, source: frozen.method.source, sourceSHA256: sha(frozen.method.source),
  frozenLedger: frozenStem + '.json', frozenCandidates: frozenStem + '-candidates.json',
  sourceChangesSinceLedger: sourceChanges,
  structureSHA256: sha('src/services/marketStructure.ts'),
  sourceChangeLimitation: fresh ? 'All qualification source hashes match current files.'
    : 'marketStructure.ts matches the saved audit. Some entry/level source hashes have changed; this study cannot establish whether today\'s full rescan would add or remove candidates.',
  baselineVerification: 'All candidate portfolios independently reproduce the saved ledger on both OHLC paths and both gap policies.',
  internalDefinition: 'Latest confirmed internal CHoCH direction after the latest external CHoCH on the same timeframe. Historical internal events before that reset are excluded. No qualifying event is unknown, not bearish or bullish. Conflicting directions at the latest timestamp are ambiguous.',
  internalStructureDefinition: 'Separate sensitivity: latest completed ISS seed, internal BOS or internal CHoCH since the external reset. ISS-seeded direction is not described as a confirmed CHoCH.',
  decisionTime: 'At the original entry-planning/confirmation time; each snapshot contains only the last 1500 fully closed native bars. Fill-time snapshots are descriptive only, never future information in an admission gate.',
  paths: 'Separate O-H-L-C and O-L-H-C M1 paths; no unseen ticks reconstructed.',
  scheduling: 'M15/M1 only: each filter independently reschedules the full frozen M15 candidate pool, one pending reservation or position at a time, one attempt per zone. Existing combined-route M15 cohorts are also shown separately.',
  exits: 'Saved staged exits: 50% at 1R and remaining stop to entry; another 30% at 3R; remaining 20% at the original opposing-zone target.',
  risk: 'Fixed selected risk $50; frozen full/half multipliers yield $50/$25 initial setup risk. Fractional sizing; no compounding.',
  winDefinition: 'Positive whole-trade cash return, including profitable partial exits followed by breakeven on the remainder. It is not the TP2 hit rate.',
  costs: 'Gross before actual trading costs. Assumed round-trip 0.20/0.50 Gold-price-unit sensitivity included; actual broker spreads, commissions, slippage and lot-step constraints are not modeled.',
  noOptimization: `All displayed comparisons are exploratory; no best filter is promoted. Only ${annotated.filter(r => r.route === 'M15/M1').length} qualified M15 candidates in the period; no independent holdout.`,
};
const output = { method, existingCombinedM15: summarize(existingRows), cohorts, mainInternalCohorts, entryEvidence, runs, annotatedCandidates: annotated };
fs.writeFileSync(stem + '.json', JSON.stringify(output, null, 2));
const columns = ['plannedNepal', 'direction', 'zone', 'mainM15', 'internalM15', 'internalM1', 'internalStructureM15', 'internalStructureM1', 'outcome', 'grossUSD', 'netR', 'id'];
const esc = (v: any) => '"' + String(v ?? '').replaceAll('"', '""') + '"';
fs.writeFileSync(stem + '-trades.csv', columns.join(',') + '\n' + entryEvidence.map(r => columns.map(k => esc((r as any)[k])).join(',')).join('\n') + '\n');
const money = (n: number) => '$' + n.toFixed(2), percent = (n: number | null) => n === null ? 'n/a' : n.toFixed(1) + '%';
let md = '# Abhi 15/1 Stratgy — internal CHoCH comparison\n\n';
md += (fresh ? 'Fresh qualification and replay on saved bars' : 'Saved candidate backtest')
  + ', September 23–December 22, 2026 (Nepal dates). This is a small, exploratory study, not a live execution result.\n\n';
md += 'Decision: last confirmed internal CHoCH since the latest external CHoCH, using only fully closed candles known at confirmation. No event is unknown. M15 and M1 are tested separately.\n\n';
const baseSummary = runs.OBSERVED_BARS.HL.Baseline.summary;
const m1BlockSummary = runs.OBSERVED_BARS.HL['Block M1 internal against entry; keep unknown'].summary;
md += `**Finding:** ${baseSummary.closed} completed M15/M1 trades; baseline gross ${money(baseSummary.grossUSD)}. Blocking an opposing M1 internal CHoCH leaves ${m1BlockSummary.closed} trades and ${money(m1BlockSummary.grossUSD)} gross. The removed trades contributed ${money(baseSummary.grossUSD - m1BlockSummary.grossUSD)}. This sample does not support making M1 internal agreement compulsory.\n\n`;
md += 'The exact M15 internal-CHoCH question has insufficient observations: no current post-reset M15 internal CHoCH was identified at these admitted entries. The broader M15 internal-structure disagreement check is separate, and includes internal BOS and completed ISS seeds. Absence of an event is not evidence that M15 internal CHoCH has no effect.\n\n';
md += '## M15/M1-only portfolios, independently rescheduled\n\n| Rule | Candidates | Closed | TP2 | SL | 1R → BE | 3R → BE | Positive return | Gross | 0.20 cost | Drawdown |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|\n';
for (const [name, run] of Object.entries(runs.OBSERVED_BARS.HL) as [string, any][]) {
  const s = run.summary;
  md += `| ${name} | ${run.candidates} | ${s.closed} | ${s.TP2} | ${s.SL} | ${s.oneRThenBE} | ${s.threeRThenBE} | ${percent(s.winPercent)} | ${money(s.grossUSD)} | ${money(s.cost020USD)} | ${money(s.closedDrawdownUSD)} |\n`;
}
md += '\nPositive-return percentage includes partial-profit trades that later stop at entry; it is not TP2 accuracy. Gross results use $50/$25 initial risk and exclude actual costs. Drawdown uses known closed cash flows only.\n\n';
md += '## Main M15 versus internal M15 structure\n\n| Main/internal structure | Closed | Positive return | Gross |\n|---|---:|---:|---:|\n';
for (const [label, s] of Object.entries(mainInternalCohorts))
  md += `| ${label} | ${s.closed} | ${percent(s.winPercent)} | ${money(s.grossUSD)} |\n`;
md += '\nThis broader internal-state check includes completed ISS seeds and internal BOS. It is reported separately from a confirmed internal CHoCH.\n\n';
md += '## Existing combined-route ledger: M15/M1 trade cohorts\n\n| Internal timeframe | State versus entry | Closed | Positive return | Gross | Net R |\n|---|---|---:|---:|---:|---:|\n';
for (const [tf, groups] of Object.entries(cohorts)) for (const [name, s] of Object.entries(groups as any) as [string, any][]) {
  md += `| ${tf} | ${name} | ${s.closed} | ${percent(s.winPercent)} | ${money(s.grossUSD)} | ${s.netR.toFixed(3)} |\n`;
}
md += '\n## Every existing M15/M1 trade\n\n| Confirmation Nepal | Side | Zone | Main M15 | M15 internal CHoCH | M1 internal CHoCH | M15 internal structure | Outcome | Gross |\n|---|---|---|---|---|---|---|---|---:|\n';
for (const r of entryEvidence) md += `| ${r.plannedNepal} | ${r.direction} | ${r.zone} | ${r.mainM15} | ${r.internalM15} | ${r.internalM1} | ${r.internalStructureM15} | ${r.outcome} | ${r.grossUSD === undefined ? 'unfilled' : money(r.grossUSD)} |\n`;
md += '\n## Audit and limits\n\n- The independent M1 replay exactly reproduces all saved candidate admissions, fills, exit times, outcomes and net R for both OHLC paths and both gap policies.\n';
md += fresh ? '- Fresh candidate qualification uses current production code. All recorded source checksums still match; source-data checksum also matches the archived bars.\n'
  : '- The structure implementation and source-data checksums match the saved audit. Changed entry/level files since qualification: ' + sourceChanges.join(', ') + '. This study uses the frozen candidate universe and cannot identify newly added or removed setups.\n';
md += '- Internal entries being disabled is different from an internal-direction entry filter. Existing opposing internal zones remain target context.\n';
md += '- Unknown/ambiguous internal state is explicitly retained or excluded as each comparison states. Fill-time snapshots are in JSON for diagnosis and are not used as look-ahead entry filters.\n';
md += '- Internal structure sensitivity includes the latest completed ISS seed or internal BOS as well as CHoCH. An ISS-seeded bullish/bearish state is not evidence that a CHoCH occurred.\n';
md += '- Market-data gaps are not filled. Strict-gap outcomes and the alternate intrabar path are included in JSON. No independent holdout or significance claim.\n';
md += '- Repository lock check is blocked by the already modified, locked OandaProChart.tsx from prior dashboard work. This study changes only separate research reports and leaves protected strategy source and live settings untouched.\n';
fs.writeFileSync(stem + '.md', md);
console.log(JSON.stringify({ existing: output.existingCombinedM15, cohorts,
  comparisons: Object.fromEntries(Object.entries(runs.OBSERVED_BARS.HL).map(([k, v]: [string, any]) => [k, v.summary])),
  entryEvidence: entryEvidence.map(({atFillM15,atFillM1,...r})=>r), sourceChanges, report: stem + '.md' }, null, 2));
