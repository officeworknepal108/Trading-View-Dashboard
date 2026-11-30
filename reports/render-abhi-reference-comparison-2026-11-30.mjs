import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const stem = 'reports/abhi-reference-comparison-2026-11-30';
const report = JSON.parse(fs.readFileSync(`${stem}.json`, 'utf8'));
const before = JSON.parse(fs.readFileSync(`${stem}-before-candidates.json`, 'utf8'));
const after = JSON.parse(fs.readFileSync(`${stem}-after-candidates.json`, 'utf8'));
const oldPlans = new Map(before.candidates.map(c => [c.signalAt, c]));
const plan = c => c.signals.map(s => [s.engulfingType, s.entry, s.stopLoss, s.takeProfit, s.scalpEntry.leg]);
report.candidateChanges.retainedPlansChanged = after.candidates.filter(c => oldPlans.has(c.signalAt)
  && JSON.stringify(plan(c)) !== JSON.stringify(plan(oldPlans.get(c.signalAt)))).length;
assert.equal(report.candidateChanges.retainedPlansChanged, 0);
for (const [file, expected] of Object.entries(report.sourceFiles)) {
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'), expected,
    `Strategy source changed during study: ${file}`);
}
for (const r of report.results) {
  assert.equal(r.openLegs, 0, 'All filled positions must be settled before reporting realized cash');
  assert.ok(r.completedSetups >= r.wins + r.losses);
  assert.equal(r.tpLegs + r.slLegs + r.fibExitEvents, r.events.length);
  assert.ok(Math.abs(r.startingBalance + r.profitDollars - r.endingBalance) < 1e-6);
  assert.ok(Math.abs(r.grossDollars - r.assumedCosts - r.profitDollars) < 1e-6);
}
const cash = n => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
const num = (n, places = 2) => Number(n).toFixed(places);
const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const primary = report.results.filter(r => r.management === 'current-Fib-exits' && r.costPerLot === 27);
const comparisons = ['M1 open-high-low-close', 'M1 open-low-high-close'].map(model => {
  const a = primary.find(r => r.variant === 'after' && r.model === model);
  const b = primary.find(r => r.variant === 'before' && r.model === model);
  return { model, profitDifference: a.profitDollars - b.profitDollars,
    winRatePointDifference: a.winPercent - b.winPercent,
    drawdownDifference: a.maxRealizedDrawdownDollars - b.maxRealizedDrawdownDollars };
});
report.comparisonsAfterCosts = comparisons;
const allProfitUp = comparisons.every(r => r.profitDifference > 0);
const allWinUp = comparisons.every(r => r.winRatePointDifference > 0);
const verdict = allProfitUp && allWinUp
  ? 'Both net profit and win rate improved in the two tested minute-path scenarios.'
  : !allProfitUp && allWinUp
    ? 'Win rate improved in both tested minute paths, but net profit did not consistently improve.'
    : allProfitUp && !allWinUp
      ? 'Net profit improved in both tested minute paths, but win rate did not consistently improve.'
      : 'The change did not consistently improve both net profit and win rate in this sample.';
report.verdict = verdict;
const sections = [];
for (const management of ['current-Fib-exits', 'fixed-TP-SL-only']) for (const cost of [27, 0]) {
  const rows = report.results.filter(r => r.management === management && r.costPerLot === cost);
  sections.push(`<section><h2>${management === 'current-Fib-exits' ? 'Existing Fib-exit management' : 'Controlled comparison: fixed TP/SL only'} — ${cost ? 'after assumed costs' : 'gross, no costs'}</h2>
  <table><thead><tr><th>Version</th><th>M1 price path</th><th>Completed setups</th><th>Winning / losing / flat</th><th>Win rate</th><th>TP legs</th><th>SL legs</th><th>Fib exit events</th><th>Net profit</th><th>Ending balance</th><th>Return</th><th>Realized drawdown</th></tr></thead><tbody>${rows.map(r => `<tr class="${r.variant}"><td>${r.variant === 'before' ? 'Before' : 'After'}</td><td>${esc(r.model.replace('M1 open-', 'O-').replaceAll('high', 'H').replaceAll('low', 'L').replaceAll('close', 'C'))}</td><td>${r.completedSetups}</td><td>${r.wins} / ${r.losses} / ${r.completedSetups - r.wins - r.losses}</td><td>${num(r.winPercent)}%</td><td>${r.tpLegs}</td><td>${r.slLegs}</td><td>${r.fibExitEvents}</td><td>${cash(r.profitDollars)}</td><td>${cash(r.endingBalance)}</td><td>${num(r.returnPercent)}%</td><td>${cash(r.maxRealizedDrawdownDollars)}</td></tr>`).join('')}</tbody></table></section>`);
}
const comparisonTable = `<table><thead><tr><th>Minute path</th><th>Profit change</th><th>Win rate change</th><th>Realized drawdown change</th></tr></thead><tbody>${comparisons.map(c => `<tr><td>${esc(c.model)}</td><td>${cash(c.profitDifference)}</td><td>${num(c.winRatePointDifference)} percentage points</td><td>${cash(c.drawdownDifference)}</td></tr>`).join('')}</tbody></table>`;
const removedBefore = report.results.find(r => r.management === 'current-Fib-exits' && r.costPerLot === 27 && r.model === 'M1 open-high-low-close');
const removedTimes = new Set(report.candidateChanges.removed);
const removed = removedBefore.setupsLedger.filter(g => removedTimes.has(g.signalNepal));
report.removedCohortBefore = { scenario: 'Existing Fib exits, $27/lot costs, M1 open-high-low-close',
  acceptedSetups: removed.length, profitableAccepted: removed.filter(g => g.cash > .005).length,
  losingAccepted: removed.filter(g => g.cash < -.005).length,
  summedCash: removed.reduce((n, g) => n + g.cash, 0) };
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Abhi Scalp — reference-candle comparison, 30 Nov 2026</title>
<style>body{font:15px/1.55 system-ui,sans-serif;color:#172235;background:#f3f6fa;margin:0}main{max-width:1500px;margin:auto;padding:32px}h1{font-size:30px;margin-bottom:8px}h2{font-size:19px}section,.panel{background:white;border:1px solid #dce3ec;border-radius:10px;padding:20px;margin:20px 0;overflow:auto}.verdict{border-left:5px solid #126f59}.muted{color:#56657a}table{border-collapse:collapse;width:100%;font-size:13px}th,td{padding:10px;text-align:right;border-bottom:1px solid #e0e5ee;white-space:nowrap}th:first-child,td:first-child{text-align:left}th{background:#edf1f7}.after{background:#eef9f3}a{color:#1557a4}code{word-break:break-all}</style>
<main><h1>Abhi Scalp: before vs after the reference-candle rule</h1><p class="muted">Offline historical estimate · ${esc(report.periodNepal)} Nepal time · generated ${esc(report.generatedUTC)}</p>
<div class="panel verdict"><strong>${esc(verdict)}</strong><p>The two scenarios represent two conventional paths through each one-minute candle, not a guaranteed range of live outcomes. Historical improvement is not a forecast.</p></div>
<div class="panel"><h2>What changed</h2><p>Before: local engulfing sequences could start from smaller candles inside an earlier unbroken candle. After: candle 1 remains fixed until its high or low is strictly crossed by a completed candle. Abhi Scalp has no entry-zone requirement for that reset. T1–T3 remain eligible; T4 remains excluded.</p><p>Qualifying setups: <strong>${before.candidates.length} → ${after.candidates.length}</strong>. ${report.candidateChanges.removed.length} removed, ${report.candidateChanges.added.length} added. Entry, SL and planned TP prices stayed identical on all ${report.candidateChanges.retained} retained setups.</p><p>The shared rule can also change opposing-zone engulfing exits. The existing-management comparison rebuilds those exit confirmations. The fixed-TP/SL comparison disables Fib exits in both versions to separate entry selection from exit management.</p></div>
<div class="panel"><h2>Same settings in both versions</h2><p>${cash(report.startingBalance)} starting capital; ${num(report.setupRiskPercent)}% risk budget per setup; 40/60 risk split across 10%/25% confirmation-body pullbacks; planned 1.25R targets; original stops; 60-minute pending expiry; 2 reserved setups and 2 tickets maximum; overlap half-risk; 2% daily risk/loss model; trading-hours filter off. The existing volume, H4 bias/EMA and H1 continuation/Far filters remain active.</p><p>Assumed costs: $27 per filled lot, representing a 0.20 gold-price-unit round-trip spread plus $7/lot commission. No observed bid/ask tick execution, slippage, swap or competing strategies is reconstructed.</p></div>
<section><h2>After-minus-before changes, existing management after costs</h2>${comparisonTable}</section>
${sections.join('\n')}
<div class="panel"><h2>How to read the counts</h2><p>Win rate measures net-profitable completed <strong>setups</strong>, not TP hits. A setup can contain two entry legs. TP and SL columns count individual leg exits; Fib exit events are separate and can be partial. Consequently TP + SL need not equal the number of setups. Unfilled and open setups are not counted as wins or losses.</p><p>Drawdown here is realized balance drawdown, not maximum floating equity drawdown. Cash compounds with equity and includes lot rounding and account capacity limits.</p></div>
<div class="panel"><h2>Data and audit</h2><p>${esc(report.dataSource)}. Same archived prices and warmup in both versions. Entry signals span 7 October through 25 November; archived M1 execution coverage ends on 26 November. The baseline reproduces all four previously saved cash scenarios exactly.</p><p>Before Git commit: <code>${report.beforeCommit}</code><br>After source fingerprint: <code>${report.workingSourceHash}</code><br>Market data SHA-256: <code>${report.sourceSha256}</code></p><p><a href="abhi-reference-comparison-2026-11-30.csv">Summary CSV</a> · <a href="abhi-reference-comparison-2026-11-30-trades.csv">Entry, SL, TP and lot ledger</a> · <a href="abhi-reference-comparison-2026-11-30.json">Full JSON report</a></p></div>
<div class="panel"><h2>Limitations</h2><ul>${report.limitations.map(s => `<li>${esc(s)}</li>`).join('')}</ul></div></main></html>`;
fs.writeFileSync(`${stem}.json`, JSON.stringify(report, null, 2) + '\n');
fs.writeFileSync(`${stem}.html`, html);
console.log(JSON.stringify({ verdict, comparisons, candidateChanges: report.candidateChanges,
  removedCohortBefore: report.removedCohortBefore,
  primary: primary.map(({ setupsLedger, events, ...r }) => r), checks: 'source hashes stable; balances, costs, exit counts and no-open-position checks passed' }, null, 2));
