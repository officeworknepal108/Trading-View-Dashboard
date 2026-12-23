import fs from 'node:fs';
import * as XLSXModule from 'xlsx';
const XLSX = XLSXModule.default ?? XLSXModule;
const stem='reports/gold-zone-current-rules-backtest-2026-12-23';
const a=JSON.parse(fs.readFileSync(stem+'.json','utf8'));
const audit=JSON.parse(fs.readFileSync(stem+'-audit.json','utf8'));
const main=a.results.OBSERVED_BARS.HL;
const workbook=XLSX.utils.book_new();
const sheets=[];
const plain=(x)=>typeof x==='object'?JSON.stringify(x):x;
function sheet(name,rows){
  const data=rows.map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,plain(v)])));
  const ws=XLSX.utils.json_to_sheet(data.length?data:[{Note:'No rows in this category'}]);
  if(ws['!ref'])ws['!autofilter']={ref:ws['!ref']};
  ws['!cols']=Object.keys(data[0]??{Note:0}).map(k=>({wch:Math.min(45,Math.max(14,k.length+2))}));
  XLSX.utils.book_append_sheet(workbook,ws,name.slice(0,31));sheets.push(name);
}
const metrics=(name,s)=>({Group:name,Admitted:s.admitted,Filled:s.filled,Closed:s.closed,TP2:s.TP2,
  'Full SL':s.SL,'TP1 then SL':s.TP1ThenSL,'TP1 reached':s.tp1Reached,'Cancelled at target':s.cancelledTarget,
  'Cancelled at expiry':s.cancelledSession,Unresolved:s.unresolved,'Win %':s.winPercent,
  'Gross profit USD':s.grossProfitUSD,'Gross loss USD':s.grossLossUSD,'Gross PL USD':s.grossUSD,
  'PL at 0.20 cost USD':s.cost020USD,'PL at 0.50 cost USD':s.cost050USD,
  'Profit factor':s.profitFactor,'Max closed DD USD':s.maxDrawdownUSD,'Max losing streak':s.maxLossStreak,
  'Average risk pips':s.averageRiskPips,'Average TP2 R':s.averageTargetR,'Average hold minutes':s.averageHoldMinutes,
  'Best trade USD':s.bestTradeUSD,'Worst trade USD':s.worstTradeUSD,
  'Gap-exposed closed':s.gapExposedClosed,'Gap-exposed PL USD':s.gapExposedGrossUSD});
const overview=[];
for(const policy of ['OBSERVED_BARS','STRICT_GAP_STOP'])for(const path of ['HL','LH'])overview.push(metrics(policy+' '+path,a.results[policy][path].summary));
sheet('Overview',overview);
const groups=[['byType','Engulfing type'],['byRoute','Entry route'],['byRouteType','Route and engulfing'],
 ['byDirection','BUY and SELL'],['byOrderType','Market and limit'],['byMonth','Monthly'],['byZone','Zone type'],
 ['byRisk','Risk allocation'],['bySession','Nepal session'],['byTargetR','Target distance']];
const sessionName = name => name.startsWith('5:45 AM') ? '05:45-08:15' : name.startsWith('11:45') ? '11:45-14:45' : '17:45-20:45';
for(const [key,label]of groups)sheet(label,Object.entries(main[key]).map(([name,s])=>metrics(key==='bySession'?sessionName(name):name,s)));
const tradeColumns=['id','plannedNepal','filledNepal','route','zoneName','engulfingType','direction','orderType','entry','stop','tp1','target','targetR','riskPips','cashRisk','fibConfluence','status','tp1Hit','partial','endUTC','grossUSD','cost020USD','cost050USD','netR','gapCrossings','waitMinutes','holdingMinutes'];
const ledger=rows=>rows.map(r=>Object.fromEntries(tradeColumns.map(k=>[k,r[k]??''])));
for(const policy of ['OBSERVED_BARS','STRICT_GAP_STOP'])for(const path of ['HL','LH'])sheet((policy==='OBSERVED_BARS'?'Observed ':'Strict ')+path+' trades',ledger(a.results[policy][path].rows));
sheet('Gap-exposed trades',ledger(main.rows.filter(r=>r.gapCrossings>0)));
sheet('Unresolved trades',ledger(main.rows.filter(r=>['HISTORY_GAP','OPEN_AT_END'].includes(r.status))));
sheet('Rejected setups',a.rejected.filter(r=>r.time>=Date.parse(a.method.fromUTC)/1000));
sheet('Portfolio exclusions',main.skipped);
sheet('Audit',Object.entries(audit).map(([key,value])=>({Check:key,Value:plain(value)})));
sheet('Method',Object.entries(a.method).map(([key,value])=>({Parameter:key,Value:plain(value)})));
sheet('Coverage',Object.entries(a.method.coverage).map(([tf,coverage])=>({Timeframe:tf,...coverage})));
XLSX.writeFile(workbook,stem+'.xlsx');
const n=(v,d=2)=>v===null||v===undefined?'?':Number(v).toFixed(d);
const money=v=>'$'+n(v);
const zero={admitted:0,filled:0,closed:0,TP2:0,SL:0,TP1ThenSL:0,tp1Reached:0,cancelledTarget:0,cancelledSession:0,unresolved:0,winPercent:0,grossUSD:0};
function table(headers,rows){return ['| '+headers.join(' | ')+' |','|'+headers.map(()=> '---').join('|')+'|',...rows.map(r=>'| '+r.join(' | ')+' |')].join('\n');}
const statsTable=(items)=>table(['Group','Filled','Closed','TP2','Full SL','TP1 then SL','Cancelled','Open/unknown','Win %','Gross P/L'],items.map(([name,s])=>[name,s.filled,s.closed,s.TP2,s.SL,s.TP1ThenSL,s.cancelledTarget+s.cancelledSession,s.unresolved,n(s.winPercent)+'%',money(s.grossUSD)]));
const out=['# Current Gold zone strategy: detailed backtest','',
 'Period: September 23-December 22, 2026 (Nepal dates). XAUUSD. M15/M1 and H1/M5 together. $50 selected initial risk; eligible half-risk zones use $25. Fixed dollars, fractional sizing, no compounding.','',
 'This run uses the revised 50-pip market/limit entry cap, H1 overlap priority, both-direction structural Extreme A+, ISS L4 full risk, minimum 3R space to the nearest same-timeframe opposing zone, half at 3R and remaining half at that zone, with the original SL retained.','',
 '## Outcome definitions','',table(['Outcome','Meaning'],[
 ['TP2','Final opposing-zone target reached; includes TP1 where TP2 is beyond 3R.'],
 ['Full SL','Original stop reached before taking the 3R partial.'],
 ['TP1 then SL','Half taken at 3R, remainder exits at original stop. Normally +1R before costs; gaps can change the realized amount.'],
 ['Cancelled','Limit did not fill before the final target or session/pending expiry. Not a completed trade.'],
 ['Open/unknown','Unfinished at study end or stopped by missing history. Excluded from closed P/L and win rate.']]),'',
 '## Scenario comparison','',statsTable(overview.map((r,i)=>[r.Group,a.results[i<2?'OBSERVED_BARS':'STRICT_GAP_STOP'][i%2?'LH':'HL'].summary])),'',
 'HL assumes each M1 candle moves open-high-low-close; LH assumes open-low-high-close. Neither identifies actual ticks. OBSERVED_BARS continues across observed-price gaps and flags the affected rows. STRICT_GAP_STOP leaves the first gap unresolved and reserves the portfolio, so later candidates can be suppressed.','',
 'All detailed tables below use OBSERVED_BARS / HL. The workbook preserves all four scenarios and every admitted ledger row.','',
 '## Performance and costs','',table(['Metric','Observed HL','Observed LH'],[
 ['Gross profit',money(main.summary.grossProfitUSD),money(a.results.OBSERVED_BARS.LH.summary.grossProfitUSD)],
 ['Gross loss',money(main.summary.grossLossUSD),money(a.results.OBSERVED_BARS.LH.summary.grossLossUSD)],
 ['Gross P/L',money(main.summary.grossUSD),money(a.results.OBSERVED_BARS.LH.summary.grossUSD)],
 ['P/L with assumed 0.20 price-unit round-trip cost',money(main.summary.cost020USD),money(a.results.OBSERVED_BARS.LH.summary.cost020USD)],
 ['P/L with assumed 0.50 price-unit round-trip cost',money(main.summary.cost050USD),money(a.results.OBSERVED_BARS.LH.summary.cost050USD)],
 ['Profit factor',n(main.summary.profitFactor),n(a.results.OBSERVED_BARS.LH.summary.profitFactor)],
 ['Maximum closed-equity drawdown',money(main.summary.maxDrawdownUSD),money(a.results.OBSERVED_BARS.LH.summary.maxDrawdownUSD)],
 ['Longest losing streak',main.summary.maxLossStreak,a.results.OBSERVED_BARS.LH.summary.maxLossStreak],
 ['Best closed trade',money(main.summary.bestTradeUSD),money(a.results.OBSERVED_BARS.LH.summary.bestTradeUSD)],
 ['Worst closed trade',money(main.summary.worstTradeUSD),money(a.results.OBSERVED_BARS.LH.summary.worstTradeUSD)],
 ['Average initial stop distance, pips',n(main.summary.averageRiskPips),n(a.results.OBSERVED_BARS.LH.summary.averageRiskPips)],
 ['Average planned TP2, R',n(main.summary.averageTargetR),n(a.results.OBSERVED_BARS.LH.summary.averageTargetR)],
 ['Average holding time, minutes',n(main.summary.averageHoldMinutes),n(a.results.OBSERVED_BARS.LH.summary.averageHoldMinutes)]
 ]),'',
 'Cost scenarios are assumptions, not measured spread/commission. Win rate counts positive closed cash P/L, including profitable TP1-then-SL outcomes; it is not the final TP2 hit rate. Initial risk is selected dollars, not a fixed lot size or account-return percentage.',''];
for(const [key,label]of groups){
 let entries=Object.entries(main[key]).map(([name,s])=>[key==='bySession'?sessionName(name):name,s]);
 if(key==='byType')entries=['T1','T2','T3'].map(k=>[k,main[key][k]??zero]);
 if(key==='byMonth')entries=['2026-09','2026-10','2026-11','2026-12'].map(k=>[k,main[key][k]??zero]);
 out.push('## '+label,'',statsTable(entries),'');
}
const rejectedCounts={};for(const r of a.rejected){if(r.time<Date.parse(a.method.fromUTC)/1000)continue;rejectedCounts[r.reason]=(rejectedCounts[r.reason]??0)+1;}
out.push('## Qualification exclusions','',table(['Reason','Zone attempts'],Object.entries(rejectedCounts).sort((a,b)=>b[1]-a[1])),
 '', 'These are first-zone qualification attempts, not completed trades. H1-disagreement and Extreme-block scan counters in the JSON have different units and include warmup; they are not added to this table. Portfolio exclusions are separate in the workbook.','',
 '## Missing-history sensitivity','',table(['Metric','Observed HL'],[
 ['Closed trades that cross an observed-price gap',main.summary.gapExposedClosed],
 ['Their gross subtotal',money(main.summary.gapExposedGrossUSD)],
 ['Gross P/L excluding those rows',money(main.summary.grossUSD-main.summary.gapExposedGrossUSD)],
 ['Realized partials on still-open positions, excluded from closed P/L',money(main.summary.realizedPartialOpenUSD)]
 ]),'', 'Removing gap-exposed rows is a sensitivity subtotal, not a rescheduled backtest. See STRICT_GAP_STOP for a separately scheduled conservative scenario. No prices inside gaps were reconstructed.','',
 '## Path comparison','',table(['Gap policy','Shared admissions','Different outcomes','HL-only','LH-only'],Object.entries(a.results).map(([name,r])=>[name,r.pathComparison.sameAdmitted,r.pathComparison.differentOutcome,r.pathComparison.hlOnly,r.pathComparison.lhOnly])),'',
 '## Independent audit','',table(['Check','Result'],Object.entries(audit).map(([key,value])=>[key,plain(value)])),'',
 '## Limits','',
 '- Historical data already inspected in earlier studies; no untouched holdout or forward validation.',
 '- Bid OHLC simulation. Actual spread, tick sequence, slippage, broker volume steps, exact half-close lot eligibility, live-only news/risk/spread/freshness filters and current-position checks are not reconstructed.',
 '- Native higher-timeframe snapshots use only completed bars, with rolling 1500-bar structure and the saved archive. The current broker UTC offset is applied historically; historical broker DST was not independently verified.',
 '- Qualification imports production rules. The separate audit independently checks numeric stop/risk/target evidence, M1 payoff replay and scheduling, not a second market-structure detector.',
 '- Unresolved outcomes and unfilled cancellations are excluded from closed P/L. Observed-bar paths and gap policies are scenarios, not a guarantee of broker outcomes.',
 '- No production code was changed and no live orders were submitted by this research run.','',
 '## Files','',
 '- Excel workbook: gold-zone-current-rules-backtest-2026-12-23.xlsx',
 '- Complete results: gold-zone-current-rules-backtest-2026-12-23.json',
 '- Separate CSV ledgers for each gap policy and candle path.',
 '- Frozen plan, candidate/rejection evidence and independent audit JSON accompany the report.');
fs.writeFileSync(stem+'.md',out.join('\n')+'\n');
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const html=['<!doctype html><html><head><meta charset="utf-8"><title>Gold strategy backtest</title><style>body{font:15px system-ui;max-width:1450px;margin:40px auto;padding:0 24px;color:#172033}table{border-collapse:collapse;width:100%;margin:20px 0 35px}th,td{padding:9px 12px;border:1px solid #d9e2ef;text-align:right}th:first-child,td:first-child{text-align:left}th{background:#142d4f;color:white;position:sticky;top:0}tr:nth-child(even){background:#f1f5f9}h1,h2{color:#142d4f}p{line-height:1.6}</style></head><body><h1>Gold strategy detailed backtest</h1><p>September 23-December 22, 2026. $50 selected risk; $25 on half-risk setups. Current M15/M1 + H1/M5 rules. Historical bid-OHLC research, before actual costs.</p>'];
function htable(title,rows){html.push('<h2>'+escape(title)+'</h2>');const keys=Object.keys(rows[0]??{Note:0});html.push('<table><thead><tr>'+keys.map(k=>'<th>'+escape(k)+'</th>').join('')+'</tr></thead><tbody>');for(const r of rows)html.push('<tr>'+keys.map(k=>'<td>'+escape(typeof r[k]==='number'?n(r[k]):r[k]??'?')+'</td>').join('')+'</tr>');html.push('</tbody></table>');}
htable('Scenario comparison',overview);
for(const [key,label]of groups)htable(label+' ? Observed HL',Object.entries(main[key]).map(([name,s])=>metrics(key==='bySession'?sessionName(name):name,s)));
html.push('<h2>Interpretation and limits</h2><p>TP1 then SL normally gives +1R before costs because the original SL is retained. Unfilled cancellations are not trades. Gap-exposed results rely on observed-bar continuity; strict-gap scenarios stop without inventing prices. Actual broker costs, lots, tick ordering and historical DST are not reconstructed. Earlier samples have already been inspected; this is not untouched validation.</p></body></html>');
fs.writeFileSync(stem+'.html',html.join('\n'));
const reopened=XLSX.readFile(stem+'.xlsx');
if(reopened.SheetNames.length!==sheets.length)throw new Error('Workbook sheet verification failed');
const checkedOverview=XLSX.utils.sheet_to_json(reopened.Sheets.Overview);
if(Math.abs(checkedOverview[0]['Gross PL USD']-main.summary.grossUSD)>1e-8)throw new Error('Workbook overview mismatch');
const checkedRows=XLSX.utils.sheet_to_json(reopened.Sheets['Observed HL trades']);
if(checkedRows.length!==main.rows.length)throw new Error('Workbook ledger count mismatch');
if(Math.abs(checkedRows.reduce((sum,r)=>sum+(Number(r.grossUSD)||0),0)-main.summary.grossUSD)>1e-8)throw new Error('Workbook ledger subtotal mismatch');
console.log(JSON.stringify({report:stem+'.md',workbook:stem+'.xlsx',sheets:reopened.SheetNames.length,html:stem+'.html',summary:main.summary}));
