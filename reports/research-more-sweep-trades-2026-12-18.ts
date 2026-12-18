// Offline frequency/TP/SL comparison. Never publishes signals or executes orders.
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { bollingerIndicators } from '../src/services/bollingerM5';
import { replaySweep,verifyReplay } from './m15-sweep-replay-2026-12-18';
import type { StructureCandle as Bar } from '../src/services/marketStructure';
const phase2=process.argv.includes('--regime-check');
const stem=phase2?'reports/more-sweep-trades-regime-check-2026-12-18':'reports/more-sweep-trades-2026-12-18';
type Trial={id:string;name:string;hours:'sessions'|'all';routes:'different'|'emaAdd'|'adxAdd';fresh:boolean;cap:number|'wick';regime?:'adx'|'ema'};
const trials:Trial[]=[{id:'baseline',name:'Accepted baseline',hours:'sessions',routes:'different',fresh:false,cap:3}];
for(const hours of ['sessions','all'] as const)for(const routes of ['different','emaAdd','adxAdd'] as const)for(const cap of [3,1,1.5]){
  trials.push({id:`${hours}-${routes}-${cap}`,name:`${hours} / ${routes} / ${cap}R / fresh re-entry`,hours,routes,fresh:true,cap});
}
for(const hours of ['sessions','all'] as const)trials.push({id:`${hours}-wick`,name:`${hours} / different / full exit at sweep distance / fresh re-entry`,hours,routes:'different',fresh:true,cap:'wick'});
trials.push({id:'all-once',name:'All hours / different / original exits / one per zone',hours:'all',routes:'different',fresh:false,cap:3});
if(phase2){
  for(const regime of ['adx','ema'] as const)for(const cap of [3,1,1.5])trials.push({id:`all-filter-${regime}-${cap}`,
    name:`All hours / different / ${regime} filter / ${cap}R / fresh re-entry`,hours:'all',routes:'different',fresh:true,cap,regime});
  trials.push({id:'sessions-filter-adx-3',name:'Sessions / different / ADX<25 / 3R / fresh re-entry',hours:'sessions',routes:'different',fresh:true,cap:3,regime:'adx'});
  trials.push({id:'all-filter-adx-once',name:'All hours / different / ADX<25 / 3R / one per zone',hours:'all',routes:'different',fresh:false,cap:3,regime:'adx'});
}
const from=Date.UTC(2026,8,18)/1000,split=Date.UTC(2026,10,1)/1000,until=Date.UTC(2026,11,18)/1000;
const method={createdUTC:new Date().toISOString(),trials,riskUSD:50,pipSize:.1,
  userGoal:'More closed trades and TP exits, fewer absolute FULL SL losses than the accepted 61-trade baseline. Also assess net after costs and drawdown so small TP labels cannot masquerade as improvement.',
  freshReentry:'One open position globally. A used M15 zone may be re-entered only at least 15 minutes after its previous exit AND with a new pattern reference candle formed strictly after that exit. Every entry needs a fresh fully qualified setup; no concurrent stacking or averaging.',
  routeExpansion:'different: accepted different-color sweeps only. emaAdd: preserve all different-color signals; add same-color/T1/T2/T3 only when the fully closed M5 close agrees with EMA200. adxAdd: preserve different-color signals; add other routes only when fully closed M5 ADX14 <25.',
  hours:'sessions retains existing Nepal windows. all uses all available market hours and explicitly changes the session rule. Original accepted baseline is unchanged.',
  earlierExits:'Cap final target at 1R/1.5R instead of 3R, still exit at an earlier entry-time opposing M5 zone. Wick trial closes ALL at the raw entry-to-reference-wick profit distance or earlier M5 target. Initial SL and $50 risk unchanged; normal 50% partial retained until any earlier final exit.',
  routePriority:'Original candidate priority: newer M15 zone, nearer zone, sweep before engulfing. Filter before same-time/zone deduplication and independently reschedule each trial.',
  selection:'Use Sep18-Oct31 ONLY. Require both paths to have more closed trades, more TP, fewer FULL SL, no lower net at assumed 0.20 price-unit cost, and no greater cost-adjusted closed drawdown than baseline. Rank eligible by worst-path net at 0.20, then lower drawdown. Freeze before Nov1-Dec17 check. No combinations beyond the declared trial list.',
  adaptivePhase:phase2?'Second limited batch informed by the first 22 trials: add eight all-hours/re-entry combinations with the previously tested ADX<25 or M5 EMA200 filter. This adaptive search increases overfitting risk; no untouched validation.':'Initial frozen 22-trial batch.',
  laterCheck:'Start flat Nov1, finish before Dec18. Require the same five goals against a separately scheduled baseline. Full-period outcomes are descriptive and computed after selection. All history was previously inspected; not untouched validation.',
  unchanged:'M15 valid zones/midpoint gate; 60% body; maximum move 60 pips from confirmed M1 swing; initial SL 50 pips beyond confirmation wick; normal partial at raw sweep/first-candle distance; changed SL buffer 3 pips. No new body or depth optimization.',
  uncertainty:'Hypothetical O-H-L-C and O-L-H-C paths. Missing minute censors as HISTORY GAP; open/gap rows excluded and disclosed. 0.20/0.50 price-unit costs are assumptions, not measured execution.',
  limitations:'Exploratory multiple-trial search on one instrument and previously inspected history. Fractional sizing, bid OHLC, no tick/spread/commission/slippage/lot-step model. Current broker UTC offset used throughout; past DST unverified. Smaller targets can raise TP counts while lowering payoff.',
};
fs.writeFileSync(stem+'-plan.json',JSON.stringify(method,null,2));
console.log(verifyReplay());
const saved=JSON.parse(fs.readFileSync('reports/m15-sweep-backtest-2026-12-18-candidates.json','utf8'));
const all=JSON.parse(fs.readFileSync('reports/m15-sweep-all-hours-2026-12-18-candidates.json','utf8'));
const prior=JSON.parse(fs.readFileSync('reports/m15-sweep-improvements-2026-12-18.json','utf8'));
const raw=fs.readFileSync(saved.method.source,'utf8');const hash=crypto.createHash('sha256').update(raw).digest('hex');
assert.equal(hash,saved.method.sourceSHA256);assert.equal(hash,all.method.sourceSHA256);
const archive=JSON.parse(raw);
const clean=(bars:Bar[],seconds:number)=>[...new Map(bars.filter(b=>b.complete!==false&&b.time+seconds<=until
  &&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)).map(b=>[b.time,b])).values()].sort((a,b)=>a.time-b.time);
const m1=clean(archive.candles.M1,60),m5=clean(archive.candles.M5,300),ind=bollingerIndicators(m5);
const last=(at:number)=>{let lo=0,hi=m5.length;while(lo<hi){const mid=(lo+hi)>>>1;if(m5[mid].time+300<=at)lo=mid+1;else hi=mid;}return lo-1;};
const decorate=(rs:any[])=>rs.map(r=>{const j=last(r.entryTime);assert.ok(m5[j].time+300<=r.entryTime);
  return {...r,features:{m5Time:m5[j].time,ema200:ind[j].ema,adx:ind[j].adx,m5Close:m5[j].close}};});
const sources={sessions:decorate(saved.candidates),all:decorate(all.candidates)};
const allow=(r:any,t:Trial)=> (!t.regime||(t.regime==='adx'?Number.isFinite(r.features.adx)&&r.features.adx<25:r.sign*(r.features.m5Close-r.features.ema200)>0))
  &&(r.kind==='DIFFERENT-COLOR SWEEP'||(t.routes==='emaAdd'&&r.sign*(r.features.m5Close-r.features.ema200)>0)
  ||(t.routes==='adxAdd'&&Number.isFinite(r.features.adx)&&r.features.adx<25));
function summarize(rows:any[]){const closed=rows.filter(r=>r.remaining<1e-8);
  const metrics=(key:string)=>{let net=0,peak=0,dd=0;const vs=closed.map(r=>r[key]);
    for(const v of vs){net+=v;peak=Math.max(peak,net);dd=Math.max(dd,peak-net);}
    return {netUSD:net,profitUSD:vs.filter(v=>v>0).reduce((a,b)=>a+b,0),lossUSD:vs.filter(v=>v<0).reduce((a,b)=>a+b,0),
      wins:vs.filter(v=>v>1e-7).length,losses:vs.filter(v=>v< -1e-7).length,flat:vs.filter(v=>Math.abs(v)<=1e-7).length,
      winPercent:closed.length?vs.filter(v=>v>1e-7).length/closed.length*100:0,maxDrawdownUSD:dd};};
  return {entries:rows.length,closed:closed.length,unresolved:rows.length-closed.length,
    TP:closed.filter(r=>r.status.endsWith('TP')).length,fullSL:closed.filter(r=>r.status==='FULL SL').length,
    partialThenSL:closed.filter(r=>r.status==='PARTIAL THEN SL').length,
    gross:metrics('grossUSD'),cost020:metrics('cost020USD'),cost050:metrics('cost050USD')};
}
const paths=['HL','LH'] as const;
function run(t:Trial,start:number,end:number,path:'HL'|'LH'){
  const bars=m1.filter(b=>b.time+60<=end),seen=new Set<string>(),zoneEnds=new Map<string,number>(),rows:any[]=[];
  let busy=-Infinity;
  for(const r of sources[t.hours]){
    if(r.entryTime<start||r.entryTime>=end||!allow(r,t))continue;
    const key=`${r.entryTime}:${r.zoneKey}`;if(seen.has(key))continue;seen.add(key);
    if(r.entryTime<=busy)continue;
    const priorEnd=zoneEnds.get(r.zoneKey);
    if(priorEnd!==undefined&&(!t.fresh||r.entryTime<priorEnd+900||m1[r.start].time<=priorEnd))continue;
    const capDistance=t.cap==='wick'?r.sign*(r.entry-r.referenceWick):t.cap*r.risk;
    const target=r.entry+r.sign*Math.min(capDistance,r.sign*(r.target-r.entry));
    const adjusted=Math.abs(target-r.target)>1e-8;
    const outcome=replaySweep({entry:r.entry,stop:r.stop,sign:r.sign,sweepWick:r.referenceWick,target},bars,r.entryIndex,path);
    const status=adjusted&&['M5 TP','3R TP'].includes(outcome.status)?t.cap==='wick'?'SWEEP-DISTANCE TP':`${t.cap}R TP`:outcome.status;
    rows.push({...r,...outcome,status,variant:t.id,initialStop:r.stop,originalTarget:r.target,target,
      targetR:r.sign*(target-r.entry)/r.risk,cap:t.cap,adjustedTarget:adjusted,previousZoneExit:priorEnd??null,
      grossUSD:outcome.netR*50,cost020USD:outcome.netR*50-.2/r.risk*(1-outcome.remaining)*50,
      cost050USD:outcome.netR*50-.5/r.risk*(1-outcome.remaining)*50});
    busy=outcome.endTime;zoneEnds.set(r.zoneKey,busy);
  }
  return {summary:summarize(rows),rows};
}
const train:any={};for(const t of trials)train[t.id]=Object.fromEntries(paths.map(p=>[p,run(t,from,split,p)]));
function goals(a:any,b:any){return a.closed>b.closed&&a.TP>b.TP&&a.fullSL<b.fullSL&&a.cost020.netUSD>=b.cost020.netUSD-1e-7
  &&a.cost020.maxDrawdownUSD<=b.cost020.maxDrawdownUSD+1e-7;}
const worstNet=(p:any)=>Math.min(...paths.map(k=>p[k].summary.cost020.netUSD));
const worstDD=(p:any)=>Math.max(...paths.map(k=>p[k].summary.cost020.maxDrawdownUSD));
const eligible=trials.filter(t=>t.id!=='baseline'&&paths.every(p=>goals(train[t.id][p].summary,train.baseline[p].summary)))
  .sort((a,b)=>worstNet(train[b.id])-worstNet(train[a.id])||worstDD(train[a.id])-worstDD(train[b.id])||a.id.localeCompare(b.id));
const selected=eligible[0]??trials[0];
const selection={frozenUTC:new Date().toISOString(),selected,eligible:eligible.map(t=>t.id),trainingOnly:true,
  reason:eligible.length?'Meets all predeclared training goals.':'No training trial meets every requested goal; baseline retained.'};
fs.writeFileSync(stem+'-frozen-selection.json',JSON.stringify(selection,null,2));
const later:any={},full:any={},monthly:any={};
for(const t of trials){later[t.id]=Object.fromEntries(paths.map(p=>[p,run(t,split,until,p)]));full[t.id]=Object.fromEntries(paths.map(p=>[p,run(t,from,until,p)]));
  monthly[t.id]={};for(const p of paths){const rows=full[t.id][p].rows;
    const month=(r:any)=>new Date((r.entryTime+20700)*1000).toISOString().slice(0,7);
    monthly[t.id][p]=Object.fromEntries([...new Set(rows.map(month))].map(m=>[m,summarize(rows.filter((r:any)=>month(r)===m))]));
    if(t.id==='baseline'){const expected=prior.trades.different[p];assert.equal(rows.length,expected.length);
      for(let i=0;i<rows.length;i++){assert.equal(rows[i].entryTime,expected[i].entryTime);assert.equal(rows[i].zoneKey,expected[i].zoneKey);assert.ok(Math.abs(rows[i].netR-expected[i].netR)<1e-8);}}
  }
}
const laterPass=selected.id!=='baseline'&&paths.every(p=>goals(later[selected.id][p].summary,later.baseline[p].summary));
const fullPass=trials.filter(t=>t.id!=='baseline'&&paths.every(p=>goals(full[t.id][p].summary,full.baseline[p].summary))).map(t=>t.id);
const conclusion={selected:selected.id,laterPass,fullPeriodAllGoals:fullPass,
  decision:laterPass?'Selected candidate met all goals in the previously inspected chronological check; forward validation still required.':'No candidate demonstrated all requested goals in the chronological selection/check. Preserve accepted baseline.'};
const output={method,sourceSHA256:hash,selection,conclusion,training:train,later,full,monthly};
fs.writeFileSync(stem+'.json',JSON.stringify(output,null,2));
const f=(n:number)=>n.toFixed(2);
const md=['# More trades, more TP, fewer full SL: offline research','',JSON.stringify(conclusion),'',
  'September 18–December 17, 2026. XAUUSD, $50 initial risk per trade. HL shown below; both paths and all ledgers in JSON.',
  '', '| Trial | Closed | TP | Full SL | Partial then SL | Win % | Gross HL | Gross LH | Net at 0.20 HL | Net at 0.50 HL | Drawdown HL | Unresolved |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ...trials.map(t=>{const s=full[t.id].HL.summary,l=full[t.id].LH.summary;return `| ${t.name} | ${s.closed} | ${s.TP} | ${s.fullSL} | ${s.partialThenSL} | ${f(s.gross.winPercent)}% | $${f(s.gross.netUSD)} | $${f(l.gross.netUSD)} | $${f(s.cost020.netUSD)} | $${f(s.cost050.netUSD)} | $${f(s.gross.maxDrawdownUSD)} | ${s.unresolved} |`;}),
  '', '## Frozen trial plan','',...Object.entries(method).map(([k,v])=>`- **${k}:** ${typeof v==='object'?JSON.stringify(v):v}`),
  '', '## Training-only selection','',JSON.stringify(selection,null,2),
  '', 'No live strategy changes. Full-period best is exploratory, not validation. Earlier TP caps change the trade-management rules.'];
fs.writeFileSync(stem+'.md',md.join('\n')+'\n');
const cols=['variant','entryUTC','direction','kind','zoneKey','entry','initialStop','risk','referenceWick','originalTarget','target','targetR','cap','status','partial','remaining','previousZoneExit','netR','grossUSD','cost020USD','cost050USD'];
for(const p of paths){const rows=trials.flatMap(t=>full[t.id][p].rows),esc=(x:any)=>{const s=String(x??'');return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;};
  fs.writeFileSync(stem+`-${p}-trades.csv`,cols.join(',')+'\n'+rows.map(r=>cols.map(k=>esc(r[k])).join(',')).join('\n')+'\n');}
console.log(JSON.stringify({selection,conclusion,results:trials.map(t=>{const s=full[t.id].HL.summary,l=full[t.id].LH.summary;return {id:t.id,
  closed:s.closed,TP:s.TP,fullSL:s.fullSL,partialSL:s.partialThenSL,win:s.gross.winPercent,net:s.gross.netUSD,netLH:l.gross.netUSD,cost050:s.cost050.netUSD,dd:s.gross.maxDrawdownUSD};}),report:stem+'.md'},null,2));
