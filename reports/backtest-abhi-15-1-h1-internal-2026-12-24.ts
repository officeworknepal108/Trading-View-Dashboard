// Offline analysis of frozen qualified candidates. Never changes strategy rules or sends orders.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { analyzeMarketStructure, DISABLED_HIGHER_TIMEFRAME_CONFIRMATION,
  type StructureCandle } from '../src/services/marketStructure';
import { isNepalTradingTime } from '../src/services/tradingTime';

const stem = 'reports/abhi-15-1-h1-internal-2026-12-24';
const frozenStem = process.argv[2] ?? 'reports/abhi-15-1-current-qualification-2026-12-24';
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
function snapshot(tf: 'M15' | 'M1' | 'H1', at: number) {
  const end = endAt(data[tf], steps[tf], at), key = tf + ':' + end;
  if (snapshotCache.has(key)) return snapshotCache.get(key);
  assert.ok(end >= 1500);
  const bars = data[tf].slice(end - 1500, end);
  assert.ok(bars.every(b => b.time + steps[tf] <= at));
  const result = analyzeMarketStructure(bars, { sourceBarSeconds: steps[tf],
    confirmationBarSeconds: confirmations[tf], allowSupplyDemand: tf === 'H1', zoneVisualBars: 30 });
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
// H1 is the only context varied below. M15 zones, M1 entries and exits stay frozen.
const annotated = candidates.map(r => ({ ...r, h1: snapshot('H1', r.plannedAt) }));
for (const r of annotated) assert.equal(r.h1.main, r.h1Structure, 'H1 main bias must match fresh qualification');
for (const [path, hash] of Object.entries(frozen.method.sourceFiles)) assert.equal(sha(path), hash, path);
const known = (d: Direction) => d === 'bullish' || d === 'bearish';
const conflict = (r: any, field: 'internal' | 'internalStructure') =>
  known(r.h1[field]) && known(r.h1.main) && r.h1[field] !== r.h1.main;
const rules: Record<string, (r: any) => boolean> = {
  'Current rules': () => true,
  'Skip H1 bearish main / bullish internal structure': r => !(r.h1.main === 'bearish' && r.h1.internalStructure === 'bullish'),
  'Skip either H1 main/internal structure conflict': r => !conflict(r, 'internalStructure'),
  'Require known H1 internal structure agreement': r => known(r.h1.internalStructure) && r.h1.internalStructure === r.h1.main,
  'Skip opposing confirmed H1 internal CHoCH': r => !conflict(r, 'internal'),
  'Require confirmed H1 internal CHoCH agreement': r => known(r.h1.internal) && r.h1.internal === r.h1.main,
};
const runs: any = {};
for (const gap of ['OBSERVED_BARS', 'STRICT_GAP_STOP'] as const) {
  runs[gap] = {};
  for (const path of ['HL', 'LH'] as const) {
    runs[gap][path] = {};
    for (const [name, accept] of Object.entries(rules)) {
      const standalone = schedule(annotated.filter(r => r.route === 'M15/M1' && accept(r)), path, gap);
      const combined = schedule(annotated.filter(r => r.route !== 'M15/M1' || accept(r)), path, gap);
      runs[gap][path][name] = { standalone: { summary: summarize(standalone), rows: standalone },
        combined: { summary: summarize(combined), m15Contribution: summarize(combined.filter(r => r.route === 'M15/M1')), rows: combined } };
    }
  }
}
const baseline = runs.OBSERVED_BARS.HL['Current rules'].standalone.rows;
const cohort = (field: 'internal' | 'internalStructure') => Object.fromEntries(
  ['bearish/bullish', 'bullish/bearish', 'bearish/bearish', 'bullish/bullish', 'unknown', 'ambiguous'].map(key => [key,
    summarize(baseline.filter((r: any) => key === 'unknown' || key === 'ambiguous' ? r.h1[field] === key
      : r.h1.main + '/' + r.h1[field] === key)),
  ]));
const tradeEvidence = baseline.map((r: any) => ({ plannedNepal: r.plannedNepal, direction: r.direction, zone: r.zoneName,
  mainH1: r.h1.main, internalStructureH1: r.h1.internalStructure, internalChochH1: r.h1.internal,
  structureEvidence: r.h1.structureEvidence, chochEvidence: r.h1.latestInternalEvidence,
  h1LastClosed: r.h1.lastClosedBar, resetAt: r.h1.resetAt,
  outcome: r.status, grossUSD: r.grossUSD, netR: r.netR, id: r.id,
  fillH1: r.filledAt === undefined ? undefined : snapshot('H1', r.filledAt) }));
const method = { createdUTC: new Date().toISOString(), strategy: 'Abhi 15/1 Stratgy',
  question: 'H1 main bearish but H1 internal bullish: effect of withholding the existing M15/M1 entry.',
  periodNepal: frozen.method.periodNepal, source: frozen.method.source, sourceSHA256: sha(frozen.method.source),
  qualificationLedger: frozenStem + '.json', sourceHashesVerified: true,
  decisionTime: 'Original M1 entry confirmation/planning time; last 1500 fully closed native H1 bars only. H1 main trend exactly matches the fresh production qualification for every candidate.',
  internalStructure: 'Latest completed ISS seed, internal BOS or internal CHoCH since the latest external H1 CHoCH. No active post-reset event is unknown; conflicting directions at the latest timestamp are ambiguous.',
  internalChoch: 'Separate narrower check of latest confirmed internal CHoCH since the latest external H1 CHoCH. Old historical labels before an external reset are not current signals.',
  rules: 'M15 source zones, M1 triggers, entry and initial stop, frozen opposing-zone target and risk unchanged. Skip gates retain unknown state; require gates exclude unknown state. Limits are decided at planning, not with future fill-time information.',
  scope: 'Entry admission filters on the fresh current-rule candidate universe; does not replace the H1 main bias with internal bias or introduce new opposite-direction trades.',
  scheduling: 'Each filter independently reschedules M15/M1-only candidates. Also replayed with existing H1/M5 competitors unchanged.',
  exits: frozen.method.exits, risk: '$50 full / $25 half initial risk, fixed dollars, fractional lots, no compounding.',
  costs: 'Gross before actual costs; assumed 0.20 and 0.50 price-unit cost sensitivity included. No measured historical spread, commission or slippage distribution.',
  audit: 'Independent replay exactly reproduces all original admissions, fill/exit times, outcomes and R for HL/LH and observed/strict-gap policies. No missing bars reconstructed.',
  limitations: 'Small sample; no independent holdout or statistical significance claim. Unknown state is not agreement. Positive-return trades include partial-profit exits followed by entry-stop.',
};
const result = { method, runs, structureCohorts: cohort('internalStructure'), chochCohorts: cohort('internal'), tradeEvidence, annotatedCandidates: annotated };
fs.writeFileSync(stem + '.json', JSON.stringify(result, null, 2));
const columns = ['plannedNepal', 'direction', 'zone', 'mainH1', 'internalStructureH1', 'internalChochH1', 'outcome', 'grossUSD', 'netR', 'id'];
const esc = (value: any) => '"' + String(value ?? '').replaceAll('"', '""') + '"';
fs.writeFileSync(stem + '-trades.csv', columns.join(',') + '\n' + tradeEvidence.map((r: any) => columns.map(k => esc(r[k])).join(',')).join('\n') + '\n');
const money = (n: number) => '$' + n.toFixed(2);
let md = '# Abhi 15/1 Stratgy: H1 main versus H1 internal structure\n\n';
md += 'Fresh current-rule candidate qualification on saved XAUUSD bars, September 23–December 22, 2026 (Nepal dates). Only H1 context is varied. M15 zones and M1 entries are unchanged.\n\n';
md += '| H1 filter | Closed | Profitable | TP2 | Full SL | Gross | After assumed 0.20 cost | Closed drawdown |\n|---|---:|---:|---:|---:|---:|---:|---:|\n';
for (const [name, run] of Object.entries(runs.OBSERVED_BARS.HL) as [string, any][]) {
  const s = run.standalone.summary;
  md += `| ${name} | ${s.closed} | ${s.wins} | ${s.TP2} | ${s.SL} | ${money(s.grossUSD)} | ${money(s.cost020USD)} | ${money(s.closedDrawdownUSD)} |\n`;
}
md += '\nSkip filters retain setups with no current internal direction. Require filters exclude them. Profit uses $50 full / $25 half initial risk; actual trading costs are not measured. Profitable includes partial profit followed by the remaining position stopping at entry, not only TP2.\n\n';
for (const [title, groups] of [['H1 internal structure (ISS/BOS/CHoCH)', result.structureCohorts], ['Confirmed H1 internal CHoCH only', result.chochCohorts]] as const) {
  md += `## ${title}\n\n| H1 main / H1 internal | Closed | Profitable | Gross |\n|---|---:|---:|---:|\n`;
  for (const [name, s] of Object.entries(groups)) md += `| ${name} | ${s.closed} | ${s.wins} | ${money(s.grossUSD)} |\n`;
  md += '\n';
}
md += '## Every M15/M1 trade\n\n| Entry confirmation Nepal | Direction | Zone | H1 main | H1 internal structure | H1 internal CHoCH | Outcome | Gross |\n|---|---|---|---|---|---|---|---:|\n';
for (const r of tradeEvidence) md += `| ${r.plannedNepal} | ${r.direction} | ${r.zone} | ${r.mainH1} | ${r.internalStructureH1} | ${r.internalChochH1} | ${r.outcome} | ${money(r.grossUSD ?? 0)} |\n`;
md += '\n## Method and limitations\n\n';
for (const [key, value] of Object.entries(method)) md += `- ${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}\n`;
fs.writeFileSync(stem + '.md', md);
console.log(JSON.stringify({ comparisons: Object.fromEntries(Object.entries(runs.OBSERVED_BARS.HL).map(([k, r]: [string, any]) => [k, r.standalone.summary])),
  structureCohorts: result.structureCohorts, chochCohorts: result.chochCohorts,
  trades: tradeEvidence.map(({ fillH1, structureEvidence, chochEvidence, ...r }: any) => r), report: stem + '.md' }, null, 2));
