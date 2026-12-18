// Offline management research around the two user-selected re-entry benchmarks.
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { replaySweep,verifyReplay } from './m15-sweep-replay-2026-12-18';
import type { StructureCandle as Bar } from '../src/services/marketStructure';
const stem='reports/sweep-exit-refinement-2026-12-18';
type Trial={id:string;stopBuffer:number;multiplier:number|null;partial:number;cooldown:number;benchmark?:boolean};
const trials:Trial[]=[
  {id:'hold-benchmark',stopBuffer:5,multiplier:null,partial:.5,cooldown:900,benchmark:true},
  {id:'early-benchmark',stopBuffer:5,multiplier:1,partial:0,cooldown:900,benchmark:true},
];
for(const stopBuffer of [3.5,5])for(const multiplier of [1.25,1.5,2])for(const partial of [.5,0])for(const cooldown of [300,900])
  trials.push({id:`B${stopBuffer}-D${multiplier}-P${partial}-C${cooldown/60}`,stopBuffer,multiplier,partial,cooldown});
trials.push({id:'35pip-original-exit',stopBuffer:3.5,multiplier:null,partial:.5,cooldown:900});
trials.push({id:'35pip-early-exit',stopBuffer:3.5,multiplier:1,partial:0,cooldown:900});
const from=Date.UTC(2026,8,18)/1000,split=Date.UTC(2026,10,1)/1000,until=Date.UTC(2026,11,18)/1000;
const method={createdUTC:new Date().toISOString(),trials,riskUSD:50,pipSize:.1,
  goal:'Seek better profit with at least the holding benchmark trade/TP count, no increase in FULL SL count, and bounded drawdown. Preserve both benchmarks and disclose all trials.',
  entry:'Only different-color M1 sweep candidates at valid M15 zones, same 60% body/60-pip move/depth rules and Nepal sessions. No extra entry-pattern or trend selection.',
  stops:'Initial SL 35 or 50 pips beyond confirmation wick. Fixed $50 sizing and risk targets recalculated for every trial; position size is not increased independently of risk.',
  exits:'Normal benchmark: half at raw entry-to-sweep-wick distance, remainder at 3R or nearer opposing M5 zone. Distance trials: final target is 1.25/1.5/2 times raw sweep distance, capped at 3R and earlier known M5 target. P0 means NO partial and NO changed stop; P0.5 retains half-close and changed sweep-wick SL plus3 pips.',
  reentry:'One open position globally. Re-entry needs new setup reference strictly after previous zone exit, plus 5 or15 minute minimum cooldown. No stacking.',
  selection:'Sep18-Oct31 only. For BOTH OHLC paths: at least holding-benchmark closed trades and TP, no more FULL SL, higher 0.20-cost net, max 0.20-cost drawdown <=1.25x holding benchmark. Choose highest worst-path 0.20-cost net; tie lower drawdown then id. Freeze before later/full evaluation. If none, retain holding benchmark.',
  later:'Nov1-Dec17 starts flat; compare frozen choice with independently scheduled holding benchmark using the same criteria. All history was previously inspected, so this is exploratory chronological comparison, NOT untouched validation.',
  costs:'$50 initial risk, fractional sizing, gross bid-OHLC; .20/.50 price-unit round-trip sensitivities, not measured spread/fees. Missing minute censors; unresolved excluded. Historical broker DST unverified.',
  warning:'Adaptive follow-up after previous searches; 28 more configurations increase overfitting risk. Earlier exits and P0 are alternative management rules, not the original risk-free method. No live changes.',
};
fs.writeFileSync(stem+'-plan.json',JSON.stringify(method,null,2));
console.log(verifyReplay());
const saved=JSON.parse(fs.readFileSync('reports/m15-sweep-backtest-2026-12-18-candidates.json','utf8'));
const previous=JSON.parse(fs.readFileSync('reports/more-sweep-trades-2026-12-18.json','utf8'));
const raw=fs.readFileSync(saved.method.source,'utf8'),hash=crypto.createHash('sha256').update(raw).digest('hex');
assert.equal(hash,saved.method.sourceSHA256);
const archive=JSON.parse(raw);
const m1:Bar[]=[...new Map<number,Bar>((archive.candles.M1 as Bar[]).filter(b=>b.complete!==false&&b.time+60<=until
  &&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)).map(b=>[b.time,b])).values()].sort((a,b)=>a.time-b.time);
const candidates:any[]=saved.candidates.filter((r:any)=>r.kind==='DIFFERENT-COLOR SWEEP');
const paths=['HL','LH'] as const;
function summarize(rows:any[]){const closed=rows.filter(r=>r.remaining<1e-8);
  const metric=(key:string)=>{let net=0,peak=0,dd=0;const values=closed.map(r=>r[key]);
    for(const v of values){net+=v;peak=Math.max(peak,net);dd=Math.max(dd,peak-net);}
    return {netUSD:net,profitUSD:values.filter(v=>v>0).reduce((a,b)=>a+b,0),lossUSD:values.filter(v=>v<0).reduce((a,b)=>a+b,0),
      wins:values.filter(v=>v>1e-7).length,losses:values.filter(v=>v< -1e-7).length,flat:values.filter(v=>Math.abs(v)<=1e-7).length,
      winPercent:closed.length?values.filter(v=>v>1e-7).length/closed.length*100:0,maxDrawdownUSD:dd};};
  return {entries:rows.length,closed:closed.length,unresolved:rows.length-closed.length,TP:closed.filter(r=>r.status.endsWith('TP')).length,
    fullSL:closed.filter(r=>r.status==='FULL SL').length,partialThenSL:closed.filter(r=>r.status==='PARTIAL THEN SL').length,
    gross:metric('grossUSD'),cost020:metric('cost020USD'),cost050:metric('cost050USD')};
}
function run(t:Trial,start:number,end:number,path:'HL'|'LH'){
  const bars=m1.filter(b=>b.time+60<=end),seen=new Set<string>(),zoneEnds=new Map<string,number>(),rows:any[]=[];let busy=-Infinity;
  for(const r of candidates){if(r.entryTime<start||r.entryTime>=end)continue;
    const key=`${r.entryTime}:${r.zoneKey}`;if(seen.has(key))continue;seen.add(key);
    if(r.entryTime<=busy)continue;const prior=zoneEnds.get(r.zoneKey);
    if(prior!==undefined&&(r.entryTime<prior+t.cooldown||m1[r.start].time<=prior))continue;
    const confirmation=m1[r.index],stop=(r.sign===1?confirmation.low:confirmation.high)-r.sign*t.stopBuffer;
    const risk=r.sign*(r.entry-stop),distance=r.sign*(r.entry-r.referenceWick);if(risk<=0||distance<=0)continue;
    const target=r.entry+r.sign*Math.min(r.sign*(r.target-r.entry),3*risk,t.multiplier===null?Infinity:t.multiplier*distance);
    const result=replaySweep({entry:r.entry,stop,sign:r.sign,sweepWick:r.referenceWick,target,partialFraction:t.partial},bars,r.entryIndex,path);
    const status=['M5 TP','3R TP'].includes(result.status)?Math.abs(target-r.target)<1e-8?'M5 TP':t.multiplier===null?'3R TP':'DISTANCE TP':result.status;
    rows.push({...r,...result,status,variant:t.id,initialStop:stop,risk,riskPips:risk/.1,originalTarget:r.target,target,
      targetR:r.sign*(target-r.entry)/risk,partialFraction:t.partial,stopBuffer:t.stopBuffer,multiplier:t.multiplier,cooldown:t.cooldown,previousZoneExit:prior??null,
      grossUSD:result.netR*50,cost020USD:result.netR*50-.2/risk*(1-result.remaining)*50,cost050USD:result.netR*50-.5/risk*(1-result.remaining)*50});
    busy=result.endTime;zoneEnds.set(r.zoneKey,busy);
  }
  return {summary:summarize(rows),rows};
}
const training:any={};for(const t of trials)training[t.id]=Object.fromEntries(paths.map(p=>[p,run(t,from,split,p)]));
const goal=(a:any,b:any)=>a.closed>=b.closed&&a.TP>=b.TP&&a.fullSL<=b.fullSL&&a.cost020.netUSD>b.cost020.netUSD+1e-7
  &&a.cost020.maxDrawdownUSD<=1.25*b.cost020.maxDrawdownUSD+1e-7;
const net=(p:any)=>Math.min(...paths.map(k=>p[k].summary.cost020.netUSD));
const dd=(p:any)=>Math.max(...paths.map(k=>p[k].summary.cost020.maxDrawdownUSD));
const eligible=trials.filter(t=>!t.benchmark&&paths.every(p=>goal(training[t.id][p].summary,training['hold-benchmark'][p].summary)))
  .sort((a,b)=>net(training[b.id])-net(training[a.id])||dd(training[a.id])-dd(training[b.id])||a.id.localeCompare(b.id));
const selected=eligible[0]??trials[0];
const selection={frozenUTC:new Date().toISOString(),selected,eligible:eligible.map(t=>t.id),trainingOnly:true};
fs.writeFileSync(stem+'-frozen-selection.json',JSON.stringify(selection,null,2));
const later:any={},full:any={},monthly:any={};
for(const t of trials){later[t.id]=Object.fromEntries(paths.map(p=>[p,run(t,split,until,p)]));full[t.id]=Object.fromEntries(paths.map(p=>[p,run(t,from,until,p)]));
  monthly[t.id]={};for(const p of paths){const rows=full[t.id][p].rows,month=(r:any)=>new Date((r.entryTime+20700)*1000).toISOString().slice(0,7);
    monthly[t.id][p]=Object.fromEntries([...new Set(rows.map(month))].map(m=>[m,summarize(rows.filter((r:any)=>month(r)===m))]));
    if(t.benchmark){const expected=previous.full[t.id==='hold-benchmark'?'sessions-different-3':'sessions-wick'][p].rows;
      assert.equal(rows.length,expected.length,'Benchmark entry count');
      for(let i=0;i<rows.length;i++){assert.equal(rows[i].entryTime,expected[i].entryTime);assert.equal(rows[i].zoneKey,expected[i].zoneKey);assert.ok(Math.abs(rows[i].netR-expected[i].netR)<1e-8,'Benchmark dollar parity');}}
  }
}
const laterPass=selected.id!=='hold-benchmark'&&paths.every(p=>goal(later[selected.id][p].summary,later['hold-benchmark'][p].summary));
const conclusion={selected:selected.id,laterPass,
  fullPeriodGoals:trials.filter(t=>!t.benchmark&&paths.every(p=>goal(full[t.id][p].summary,full['hold-benchmark'][p].summary))).map(t=>t.id),
  decision:laterPass?'Frozen choice passed this previously inspected chronological check; still requires new data.':'Keep benchmarks; no demonstrated chronological improvement on all declared goals.'};
const output={method,sourceSHA256:hash,selection,conclusion,training,later,full,monthly};
fs.writeFileSync(stem+'.json',JSON.stringify(output,null,2));
const f=(n:number)=>n.toFixed(2);
const md=['# Re-entry exit refinement: offline comparison','',JSON.stringify(conclusion),'',
  'September 18–December 17, 2026. $50 initial risk per trade; HL path shown, both paths saved.',
  '', '| Trial | Closed | TP | Full SL | Partial then SL | Win % | Gross HL | Gross LH | Net at .20 HL | Net at .50 HL | Drawdown HL |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ...trials.map(t=>{const s=full[t.id].HL.summary,l=full[t.id].LH.summary;return `| ${t.id} | ${s.closed} | ${s.TP} | ${s.fullSL} | ${s.partialThenSL} | ${f(s.gross.winPercent)}% | $${f(s.gross.netUSD)} | $${f(l.gross.netUSD)} | $${f(s.cost020.netUSD)} | $${f(s.cost050.netUSD)} | $${f(s.gross.maxDrawdownUSD)} |`;}),
  '', 'Trial ids: B = initial stop buffer in price units (3.5=35 pips,5=50 pips); D = final sweep-distance multiplier; P = partial fraction; C = minimum re-entry cooldown minutes.',
  '', '## Frozen method','',...Object.entries(method).map(([k,v])=>`- **${k}:** ${typeof v==='object'?JSON.stringify(v):v}`),
  '', '## Selection','',JSON.stringify(selection,null,2),
  '', '## Monthly full-period gross P/L (HL)','',
  '| Trial | Sep18–30 | October | November | Dec1–17 |','|---|---:|---:|---:|---:|',
  ...trials.map(t=>`| ${t.id} | ${['2026-09','2026-10','2026-11','2026-12'].map(m=>'$'+f(monthly[t.id].HL[m]?.gross.netUSD??0)).join(' | ')} |`),
  '', 'Historical repeated/adaptive search; not untouched validation. Benchmarks and production rules unchanged.'];
fs.writeFileSync(stem+'.md',md.join('\n')+'\n');
const columns=['variant','entryUTC','direction','zoneKey','entry','initialStop','risk','referenceWick','originalTarget','target','targetR','partialFraction','stopBuffer','multiplier','cooldown','previousZoneExit','status','partial','remaining','netR','grossUSD','cost020USD','cost050USD'];
for(const p of paths){const rows=trials.flatMap(t=>full[t.id][p].rows),esc=(v:any)=>{const s=String(v??'');return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;};
  fs.writeFileSync(stem+`-${p}-trades.csv`,columns.join(',')+'\n'+rows.map(r=>columns.map(k=>esc(r[k])).join(',')).join('\n')+'\n');}
console.log(JSON.stringify({selection,conclusion,results:trials.map(t=>{const s=full[t.id].HL.summary;return {id:t.id,trades:s.closed,TP:s.TP,SL:s.fullSL,partialSL:s.partialThenSL,win:s.gross.winPercent,net:s.gross.netUSD,LH:full[t.id].LH.summary.gross.netUSD,cost050:s.cost050.netUSD,dd:s.gross.maxDrawdownUSD};})},null,2));
