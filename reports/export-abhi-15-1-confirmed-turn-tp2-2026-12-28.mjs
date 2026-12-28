import fs from 'node:fs';
import XLSX from 'xlsx';

const stem = 'reports/abhi-15-1-confirmed-turn-tp2-2026-12-28';
const report = JSON.parse(fs.readFileSync(stem + '.json', 'utf8'));
const audit = JSON.parse(fs.readFileSync(stem + '-audit.json', 'utf8'));
if (!audit.independentAuditPassed) throw new Error('Independent audit must pass before exporting the comparison.');
const { method, runs, paired } = report;
const modes = ['OLD_ZONE_ONLY', 'NEW_LEVEL_OR_ZONE'];
const names = { OLD_ZONE_ONLY: 'Old: opposing zone only', NEW_LEVEL_OR_ZONE: 'New: confirmed turn or zone' };
const money = x => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(x);
const signed = x => `${x >= 0 ? '+' : '-'}${money(Math.abs(x))}`;
const escape = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nepal = t => t === undefined ? '' : new Date((t + 20700) * 1000).toISOString().replace('T', ' ').slice(0, 19);
const base = runs.OBSERVED_BARS.HL;
const old = base.OLD_ZONE_ONLY.summary, updated = base.NEW_LEVEL_OR_ZONE.summary;
const summary = [], trades = [];
for (const [policy, paths] of Object.entries(runs)) for (const [path, records] of Object.entries(paths)) for (const mode of modes) {
  const run = records[mode];
  summary.push({ Rule: names[mode], Path: path, GapPolicy: policy, Candidates: run.candidateCount, ...run.summary, TP1Hits: run.rows.filter(r=>r.threeRHit).length, TP2HitPercent:100*run.summary.TP2/run.summary.closed, CashWinPercent:100*run.rows.filter(r=>r.grossUSD>0).length/run.summary.closed });
  for (const r of run.rows) trades.push({ Rule: names[mode], Path: path, GapPolicy: policy,
    PlannedNepal: r.plannedNepal, FilledNepal: nepal(r.filledAt), ClosedNepal: nepal(r.endTime),
    Side: r.direction, Zone: r.zoneName, Entry: r.entry, SL: r.stop, TP1: r.threeR, TP2: r.target,
    TargetType: r.zoneTarget.kind ?? 'zone', TargetR: r.targetR, CashRiskUSD: r.cashRisk, FractionalLots: r.lots,
    OneRHit:r.oneRHit, TP1Hit:r.threeRHit, TP2Hit:r.status==='TP2', Result: r.status, NetR: r.netR, GrossUSD: r.grossUSD, Cost020USD: r.cost020USD, Cost050USD: r.cost050USD,
    HistoryGaps: r.gapCrossings, ID: r.id });
}
const pairedRows = [];
for (const [policy, paths] of Object.entries(paired)) for (const [path, entry] of Object.entries(paths))
  for (const row of entry.rows) pairedRows.push({ GapPolicy: policy, Path: path, ...row });
const months = ['2026-09', '2026-10', '2026-11', '2026-12'];
const monthly = months.map(Month => {
  const values = { Month };
  for (const mode of modes) {
    const rows = base[mode].rows.filter(r => r.filled && r.remaining < 1e-8 && nepal(r.endTime).startsWith(Month));
    const prefix = mode === 'OLD_ZONE_ONLY' ? 'Old' : 'New';
    values[prefix + 'Closed'] = rows.length;
    values[prefix + 'GrossUSD'] = rows.reduce((sum, r) => sum + r.grossUSD, 0);
    values[prefix + 'Cost020USD'] = rows.reduce((sum, r) => sum + r.cost020USD, 0);
  }
  values.ChangeUSD = values.NewGrossUSD - values.OldGrossUSD;
  return values;
});
const book = XLSX.utils.book_new();
function sheet(name, rows) {
  const ws = XLSX.utils.json_to_sheet(rows);
  const keys = Object.keys(rows[0] ?? {});
  ws['!cols'] = keys.map(key => ({ wch: key === 'ID' || key === 'id' ? 70 : /Nepal|Rule|GapPolicy|Result|Status/.test(key) ? 25 : 18 }));
  if (ws['!ref']) ws['!autofilter'] = { ref: ws['!ref'] };
  for (let col = 0; col < keys.length; col++) for (let row = 1; row <= rows.length; row++) {
    const cell = ws[XLSX.utils.encode_cell({ r: row, c: col })];
    if (cell?.t === 'n') cell.z = /USD/.test(keys[col]) ? '$#,##0.00;[Red]-$#,##0.00' : /Entry|SL|TP|Target|Lots/.test(keys[col]) ? '0.000' : '0.00';
  }
  XLSX.utils.book_append_sheet(book, ws, name);
}
sheet('Summary', summary);
sheet('Monthly HL Observed', monthly);
sheet('Same Entry Comparison', pairedRows);
sheet('All Portfolio Trades', trades);
sheet('Method', Object.entries(method).map(([Setting, value]) => ({ Setting, Value: typeof value === 'object' ? JSON.stringify(value) : value })));
sheet('Audit', Object.entries(audit).map(([Check, Value]) => ({ Check, Value })));
XLSX.writeFile(book, stem + '.xlsx');
fs.writeFileSync(stem + '-monthly.csv', XLSX.utils.sheet_to_csv(XLSX.utils.json_to_sheet(monthly)));

const metrics = [
  ['Closed trades', old.closed, updated.closed], ['TP1 hits (3R)', base.OLD_ZONE_ONLY.rows.filter(r=>r.threeRHit).length, base.NEW_LEVEL_OR_ZONE.rows.filter(r=>r.threeRHit).length], ['TP2 wins', old.TP2, updated.TP2],
  ['TP2 hit rate', (100*old.TP2/old.closed).toFixed(1)+'%', (100*updated.TP2/updated.closed).toFixed(1)+'%'],
  ['Cash-positive closed trades', base.OLD_ZONE_ONLY.rows.filter(r=>r.grossUSD>0).length, base.NEW_LEVEL_OR_ZONE.rows.filter(r=>r.grossUSD>0).length],
  ['Full SL losses', old.SL, updated.SL], ['RF / BE neutral exits', old.RF, updated.RF],
  ['Gross cash P/L', money(old.grossUSD), money(updated.grossUSD)],
  ['P/L with assumed 0.20 cost', money(old.cost020USD), money(updated.cost020USD)],
  ['P/L with assumed 0.50 cost', money(old.cost050USD), money(updated.cost050USD)],
  ['Closed-trade drawdown', money(old.maxClosedDrawdownUSD), money(updated.maxClosedDrawdownUSD)],
  ['Average holding minutes', old.averageHoldingMinutes.toFixed(1), updated.averageHoldingMinutes.toFixed(1)],
  ['Unresolved trades', old.unresolved, updated.unresolved],
];
const pairedSummary = paired.OBSERVED_BARS.HL;
const scenarioRows = summary.map(r => `<tr><td>${escape(r.Rule)}</td><td>${r.Path}</td><td>${r.GapPolicy}</td><td>${r.closed}</td><td>${r.TP2} / ${r.SL} / ${r.RF}</td><td>${money(r.grossUSD)}</td><td>${r.gapExposedClosed}</td><td>${r.unresolved}</td></tr>`).join('');
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Abhi 15/1 — TP2 comparison</title><style>
body{font:16px/1.55 system-ui,sans-serif;color:#17233b;background:#f3f5f8;margin:0}main{max-width:1120px;margin:auto;padding:32px 22px 70px}h1{font-size:32px;margin-bottom:8px}h2{margin-top:34px;font-size:22px}p{max-width:1000px}.card{background:white;border:1px solid #dce2ea;border-radius:10px;padding:20px;margin:20px 0}.amount{font-size:32px;font-weight:750}.muted{color:#53627a}.scroll{overflow:auto}table{width:100%;border-collapse:collapse;font-size:14px}th,td{padding:10px 12px;border-bottom:1px solid #e0e5ec;text-align:right;white-space:nowrap}th{background:#edf1f6}th:first-child,td:first-child{text-align:left}li{margin:8px 0}code{font-size:13px}a{color:#1756a9}
</style><main><h1>Abhi 15/1: TP2 comparison</h1><p class="muted">September 23–December 22, 2026 · XAUUSD · Archived M1 execution data · Fixed USD risk</p>
<div class="card"><div class="muted">New minus old — independently scheduled portfolios, HL / observed-bar scenario</div><div class="amount">${signed(updated.grossUSD - old.grossUSD)}</div><p>Old ${money(old.grossUSD)} → new ${money(updated.grossUSD)}, before actual trading costs.</p><p>Setup risk: <strong>${money(method.fullRiskUSD)} full / ${money(method.halfRiskUSD)} half</strong>. No compounding or claimed actual account return.</p></div>
<h2>Portfolio results</h2><div class="scroll card"><table><thead><tr><th>Measure</th><th>Old: opposing zone only</th><th>New: confirmed turn or zone</th></tr></thead><tbody>${metrics.map(r => `<tr>${r.map(v => `<td>${escape(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
<h2>What changed on the same entries?</h2><p>Using the old portfolio’s entry times and stops, the old targets returned <strong>${money(pairedSummary.old.grossUSD)}</strong> and the new targets returned <strong>${money(pairedSummary.new.grossUSD)}</strong>: <strong>${signed(pairedSummary.new.grossUSD - pairedSummary.old.grossUSD)}</strong>. This isolates TP2 placement; portfolio results above also reflect newly eligible setups and changed reservation times.</p>
<h2>Monthly closed cash P/L</h2><div class="scroll card"><table><thead><tr><th>Nepal exit month</th><th>Old closed</th><th>Old USD</th><th>New closed</th><th>New USD</th><th>Change USD</th></tr></thead><tbody>${monthly.map(r => `<tr><td>${r.Month}</td><td>${r.OldClosed}</td><td>${money(r.OldGrossUSD)}</td><td>${r.NewClosed}</td><td>${money(r.NewGrossUSD)}</td><td>${signed(r.ChangeUSD)}</td></tr>`).join('')}</tbody></table></div>
<h2>OHLC-order and missing-data scenarios</h2><div class="scroll card"><table><thead><tr><th>Rule</th><th>Path</th><th>Gap policy</th><th>Closed</th><th>TP2 / SL / RF</th><th>Gross USD</th><th>Gap-exposed closed</th><th>Unresolved</th></tr></thead><tbody>${scenarioRows}</tbody></table></div>
<h2>Rules and practical limits</h2><div class="card"><ul>
<li>TP2 selects the nearest eligible confirmed alternating M15 turning high/low or opposing zone strictly beyond 3R. A later completed M15 close must cross the extreme candle opposite edge before entry. The original opposing-zone qualification remains mandatory.</li>
<li>Both modes retain the same entry, current-visit wick stop, 50-pip cap, filters and risk allocation. Target and source evidence use only data available when planning the entry.</li>
<li>50% exits at 1R with break-even protection; 30% at 3R; final 20% at TP2. RF / BE is a neutral outcome category even when partial exits produce positive cash.</li>
<li>Candidate scanning and chronological portfolio reservation were repeated separately for both target rules. The old control reproduces the archived study on both price paths and both gap policies.</li>
<li>${escape(method.costs)}</li><li>${escape(method.limits)}</li>
<li>HL and LH are scenario paths, not tick reconstruction or guaranteed bounds. Strict-gap results keep uncertain positions unresolved. Drawdown measures closed trades, not intratrade equity.</li>
<li>Independent audit passed: ${audit.checkedCandidates} candidates and ${audit.independentlyReplayedPortfolioRows} portfolio rows checked.</li>
</ul></div><p><a href="${stem.split('/').at(-1)}.xlsx">Excel workbook</a> · <a href="${stem.split('/').at(-1)}-trades.csv">All portfolio trades CSV</a> · <a href="${stem.split('/').at(-1)}-paired-trades.csv">Same-entry comparison CSV</a></p></main></html>`;
fs.writeFileSync(stem + '.html', html);
console.log(JSON.stringify({ workbook: stem + '.xlsx', report: stem + '.html', old: old.grossUSD, new: updated.grossUSD,
  difference: updated.grossUSD - old.grossUSD, sameEntryDifference: pairedSummary.new.grossUSD - pairedSummary.old.grossUSD, monthly }));
