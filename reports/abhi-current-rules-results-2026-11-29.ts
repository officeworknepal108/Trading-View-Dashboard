// Offline historical estimate only. Uses pure analysis imports; never starts the server or sends orders.
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { runVolumeStudy } from '../src/services/volumeEngulfingStudy';
import { scalpOneToOnePullbackSignals } from '../src/services/scalpOneToOne';
import { analyzeMarketStructure } from '../src/services/marketStructure';
import { opposingFibProfitZones } from '../src/services/mt5Automation';
import { buildAlternatingSwingFibs, buildOneHourSwingFibs } from '../src/services/swingFib';
import { applySwingFibConfluence, applyPostChochH1SwingFibConfluence } from '../src/services/swingFibConfluence';
import { buildDayFibs, selectDayFibForTime } from '../src/services/dayFib';
import { applyDayFibConfluence } from '../src/services/dayFibConfluence';
import { isNepalTradingTime } from '../src/services/tradingTime';

const stem = 'reports/abhi-current-rules-results-2026-11-29';
const sourcePath = 'reports/scalp-obstacle-research-2026-11-26-market-data.json';
const sourceBytes = fs.readFileSync(sourcePath);
const market = JSON.parse(sourceBytes.toString()), sources: any = market.candles;
const config = JSON.parse(fs.readFileSync('data/mt5-automation.json', 'utf8'));
const start = Date.parse('2026-10-07T00:00:00+05:45') / 1000;
const end = Date.parse('2026-11-26T00:00:00+05:45') / 1000;
const initialBalance = 5000, riskPercent = config.scalpOneToOneRiskPercent;
const seconds: any = { M15: 900, M30: 1800, H1: 3600, H4: 14400, D: 86400 };
const confirmations: any = { M15: 3600, M30: 3600, H1: 14400, H4: 86400, D: 604800 };
const frames = ['M15', 'M30', 'H1', 'H4', 'D'];
const day = (t: number) => new Date((t + 20700) * 1000).toISOString().slice(0, 10);
const clock = (t: number) => new Date((t + 20700) * 1000).toISOString().replace('T', ' ').slice(0, 19);
const cutoff = Math.min(sources.M1.at(-1).time + 60, sources.M15.at(-1).time + 900);
const lookback = sources.M15.filter((c: any) => c.time >= start && c.time + 900 <= cutoff).length;
console.log(JSON.stringify({ phase: 'qualifying', lookback, start: clock(start), riskPercent }));
let lastProgress = -500;
const study = runVolumeStudy({ symbol: 'XAUUSD', timeframe: 'M15', biasTimeframe: 'H4',
  h4EmaFilter: true, h1TrendlineFilter: true, cutoff, lookback, candles: sources }, (done, total) => {
  if (done - lastProgress >= 500) { console.log(JSON.stringify({ phase: 'qualification', done, total })); lastProgress = done; }
});
const candidates = study.records.filter(r => r.signal.time >= start && r.confirmedAt < end)
  .flatMap(r => {
    if (config.tradingTimeEnabled && !isNepalTradingTime(r.confirmedAt)) return [];
    const signals = scalpOneToOnePullbackSignals(r, sources, r.confirmedAt, 60);
    return signals.length ? [{ at: r.confirmedAt, signalAt: r.signal.time, signals }] : [];
  }).sort((a, b) => a.at - b.at);
console.log(JSON.stringify({ phase: 'qualified', setups: candidates.length, scanned: study.scanned }));

// A leg cannot survive the first minute that touches its original SL or TP:
// an unfilled order is cancelled, while a filled position exits. This causal
// maximum lifetime lets zone confirmation work ignore unrelated price areas.
const corridors = candidates.flatMap(setup => setup.signals.map(s => {
  const buy = s.direction === 'BUY';
  const entry = (buy ? Math.floor(s.entry * 100 + 1e-8) : Math.ceil(s.entry * 100 - 1e-8)) / 100;
  const stop = (buy ? Math.floor(s.stopLoss * 100 + 1e-8) : Math.ceil(s.stopLoss * 100 - 1e-8)) / 100;
  const target = (buy ? Math.ceil(s.takeProfit * 100 - 1e-8) : Math.floor(s.takeProfit * 100 + 1e-8)) / 100;
  const boundary = sources.M1.find((b: any) => b.complete !== false && b.time >= setup.at
    && (buy ? b.low <= stop || b.high >= target : b.high >= stop || b.low <= target));
  return { buy, entry, target, from: setup.at, until: boundary ? boundary.time + 60 : Infinity };
}));

const cacheKey = crypto.createHash('sha256').update(sourceBytes)
  .update(fs.readFileSync('src/services/marketStructure.ts')).update(fs.readFileSync('src/services/mt5Automation.ts'))
  .digest('hex').slice(0, 16);
const snapshotFile = `${stem}-snapshots-${cacheKey}.json`;
let storedSnapshots: [number, any[]][] = [];
try { storedSnapshots = JSON.parse(fs.readFileSync(snapshotFile, 'utf8')); } catch { /* First run or interrupted cache write. */ }
const snapshots = new Map<number, any[]>(storedSnapshots);
const analysisCache = new Map<string, any>();
function snapshot(time: number): any[] {
  const at = Math.floor(time / 900) * 900;
  const existing = snapshots.get(at);
  if (existing) return existing;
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
    const possible = corridors.filter(c => c.from <= at && c.until > at);
    aligned = aligned.filter(z => possible.some(c => z.isBuy !== c.buy && (c.buy
      ? z.top > c.entry && z.bottom < c.target : z.bottom < c.entry && z.top > c.target)));
    return opposingFibProfitZones(aligned, tf as any, at, bars, { m15Structure: raw.M15,
      requireLtfFib: config.mtfLtfFibRequired });
  });
  snapshots.set(at, zones);
  if (snapshots.size % 25 === 0) {
    fs.writeFileSync(snapshotFile, JSON.stringify([...snapshots]));
    console.log(JSON.stringify({ phase: 'fib-snapshots', snapshots: snapshots.size, asOf: clock(at) }));
  }
  return zones;
}

const quantize = (value: number, up: boolean) => (up ? Math.ceil(value * 100 - 1e-8) : Math.floor(value * 100 + 1e-8)) / 100;
const size = (cash: number, entry: number, stop: number) => Math.floor((cash / (Math.abs(entry - stop) * 100) + 1e-10) * 100) / 100;
const split80 = (volume: number) => {
  const units = Math.round(volume * 100), close = units * .8;
  return Math.abs(close - Math.round(close)) < 1e-8 && close >= 1 && units - close >= 1 ? Math.round(close) / 100 : volume;
};
assert.equal(split80(.03), .03); assert.equal(split80(.05), .04);

function simulate(highFirst: boolean, costPerLot: number) {
  let balance = initialBalance, peak = initialBalance, maxDrawdown = 0, next = 0;
  let currentDay = '', dayBase = initialBalance, dailyCash = 0, dailyStopped = false;
  const groups: any[] = [], orders: any[] = [], events: any[] = [];
  const skipped: any = { setupCap: 0, brokerTicketCap: 0, dailyRisk: 0, minLot: 0, invalidLimit: 0, missingM1: 0, oppositePosition: 0 };
  let gross = 0, costs = 0, fills = 0, touches = 0, fullAtTouch = 0, engulfExits = 0;
  const active = () => orders.filter(p => p.status === 'PENDING' || p.status === 'OPEN');
  const equity = (price: number) => balance + orders.filter(p => p.status === 'OPEN')
    .reduce((sum, p) => sum + p.sign * (price - p.entry) * p.remaining * 100, 0);
  function book(p: any, volume: number, price: number, at: number, reason: string) {
    const value = p.sign * (price - p.entry) * volume * 100;
    balance += value; dailyCash += value; gross += value; p.group.cash += value;
    p.remaining = Math.max(0, Math.round((p.remaining - volume) * 100) / 100);
    events.push({ setup: p.group.id, leg: p.leg, at, price, volume, reason, cash: value });
    if (p.remaining < .005) { p.status = 'CLOSED'; p.closedAt = at; }
    peak = Math.max(peak, balance); maxDrawdown = Math.max(maxDrawdown, peak - balance);
  }
  function manage(price: number, at: number, zones: any[]) {
    for (const p of orders) {
      if (p.status === 'PENDING') {
        if (at >= p.expiresAt || p.sign * (price - p.stop) <= 0 || p.sign * (price - p.target) >= 0) {
          p.status = 'CANCELLED'; continue;
        }
        if (p.sign * (price - p.entry) <= 1e-8) {
          if (config.tradingTimeEnabled && !isNepalTradingTime(at)) { p.status = 'CANCELLED'; continue; }
          p.status = 'OPEN'; p.filledAt = at; fills++;
          const fee = p.remaining * costPerLot;
          costs += fee; balance -= fee; dailyCash -= fee; p.group.cash -= fee;
        }
      }
      if (p.status !== 'OPEN') continue;
      if (p.sign * (price - p.stop) <= 1e-8) { book(p, p.remaining, price, at, 'SL'); continue; }
      if (p.sign * (price - p.target) >= -1e-8) { book(p, p.remaining, p.target, at, 'TP'); continue; }
      const candidates = zones.filter(z => z.isBuy !== (p.sign === 1)
        && (p.sign === 1 ? z.top > p.entry && z.bottom < p.target : z.bottom < p.entry && z.top > p.target))
        .filter(z => !p.zone || p.zone === `${z.timeframe}:${z.id}`)
        .filter(z => price >= z.bottom - 1e-8 && price <= z.top + 1e-8
          || p.zone && z.engulfingConfirmedAt !== undefined && z.engulfingConfirmedAt <= at
            && (z.timeframe !== 'H4' || z.confirmationRoute === 'MTF_CHOCH'))
        .sort((a, b) => Math.abs((p.sign === 1 ? a.bottom : a.top) - p.entry)
          - Math.abs((p.sign === 1 ? b.bottom : b.top) - p.entry));
      const zone = candidates[0];
      if (!zone) continue;
      const confirmed = zone.engulfingConfirmedAt !== undefined && zone.engulfingConfirmedAt <= at
        && (zone.timeframe !== 'H4' || zone.confirmationRoute === 'MTF_CHOCH');
      if (confirmed) { book(p, p.remaining, price, at, 'Fib engulfing'); engulfExits++; continue; }
      if (p.zone) continue;
      p.zone = `${zone.timeframe}:${zone.id}`;
      const close = split80(p.remaining);
      touches++; if (close === p.remaining) fullAtTouch++;
      book(p, close, price, at, close === p.remaining ? 'Fib full: lot split unavailable' : 'Fib 80% touch');
    }
    const loss = Math.max(0, -dailyCash) + orders.filter(p => p.status === 'OPEN')
      .reduce((sum, p) => sum + Math.max(0, -p.sign * (price - p.entry) * p.remaining * 100), 0);
    if (loss >= dayBase * config.maximumDailyLossPercent / 100 - 1e-8) {
      dailyStopped = true;
      for (const p of orders) if (p.status === 'PENDING') p.status = 'CANCELLED';
    }
  }
  for (const bar of sources.M1) {
    if (bar.time < start || bar.complete === false) continue;
    if (bar.time > end + 86400 && !active().length) break;
    if (day(bar.time) !== currentDay) { currentDay = day(bar.time); dayBase = balance; dailyCash = 0; dailyStopped = false; }
    const zones = active().length ? snapshot(bar.time) : [];
    manage(bar.open, bar.time, zones);
    while (next < candidates.length && candidates[next].at <= bar.time) {
      const setup = candidates[next++];
      if (setup.at !== bar.time) { skipped.missingM1++; continue; }
      const direction = setup.signals[0].direction === 'BUY' ? 1 : -1;
      if (orders.some(p => p.status === 'OPEN' && p.sign !== direction)) { skipped.oppositePosition++; continue; }
      const reserved = new Set(active().map(p => p.group.id));
      if (reserved.size >= 2) { skipped.setupCap++; continue; }
      if (active().length >= config.maximumOpenTrades) { skipped.brokerTicketCap++; continue; }
      if (dailyStopped) { skipped.dailyRisk++; continue; }
      const overlap = orders.some(p => p.status === 'OPEN');
      const budget = equity(bar.open) * riskPercent / 100 * (overlap ? .5 : 1);
      const group: any = { id: setup.signalAt, signalNepal: clock(setup.signalAt), cash: 0, budget, overlap, legs: [] };
      const plans = setup.signals.map(s => {
        const sign = s.direction === 'BUY' ? 1 : -1;
        return { sign, entry: quantize(s.entry, sign === -1), stop: quantize(s.stopLoss, sign === -1),
          target: quantize(s.takeProfit, sign === 1), leg: s.scalpEntry!.leg, share: s.scalpEntry!.riskShare,
          expiresAt: s.expiresAt };
      });
      const fallback = plans.some(p => size(budget * p.share, p.entry, p.stop) < .01);
      for (const plan of plans) {
        if (fallback && plan.leg === 10) continue;
        if (active().length >= config.maximumOpenTrades) { skipped.brokerTicketCap++; continue; }
        const lot = size(budget * (fallback ? 1 : plan.share), plan.entry, plan.stop);
        if (lot < .01) { skipped.minLot++; continue; }
        if (plan.sign * (bar.open - plan.entry) <= 0 || plan.sign * (bar.open - plan.stop) <= 0
          || plan.sign * (bar.open - plan.target) >= 0) { skipped.invalidLimit++; continue; }
        const committed = active().reduce((sum, p) => {
          const floatingLoss = p.status === 'OPEN' ? Math.max(0, -p.sign * (bar.open - p.entry) * p.remaining * 100) : 0;
          return sum + Math.max(0, Math.abs(p.entry - p.stop) * p.remaining * 100 - floatingLoss);
        }, 0);
        const used = Math.max(0, -dailyCash) + orders.filter(p => p.status === 'OPEN')
          .reduce((sum, p) => sum + Math.max(0, -p.sign * (bar.open - p.entry) * p.remaining * 100), 0);
        const needed = Math.abs(plan.entry - plan.stop) * lot * 100;
        if (used + committed + needed > dayBase * config.maximumDailyLossPercent / 100 + 1e-8) {
          skipped.dailyRisk++; continue;
        }
        const p: any = { ...plan, status: 'PENDING', group, remaining: lot, initialLot: lot };
        orders.push(p); group.legs.push(p);
      }
      if (group.legs.length) groups.push(group);
    }
    if (!active().length) continue;
    const currentZones = zones.length ? zones : snapshot(bar.time);
    const path = highFirst ? [bar.open, bar.high, bar.low, bar.close] : [bar.open, bar.low, bar.high, bar.close];
    manage(path[0], bar.time, currentZones);
    for (let i = 1; i < path.length; i++) {
      const from = path[i - 1], to = path[i];
      const thresholds = active().flatMap(p => [p.entry, p.stop, p.target,
        ...currentZones.filter(z => z.isBuy !== (p.sign === 1)).flatMap(z => [z.bottom, z.top])]);
      const points = [...new Set([...thresholds.filter(p => p > Math.min(from, to) && p < Math.max(from, to)), to])]
        .sort((a, b) => to >= from ? a - b : b - a);
      for (const point of points) manage(point, bar.time, currentZones);
    }
  }
  const settled = groups.filter(g => g.legs.some((p: any) => p.filledAt !== undefined)
    && !g.legs.some((p: any) => p.status === 'OPEN' || p.status === 'PENDING'));
  const wins = settled.filter(g => g.cash > .005).length, losses = settled.filter(g => g.cash < -.005).length;
  assert.ok(Math.abs(initialBalance + gross - costs - balance) < 1e-6);
  assert.ok(events.every(e => e.at >= e.setup + 900));
  return { model: highFirst ? 'M1 open-high-low-close' : 'M1 open-low-high-close', costPerLot,
    startingBalance: initialBalance, endingBalance: balance, profitDollars: balance - initialBalance,
    returnPercent: (balance / initialBalance - 1) * 100, grossDollars: gross, assumedCosts: costs,
    setups: groups.length, completedSetups: settled.length, wins, losses, winPercent: settled.length ? wins / settled.length * 100 : 0,
    filledLegs: fills, openLegs: orders.filter(p => p.status === 'OPEN').length,
    maxRealizedDrawdownDollars: maxDrawdown, fibTouches: touches, fullAtTouch, engulfingExits: engulfExits,
    skipped, setupsLedger: groups.map(g => ({ id: g.id, signalNepal: g.signalNepal, budget: g.budget,
      overlap: g.overlap, cash: g.cash, legs: g.legs.map((p: any) => ({ leg: p.leg, lot: p.initialLot,
        entry: p.entry, stop: p.stop, target: p.target, status: p.status, filledAt: p.filledAt, closedAt: p.closedAt })) })), events };
}

const results = [];
for (const cost of [0, 27]) for (const highFirst of [true, false]) {
  console.log(JSON.stringify({ phase: 'replaying', highFirst, cost }));
  results.push(simulate(highFirst, cost));
  fs.writeFileSync(snapshotFile, JSON.stringify([...snapshots]));
}
const report = { generatedUTC: new Date().toISOString(), source: sourcePath,
  dataSource: market.source, marketDataFetchedUTC: market.fetchedUTC,
  sourceSha256: crypto.createHash('sha256').update(sourceBytes).digest('hex'),
  periodNepal: '2026-10-07 through 2026-11-25', startingBalance: initialBalance, setupRiskPercent: riskPercent,
  maximumConcurrentSetups: 2, maximumBrokerTickets: config.maximumOpenTrades,
  maximumDailyLossPercent: config.maximumDailyLossPercent, qualifiedCandidates: candidates.length,
  rules: 'Current shared T2 wick containment, M15 T1/T2/T3, volume decrease >=250, H4 bias + EMA20/50, H1 continuation/Far, confirmation-close 10/25 pullbacks, 40/60 split, planned 1.25R TP, original SL, 60-minute expiry. Opposing Fib touch: exact 80% or full if lot split invalid; confirmed opposing engulfing: remainder. Two reserved setups, second setup half risk only when an earlier position is open.',
  limitations: ['Historical estimate, not actual MT5 profit or a forecast.',
    'Two conventional M1 OHLC paths are sensitivity scenarios, not exhaustive bounds on tick ordering.',
    'Broker tick/minimum/lot step assumed .01 price/.01 lot, gold contract 100 oz. No observed ask/tick execution, latency, slippage, margin checks, swaps, other strategies or economic-news pause.',
    'Gross runs use bid OHLC without spread. Cost runs assume .20 price-unit round-trip spread plus $7/lot commission ($27 per lot total).',
    'Opposing Fib snapshots are rebuilt at completed M15 boundaries from closed history. Intrabar zone creation changes are not reconstructed.',
    'Starting capital is hypothetical $5,000; setup budgets compound with simulated equity. Daily 2% loss and committed SL-risk budget are estimated from M1 prices.',
    'Chart history source ends Nov26; no coverage claim is made for later trades.'], results };
fs.writeFileSync(`${stem}.json`, JSON.stringify(report, null, 2) + '\n');
const csv = ['model,costPerLot,profitDollars,returnPercent,completedSetups,wins,losses,winPercent'];
for (const r of results) csv.push([r.model, r.costPerLot, r.profitDollars, r.returnPercent, r.completedSetups, r.wins, r.losses, r.winPercent].join(','));
fs.writeFileSync(`${stem}.csv`, csv.join('\n') + '\n');
console.log(JSON.stringify({ phase: 'complete', qualifiedCandidates: candidates.length,
  results: results.map(({ setupsLedger, events, ...summary }) => summary) }));
