// OFFLINE RESEARCH ONLY. Reads archived candles and production functions.
// Produces reports; no server, bridge, account APIs or order functions are used.
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { analyzeMarketStructure, applyTradeableZoneEngulfingFallback, detectEngulfingPatternAt,
  isGoldZoneEntryBlocked, confirmationCandleHasDirectionalBodyStrength, DISABLED_HIGHER_TIMEFRAME_CONFIRMATION,
  type StructureCandle as Bar, type StructureZone, type MarketStructureResult } from '../src/services/marketStructure';
import { findGoldZoneEntrySignal } from '../src/services/mtf';
import { goldScalpingSetupWick, goldScalpingRiskAllocation, goldScalpingHasFibConfluence,
  goldScalpingHigherZoneOverlap, goldScalpingOpposingTarget, isGoldScalpingEntryZoneAllowed,
  goldScalpingH1TrendResolver, abhi15OneTp2Target } from '../src/services/goldScalping';
import { goldCountertrendDecision } from '../src/services/goldCountertrend';
import { buildAlternatingSwingFibs, buildOneHourSwingFibs } from '../src/services/swingFib';
import { applySwingFibConfluence, applyPostChochH1SwingFibConfluence } from '../src/services/swingFibConfluence';
import { buildDayFibs, selectDayFibForTime } from '../src/services/dayFib';
import { applyDayFibConfluence } from '../src/services/dayFibConfluence';
import { isNepalTradingTime, nepalTradingSessionEnd } from '../src/services/tradingTime';
import { selectExtremeAPlusTjl2Zones } from '../src/services/zoneConfluence';
import type { TradeTimeframe as TF } from '../src/services/tradeLevels';

const stem = 'reports/abhi-15-1-confirmed-turn-tp2-2026-12-28';
const source = 'reports/gold-zone-market-data-2026-12-23.json';
const archive = JSON.parse(fs.readFileSync(source, 'utf8'));
const reference = JSON.parse(fs.readFileSync('reports/abhi-15-1-zone-visit-sl-2026-12-24.json', 'utf8'));
const from = Date.parse(reference.method.fromUTC) / 1000, until = Date.parse(reference.method.untilExclusiveUTC) / 1000;
const fullRisk = Number(process.argv.find(a => a.startsWith('--risk='))?.split('=')[1] ?? 50);
assert.ok(Number.isFinite(fullRisk) && fullRisk > 0);
const seconds: Record<TF, number> = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D: 86400 };
const confirmation: Record<TF, number> = { M1: 300, M5: DISABLED_HIGHER_TIMEFRAME_CONFIRMATION,
  M15: 3600, M30: 3600, H1: 14400, H4: 86400, D: 604800 };
const data = Object.fromEntries(Object.entries(seconds).map(([tf, step]) => [tf,
  [...new Map((archive.candles[tf] as Bar[]).filter(b => b.complete !== false && b.time + step <= until
    && [b.time, b.open, b.high, b.low, b.close].every(Number.isFinite)
    && b.low > 0 && b.high >= Math.max(b.open, b.close) && b.low <= Math.min(b.open, b.close))
    .map(b => [b.time, b])).values()].sort((a, b) => a.time - b.time)])) as Record<TF, Bar[]>;
const iso = (t: number) => new Date(t * 1000).toISOString();
const nepal = (t: number) => new Date((t + 20700) * 1000).toISOString().replace('T', ' ').slice(0, 19);
const sha = (p: string) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const modes = ['OLD_ZONE_ONLY', 'NEW_LEVEL_OR_ZONE'] as const;
type Mode = typeof modes[number];
type Path = 'HL' | 'LH';
type Gap = 'OBSERVED_BARS' | 'STRICT_GAP_STOP';
const method = {
  createdUTC: new Date().toISOString(), source, sourceSHA256: sha(source),
  sourceFiles: Object.fromEntries(['src/services/goldScalping.ts', 'src/services/goldCountertrend.ts',
    'src/services/marketStructure.ts', 'src/services/mtf.ts', 'src/services/tradeLevels.ts',
    'src/services/swingFib.ts', 'src/services/swingFibConfluence.ts', 'src/services/dayFib.ts',
    'src/services/dayFibConfluence.ts', 'src/services/zoneConfluence.ts', 'src/services/tradingTime.ts',
    'reports/backtest-abhi-15-1-confirmed-turn-tp2-2026-12-28.ts'].map(p => [p, sha(p)])),
  periodNepal: '2026-09-23 inclusive through 2026-12-23 exclusive; last full Nepal day December 22',
  fromUTC: iso(from), untilExclusiveUTC: iso(until), fullRiskUSD: fullRisk, halfRiskUSD: fullRisk / 2,
  sizing: 'Fixed USD setup risk, no compounding. Continuous fractional lots; broker volume-step constraints not simulated.',
  modes: {
    OLD_ZONE_ONLY: 'Nearest active valid opposing M15 zone. Reject setup if nearest zone offers less than 3R or no zone exists.',
    NEW_LEVEL_OR_ZONE: 'Production abhi15OneTp2Target: nearest eligible confirmed alternating M15 turning low/high or opposing M15 zone strictly beyond 3R. Turns require a later completed close through the extreme candle opposite edge, known before entry. Original nearest opposing-zone qualification is preserved; its target is retained if no beyond-3R alternative exists. Equal-price zones take priority.',
  },
  targetHistory: 'Last 5000 completed native M15 candles at planning, matching current live M15 request size. Frozen target and source evidence; no future M15 extremes or turn confirmations.',
  qualification: 'Fresh complete chronological scan, M15/M1 only. Both modes share first eligible confirmation, closed H1 direction, source/derived-zone rules, H1 overlap, Extreme A+, sessions, current-visit SL plus 5-pip buffer, total 50-pip cap, risk allocation, and new countertrend guard.',
  structure: 'Same rolling 1500 completed bars and VIP/Fib mappings as the archived audited study, to isolate TP2. This research window is not a full live-feed/broker replication.',
  exits: 'Original risk fractions: 50% at 1R then break-even stop, another 30% at 3R, final 20% at frozen TP2. RF/BE final exits are neutral classifications but partial cash profits remain included.',
  portfolio: 'Each mode independently reserves one position/pending order at a time and one attempt per zone. Same-time zone ID tie-break. Paired-exit comparison separately fixes the old admitted entries.',
  execution: 'Native observed M1 bid OHLC, separate O-H-L-C and O-L-H-C scenario paths. LIMIT entries cannot fill after expiry/session. Adverse opening-stop gaps use observed opening price.',
  gaps: 'OBSERVED_BARS carries through missing periods and flags exposure. STRICT_GAP_STOP keeps first-gap outcomes unresolved and reserves portfolio to study end. Neither invents missing ticks.',
  costs: 'Gross USD before actual spread/commission/slippage. Separate assumed 0.20 and 0.50 price-unit round-trip cost scenarios, charged on filled notional. These are sensitivities, not measured broker costs.',
  limits: 'Reused three-month sample, no independent holdout. Archive broker-to-UTC conversion not independently checked for historical DST. Historical news, daily loss limits, spread/freshness, broker fills/volume steps and all live guards are not replicated.',
  coverage: Object.fromEntries(Object.entries(data).map(([tf, bars]) => [tf, { bars: bars.length, firstUTC: iso(bars[0].time), lastUTC: iso(bars.at(-1)!.time) }])),
};
fs.writeFileSync(stem + '-plan.json', JSON.stringify(method, null, 2));

const endAt = (bars: readonly Bar[], step: number, at: number) => {
  let lo = 0, hi = bars.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (bars[mid].time + step <= at) lo = mid + 1; else hi = mid; }
  return lo;
};
type Snapshot = { end: number; bars: Bar[]; result: MarketStructureResult };
const rawCache = new Map<TF, Snapshot>(), zoneCache = new Map<TF, { key: string; zones: StructureZone[]; bars: Bar[] }>();
function rawSnapshot(tf: TF, at: number): Snapshot {
  const end = endAt(data[tf], seconds[tf], at), old = rawCache.get(tf);
  if (old?.end === end) return old;
  assert.ok(end >= 1500, `Insufficient ${tf} warmup`);
  const bars = data[tf].slice(end - 1500, end);
  const result = analyzeMarketStructure(bars, { allowSupplyDemand: ['H1', 'H4', 'D'].includes(tf),
    sourceBarSeconds: seconds[tf], confirmationBarSeconds: confirmation[tf], zoneVisualBars: 30 });
  const snapshot = { end, bars, result }; rawCache.set(tf, snapshot); return snapshot;
}
function zonesAt(tf: 'M15' | 'H1', at: number) {
  const base = rawSnapshot(tf, at), h4 = rawSnapshot('H4', at), h1 = rawSnapshot('H1', at), day = rawSnapshot('D', at);
  const key = [base.end, h4.end, h1.end, day.end].join(':');
  const old = zoneCache.get(tf); if (old?.key === key) return old;
  const frames: TF[] = tf === 'M15' ? ['H1', 'H4'] : ['H4', 'D'];
  const structure = analyzeMarketStructure(base.bars, { allowSupplyDemand: tf === 'H1', sourceBarSeconds: seconds[tf],
    confirmationBarSeconds: confirmation[tf], zoneVisualBars: 30,
    vipSupport: frames.map(timeframe => ({ timeframe, zones: rawSnapshot(timeframe, at).result.zones })) });
  const seed = h4.result.lines.filter(l => l.type === 'swing' && l.fromTime !== l.toTime && l.fromPrice !== l.toPrice)
    .sort((a, b) => a.toTime - b.toTime)[0];
  const moves = seed ? buildAlternatingSwingFibs(h4.bars, { sourceTime: seed.fromTime, sourcePrice: seed.fromPrice,
    zeroTime: seed.toTime, zeroPrice: seed.toPrice }) : [];
  let zones = applySwingFibConfluence(base.bars, structure.zones, moves).zones;
  if (tf === 'M15') {
    zones = applyDayFibConfluence(base.bars, zones, selectDayFibForTime(buildDayFibs(base.bars), at), 10, at).zones;
    zones = applyPostChochH1SwingFibConfluence(base.bars, zones, structure.lines, buildOneHourSwingFibs(h1.bars, h1.result.markers));
  }
  for (const lower of (tf === 'M15' ? ['M30'] : ['M15', 'M30']) as TF[]) {
    const end = endAt(data[lower], seconds[lower], at);
    zones = applyTradeableZoneEngulfingFallback(data[lower].slice(Math.max(0, end - 1500), end), zones, lower, tf === 'H1');
  }
  const result = { key, zones, bars: base.bars }; zoneCache.set(tf, result); return result;
}
const lowerCache = new Map<string, { key: string; result: MarketStructureResult }>();
function lowerSnapshot(at: number) {
  const base = rawSnapshot('M1', at), supporting = (['M5', 'M15'] as const).map(timeframe => ({ timeframe, snapshot: rawSnapshot(timeframe, at) }));
  const key = [base.end, ...supporting.map(s => s.snapshot.end)].join(':');
  if (lowerCache.get('M1')?.key === key) return lowerCache.get('M1')!.result;
  const result = analyzeMarketStructure(base.bars, { allowSupplyDemand: false, sourceBarSeconds: 60,
    confirmationBarSeconds: 300, zoneVisualBars: 30,
    vipSupport: supporting.map(s => ({ timeframe: s.timeframe, zones: s.snapshot.result.zones })) });
  lowerCache.set('M1', { key, result }); return result;
}
const h1Trend = goldScalpingH1TrendResolver(data.H1);
const events: number[] = [];
for (let i = 1500; i < data.M1.length - 1; i++) {
  const b = data.M1[i], at = b.time + 60;
  if (at < from - 7 * 86400 || at >= until || data.M1[i + 1].time !== at || !isNepalTradingTime(at)
    || !(b.high > b.low) || Math.abs(b.close - b.open) / (b.high - b.low) + 1e-9 < .6
    || !confirmationCandleHasDirectionalBodyStrength(b)) continue;
  const local = data.M1.slice(i - 9, i + 1);
  if (detectEngulfingPatternAt(local, local.length - 1, 10, local.map(() => true))) events.push(i);
}
const candidates: Record<Mode, any[]> = { OLD_ZONE_ONLY: [], NEW_LEVEL_OR_ZONE: [] };
const rejected: Record<Mode, any[]> = { OLD_ZONE_ONLY: [], NEW_LEVEL_OR_ZONE: [] };
const first = new Set<string>(), upstream: Record<string, number> = {};
const count = (reason: string) => { upstream[reason] = (upstream[reason] ?? 0) + 1; };
const started = performance.now();
for (let n = 0; n < events.length; n++) {
  if (n % 200 === 0) console.log(JSON.stringify({ stage: 'qualification', done: n, total: events.length,
    candidates: Object.fromEntries(modes.map(mode => [mode, candidates[mode].length])), seconds: Math.round((performance.now() - started) / 1000) }));
  const index = events[n], b = data.M1[index], at = b.time + 60, direction = b.close > b.open ? 'bullish' : 'bearish';
  if (h1Trend(at) !== direction) continue;
  const snapshot = zonesAt('M15', at), h1Zones = zonesAt('H1', at).zones;
  const history = data.M1.slice(index - 1499, index + 1), lower = lowerSnapshot(at);
  const blockedExtremes = selectExtremeAPlusTjl2Zones(snapshot.zones, .1).blockedZoneIds;
  for (const zone of [...snapshot.zones].sort((a, b) => a.id.localeCompare(b.id))) {
    const zoneKey = `M15:${zone.id}`;
    if (first.has(zoneKey) || zone.isBuy !== (direction === 'bullish')) continue;
    if (!isGoldScalpingEntryZoneAllowed(zone)) { count('INTERNAL_DISABLED'); continue; }
    if (blockedExtremes.has(zone.id)) { count('EXTREME_BLOCKED'); continue; }
    const signal = findGoldZoneEntrySignal(zone, 'M15', history, lower.zones, h1Trend, snapshot.zones);
    if (!signal) continue;
    first.add(zoneKey);
    if (signal.time !== b.time) { count('EARLIER_FIRST_CONFIRMATION'); continue; }
    if (isGoldZoneEntryBlocked(zone, snapshot.bars, 'M15', .1, signal.time)) { count('ZONE_OPPORTUNITY'); continue; }
    if (goldScalpingHigherZoneOverlap(zone, 'M15', h1Zones, at)) { count('H1_OVERLAP'); continue; }
    const bias = Object.fromEntries((['D', 'H4', 'H1', 'M15'] as const).map(tf => [tf, rawSnapshot(tf, at).result.trend]));
    const countertrend = goldCountertrendDecision({ symbol: 'XAUUSD', direction: zone.isBuy ? 'BUY' : 'SELL',
      signalAt: signal.time, signalTimeframe: 'M1' }, bias, rawSnapshot('M15', at).result.lines);
    if (countertrend.blocked) { count(countertrend.reason!); continue; }
    const wick = goldScalpingSetupWick(zone, data.M1.slice(0, index + 1), signal);
    if (!wick) { count('UNKNOWN_SETUP_WICK'); continue; }
    const sign = zone.isBuy ? 1 : -1, next = data.M1[index + 1], stop = wick.price - sign * .5;
    const openRisk = sign * (next.open - stop);
    if (!(openRisk > 0)) { count('INVALID_OPEN_STOP'); continue; }
    const entry = stop + sign * Math.min(openRisk, 5), risk = sign * (entry - stop);
    const m15End = endAt(data.M15, 900, at), m15 = data.M15.slice(Math.max(0, m15End - 5000), m15End);
    for (const mode of modes) {
      const original = goldScalpingOpposingTarget(zone, 'M15', snapshot.zones, entry, at);
      const originalQualified = original && sign * (original.price - entry) + 1e-8 >= 3 * risk;
      const target = mode === 'OLD_ZONE_ONLY' || !originalQualified ? original
        : abhi15OneTp2Target(zone, snapshot.zones, m15, entry, stop, at) ?? original;
      const reject = (reason: string) => rejected[mode].push({ reason, at, zoneId: zone.id });
      if (!target) { reject('NO_TARGET'); continue; }
      if (sign * (target.price - entry) + 1e-8 < 3 * risk) { reject('TARGET_UNDER_3R'); continue; }
      const pending = openRisk > 5 + 1e-9;
      if (pending && sign * (next.open - target.price) >= -1e-9) { reject('TARGET_PASSED_AT_PLAN'); continue; }
      if (at < from) continue;
      const multiplier = goldScalpingRiskAllocation(zone, at);
      candidates[mode].push({ mode, id: `${zoneKey}:${at}`, zoneKey, zoneName: zone.name, direction: zone.isBuy ? 'BUY' : 'SELL',
        zoneTimeframe: 'M15', confirmationTimeframe: 'M1', route: 'M15/M1', signalAt: signal.time, engulfingType: signal.type,
        confirmationRoute: signal.choch ? 'MTF_CHOCH' : 'DIRECT', plannedAt: at, plannedNepal: nepal(at), sign,
        entry, stop, target: target.price, risk, riskPips: Math.round(risk * 1000) / 100, nextOpen: next.open,
        oneR: entry + sign * risk, threeR: entry + sign * 3 * risk, targetR: sign * (target.price - entry) / risk,
        orderType: pending ? 'LIMIT' : 'MARKET', multiplier, cashRisk: fullRisk * multiplier,
        lots: fullRisk * multiplier / (risk * 100), expiresAt: Math.min(at + 240 * 60, nepalTradingSessionEnd(at)!),
        zoneTarget: target, setupWick: wick, executionIndex: index + 1, biasAtEntry: bias,
        opposingEvidence: snapshot.zones.filter(z => z.isBuy !== zone.isBuy).map(z => ({ ...z })),
        m15TargetWindow: { first: m15[0]?.time, last: m15.at(-1)?.time, count: m15.length },
        fibConfluence: goldScalpingHasFibConfluence(zone, at) });
    }
  }
}

function replay(r: any, path: Path, gapPolicy: Gap) {
  let filled = r.orderType === 'MARKET', filledAt: number | undefined = filled ? r.plannedAt : undefined;
  let oneR = false, threeR = false, netR = 0, remaining = 1, status = 'OPEN_AT_END', endTime = until, gaps = 0, done = false;
  const close = (price: number, fraction: number) => { netR += fraction * r.sign * (price - r.entry) / r.risk; remaining -= fraction; };
  const visit = (price: number, time: number, opening = false) => {
    if (!filled) {
      if (time >= r.expiresAt || !isNepalTradingTime(time)) { status = 'CANCELLED_SESSION'; endTime = Math.min(time, r.expiresAt); done = true; return; }
      if (r.sign * (price - r.target) >= -1e-9) { status = 'CANCELLED_TARGET'; endTime = time + 60; done = true; return; }
      if (r.sign * (price - r.entry) > 1e-9) return;
      filled = true; filledAt = time;
    }
    const stop = oneR ? r.entry : r.stop;
    if (r.sign * (price - stop) <= 1e-9) {
      close(opening ? price : stop, remaining); status = oneR ? threeR ? 'THREE_R_THEN_BE' : 'ONE_R_THEN_BE' : 'SL';
      endTime = time + 60; done = true; return;
    }
    if (!oneR && r.sign * (price - r.oneR) >= -1e-9) { close(r.oneR, .5); oneR = true; }
    if (!threeR && r.sign * (price - r.threeR) >= -1e-9) { close(r.threeR, .3); threeR = true; }
    if (r.sign * (price - r.target) >= -1e-9) { close(r.target, remaining); status = 'TP2'; endTime = time + 60; done = true; }
  };
  for (let i = r.executionIndex; i < data.M1.length && !done; i++) {
    const b = data.M1[i]; if (b.time >= until) break;
    if (i > r.executionIndex && b.time !== data.M1[i - 1].time + 60) {
      gaps++; if (gapPolicy === 'STRICT_GAP_STOP') { status = 'HISTORY_GAP'; endTime = until; break; }
    }
    visit(b.open, b.time, true);
    const points = path === 'HL' ? [b.open, b.high, b.low, b.close] : [b.open, b.low, b.high, b.close];
    for (let j = 1; j < points.length && !done; j++) {
      const a = points[j - 1], z = points[j];
      const levels = [r.entry, r.stop, r.oneR, r.threeR, r.target].filter(p => p >= Math.min(a, z) && p <= Math.max(a, z))
        .sort((x, y) => z >= a ? x - y : y - x);
      for (const p of [...levels, z]) { visit(p, b.time); if (done) break; }
    }
  }
  const closed = filled && remaining < 1e-8;
  return { ...r, path, gapPolicy, filled, filledAt, endTime, status, remaining, netR, gapCrossings: gaps,
    oneRHit: oneR, threeRHit: threeR, grossUSD: closed ? netR * r.cashRisk : undefined,
    cost020USD: closed ? netR * r.cashRisk - .2 / r.risk * r.cashRisk : undefined,
    cost050USD: closed ? netR * r.cashRisk - .5 / r.risk * r.cashRisk : undefined,
    realizedPartialUSD: !closed ? netR * r.cashRisk : 0,
    holdingMinutes: closed ? (endTime - filledAt!) / 60 : undefined };
}
function summary(rows: any[]) {
  const closed = rows.filter(r => r.filled && r.remaining < 1e-8), sum = (key: string) => closed.reduce((a, r) => a + (r[key] ?? 0), 0);
  let equity = 0, peak = 0, maxClosedDrawdownUSD = 0;
  for (const r of [...closed].sort((a, b) => a.endTime - b.endTime)) { equity += r.grossUSD; peak = Math.max(peak, equity); maxClosedDrawdownUSD = Math.max(maxClosedDrawdownUSD, peak - equity); }
  const grossProfitUSD = closed.reduce((s, r) => s + Math.max(0, r.grossUSD), 0), grossLossUSD = closed.reduce((s, r) => s - Math.min(0, r.grossUSD), 0);
  return { admitted: rows.length, filled: rows.filter(r => r.filled).length, closed: closed.length,
    TP2: closed.filter(r => r.status === 'TP2').length, SL: closed.filter(r => r.status === 'SL').length,
    RF: closed.filter(r => ['ONE_R_THEN_BE', 'THREE_R_THEN_BE'].includes(r.status)).length,
    cancelled: rows.filter(r => r.status.startsWith('CANCELLED')).length,
    unresolved: rows.filter(r => ['HISTORY_GAP', 'OPEN_AT_END'].includes(r.status)).length,
    gapExposedClosed: closed.filter(r => r.gapCrossings).length, grossUSD: sum('grossUSD'), netR: sum('netR'),
    cost020USD: sum('cost020USD'), cost050USD: sum('cost050USD'), grossProfitUSD, grossLossUSD,
    profitFactor: grossLossUSD > 0 ? grossProfitUSD / grossLossUSD : null, maxClosedDrawdownUSD,
    priceLevelTargets: rows.filter(r => r.zoneTarget.kind === 'price-low' || r.zoneTarget.kind === 'price-high').length,
    averageHoldingMinutes: closed.length ? sum('holdingMinutes') / closed.length : 0,
    openRealizedPartialUSD: rows.reduce((s, r) => s + r.realizedPartialUSD, 0) };
}
const runs: any = {}, paired: any = {};
for (const policy of ['OBSERVED_BARS', 'STRICT_GAP_STOP'] as const) {
  runs[policy] = {}; paired[policy] = {};
  for (const path of ['HL', 'LH'] as const) {
    runs[policy][path] = {};
    for (const mode of modes) {
      let busy = -Infinity; const used = new Set<string>(), rows: any[] = [];
      for (const candidate of candidates[mode]) {
        if (candidate.plannedAt < busy || used.has(candidate.zoneKey)) continue;
        const row = replay(candidate, path, policy); rows.push(row); busy = row.endTime; used.add(candidate.zoneKey);
      }
      runs[policy][path][mode] = { candidateCount: candidates[mode].length, summary: summary(rows), rows };
    }
    const oldRows = runs[policy][path].OLD_ZONE_ONLY.rows;
    const expected = reference.runs[policy][path].CURRENT_VISIT_WICKS.rows;
    assert.deepEqual(oldRows.map((r: any) => r.id), expected.map((r: any) => r.id), 'Old portfolio must reproduce archived admitted IDs');
    for (let i = 0; i < oldRows.length; i++) {
      for (const key of ['entry', 'stop', 'target', 'status', 'filledAt', 'endTime']) assert.equal(oldRows[i][key], expected[i][key], `Baseline mismatch ${key}`);
      assert.ok(Math.abs(oldRows[i].netR - expected[i].netR) < 1e-8, 'Baseline R mismatch');
    }
    const newById = new Map(candidates.NEW_LEVEL_OR_ZONE.map(r => [r.id, r]));
    const matched = oldRows.filter((r: any) => newById.has(r.id));
    const newRows = matched.map((r: any) => replay(newById.get(r.id), path, policy));
    paired[policy][path] = { old: summary(matched), new: summary(newRows), rows: matched.map((old: any, i: number) => ({
      id: old.id, plannedNepal: old.plannedNepal, direction: old.direction, zoneName: old.zoneName,
      cashRisk: old.cashRisk, entry: old.entry, stop: old.stop, oldTarget: old.target, newTarget: newRows[i].target,
      oldTargetR: old.targetR, newTargetR: newRows[i].targetR, newTargetKind: newRows[i].zoneTarget.kind ?? 'zone',
      oldStatus: old.status, newStatus: newRows[i].status, oldGrossUSD: old.grossUSD, newGrossUSD: newRows[i].grossUSD,
      deltaUSD: old.grossUSD === undefined || newRows[i].grossUSD === undefined ? undefined : newRows[i].grossUSD - old.grossUSD,
    })) };
  }
}
assert.deepEqual(candidates.NEW_LEVEL_OR_ZONE.map(r => r.id), candidates.OLD_ZONE_ONLY.map(r => r.id), 'TP2-only change must preserve candidate IDs');
assert.deepEqual(candidates.OLD_ZONE_ONLY.map(r => r.id), reference.candidatesByMode.CURRENT_VISIT_WICKS.map((r: any) => r.id));
const audit = { baselineReproduced: true, scenarios: 4, oldCandidateCount: candidates.OLD_ZONE_ONLY.length,
  newCandidateCount: candidates.NEW_LEVEL_OR_ZONE.length, completedUTC: new Date().toISOString(),
  elapsedSeconds: Math.round((performance.now() - started) / 1000) };
const output = { method, audit, candidates, rejected, upstream, runs, paired };
fs.writeFileSync(stem + '.json', JSON.stringify(output, null, 2));
fs.writeFileSync(stem + '-audit.json', JSON.stringify(audit, null, 2));
const esc = (v: unknown) => '"' + String(v ?? '').replaceAll('"', '""') + '"';
const columns = ['mode', 'path', 'gapPolicy', 'plannedNepal', 'direction', 'zoneName', 'cashRisk', 'lots', 'entry', 'stop', 'target', 'targetR', 'status', 'grossUSD', 'cost020USD', 'cost050USD', 'filledAt', 'endTime', 'gapCrossings', 'id'];
const rows = (['OBSERVED_BARS', 'STRICT_GAP_STOP'] as const).flatMap(policy => (['HL', 'LH'] as const).flatMap(path => modes.flatMap(mode => runs[policy][path][mode].rows)));
fs.writeFileSync(stem + '-trades.csv', columns.join(',') + '\n' + rows.map(r => columns.map(k => esc(r[k])).join(',')).join('\n') + '\n');
const pcols = ['plannedNepal', 'direction', 'zoneName', 'cashRisk', 'entry', 'stop', 'oldTarget', 'newTarget', 'oldTargetR', 'newTargetR', 'newTargetKind', 'oldStatus', 'newStatus', 'oldGrossUSD', 'newGrossUSD', 'deltaUSD', 'id'];
fs.writeFileSync(stem + '-paired-trades.csv', pcols.join(',') + '\n' + paired.OBSERVED_BARS.HL.rows.map((r: any) => pcols.map(k => esc(r[k])).join(',')).join('\n') + '\n');
let md = '# Abhi 15/1 confirmed-turn TP2 comparison\n\n' + method.periodNepal + '. Fixed risk $' + fullRisk + ' full / $' + fullRisk / 2 + ' half, USD, no compounding.\n\n';
md += '## Independently scheduled portfolios\n\n| Path / gaps | Rule | Candidates | Closed | TP2 | SL | RF neutral | Unfilled | Unresolved | Gross USD | USD with assumed 0.20 cost | Closed drawdown USD |\n|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|\n';
for (const policy of ['OBSERVED_BARS', 'STRICT_GAP_STOP']) for (const path of ['HL', 'LH']) for (const mode of modes) {
  const r = runs[policy][path][mode], s = r.summary;
  md += `| ${path} / ${policy} | ${mode} | ${r.candidateCount} | ${s.closed} | ${s.TP2} | ${s.SL} | ${s.RF} | ${s.admitted - s.filled} | ${s.unresolved} | ${s.grossUSD.toFixed(2)} | ${s.cost020USD.toFixed(2)} | ${s.maxClosedDrawdownUSD.toFixed(2)} |\n`;
}
md += '\nRF exits remain neutral labels even when partial closes generate positive cash. Gross cash includes those partial proceeds. Costs are assumptions, not measured executions. Unresolved/open positions are excluded from closed P/L; their partial realized cash is separate in JSON.\n\n';
md += '## Same-entry TP2-only comparison (HL, observed bars)\n\n| Nepal entry plan | Side | Zone | Old TP2 | New TP2 | Old result | New result | Old USD | New USD | Change USD |\n|---|---|---|---:|---:|---|---|---:|---:|---:|\n';
for (const r of paired.OBSERVED_BARS.HL.rows) md += `| ${r.plannedNepal} | ${r.direction} | ${r.zoneName} | ${r.oldTarget.toFixed(3)} | ${r.newTarget.toFixed(3)} | ${r.oldStatus} | ${r.newStatus} | ${r.oldGrossUSD?.toFixed(2) ?? 'unresolved'} | ${r.newGrossUSD?.toFixed(2) ?? 'unresolved'} | ${r.deltaUSD?.toFixed(2) ?? 'unresolved'} |\n`;
md += '\n## Method and limits\n\n' + Object.entries(method).filter(([k]) => ['sizing','targetHistory','qualification','structure','exits','portfolio','execution','gaps','costs','limits'].includes(k)).map(([k,v]) => `- **${k}:** ${v}`).join('\n');
md += '\n- **Baseline check:** old candidate IDs, entries, stops, targets, fills, exit times, outcomes and R reproduce the archived audited current-visit study across both OHLC paths and both gap policies.\n- This is historical model output, not actual account P/L or proof of future profitability. Neither OHLC path is a reconstruction of the unknown tick order.\n';
fs.writeFileSync(stem + '.md', md);
console.log(JSON.stringify({ stage: 'done', audit, portfolios: Object.fromEntries(['HL','LH'].map(path => [path,
  Object.fromEntries(modes.map(mode => [mode, runs.OBSERVED_BARS[path][mode].summary]))])),
  paired: Object.fromEntries(['HL','LH'].map(path => [path, {old: paired.OBSERVED_BARS[path].old, new: paired.OBSERVED_BARS[path].new}])), report: stem + '.md' }));
