// Offline fixed 2R/3R/4R study. R always uses ORIGINAL entry-to-SL risk.
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { bollingerIndicators } from '../src/services/bollingerM5';
import { isNepalTradingTime } from '../src/services/tradingTime';
import { replaySweep,verifyReplay } from './m15-sweep-replay-2026-12-18';
import type { StructureCandle as Bar } from '../src/services/marketStructure';
const stem='reports/true-r-targets-2026-12-18';
type Trial={id:string;filter:'hybrid'|'ema200'|'adxRange'|'sessions';targetR:number;partial:number;clearM5:boolean;control?:boolean};
const trials:Trial[]=[];
for(const filter of ['hybrid','ema200','adxRange'] as const)for(const targetR of [2,3,4])for(const partial of [0,.5])for(const clearM5 of [false,true])
  trials.push({id:`${filter}-${targetR}R-P${partial}-${clearM5?'clearM5':'fixed'}`,filter,targetR,partial,clearM5});
for(const targetR of [2,3,4])trials.push({id:`sessions-control-${targetR}R`,filter:'sessions',targetR,partial:0,clearM5:false,control:true});
const from=Date.UTC(2026,8,18)/1000,split=Date.UTC(2026,10,1)/1000,until=Date.UTC(2026,11,18)/1000;
const method={createdUTC:new Date().toISOString(),trials,riskUSD:50,pipSize:.1,
  correction:'The previous sweep-distance early TP was often LESS than 1R of the initial risk. It is rejected as a final-exit candidate here. Every final target in this study is a literal2/3/4 times ORIGINAL entry-to-SL distance.',
  initialSL:'50 pips beyond M1 confirmation low for BUY / high for SELL. Fractional position sized so initial risk is$50. R stays fixed even if later SL changes.',
  noPartial:'P0 holds100% to fixed2R/3R/4R or initial SL. Before costs, a full-position target pays$100/$150/$200 respectively.',
  partial:'P0.5 closes50% at exactly1R of initial risk, then uses sweep wick plus3-pip changed stop (never widen). Remaining50% holds to fixed2R/3R/4R. Total payout when final target hits is1.5R/2R/2.5R ($75/$100/$125), not full-position2R/3R/4R.',
  M5Policy:'fixed: opposing M5 zones are disclosed obstacles, not early exits. clearM5: enter ONLY if nearest opposing M5 zone known at signal is at least the requested final R away. No sub-2R final exit or farther-zone substitution.',
  entryFilters:'hybrid: rejection wick>=10% inside Nepal sessions; outside sessions also require closed M5 close on EMA200 trade side and sweep depth3pips to0.5 previous M1 ATR14. ema200: all hours, M5 close on EMA200 trade side. adxRange: all hours, M5 ADX14<25. sessions controls: original different-color sweep inside Nepal sessions.',
  commonEntry:'Existing different-color M1 sweep, body>=60%, M15 valid-zone/midpoint gate and60-pip move. Next M1 open. All existing candidates independently rescheduled; one position globally. Fresh reference after previous same-zone exit and5-minute cooldown.',
  selection:'Training Sep18-Oct31 only: at least12 closed trades on BOTH paths, unresolved<=20% of entries, and positive net with assumed0.20 price-unit cost on both paths. Rank highest worst-path cost020 net, tie lower cost020 drawdown then id. Freeze before later/full calculations; no rule retuning.',
  later:'Nov1-Dec17 starts flat, same minimum counts/unresolved/cost-positive criteria. All periods previously inspected, so this is NOT untouched validation. Repeated/adaptive searches inflate false discoveries. No claim of more TP than small-target benchmark.',
  outcomes:'Final-TP count is separate from profitable partial-then-SL and all positive-P/L win rate. Report final-TP percentage over all closed positions. Open/history-gap excluded from closed P/L and shown separately.',
  gaps:'Strict missing-minute censor inherited from previous studies, including daily/weekend market closures. Longer targets increase unresolved trades. Closed-only metrics can be biased. Separate scenario marks unresolved remainder at ORIGINAL SL; it is a stress scenario, not an observed result or gap-loss bound.',
  costs:'$50 initial risk, bid OHLC, fractional sizing;0.20/0.50 price-unit round-trip assumptions, not actual fees. Historical broker UTC offset applied throughout; past DST unverified. No tick/spread/commission/lot-step simulation.',
  preservation:'Offline only. Previous baseline files and production code unchanged. No live execution.',
};
fs.writeFileSync(stem+'-plan.json',JSON.stringify(method,null,2));console.log(verifyReplay());
const saved=JSON.parse(fs.readFileSync('reports/m15-sweep-all-hours-2026-12-18-candidates.json','utf8'));
const raw=fs.readFileSync(saved.method.source,'utf8'),hash=crypto.createHash('sha256').update(raw).digest('hex');assert.equal(hash,saved.method.sourceSHA256);
const archive=JSON.parse(raw);
const clean=(bars:Bar[],seconds:number)=>[...new Map(bars.filter(b=>b.complete!==false&&b.time+seconds<=until&&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)
  &&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)).map(b=>[b.time,b])).values()].sort((a,b)=>a.time-b.time);
const m1=clean(archive.candles.M1,60),m5=clean(archive.candles.M5,300),i1=bollingerIndicators(m1),i5=bollingerIndicators(m5);
const last=(at:number)=>{let lo=0,hi=m5.length;while(lo<hi){const mid=(lo+hi)>>>1;if(m5[mid].time+300<=at)lo=mid+1;else hi=mid;}return lo-1;};
const candidates:any[]=saved.candidates.filter((r:any)=>r.kind==='DIFFERENT-COLOR SWEEP').map((r:any)=>{
  const j=last(r.entryTime),b=m1[r.index],ref=m1[r.reference];assert.ok(m5[j].time+300<=r.entryTime);
  return {...r,features:{m5Time:m5[j].time,m5Close:m5[j].close,ema200:i5[j].ema,adx:i5[j].adx,
    atrPrevious:i1[r.index-1].atr,depth:r.sign===1?ref.low-b.low:b.high-ref.high,
    wick:(r.sign===1?Math.min(b.open,b.close)-b.low:b.high-Math.max(b.open,b.close))/(b.high-b.low)}};
});
const allow=(r:any,t:Trial)=>{const f=r.features,session=isNepalTradingTime(r.entryTime);
  if(t.clearM5&&r.targetR+1e-9<t.targetR)return false;
  if(t.filter==='sessions')return session;
  if(t.filter==='ema200')return r.sign*(f.m5Close-f.ema200)>0;
  if(t.filter==='adxRange')return Number.isFinite(f.adx)&&f.adx<25;
  return f.wick+1e-9>=.1&&(session||(r.sign*(f.m5Close-f.ema200)>0&&f.depth>=.3-1e-9&&f.depth<=.5*f.atrPrevious+1e-9));
};
const paths=['HL','LH'] as const;
function summarize(rows:any[]){const closed=rows.filter(r=>r.remaining<1e-8),unresolved=rows.filter(r=>r.remaining>=1e-8);
  const metric=(key:string)=>{let net=0,peak=0,dd=0;const vs=closed.map(r=>r[key]);for(const v of vs){net+=v;peak=Math.max(peak,net);dd=Math.max(dd,peak-net);}
    return {netUSD:net,profitUSD:vs.filter(v=>v>0).reduce((a,b)=>a+b,0),lossUSD:vs.filter(v=>v<0).reduce((a,b)=>a+b,0),wins:vs.filter(v=>v>1e-7).length,
      losses:vs.filter(v=>v< -1e-7).length,flat:vs.filter(v=>Math.abs(v)<=1e-7).length,winPercent:closed.length?vs.filter(v=>v>1e-7).length/closed.length*100:0,maxDrawdownUSD:dd};};
  const TP=closed.filter(r=>r.status==='FINAL TP').length,gross=metric('grossUSD');
  return {entries:rows.length,closed:closed.length,unresolved:unresolved.length,TP,TPPercent:closed.length?TP/closed.length*100:0,
    fullSL:closed.filter(r=>r.status==='FULL SL').length,profitablePartialSL:closed.filter(r=>r.status==='PARTIAL THEN SL'&&r.grossUSD>1e-7).length,
    losingPartialSL:closed.filter(r=>r.status==='PARTIAL THEN SL'&&r.grossUSD<-1e-7).length,
    partialSL:closed.filter(r=>r.status==='PARTIAL THEN SL').length,gross,cost020:metric('cost020USD'),cost050:metric('cost050USD'),
    unresolvedStressOriginalSL_USD:unresolved.reduce((s,r)=>s+(r.netR-r.remaining)*50,0),
    netIncludingUnresolvedAtOriginalSL_USD:gross.netUSD+unresolved.reduce((s,r)=>s+(r.netR-r.remaining)*50,0)};
}
function run(t:Trial,start:number,end:number,path:'HL'|'LH'){
  const bars=m1.filter(b=>b.time+60<=end),used=new Map<string,number>(),seen=new Set<string>(),rows:any[]=[];let busy=-Infinity;
  for(const r of candidates){if(r.entryTime<start||r.entryTime>=end||!allow(r,t))continue;const key=`${r.entryTime}:${r.zoneKey}`;if(seen.has(key))continue;seen.add(key);
    if(r.entryTime<=busy)continue;const previous=used.get(r.zoneKey);if(previous!==undefined&&(r.entryTime<previous+300||m1[r.start].time<=previous))continue;
    const target=r.entry+r.sign*t.targetR*r.risk,rawTrigger=r.sign*(r.entry-r.referenceWick),triggerBuffer=r.risk-rawTrigger;
    const outcome=replaySweep({entry:r.entry,stop:r.stop,sign:r.sign,sweepWick:r.referenceWick,target,targetCapR:t.targetR,
      partialFraction:t.partial,triggerBuffer},bars,r.entryIndex,path);
    const status=['M5 TP',`${t.targetR}R TP`].includes(outcome.status)?'FINAL TP':outcome.status;
    rows.push({...r,...outcome,status,variant:t.id,initialStop:r.stop,originalM5Target:r.target,originalM5TargetR:r.targetR,target,targetR:t.targetR,
      partialFraction:t.partial,triggerBuffer,previousZoneExit:previous??null,grossUSD:outcome.netR*50,
      cost020USD:outcome.netR*50-.2/r.risk*(1-outcome.remaining)*50,cost050USD:outcome.netR*50-.5/r.risk*(1-outcome.remaining)*50});
    busy=outcome.endTime;used.set(r.zoneKey,busy);
  }return {summary:summarize(rows),rows};
}
const training:any={};for(const t of trials)training[t.id]=Object.fromEntries(paths.map(p=>[p,run(t,from,split,p)]));
const eligiblePeriod=(v:any)=>paths.every(p=>{const s=v[p].summary;return s.closed>=12&&s.unresolved<=.2*s.entries&&s.cost020.netUSD>0;});
const net=(v:any)=>Math.min(...paths.map(p=>v[p].summary.cost020.netUSD)),dd=(v:any)=>Math.max(...paths.map(p=>v[p].summary.cost020.maxDrawdownUSD));
const eligible=trials.filter(t=>!t.control&&eligiblePeriod(training[t.id])).sort((a,b)=>net(training[b.id])-net(training[a.id])||dd(training[a.id])-dd(training[b.id])||a.id.localeCompare(b.id));
const selection={frozenUTC:new Date().toISOString(),selected:eligible[0]??null,eligible:eligible.map(t=>t.id),trainingOnly:true};
fs.writeFileSync(stem+'-frozen-selection.json',JSON.stringify(selection,null,2));
const later:any={},full:any={},monthly:any={};
for(const t of trials){later[t.id]=Object.fromEntries(paths.map(p=>[p,run(t,split,until,p)]));full[t.id]=Object.fromEntries(paths.map(p=>[p,run(t,from,until,p)]));monthly[t.id]={};
  for(const p of paths){const rows=full[t.id][p].rows,month=(r:any)=>new Date((r.entryTime+20700)*1000).toISOString().slice(0,7);
    monthly[t.id][p]=Object.fromEntries([...new Set(rows.map(month))].map(m=>[m,summarize(rows.filter((r:any)=>month(r)===m))]));}}
const laterPass=selection.selected!==null&&eligiblePeriod(later[selection.selected.id]);
const conclusion={selected:selection.selected?.id??null,laterPass,decision:laterPass?'Frozen true-R candidate remained cost-positive with sufficient closed trades in the already-inspected later check; fresh data still required.':'No true-R candidate passed declared training/later count, cost and unresolved requirements; no validated improvement.'};
fs.writeFileSync(stem+'.json',JSON.stringify({method,sourceSHA256:hash,selection,conclusion,training,later,full,monthly},null,2));
const f=(n:number)=>n.toFixed(2),md=['# True 2R /3R /4R final targets','',JSON.stringify(conclusion),'',
  'Sep18–Dec17,2026. $50 initial risk. HL scenario shown; both paths in JSON. Final-TP count is NOT profitable partial-then-SL.',
  '', '| Trial | Closed | Final TP | Full SL | Profitable partial SL | Losing partial SL | Final TP % | Positive P/L % | Gross HL | Gross LH | Net .20 HL | Net .50 HL | Unresolved | Stress net with unresolved at original SL |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ...trials.map(t=>{const s=full[t.id].HL.summary,l=full[t.id].LH.summary;return `| ${t.id} | ${s.closed} | ${s.TP} | ${s.fullSL} | ${s.profitablePartialSL} | ${s.losingPartialSL} | ${f(s.TPPercent)}% | ${f(s.gross.winPercent)}% | $${f(s.gross.netUSD)} | $${f(l.gross.netUSD)} | $${f(s.cost020.netUSD)} | $${f(s.cost050.netUSD)} | ${s.unresolved} | $${f(s.netIncludingUnresolvedAtOriginalSL_USD)} |`;}),
  '', '## Frozen plan','',...Object.entries(method).map(([k,v])=>`- **${k}:** ${typeof v==='object'?JSON.stringify(v):v}`),
  '', '## Frozen training-only selection','',JSON.stringify(selection,null,2),
  '', 'No live changes. Do not compare closed-only results without unresolved counts; missing-history censoring becomes more material at longer targets.'];fs.writeFileSync(stem+'.md',md.join('\n')+'\n');
const columns=['variant','entryUTC','direction','zoneKey','entry','initialStop','risk','referenceWick','originalM5Target','originalM5TargetR','target','targetR','partialFraction','triggerBuffer','previousZoneExit','status','partial','remaining','netR','grossUSD','cost020USD','cost050USD'];
for(const p of paths){const rows=trials.flatMap(t=>full[t.id][p].rows),esc=(x:any)=>{const s=String(x??'');return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;};
  fs.writeFileSync(stem+`-${p}-trades.csv`,columns.join(',')+'\n'+rows.map(r=>columns.map(k=>esc(r[k])).join(',')).join('\n')+'\n');}
console.log(JSON.stringify({selection,conclusion,results:trials.map(t=>{const s=full[t.id].HL.summary,l=full[t.id].LH.summary;return {id:t.id,closed:s.closed,TP:s.TP,fullSL:s.fullSL,partialSL:s.partialSL,
  TPPercent:s.TPPercent,net:s.gross.netUSD,LH:l.gross.netUSD,cost050:s.cost050.netUSD,unresolved:s.unresolved,stressNet:s.netIncludingUnresolvedAtOriginalSL_USD};})},null,2));
