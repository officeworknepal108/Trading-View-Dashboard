// Offline comparison only. Every variant reschedules ALL eligible candidates.
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { replaySweep, verifyReplay } from './m15-sweep-replay-2026-12-18';
import type { StructureCandle as Bar } from '../src/services/marketStructure';

const stem='reports/m15-sweep-improvements-2026-12-18';
type Variant={id:string;name:string;minimumR?:number;tightStop?:boolean;aligned?:boolean;route?:string};
const variants:Variant[]=[
  {id:'baseline',name:'Original rules'},
  {id:'target1',name:'Require nearest M5 target >=1R',minimumR:1},
  {id:'target15',name:'Require nearest M5 target >=1.5R',minimumR:1.5},
  {id:'wickSL',name:'Initial SL: reference wick +3 pips',tightStop:true},
  {id:'aligned',name:'Require M15 trend agreement',aligned:true},
  {id:'same',name:'Same-color sweep only',route:'SAME-COLOR SWEEP'},
  {id:'different',name:'Different-color sweep only',route:'DIFFERENT-COLOR SWEEP'},
  {id:'t1',name:'Engulfing Type 1 only',route:'T1'},
  {id:'t2',name:'Engulfing Type 2 only',route:'T2'},
  {id:'t3',name:'Engulfing Type 3 only',route:'T3'},
];
const method={createdUTC:new Date().toISOString(),variants,
  period:'2026-09-18 00:00 UTC through 2026-12-18 00:00 UTC (exclusive)',riskUSD:50,
  goal:'Test each previously suggested change independently; no threshold search or combined optimized strategy.',
  scheduling:'Each variant starts flat and independently reschedules all eligible candidates; one position at a time and one entry per M15 zone. Filters apply BEFORE deduplication and scheduling, never to the old admitted-trade ledger.',
  targetFilters:'Skip trades whose original nearest entry-time M5 target offers less than 1R/1.5R. Do not substitute a farther zone.',
  tightStop:'Only initial SL changes to reference wick +3 adverse pips; $50 sizing and 3R target recalculated from that initial risk. Partial trigger stays at raw entry-to-reference distance, changed SL and M5 zone unchanged. Reference=sweep wick, or FIRST engulfing candle without sweep.',
  trend:'M15 trend from the last 1500 fully closed M15 bars available at that entry; match bullish BUY/bearish SELL. No later trend or forming-bar information.',
  routes:'Each route separately rescheduled from all candidates, including signals that were shadowed by another route in the mixed baseline. Route-only results overlap and must NOT be added together.',
  unchanged:'60-pip move maximum, 60% body/directional-wick rule, M15 zone midpoint gate for zones >=60 pips, Nepal sessions, 50% partial, 3-pip changed SL buffer, M5/3R first exit, and both OHLC paths.',
  uncertainty:'Unresolved history-gap/open trades excluded from closed metrics and separately counted. Two OHLC-path simulations are scenarios, not tick order.',
  costs:'Gross $50 initial risk, fractional sizing; 0.20 and 0.50 price-unit round-trip sensitivities are assumed, not measured fees. Tight SL increases position size and cost sensitivity.',
  validation:'All three months already inspected. Exploratory same-sample comparison, no untouched holdout and no proof of future improvement. Current broker offset used throughout; historical DST not independently verified.',
};
fs.writeFileSync(stem+'-plan.json',JSON.stringify(method,null,2));
const saved=JSON.parse(fs.readFileSync('reports/m15-sweep-backtest-2026-12-18-candidates.json','utf8'));
const original=JSON.parse(fs.readFileSync('reports/m15-sweep-backtest-2026-12-18.json','utf8'));
const priceRaw=fs.readFileSync(saved.method.source,'utf8');
assert.equal(crypto.createHash('sha256').update(priceRaw).digest('hex'),saved.method.sourceSHA256);
const archive=JSON.parse(priceRaw),until=Date.parse(saved.method.untilExclusiveUTC)/1000;
const m1:Bar[]=[...new Map<number,Bar>((archive.candles.M1 as Bar[]).filter(b=>b.complete!==false&&b.time+60<=until
  &&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)).map(b=>[b.time,b])).values()].sort((a,b)=>a.time-b.time);
const candidates:any[]=saved.candidates;
console.log(verifyReplay());
const bar=(time:number,open:number,high:number,low:number,close:number):Bar=>({time,open,high,low,close,complete:true});
// Tight-reference stop: 4.3 price risk, 4.0 partial trigger, final 12.9 above entry.
const tightExample=replaySweep({entry:100,stop:95.7,sign:1,sweepWick:96,target:140},[bar(0,100,114,99,113)],0,'HL');
assert.equal(tightExample.status,'3R TP');
assert.ok(Math.abs(tightExample.netR-(.5*4/4.3+1.5))<1e-8);
const paths=['HL','LH'] as const;
function summarize(rows:any[]){
  const closed=rows.filter(r=>r.remaining<1e-8);
  const counts:Record<string,number>={};for(const r of rows)counts[r.status]=(counts[r.status]??0)+1;
  function metrics(key:string){let net=0,peak=0,dd=0;const values:number[]=closed.map(r=>r[key]);
    for(const v of values){net+=v;peak=Math.max(peak,net);dd=Math.max(dd,peak-net);}
    const profit=values.filter(v=>v>0).reduce((a,b)=>a+b,0),loss=values.filter(v=>v<0).reduce((a,b)=>a+b,0);
    return {wins:values.filter(v=>v>1e-7).length,losses:values.filter(v=>v< -1e-7).length,flat:values.filter(v=>Math.abs(v)<=1e-7).length,
      winPercent:closed.length?values.filter(v=>v>1e-7).length/closed.length*100:0,
      profitUSD:profit,lossUSD:loss,netUSD:net,netR:net/50,maxDrawdownUSD:dd,profitFactor:loss?profit/-loss:null};
  }
  return {entries:rows.length,closed:closed.length,unresolved:rows.length-closed.length,counts,
    TP:closed.filter(r=>r.status.endsWith('TP')).length,fullSL:closed.filter(r=>r.status==='FULL SL').length,
    partialThenSL:closed.filter(r=>r.status==='PARTIAL THEN SL').length,gross:metrics('grossUSD'),cost020:metrics('cost020USD'),cost050:metrics('cost050USD')};
}
const results:any={},trades:any={},monthly:any={},directions:any={},ambiguity:any={};
const id=(r:any)=>`${r.entryTime}:${r.zoneKey}:${r.kind}`;
for(const variant of variants){
  const eligible=candidates.filter(r=>(!variant.route||r.kind===variant.route)
    &&(!variant.aligned||r.m15Trend===(r.sign===1?'bullish':'bearish'))).map(r=>{
      const stop=variant.tightStop?r.referenceWick-r.sign*.3:r.stop;
      const risk=r.sign*(r.entry-stop),targetR=r.sign*(r.target-r.entry)/risk;
      return {...r,stop,risk,riskPips:risk/.1,targetR,variant:variant.id};
    }).filter(r=>r.risk>0&&(!variant.minimumR||r.targetR+1e-9>=variant.minimumR));
  // Preserve existing candidate priority; eliminate duplicate routes only after route filtering.
  const seen=new Set<string>();
  const unique=eligible.filter(r=>{const key=`${r.entryTime}:${r.zoneKey}`;if(seen.has(key))return false;seen.add(key);return true;});
  results[variant.id]={name:variant.name,eligibleCandidates:unique.length};trades[variant.id]={};monthly[variant.id]={};directions[variant.id]={};
  for(const path of paths){
    let busy=-Infinity;const used=new Set<string>(),rows:any[]=[];
    for(const r of unique){if(r.entryTime<=busy||used.has(r.zoneKey))continue;
      const outcome=replaySweep({entry:r.entry,stop:r.stop,sign:r.sign,sweepWick:r.referenceWick,target:r.target},m1,r.entryIndex,path);
      const row={...r,...outcome,initialStop:r.stop,grossUSD:outcome.netR*50,
        cost020USD:outcome.netR*50-.2/r.risk*(1-outcome.remaining)*50,
        cost050USD:outcome.netR*50-.5/r.risk*(1-outcome.remaining)*50};
      rows.push(row);used.add(r.zoneKey);busy=outcome.endTime;
    }
    trades[variant.id][path]=rows;results[variant.id][path]=summarize(rows);
    const month=(r:any)=>new Date((r.entryTime+20700)*1000).toISOString().slice(0,7);
    monthly[variant.id][path]=Object.fromEntries([...new Set(rows.map(month))].map(k=>[k,summarize(rows.filter(r=>month(r)===k))]));
    directions[variant.id][path]=Object.fromEntries(['BUY','SELL'].map(k=>[k,summarize(rows.filter(r=>r.direction===k))]));
    if(variant.id==='baseline'){
      assert.equal(rows.length,original.trades[path].length,'Baseline entry parity');
      for(let i=0;i<rows.length;i++){
        assert.equal(id(rows[i]),id(original.trades[path][i]),'Baseline signal parity');
        assert.equal(rows[i].status,original.trades[path][i].status);
        assert.ok(Math.abs(rows[i].netR-original.trades[path][i].netR)<1e-8,'Baseline P/L parity');
      }
    }
  }
  const hl=new Map<string,any>(trades[variant.id].HL.map((r:any)=>[id(r),r])),lh=new Map<string,any>(trades[variant.id].LH.map((r:any)=>[id(r),r]));
  const shared=[...hl.keys()].filter(k=>lh.has(k));
  ambiguity[variant.id]={sharedEntries:shared.length,differentOutcomes:shared.filter(k=>{
    const a=hl.get(k),b=lh.get(k);return a.status!==b.status||Math.abs(a.netR-b.netR)>1e-8||Math.abs(a.remaining-b.remaining)>1e-8;
  }).length,HLonly:[...hl.keys()].filter(k=>!lh.has(k)).length,LHonly:[...lh.keys()].filter(k=>!hl.has(k)).length};
  console.log(JSON.stringify({variant:variant.id,HL:results[variant.id].HL,LH:results[variant.id].LH,ambiguity:ambiguity[variant.id]}));
}
const output={method,sourceSHA256:saved.method.sourceSHA256,candidateCount:candidates.length,results,monthly,directions,ambiguity,trades};
fs.writeFileSync(stem+'.json',JSON.stringify(output,null,2));
const columns=['variant','entryUTC','direction','kind','m15Trend','zoneName','zoneKey','entry','initialStop','riskPips','referenceWick','partialTriggerPips','target','targetR','status','partial','remaining','netR','grossUSD','cost020USD','cost050USD'];
for(const path of paths){const rows=variants.flatMap(v=>trades[v.id][path]);
  const escape=(value:any)=>{const s=String(value??'');return /[",\n\r]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;};
  fs.writeFileSync(stem+`-${path}-trades.csv`,columns.join(',')+'\n'+rows.map(r=>columns.map(k=>escape(r[k])).join(',')).join('\n')+'\n');
}
const f=(n:number)=>n.toFixed(2);
const md=['# 15 Min Sweep Entry: independent improvement tests','',
  'September 18–December 17, 2026. XAUUSD. $50 initial risk per trade. Same-sample exploratory comparison.',
  '', '| Rule | Path | Closed | TP | Full SL | Partial then SL | Win % | Gross profit | Gross loss | Net | Net at 0.20 cost | Net at 0.50 cost | Max drawdown | Unresolved |',
  '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ...variants.flatMap(v=>paths.map(p=>{const s=results[v.id][p];return `| ${v.name} | ${p} | ${s.closed} | ${s.TP} | ${s.fullSL} | ${s.partialThenSL} | ${f(s.gross.winPercent)}% | $${f(s.gross.profitUSD)} | $${f(s.gross.lossUSD)} | $${f(s.gross.netUSD)} | $${f(s.cost020.netUSD)} | $${f(s.cost050.netUSD)} | $${f(s.gross.maxDrawdownUSD)} | ${s.unresolved} |`;})),
  '', '## Method','',...Object.entries(method).map(([k,v])=>`- **${k}:** ${typeof v==='object'?JSON.stringify(v):v}`),
  '', '## Monthly net (HL path, Nepal entry month)','',
  '| Rule | September (from 18th) | October | November | December (through 17th) |',
  '|---|---:|---:|---:|---:|',
  ...variants.map(v=>`| ${v.name} | ${['2026-09','2026-10','2026-11','2026-12'].map(m=>'$'+f(monthly[v.id].HL[m]?.gross.netUSD??0)).join(' | ')} |`),
  '', 'Route-only studies overlap and are not additive. Path disagreements and all ledger rows are preserved in JSON. Gross win rate counts positive closed P/L divided by all closed trades; unresolved excluded. No live rule changes.'];
fs.writeFileSync(stem+'.md',md.join('\n')+'\n');
console.log('Report: '+stem+'.md');
