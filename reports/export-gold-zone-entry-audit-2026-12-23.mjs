import fs from 'node:fs';
import * as XLSXModule from 'xlsx';
const XLSX = XLSXModule.default ?? XLSXModule;
const stem = 'reports/gold-zone-entry-audit-2026-12-23';
const a = JSON.parse(fs.readFileSync(stem + '.json', 'utf8'));
const audit = JSON.parse(fs.readFileSync(stem + '-audit.json', 'utf8'));
const previous = JSON.parse(fs.readFileSync('reports/gold-zone-staged-exits-backtest-2026-12-23.json', 'utf8'));
const main = a.results.OBSERVED_BARS.HL;
const touchAudit=JSON.parse(fs.readFileSync(stem+'-zone-touch-audit.json','utf8'));
const priorityReview=JSON.parse(fs.readFileSync(stem+'-h1-priority-review.json','utf8'));
const workbook = XLSX.utils.book_new();
const n = v => v == null ? '—' : Number(v).toFixed(2);
const money = v => '$' + n(v);
const plain = x => x && typeof x === 'object' ? JSON.stringify(x) : x;
function sheet(name, rows) {
  const data = rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, plain(v)])));
  const ws = XLSX.utils.json_to_sheet(data.length ? data : [{ Note: 'No rows' }]);
  ws['!autofilter'] = { ref: ws['!ref'] };
  ws['!cols'] = Object.keys(data[0] ?? { Note: 0 }).map(k => ({ wch: Math.min(45, Math.max(14, k.length + 2)) }));
  XLSX.utils.book_append_sheet(workbook, ws, name.slice(0, 31));
}
const metrics = (name, s) => ({ Group: name, Filled: s.filled, Closed: s.closed, 'Final zone TP': s.TP2,
  'Full SL': s.SL, '1R then BE': s.oneRThenBE ?? 0, '3R then BE': s.threeRThenBE ?? 0,
  'Old 3R then initial SL': s.TP1ThenSL, '1R reached': s.oneRReached ?? 0, '3R reached': s.threeRReached ?? s.tp1Reached,
  'Cancelled target': s.cancelledTarget, 'Cancelled session': s.cancelledSession, Unresolved: s.unresolved,
  'Win %': s.winPercent, 'Gross PL USD': s.grossUSD, 'PL at 0.20 cost': s.cost020USD, 'PL at 0.50 cost': s.cost050USD,
  'Profit factor': s.profitFactor, 'Closed drawdown USD': s.maxDrawdownUSD,
  'Maximum losing streak': s.maxLossStreak, 'Gap exposed closed': s.gapExposedClosed,
  'Gap exposed PL USD': s.gapExposedGrossUSD });
const compare = [metrics('Previous staged exits: Internal entries enabled', previous.results.OBSERVED_BARS.HL.summary),
  metrics('Fresh non-Internal candidates, old exits, HL', a.baselineResults.OBSERVED_BARS.HL.summary),
  metrics('Fresh non-Internal candidates, staged exits, HL', main.summary),
  metrics('Fresh non-Internal candidates, staged exits, LH', a.results.OBSERVED_BARS.LH.summary)];
sheet('Comparison', compare);
const scenarios = [];
for (const [key, label] of [['baselineResults', 'Old exits'], ['results', 'Staged exits']])
  for (const policy of ['OBSERVED_BARS', 'STRICT_GAP_STOP']) for (const path of ['HL', 'LH'])
    scenarios.push(metrics(`${label} / ${policy} / ${path}`, a[key][policy][path].summary));
sheet('All scenarios', scenarios);
const groups = [['byType', 'Engulfing type'], ['byRoute', 'Timeframe route'], ['byConfirmationRoute', 'Direct and CHOCH'],
  ['byRouteType', 'Route and engulfing'], ['byDirection', 'BUY and SELL'], ['byOrderType', 'Market and limit'],
  ['byMonth', 'Month'], ['byZone', 'Zone type'], ['byRisk', 'Risk allocation'], ['bySession', 'Nepal sessions'], ['byTargetR', 'Target distance']];
for (const [key, name] of groups) sheet(name, Object.entries(main[key]).map(([label, s]) => metrics(label, s)));
const columns = ['id', 'plannedNepal', 'filledNepal', 'route', 'confirmationRoute', 'zoneName', 'engulfingType', 'direction',
  'orderType', 'entry', 'stop', 'oneR', 'threeR', 'target', 'targetR', 'riskPips', 'cashRisk', 'status',
  'oneRHit', 'threeRHit', 'remaining', 'netR', 'grossUSD', 'cost020USD', 'cost050USD', 'endUTC', 'gapCrossings', 'holdingMinutes'];
const ledger = rows => rows.map(r => Object.fromEntries(columns.map(k => [k, r[k] ?? ''])));
for (const policy of ['OBSERVED_BARS', 'STRICT_GAP_STOP']) for (const path of ['HL', 'LH'])
  sheet(`${policy === 'OBSERVED_BARS' ? 'Observed' : 'Strict'} ${path} trades`, ledger(a.results[policy][path].rows));
sheet('Old exits same candidates', ledger(a.baselineResults.OBSERVED_BARS.HL.rows));
sheet('Gap affected', ledger(main.rows.filter(r => r.gapCrossings > 0)));
sheet('Portfolio exclusions', main.skipped);
sheet('Rejected setups', a.rejected);
sheet('Audit', Object.entries(audit).map(([Check, Value]) => ({ Check, Value })));
sheet('Zone audit totals',Object.entries(touchAudit.summary).map(([Metric,Count])=>({Metric,Count})));
const admitted=new Map(main.rows.map(r=>[r.zoneKey,r]));
const candidateKeys=new Set(JSON.parse(fs.readFileSync(stem+'-candidates.json','utf8')).candidates.map(r=>r.zoneKey));
const decisions=touchAudit.zones.map(z=>({...z,decision:admitted.has(z.key)?admitted.get(z.key).status:candidateKeys.has(z.key)?'PORTFOLIO_OCCUPIED':!z.everActiveValid?'NO_ACTIVE_VALID_STATE':!z.entryPolicyAllowed?'INTERNAL_ENTRY_DISABLED':!z.touchBars?'NO_OBSERVED_VALID_ZONE_TOUCH':!z.sessionTouchBars?'TOUCHES_ONLY_OUTSIDE_SESSIONS':z.firstPlanRejection??'NO_ACCEPTED_CONFIRMATION_SEE_REASONS'}));
sheet('All zone decisions',decisions);
sheet('All valid touch episodes',touchAudit.touches);
sheet('H1 priority review',priorityReview.allPriorityRejections);
sheet('Method', Object.entries(a.method).map(([Parameter, Value]) => ({ Parameter, Value })));
XLSX.writeFile(workbook, stem + '.xlsx');
const mdTable = (headers, rows) => ['| ' + headers.join(' | ') + ' |', '|' + headers.map(() => '---').join('|') + '|',
  ...rows.map(r => '| ' + r.map(x => String(x).replaceAll('|', '/')).join(' | ') + ' |')].join('\n');
const stats = entries => mdTable(['Group', 'Filled', 'Final TP', 'SL', '1R → BE', '3R → BE', 'Win %', 'Gross P/L'],
  entries.map(([k, s]) => [k, s.filled, s.TP2, s.SL, s.oneRThenBE ?? 0, s.threeRThenBE ?? 0, n(s.winPercent) + '%', money(s.grossUSD)]));
const out = ['# Gold staged-exit backtest', '',
  'XAUUSD; September 23–December 22, 2026, Nepal dates. M15/M1 and H1/M5. Fixed $50 selected risk; $25 on half-risk zones. No compounding. Offline historical bid-OHLC simulation.', '',
  '## Exit rules', '', mdTable(['Stage', 'Action'], [
    ['1R', 'Close 50% of original volume; move remaining SL to entry.'],
    ['3R', 'Close another 30% of original volume: 80% cumulatively closed.'],
    ['First valid opposing same-timeframe zone', 'Close the last 20%.'],
    ['Target clearance', 'Nearest opposing zone must still offer at least 3R. A closer zone skips the setup.'],
    ['Entry confirmation', 'Direct T1/T2/T3, or on zones wider than 100 pips: existing MTF CHOCH → valid derived-zone midpoint retest → T1/T2/T3, without Fib entry gating.']]), '',
  '## Comparison', '', mdTable(['Run', 'Closed', 'Final TP', 'Full SL', 'Win %', 'Gross P/L', 'Closed drawdown'],
    compare.map(r => [r.Group, r.Closed, r['Final zone TP'], r['Full SL'], n(r['Win %']) + '%', money(r['Gross PL USD']), money(r['Closed drawdown USD'])])), '',
  'The fresh portfolios disable all Internal entry zones but retain valid Internal targets. They reconstruct higher-timeframe context for lower-timeframe CHOCH, matching the server. Candidate eligibility and portfolio scheduling are rerun from the saved bars; these are not filtered earlier fills. The two exit methods start from the same fresh candidates and are independently scheduled.', '',
  `CHOCH fallback planned candidates: ${a.zoneAuditSummary.newChochCandidates}; candidates missed when the earlier raw lower-timeframe structure was used: ${a.zoneAuditSummary.previousRawLowerMisses}.`, '',
  '## Outcomes', '', stats([['Observed HL', main.summary], ['Observed LH', a.results.OBSERVED_BARS.LH.summary],
    ['Strict gaps HL', a.results.STRICT_GAP_STOP.HL.summary], ['Strict gaps LH', a.results.STRICT_GAP_STOP.LH.summary]]), '',
  'Full SL before 1R normally returns −1R; 1R then entry-stop normally +0.5R; 3R then entry-stop normally +1.4R; final-zone payoff is 1.4R + 20% of the zone distance in R. Stop gaps can change those proceeds. “BE” describes the remaining SL, not zero total trade profit.', '',
  'HL assumes open-high-low-close; LH assumes open-low-high-close on each M1 bar. Differences are reported instead of guessing actual ticks. Strict-gap scenarios stop at the first missing interval and reserve the portfolio; they are not complete final P/L.', ''];
out.push('## Zone and touch inventory','',mdTable(['Metric','Count'],Object.entries(touchAudit.summary)),'','A zone identity is counted once per timeframe. Name changes retain the same identity. Validity and taps use only structure available at that historical time. A zone record is not a trade. Touch reason counts are bar observations, not independent trades.','');
const reasonTotals={};for(const z of touchAudit.zones.filter(z=>z.entryPolicyAllowed))for(const [reason,count]of Object.entries(z.touchReasons))reasonTotals[reason]=(reasonTotals[reason]??0)+count;
out.push('## H1 overlap rule awaiting choice','',priorityReview.policy,'',mdTable(['Nepal confirmation time','Zone','Direction'],priorityReview.onlyInternalCases.map(r=>[r.nepal,r.zoneName,r.direction])),'',priorityReview.note,'');
out.push('## Reasons on non-Internal valid zone touches','',mdTable(['Reason','Touched bars'],Object.entries(reasonTotals).sort((a,b)=>b[1]-a[1])),'');
for (const [key, name] of groups) out.push('## ' + name, '', stats(Object.entries(main[key])), '');
out.push('## Costs and gaps', '', mdTable(['Metric', 'Observed HL', 'Observed LH'], [
  ['Gross P/L', money(main.summary.grossUSD), money(a.results.OBSERVED_BARS.LH.summary.grossUSD)],
  ['P/L at assumed 0.20 price-unit round-trip cost', money(main.summary.cost020USD), money(a.results.OBSERVED_BARS.LH.summary.cost020USD)],
  ['P/L at assumed 0.50 price-unit round-trip cost', money(main.summary.cost050USD), money(a.results.OBSERVED_BARS.LH.summary.cost050USD)],
  ['Gap-exposed closed trades', main.summary.gapExposedClosed, a.results.OBSERVED_BARS.LH.summary.gapExposedClosed],
  ['Gross P/L excluding gap-exposed rows', money(main.summary.grossUSD - main.summary.gapExposedGrossUSD), money(a.results.OBSERVED_BARS.LH.summary.grossUSD - a.results.OBSERVED_BARS.LH.summary.gapExposedGrossUSD)],
  ['Maximum losing streak', main.summary.maxLossStreak, a.results.OBSERVED_BARS.LH.summary.maxLossStreak],
]), '', 'Removing gap rows is a sensitivity subtotal, not a rescheduled portfolio. Costs are assumptions, not measured broker spread/fees. Win rate counts positive closed cash returns, including partial-plus-BE exits; it is not the final-target hit rate.', '',
  '## Audit', '', mdTable(['Check', 'Value'], Object.entries(audit).map(([k, v]) => [k, plain(v)])), '',
  '## Trade ledger', '', mdTable(['Nepal entry', 'Route', 'Confirmation', 'Zone', 'Type', 'Side', 'Result', 'Gross P/L'],
    main.rows.map(r => [r.filledNepal ?? r.plannedNepal, r.route, r.confirmationRoute, r.zoneName, r.engulfingType, r.direction, r.status, r.grossUSD == null ? 'Unfilled / unresolved' : money(r.grossUSD)])), '',
  '## Limits', '',
  '- Previously inspected historical sample, not untouched forward validation. No parameter optimization was performed.',
  '- Actual tick ordering, spread, commissions, slippage and broker lot steps are not reconstructed. Simulated fractional positions may not support exact live 50/30/20 lot splits; the bridge rejects unsupported splits.',
  '- Missing bars are never reconstructed. Observed scenarios carry through gaps at the next observed quote; strict scenarios reserve unresolved trades.',
  '- Native 1500-bar structure uses completed bars only. Historical broker DST is unverified. Production structure qualification is reused; the payoff/scheduling audit is independent, not a second structure detector.',
  '- Historical live-only news, daily-loss, freshness, spread, volatility and repeat-area guards are not reconstructed.',
  '- Unresolved trades and cancelled unfilled orders are excluded from closed P/L. The workbook includes all scenarios, exclusions and the method.', '');
fs.writeFileSync(stem + '.md', out.join('\n'));
const escape = v => String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const lines = out.join('\n').split('\n'), html = [];
const cells = line => line.split('|').slice(1, -1).map(v => escape(v.trim()));
for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  if (line.startsWith('|')) {
    html.push('<div class="table"><table><thead><tr>' + cells(line).map(v => '<th>' + v + '</th>').join('') + '</tr></thead><tbody>');
    i++;
    while (i + 1 < lines.length && lines[i + 1].startsWith('|')) html.push('<tr>' + cells(lines[++i]).map(v => '<td>' + v + '</td>').join('') + '</tr>');
    html.push('</tbody></table></div>');
  } else if (line.startsWith('## ')) html.push('<h2>' + escape(line.slice(3)) + '</h2>');
  else if (line.startsWith('# ')) html.push('<h1>' + escape(line.slice(2)) + '</h1>');
  else if (line) html.push('<p>' + escape(line) + '</p>');
}
fs.writeFileSync(stem + '.html', '<!doctype html><html><meta charset="utf-8"><title>Gold staged exits</title><style>body{font:14px system-ui;max-width:1500px;margin:32px auto;padding:0 20px;line-height:1.5;color:#162237}h1,h2{color:#153859}.table{overflow:auto}table{border-collapse:collapse;width:100%;margin-bottom:24px}th,td{padding:9px;border:1px solid #dce4ed;text-align:right}th{background:#153859;color:white}th:first-child,td:first-child{text-align:left}tr:nth-child(even){background:#eef5fa}</style><body>' + html.join('\n') + '</body></html>');
const checked = XLSX.readFile(stem + '.xlsx');
const rows = XLSX.utils.sheet_to_json(checked.Sheets['Observed HL trades']);
if (rows.length !== main.rows.length || Math.abs(rows.reduce((s, r) => s + (Number(r.grossUSD) || 0), 0) - main.summary.grossUSD) > 1e-7)
  throw Error('Workbook ledger verification failed');
console.log(JSON.stringify({ workbook: stem + '.xlsx', sheets: checked.SheetNames.length, report: stem + '.md', summary: main.summary }));
