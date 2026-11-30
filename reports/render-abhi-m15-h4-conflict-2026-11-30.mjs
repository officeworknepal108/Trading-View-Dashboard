import fs from 'node:fs';
import assert from 'node:assert/strict';
const stem = 'reports/abhi-m15-h4-conflict-study-2026-11-30';
const r = JSON.parse(fs.readFileSync(`${stem}.json`, 'utf8'));
const money = n => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
const labels = { current: 'Existing H4 bias + engulfing rules', 'align-at-confirmation': 'Require M15 alignment before creating setup',
  'cancel-opposed-pending': 'Cancel pending orders whenever M15 opposes them',
  'align-and-cancel-pending': 'Require alignment + cancel opposed pending orders',
  'align-cancel-and-close-open': 'Require alignment + cancel pending + close open on opposite M15' };
const main = r.results.filter(x => x.costPerLot === 27);
for (const x of r.results) {
  assert.equal(x.openLegs, 0);
  assert.ok(Math.abs(x.grossDollars - x.assumedCosts - x.profitDollars) < 1e-6);
  assert.equal(Object.values(x.reasons).reduce((n, v) => n + v.events, 0), x.events.length);
}
const rows = main.map(x => `<tr><td>${labels[x.policy.name]}</td><td>${x.model === 'M1 open-high-low-close' ? 'O–H–L–C' : 'O–L–H–C'}</td><td>${x.completedSetups}</td><td>${x.winPercent.toFixed(2)}%</td><td>${x.tpLegs}</td><td>${x.slLegs}</td><td>${x.earlyM15Exits}</td><td>${money(x.profitDollars)}</td><td>${money(x.maxRealizedDrawdownDollars)}</td></tr>`).join('');
const baseline = main.filter(x => x.policy.name === 'current');
const conflictRows = baseline.map(x => {
  const c = x.cohorts['SELL-opposed'];
  return `<tr><td>${x.model}</td><td>${c.setups}</td><td>${c.wins}</td><td>${c.losses}</td><td>${(c.wins / c.setups * 100).toFixed(2)}%</td><td>${money(c.cash)}</td></tr>`;
}).join('');
const ledger = ['policy,minutePath,costPerLot,signalNepal,H4EntryDirection,M15TrendAtConfirmation,alignment,setupCash,leg,entry,SL,TP,lots,filledAtUTC,closedAtUTC,status'];
for (const x of r.results) for (const g of x.setupsLedger) {
  const c = r.candidateTrends.find(c => c.signalAt === g.id);
  for (const l of g.legs) ledger.push([x.policy.name, x.model, x.costPerLot, c.signalNepal, c.direction,
    c.m15Trend, c.m15Trend === c.h4Direction ? 'aligned' : 'opposed', g.cash, l.leg, l.entry,
    l.stop, l.target, l.lot, l.filledAt === undefined ? '' : new Date(l.filledAt * 1000).toISOString(),
    l.closedAt === undefined ? '' : new Date(l.closedAt * 1000).toISOString(), l.status].join(','));
}
fs.writeFileSync(`${stem}-trades.csv`, ledger.join('\n') + '\n');
fs.writeFileSync(`${stem}.html`, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Abhi Scalp M15 versus H4 study</title><style>body{font:15px/1.6 system-ui;background:#f2f5f9;color:#172438;margin:0}main{max-width:1450px;margin:auto;padding:28px}section{background:white;border:1px solid #dce2eb;border-radius:10px;padding:20px;margin:20px 0;overflow:auto}table{border-collapse:collapse;width:100%;font-size:13px}th,td{text-align:right;padding:9px;border-bottom:1px solid #dfe5ef;white-space:nowrap}th{background:#edf2f8}td:first-child,th:first-child{text-align:left}h1{font-size:28px}h2{font-size:19px}a{color:#1253a5}</style><main>
<h1>Abhi Scalp: H4 sell bias while M15 structure is buying</h1><p>Historical offline study, ${r.periodNepal}, Nepal time. No production changes.</p>
<section><h2>Finding</h2><p>Requiring M15 structural alignment slightly increased win rate and reduced realized drawdown, but reduced simulated net profit. The existing strategy's H4-sell/M15-buy cohort contained 18 completed setups and contributed $119.02–$143.44 after assumed costs. Disagreement alone did not identify losing trades.</p><p>Current rules use H4 to select direction, then a closed M15 T1/T2/T3 and the existing filters to qualify a pullback entry. They do not buy against a selling H4 bias merely because the M15 structure is bullish.</p></section>
<section><h2>Account replay after assumed costs</h2><p>Same $5,000 starting balance, 0.75% setup risk and execution/risk settings as the prior reference-candle study. $27 per filled lot models spread and commission. TP and SL counts are individual leg exits; win rate counts completed setups.</p><table><thead><tr><th>Policy</th><th>Minute path</th><th>Completed setups</th><th>Win rate</th><th>TP legs</th><th>SL legs</th><th>M15 exits</th><th>Net profit</th><th>Realized drawdown</th></tr></thead><tbody>${rows}</tbody></table></section>
<section><h2>Your specific H4-sell / M15-buy case</h2><p>These are cohorts within the existing account simulation, not independent account replays.</p><table><thead><tr><th>Minute path</th><th>Completed setups</th><th>Wins</th><th>Losses</th><th>Win rate</th><th>Net contribution</th></tr></thead><tbody>${conflictRows}</tbody></table></section>
<section><h2>Meaning of trend and policy boundaries</h2><p>${r.definition}</p><p>${r.methodology}</p><p>The 25 contrary-direction candidates are skipped under the alignment policy. It does not hold an old signal indefinitely until M15 changes: a fresh qualifying setup is required. Pending cancellation and alignment happened to give identical account outcomes in this sample; they are distinct policies. Closing open positions added only one early exit in the aligned policy, reducing profit by $19.27. This is too little evidence to generalize an early-exit rule.</p><p>The current completed sample contains 68 sell setups and only 4 buys. It is not balanced evidence for the opposite market regime. All results use completed candles only; all 20 replay scenarios reconcile and have no remaining open positions.</p></section>
<section><h2>Audit and limitations</h2><p><a href="abhi-m15-h4-conflict-study-2026-11-30.csv">All policy summaries</a> · <a href="abhi-m15-h4-conflict-study-2026-11-30-trades.csv">Setup/leg ledger with trend, entry, SL and TP</a> · <a href="abhi-m15-h4-conflict-study-2026-11-30.json">Full JSON report</a></p><p>Market data SHA-256: ${r.sourceSha256}<br>Strategy source fingerprint: ${r.workingSourceHash}</p><ul>${r.limitations.map(s => `<li>${s}</li>`).join('')}</ul></section></main></html>`);
console.log('HTML report and trade ledger saved; all 20 balance/exit-count checks passed.');
