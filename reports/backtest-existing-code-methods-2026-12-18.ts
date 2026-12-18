// Native repository entry/SL components with true fixed-R exits; offline only.
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { replaySweep,verifyReplay } from './m15-sweep-replay-2026-12-18';
import type { StructureCandle as Bar } from '../src/services/marketStructure';
const includeAbhi=process.argv.includes('--abhi-entries');
const stem=includeAbhi?'reports/existing-code-methods-abhi-2026-12-18':'reports/existing-code-methods-2026-12-18';
const methods=includeAbhi?['m1_volume','m1_volume_qml_tjl2','m15_volume_h4_ema','m15_volume_h4_ema_far','bollinger_m5','abhi10','abhi25','combined']:['m1_volume','m1_volume_qml_tjl2','m15_volume_h4_ema','m15_volume_h4_ema_far','bollinger_m5','combined'];
const trials=methods.flatMap(method=>[2,3].map(targetR=>({id:`${method}-${targetR}R`,method,targetR})));
const from=Date.UTC(2026,8,18)/1000,split=Date.UTC(2026,10,1)/1000,until=Date.UTC(2026,11,18)/1000;
const method={createdUTC:new Date().toISOString(),trials,riskUSD:50,pipSize:.1,
  origin:'Use native functions identified by generation-plan.json: T1/T2/T3 volume entries/SLs and M5 Bollinger/SuperTrend/EMA200/ADX/H4 bias entries/SLs. Source engines may natively exit1R/1.5R; these studies explicitly change final TP to literal2R/3R.',
  scope:'M1 profiles retain M15-zone eligibility from saved candidates. M15-volume and M5-Bollinger profiles are ALTERNATIVE confirmation timeframes, not M15-zone/M1-sweep strategy. Optional Abhi10/25 use actual native entry adapter but each leg is studied ALONE at$50 risk with changed exits, not native40/60 sizing or broker exits. No complete live-strategy parity claimed.',
  exits:'No partial close, no breakeven move, no opposing-zone early exit. Actual entry-to-source-SL defines ORIGINAL R. Every filled position risks$50 and targets$100/$150 before costs.',
  entries:'Native next-open or capped-limit entry. Native volume pending orders expire60minutes here; cancel if2R/3R target reaches before fill, opening gaps beyond SL, missing minute or expiry. Only post-fill path suffix counts; actual favorable opening fill reprices R/TP. Missed entries disclosed.',
  scheduling:'Each trial independently reschedules ALL eligible signals: one pending or open position globally. Reuse of same M1 zone needs5minutes after exit and new pattern start after exit. Non-zone signals have unique source signal key.',
  combined:'Mix m1_volume, m15_volume_h4_ema_far and bollinger_m5 under ONE position/pending cap. Simultaneous priority: M15-volume/Far, then M5-Bollinger, then M1-volume. Not a sum of independent ledgers and not increased concurrent risk.',
  selection:'Use Sep18-Oct31 only: at least12 closed trades BOTH paths, unresolved<=20% of entries, positive cost020 net, final TP count >full SL count. Rank worst-path cost020 net, tie lower drawdown then id. Freeze before Nov1-Dec17 later check. If none qualifies, no candidate selected.',
  later:'Reset flat Nov1; same count/uncertainty/positive-net/TP>SL criteria. All months previously viewed; adaptive historical research, not untouched validation.',
  gaps:'Strict missing-minute censor inherited from previous studies; includes daily/weekend closures. Unresolved excluded from closed P/L. Disclose separate stress net assuming each unresolved remaining position exits at original SL (not an observed result or bound on gap losses).',
  costs:'Fixed$50 initial risk, fractional lots, bid-OHLC paths HL/LH, assumed0.20/0.50 price-unit round-trip sensitivity. No measured spread/commission/tick fills/volume-step execution. Past broker DST not independently verified.',
  preservation:'Research files only. No broker orders, production edits or live deployment.',
};
fs.writeFileSync(stem+'-plan.json',JSON.stringify(method,null,2));console.log(verifyReplay());
const saved=JSON.parse(fs.readFileSync(stem+'-candidates.json','utf8')),raw=fs.readFileSync('reports/m15-sweep-market-data-2026-12-18.json','utf8');
assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),saved.sourceSHA256);
const archive=JSON.parse(raw);
const m1:Bar[]=[...new Map<number,Bar>((archive.candles.M1 as Bar[]).filter(b=>b.complete!==false&&b.time+60<=until&&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)
  &&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)).map(b=>[b.time,b])).values()].sort((a,b)=>a.time-b.time);
const positions=new Map(m1.map((b,i)=>[b.time,i])),paths=['HL','LH']as const;
type Fill={index:number;price:number;points:number[];endTime:number;status:string};
function fillPending(bars:Bar[],start:number,limit:number,stop:number,target:number,sign:number,path:'HL'|'LH',seconds:number):Fill{
  const expires=bars[start].time+seconds;let endTime=bars[start].time;
  for(let i=start;i<bars.length&&bars[i].time<expires;i++){
    const b=bars[i];if(i>start&&b.time!==bars[i-1].time+60)return {index:-1,price:0,points:[],endTime,status:'PENDING GAP'};endTime=b.time;
    const points=path==='HL'?[b.open,b.high,b.low,b.close]:[b.open,b.low,b.high,b.close];
    if(sign*(b.open-stop)<=0)return {index:-1,price:0,points:[],endTime,status:'GAPPED PAST SL'};
    if(sign*(b.open-target)>=0)return {index:-1,price:0,points:[],endTime,status:'TARGET BEFORE FILL'};
    if(sign*(b.open-limit)<=0)return {index:i,price:b.open,points,endTime,status:'FILLED OPEN'};
    for(let j=1;j<points.length;j++){
      const a=points[j-1],z=points[j],events=[{p:limit,fill:true},{p:target,fill:false}]
        .filter(e=>e.p>=Math.min(a,z)-1e-9&&e.p<=Math.max(a,z)+1e-9).sort((x,y)=>z>=a?x.p-y.p:y.p-x.p);
      if(events.length){if(!events[0].fill)return {index:-1,price:0,points:[],endTime,status:'TARGET BEFORE FILL'};
        return {index:i,price:limit,points:[limit,...points.slice(j)],endTime,status:'FILLED INTRABAR'};}
    }
  }return {index:-1,price:0,points:[],endTime,status:'EXPIRED'};
}
const test:Bar={time:0,open:100,high:120,low:94,close:99,complete:true};
assert.equal(fillPending([test],0,98,90,110,1,'HL',3600).status,'TARGET BEFORE FILL');
assert.deepEqual(fillPending([test],0,98,90,110,1,'LH',3600).points,[98,94,120,99]);
function summarize(rows:any[],orders:any[]){const closed=rows.filter(r=>r.remaining<1e-8),unknown=rows.filter(r=>r.remaining>=1e-8);
  const metric=(key:string)=>{let net=0,peak=0,dd=0;const vs=closed.map(r=>r[key]);for(const v of vs){net+=v;peak=Math.max(peak,net);dd=Math.max(dd,peak-net);}
    return {netUSD:net,profitUSD:vs.filter(v=>v>0).reduce((a,b)=>a+b,0),lossUSD:vs.filter(v=>v<0).reduce((a,b)=>a+b,0),wins:vs.filter(v=>v>1e-7).length,
      losses:vs.filter(v=>v< -1e-7).length,winPercent:closed.length?vs.filter(v=>v>1e-7).length/closed.length*100:0,maxDrawdownUSD:dd};};
  const gross=metric('grossUSD');return {orders:orders.length,unfilled:orders.filter(o=>!o.filled).length,entries:rows.length,closed:closed.length,unresolved:unknown.length,
    TP:closed.filter(r=>r.status==='TP').length,SL:closed.filter(r=>r.status==='FULL SL').length,gross,cost020:metric('cost020USD'),cost050:metric('cost050USD'),
    stressNetOriginalSL:gross.netUSD+unknown.reduce((s,r)=>s+(r.netR-r.remaining)*50,0)};
}
const priority:Record<string,number>={m15_volume_h4_ema_far:0,bollinger_m5:1,m1_volume:2};
const combo=new Set(Object.keys(priority));
function run(t:typeof trials[number],start:number,end:number,path:'HL'|'LH'){
  const bars=m1.filter(b=>b.time+60<=end),rows:any[]=[],orders:any[]=[],used=new Map<string,number>(),seen=new Set<string>();let busy=-Infinity;
  const source=saved.candidates.filter((r:any)=>t.method==='combined'?combo.has(r.method):r.method===t.method)
    .sort((a:any,b:any)=>a.entryTime-b.entryTime||(priority[a.method]??0)-(priority[b.method]??0)||a.id.localeCompare(b.id));
  for(const r of source){if(r.entryTime<start||r.entryTime>=end||r.entryTime<=busy)continue;
    const dedup=`${r.entryTime}:${r.key}`;if(seen.has(dedup))continue;seen.add(dedup);
    const previous=used.get(r.key),patternStart=r.evidence.patternStart??r.signalTime;
    if(previous!==undefined&&(r.entryTime<previous+300||patternStart<=previous))continue;
    const at=positions.get(r.entryTime);if(at===undefined||at>=bars.length)continue;
    const plannedRisk=r.sign*(r.entry-r.stop);if(!(plannedRisk>0))continue;
    const plannedTarget=r.entry+r.sign*t.targetR*plannedRisk;
    let fill:Fill={index:at,price:bars[at].open,points:[],endTime:r.entryTime,status:'MARKET'};
    if(r.pending)fill=fillPending(bars,at,r.entry,r.stop,plannedTarget,r.sign,path,r.expirySeconds);
    if(fill.index<0){busy=fill.endTime;orders.push({signalTime:r.entryTime,sourceId:r.id,filled:false,...fill});continue;}
    const entry=fill.price,risk=r.sign*(entry-r.stop);assert.ok(risk>0,'Native filled bracket must remain valid');
    const target=entry+r.sign*t.targetR*risk;
    const outcome=replaySweep({entry,stop:r.stop,sign:r.sign,sweepWick:r.stop,target,targetCapR:t.targetR,partialFraction:0,
      ...(r.pending?{firstBarPoints:fill.points}:{})},bars,fill.index,path);
    const status=['M5 TP',`${t.targetR}R TP`].includes(outcome.status)?'TP':outcome.status;
    rows.push({...r,...outcome,status,variant:t.id,sourceId:r.id,signalEntryTime:r.entryTime,entryTime:bars[fill.index].time,entryUTC:new Date(bars[fill.index].time*1000).toISOString(),
      entryIndex:fill.index,entry,initialStop:r.stop,risk,riskPips:risk/.1,target,targetR:t.targetR,plannedTarget,fill,previousZoneExit:previous??null,
      grossUSD:outcome.netR*50,cost020USD:outcome.netR*50-.2/risk*(1-outcome.remaining)*50,cost050USD:outcome.netR*50-.5/risk*(1-outcome.remaining)*50});
    orders.push({signalTime:r.entryTime,sourceId:r.id,filled:true,...fill});busy=outcome.endTime;used.set(r.key,busy);
  }return {summary:summarize(rows,orders),rows,orders};
}
const training:any={};for(const t of trials)training[t.id]=Object.fromEntries(paths.map(p=>[p,run(t,from,split,p)]));
const eligiblePeriod=(v:any)=>paths.every(p=>{const s=v[p].summary;return s.closed>=12&&s.unresolved<=.2*s.entries&&s.cost020.netUSD>0&&s.TP>s.SL;});
const net=(v:any)=>Math.min(...paths.map(p=>v[p].summary.cost020.netUSD)),dd=(v:any)=>Math.max(...paths.map(p=>v[p].summary.cost020.maxDrawdownUSD));
const eligible=trials.filter(t=>eligiblePeriod(training[t.id])).sort((a,b)=>net(training[b.id])-net(training[a.id])||dd(training[a.id])-dd(training[b.id])||a.id.localeCompare(b.id));
const selection={frozenUTC:new Date().toISOString(),selected:eligible[0]??null,eligible:eligible.map(t=>t.id),trainingOnly:true};fs.writeFileSync(stem+'-frozen-selection.json',JSON.stringify(selection,null,2));
const later:any={},full:any={},monthly:any={};
for(const t of trials){later[t.id]=Object.fromEntries(paths.map(p=>[p,run(t,split,until,p)]));full[t.id]=Object.fromEntries(paths.map(p=>[p,run(t,from,until,p)]));monthly[t.id]={};
  for(const p of paths){const rows=full[t.id][p].rows,month=(r:any)=>new Date((r.entryTime+20700)*1000).toISOString().slice(0,7);
    monthly[t.id][p]=Object.fromEntries([...new Set(rows.map(month))].map(m=>[m,summarize(rows.filter((r:any)=>month(r)===m),[])]));}}
const laterPass=selection.selected!==null&&eligiblePeriod(later[selection.selected.id]);
const conclusion={selected:selection.selected?.id??null,laterPass,decision:laterPass?'Selected existing-code entry family passed this already-inspected chronological check with modified2R/3R exits; fresh validation still required.':'No tested existing-code family met all declared training/later criteria. No live change justified.'};
const output={method,generationPlan:saved.plan,sourceSHA256:saved.sourceSHA256,higherSHA256:saved.higherSHA256,candidateCounts:saved.counts,selection,conclusion,training,later,full,monthly};fs.writeFileSync(stem+'.json',JSON.stringify(output,null,2));
const f=(n:number)=>n.toFixed(2),md=['# Existing repository methods with true2R/3R exits','',JSON.stringify(conclusion),'',
  'September18–December17,2026. $50 initial risk. Existing entry/SL components; modified targets, not native live performance. HL scenario below, both paths in JSON.',
  '', '| Method | Closed | TP | SL | Win % | Gross HL | Gross LH | Net .20 HL | Net .50 HL | Drawdown HL | Unresolved | Unfilled | Stress net original SL |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ...trials.map(t=>{const s=full[t.id].HL.summary,l=full[t.id].LH.summary;return `| ${t.id} | ${s.closed} | ${s.TP} | ${s.SL} | ${f(s.gross.winPercent)}% | $${f(s.gross.netUSD)} | $${f(l.gross.netUSD)} | $${f(s.cost020.netUSD)} | $${f(s.cost050.netUSD)} | $${f(s.gross.maxDrawdownUSD)} | ${s.unresolved} | ${s.unfilled} | $${f(s.stressNetOriginalSL)} |`;}),
  '', '## Native entry-method definitions','',...Object.entries(saved.plan.methods).map(([k,v])=>`- **${k}:** ${v}`),
  '', '## Frozen study plan','',...Object.entries(method).map(([k,v])=>`- **${k}:** ${typeof v==='object'?JSON.stringify(v):v}`),'','## Frozen selection','',JSON.stringify(selection,null,2),
  '', '## Monthly gross HL P/L','', '| Method | Sep18–30 | October | November | Dec1–17 |','|---|---:|---:|---:|---:|',
  ...trials.map(t=>`| ${t.id} | ${['2026-09','2026-10','2026-11','2026-12'].map(m=>'$'+f(monthly[t.id].HL[m]?.gross.netUSD??0)).join(' | ')} |`),
  '', 'No production changes. Repeated/adaptive history search, not untouched validation. Read unresolved counts with closed-only profits.'];fs.writeFileSync(stem+'.md',md.join('\n')+'\n');
const cols=['variant','method','sourceId','entryUTC','sign','entry','initialStop','risk','target','targetR','pending','signalEntryTime','previousZoneExit','status','remaining','netR','grossUSD','cost020USD','cost050USD'];
for(const p of paths){const rows=trials.flatMap(t=>full[t.id][p].rows),esc=(v:any)=>{const s=String(v??'');return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;};
  fs.writeFileSync(stem+`-${p}-trades.csv`,cols.join(',')+'\n'+rows.map(r=>cols.map(k=>esc(r[k])).join(',')).join('\n')+'\n');}
console.log(JSON.stringify({selection,conclusion,results:trials.map(t=>{const s=full[t.id].HL.summary,l=full[t.id].LH.summary;return {id:t.id,closed:s.closed,TP:s.TP,SL:s.SL,win:s.gross.winPercent,
  net:s.gross.netUSD,LH:l.gross.netUSD,cost050:s.cost050.netUSD,unresolved:s.unresolved,unfilled:s.unfilled,stressNet:s.stressNetOriginalSL};})},null,2));
