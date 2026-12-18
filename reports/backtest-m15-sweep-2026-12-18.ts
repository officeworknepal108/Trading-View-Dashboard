// Offline study: no dashboard mutation, signal publication, or order execution.
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { analyzeMarketStructure, detectEngulfingPatternAt, confirmationCandleHasDirectionalBodyStrength,
  type StructureCandle as Bar, type StructureZone, type MarketStructureResult } from '../src/services/marketStructure';
import { isNepalTradingTime, NEPAL_TRADING_SESSIONS } from '../src/services/tradingTime';
import { replaySweep, verifyReplay } from './m15-sweep-replay-2026-12-18';

const allHours=process.argv.includes('--all-hours');
const stem=allHours?'reports/m15-sweep-all-hours-2026-12-18':'reports/m15-sweep-backtest-2026-12-18';
const source='reports/m15-sweep-market-data-2026-12-18.json';
const raw=fs.readFileSync(source,'utf8'),archive=JSON.parse(raw);
const from=Date.UTC(2026,8,18)/1000,until=Date.UTC(2026,11,18)/1000;
const utc=(t:number)=>new Date(t*1000).toISOString();
const clean=(bars:Bar[],seconds:number)=>[...new Map(bars.filter(b=>b.complete!==false&&b.time+seconds<=until
  &&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)
  &&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)).map(b=>[b.time,b])).values()].sort((a,b)=>a.time-b.time);
const m1:Bar[]=clean(archive.candles.M1,60),m5:Bar[]=clean(archive.candles.M5,300),m15:Bar[]=clean(archive.candles.M15,900);
assert.ok(m1[0].time<from-1500*60&&m1.at(-1)!.time>=until-3600);
const method={
  name:'15 Min Sweep Entry',createdUTC:new Date().toISOString(),fromUTC:utc(from),untilExclusiveUTC:utc(until),
  riskUSD:50,pipSize:.1,maximumMovePips:60,source,sourceSHA256:crypto.createHash('sha256').update(raw).digest('hex'),
  priceSource:archive.source,brokerClockOffsetSeconds:archive.brokerClockOffsetSeconds,
  confirmation:'Closed M1 direction-matching candle, body >=60% of range and existing directional-wick strength rule. Next contiguous M1 open entry.',
  zone:'All active valid tradeable M15 structure types, including supply/demand and internal types. No M1/M5/M15 trend-alignment or M1 Fibonacci gate.',
  zoneDepth:'Under 60 pips: any zone overlap. At least 60 pips: overlap at or deeper than zone midpoint. Hidden midpoint; no fib-level gate.',
  sweep:'Strictly take a prior still-unswept opposite-to-trade candle extreme. Different-color directional sweep closes back inside the reference level and confirms itself. Same-color adverse sweep waits for a strong directional close beyond its full opposite wick; discard after a newer adverse extreme.',
  referenceScope:'Only the last 1500 contiguous M1 bars may supply sweep references/pending confirmations. The swept reference and sweep must both be after zone activation/confirmation.',
  engulfing:'Existing T1/T2/T3 geometry, with T4 disabled for this study. T1 sweep optional; T2/T3 use their middle sweep wick. Without sweep, use FIRST pattern candle wick, per user.',
  move:'Latest confirmed M1 swing low for BUY / high for SELL. Strict higher lows/lower highs on both sides. Maximum favorable wick excursion from that swing through confirmation <=60 pips. No future swing information.',
  initialSL:'50 pips beyond confirmation low for BUY / high for SELL; not 50 pips from entry.',
  partial:'Close 50% at favorable movement equal to entry-to-reference-wick distance, WITHOUT buffer in trigger.',
  changedSL:'After partial, tighten to reference wick plus 3 adverse pips; never widen initial SL. This is not necessarily exact breakeven.',
  final:'Nearest active valid opposing M5 zone known at entry, or 3R of original risk, whichever is reached first. No zone at entry means skip. No minimum target R.',
  sessionsNepal:allHours?[]:NEPAL_TRADING_SESSIONS,sessionPolicy:allHours?'All available market hours; no session filter or forced session-end close.':'Entries only during existing Nepal sessions; no forced end-of-session close.',
  structure:'Rolling last 1500 fully closed bars per timeframe. M15->H1 confirmation mapping; M5->M15. No forming higher-timeframe candles.',
  portfolio:'One position at a time; one admitted entry per M15 zone (direction/name/start/bounds). Overlapping setups choose most recently activated zone, then nearest zone, then sweep before engulfing. Separate HL/LH schedules.',
  replay:'Two hypothetical monotone OHLC paths O-H-L-C and O-L-H-C. Missing M1 minute stops simulation as HISTORY GAP, including session/weekend boundaries. Unresolved excluded from closed statistics.',
  costs:'Gross bid-OHLC, fractional sizing, $50 initial risk (not fixed lots). Separate 0.20/0.50 price-unit round-trip cost sensitivities, not measured broker fees. Gaps can exceed initial $50 loss.',
  limitations:'Exploratory first formalization of examples, not untouched validation. No spread/tick order/commission/volume-step model. Swing proxy and sweep-reference scope are mechanical approximations of discretionary drawings. Current broker UTC offset applied across history; historical broker DST changes are not independently verified and could change session filtering.',
};
fs.writeFileSync(stem+'-plan.json',JSON.stringify(method,null,2));
console.log(verifyReplay());

type Signal={index:number;sign:number;kind:string;start:number;sweep:number;reference:number;wick:number;movePips:number;swing:number};
const signals:Signal[]=[],pending:Array<{index:number;sign:number;reference:number}>=[];
const lowStack:number[]=[],highStack:number[]=[];
let swingLow=-1,swingHigh=-1,contiguousStart=0;
const counters:Record<string,number>={};
const skip=(name:string)=>{counters[name]=(counters[name]??0)+1;};
const color=(b:Bar)=>Math.sign(b.close-b.open);
function qualifyingBody(b:Bar){return b.high>b.low&&Math.abs(b.close-b.open)/(b.high-b.low)+1e-9>=.6
  &&confirmationCandleHasDirectionalBodyStrength(b);}
function pushSignal(i:number,sign:number,kind:string,start:number,sweep:number,reference:number,wick:number){
  if(!qualifyingBody(m1[i])||color(m1[i])!==sign)return;
  const swing=sign===1?swingLow:swingHigh;
  if(swing<contiguousStart){skip('no-confirmed-swing');return;}
  const move=sign===1?Math.max(...m1.slice(swing,i+1).map(b=>b.high))-m1[swing].low
    :m1[swing].high-Math.min(...m1.slice(swing,i+1).map(b=>b.low));
  if(move>6+1e-8){skip('move-over-60-pips');return;}
  signals.push({index:i,sign,kind,start,sweep,reference,wick,movePips:move/.1,swing});
}
for(let i=0;i<m1.length-1;i++){
  const b=m1[i];
  if(i>0&&b.time!==m1[i-1].time+60){lowStack.length=0;highStack.length=0;pending.length=0;contiguousStart=i;swingLow=-1;swingHigh=-1;}
  if(i>=contiguousStart+2){const p=m1[i-1],a=m1[i-2];
    if(p.low<a.low&&p.low<b.low)swingLow=i-1;
    if(p.high>a.high&&p.high>b.high)swingHigh=i-1;
  }
  const canEnter=b.time+60>=from&&b.time+60<until&&m1[i+1].time===b.time+60&&(allHours||isNepalTradingTime(m1[i+1].time));
  for(let p=pending.length-1;p>=0;p--){const s=pending[p],sweep=m1[s.index];
    const breached=s.sign===1?b.low<sweep.low:b.high>sweep.high;
    if(breached||i-s.index>=1500){pending.splice(p,1);continue;}
    const confirmed=color(b)===s.sign&&(s.sign===1?b.close>sweep.high:b.close<sweep.low)&&qualifyingBody(b);
    if(confirmed){
      if(canEnter)pushSignal(i,s.sign,'SAME-COLOR SWEEP',s.reference,s.index,s.reference,s.sign===1?sweep.low:sweep.high);
      pending.splice(p,1);
    }
  }
  let buyReference=-1,sellReference=-1;
  while(lowStack.length&&b.low<m1[lowStack.at(-1)!].low){const p=lowStack.pop()!;
    if(buyReference<0&&color(m1[p])===-1&&i-p<1500)buyReference=p;}
  while(highStack.length&&b.high>m1[highStack.at(-1)!].high){const p=highStack.pop()!;
    if(sellReference<0&&color(m1[p])===1&&i-p<1500)sellReference=p;}
  for(const [sign,reference] of [[1,buyReference],[-1,sellReference]]){
    if(reference<0)continue;
    if(color(b)===sign){
      const reclaimed=sign===1?b.close>m1[reference].low:b.close<m1[reference].high;
      if(canEnter&&reclaimed)pushSignal(i,sign,'DIFFERENT-COLOR SWEEP',reference,i,reference,sign===1?b.low:b.high);
    }else if(color(b)===-sign)pending.push({index:i,sign,reference});
  }
  lowStack.push(i);highStack.push(i);
  if(!canEnter||!qualifyingBody(b))continue;
  // Restrict the detector to T1-T3 without changing the protected source detector.
  const local=m1.slice(Math.max(contiguousStart,i-2),i+1);
  const pattern=detectEngulfingPatternAt(local,local.length-1,3,local.map(()=>true));
  let engulf=pattern?.type!=='T4'?pattern:undefined;
  // T4 precedence may hide a simultaneous allowed T1. Evaluate that 2-bar route separately.
  if(!engulf&&local.length>=2){const pair=local.slice(-2);engulf=detectEngulfingPatternAt(pair,1,3,[true,true]);
    if(engulf)engulf={...engulf,startIndex:local.length-2,endIndex:local.length-1};}
  if(engulf&&['T1','T2','T3'].includes(engulf.type)){
    const start=i-(engulf.endIndex-engulf.startIndex),sign=engulf.direction==='bullish'?1:-1;
    const middle=engulf.type==='T1'?i:i-1,first=m1[start],candidate=m1[middle];
    const hasSweep=sign===1?candidate.low<first.low:candidate.high>first.high;
    const wickBar=hasSweep?candidate:first;
    pushSignal(i,sign,engulf.type,start,hasSweep?middle:-1,start,sign===1?wickBar.low:wickBar.high);
  }
}
signals.sort((a,b)=>a.index-b.index||a.kind.localeCompare(b.kind));
console.log(JSON.stringify({stage:'signals',count:signals.length,filters:counters}));
const cache=new Map<number,{end:number;result:MarketStructureResult}>();
function snapshot(bars:Bar[],seconds:number,at:number){
  let lo=0,hi=bars.length;while(lo<hi){const mid=(lo+hi)>>>1;if(bars[mid].time+seconds<=at)lo=mid+1;else hi=mid;}
  const old=cache.get(seconds);if(old?.end===lo)return old.result;
  assert.ok(lo>=1500,'Insufficient structure warmup');
  const prefix=bars.slice(lo-1500,lo);assert.ok(prefix.at(-1)!.time+seconds<=at);
  const result=analyzeMarketStructure(prefix,{allowSupplyDemand:true,sourceBarSeconds:seconds,
    confirmationBarSeconds:seconds===900?3600:900,zoneVisualBars:30});
  cache.set(seconds,{end:lo,result});return result;
}
function live(z:StructureZone,at:number){return z.active&&z.status==='valid'&&z.tradeable!==false
  &&(z.activeFromTime??z.startTime)<=at&&(z.confirmationTime??z.startTime)<=at;}
function touches(z:StructureZone,b:Bar){return b.high>=z.bottom&&b.low<=z.top;}
function depth(z:StructureZone,b:Bar){return touches(z,b)&&((z.top-z.bottom)<6-1e-8
  ||(z.isBuy?b.low<=(z.top+z.bottom)/2:b.high>=(z.top+z.bottom)/2));}
const candidates:any[]=[],began=performance.now();
for(let n=0;n<signals.length;n++){
  if(n%500===0)console.log(JSON.stringify({stage:'structure',done:n,total:signals.length,candidates:candidates.length,seconds:Math.round((performance.now()-began)/1000)}));
  const s=signals[n],b=m1[s.index],next=m1[s.index+1],entry=next.open;
  const tapIndex=s.sweep>=0?s.sweep:s.start,tap=m1[tapIndex];
  const fifteen=snapshot(m15,900,next.time);
  const zones=fifteen.zones.filter(z=>z.isBuy===(s.sign===1)&&live(z,next.time)&&live(z,tap.time)
    &&Math.max(z.activeFromTime??z.startTime,z.confirmationTime??z.startTime)<=m1[s.start].time&&depth(z,tap))
    .sort((a,b)=>(b.activeFromTime??b.startTime)-(a.activeFromTime??a.startTime)
      ||Math.abs(entry-(a.top+a.bottom)/2)-Math.abs(entry-(b.top+b.bottom)/2));
  if(!zones.length){skip('no-eligible-M15-zone');continue;}
  const stop=(s.sign===1?b.low:b.high)-s.sign*5,risk=s.sign*(entry-stop),triggerDistance=s.sign*(entry-s.wick);
  if(risk<=0||triggerDistance<=0){skip('invalid-bracket-or-reference');continue;}
  const five=snapshot(m5,300,next.time);
  const target=five.zones.filter(z=>live(z,next.time)&&z.isBuy!==(s.sign===1))
    .map(z=>({zone:z,price:s.sign===1?z.bottom:z.top})).filter(t=>s.sign*(t.price-entry)>1e-8)
    .sort((a,b)=>s.sign*(a.price-b.price))[0];
  if(!target){skip('no-opposing-M5-target');continue;}
  // Retain all valid zones; portfolio selection can skip previously used zones.
  for(const zone of zones){
    const key=`${s.sign}:${zone.name}:${zone.startTime}:${zone.bottom}:${zone.top}`;
    candidates.push({...s,entryIndex:s.index+1,entryUTC:utc(next.time),entryTime:next.time,direction:s.sign===1?'BUY':'SELL',
      entry,stop,risk,riskPips:risk/.1,referenceWick:s.wick,partialTriggerPips:triggerDistance/.1,
      changedStop:s.wick-s.sign*.3,bodyPercent:Math.abs(b.close-b.open)/(b.high-b.low)*100,
      signalUTC:utc(b.time),sweepUTC:s.sweep>=0?utc(m1[s.sweep].time):null,
      referenceUTC:utc(m1[s.reference].time),swingUTC:utc(m1[s.swing].time),
      zoneKey:key,zoneName:zone.name,zoneBottom:zone.bottom,zoneTop:zone.top,
      zoneWidthPips:(zone.top-zone.bottom)/.1,zoneActivated:zone.activeFromTime??zone.startTime,m15Trend:fifteen.trend,
      target:target.price,targetName:target.zone.name,targetR:s.sign*(target.price-entry)/risk});
  }
}
// Prefer direct sweep routes when they share an entry time and M15 zone with engulfing.
candidates.sort((a,b)=>a.entryTime-b.entryTime||b.zoneActivated-a.zoneActivated
  ||Math.abs(a.entry-(a.zoneTop+a.zoneBottom)/2)-Math.abs(b.entry-(b.zoneTop+b.zoneBottom)/2)
  ||Number(a.kind.startsWith('T'))-Number(b.kind.startsWith('T'))||a.kind.localeCompare(b.kind));
if(process.argv.includes('--export-candidates'))fs.writeFileSync(stem+'-candidates.json',JSON.stringify({
  method,candidates, note:'All eligible candidates BEFORE portfolio scheduling or route deduplication. Entry-time M15 trend only.'}));
const deduplicated=candidates.filter((r,i,a)=>i===0||!a.slice(Math.max(0,i-20),i).some(p=>p.entryTime===r.entryTime&&p.zoneKey===r.zoneKey));
function portfolio(path:'HL'|'LH'){
  const used=new Set<string>(),rows:any[]=[];let busyUntil=-Infinity;
  for(const r of deduplicated){if(r.entryTime<=busyUntil||used.has(r.zoneKey))continue;
    const outcome=replaySweep({entry:r.entry,stop:r.stop,sign:r.sign,sweepWick:r.referenceWick,target:r.target},m1,r.entryIndex,path);
    rows.push({...r,...outcome,initialStop:r.stop,grossUSD:outcome.netR*50,
      cost020USD:outcome.netR*50-.2/r.risk*(1-outcome.remaining)*50,
      cost050USD:outcome.netR*50-.5/r.risk*(1-outcome.remaining)*50});
    used.add(r.zoneKey);busyUntil=outcome.endTime;
  }
  return rows;
}
function summarize(rows:any[]){
  const closed=rows.filter(r=>r.remaining<1e-8);
  function metrics(key:string){let net=0,peak=0,drawdown=0;const values=closed.map(r=>r[key]);
    for(const value of values){net+=value;peak=Math.max(peak,net);drawdown=Math.max(drawdown,peak-net);}
    return {wins:values.filter(v=>v>1e-7).length,losses:values.filter(v=>v< -1e-7).length,
      flat:values.filter(v=>Math.abs(v)<=1e-7).length,winPercent:values.length?values.filter(v=>v>1e-7).length/values.length*100:0,
      profitUSD:values.filter(v=>v>0).reduce((a,b)=>a+b,0),lossUSD:values.filter(v=>v<0).reduce((a,b)=>a+b,0),netUSD:net,maxDrawdownUSD:drawdown};}
  const counts:Record<string,number>={};for(const r of rows)counts[r.status]=(counts[r.status]??0)+1;
  return {entries:rows.length,closed:closed.length,unresolved:rows.length-closed.length,counts,
    TP:closed.filter(r=>r.status.endsWith('TP')).length,fullSL:closed.filter(r=>r.status==='FULL SL').length,
    partialThenSL:closed.filter(r=>r.status==='PARTIAL THEN SL').length,
    gross:metrics('grossUSD'),cost020:metrics('cost020USD'),cost050:metrics('cost050USD')};
}
const hl=portfolio('HL'),lh=portfolio('LH');
const grouping=(rows:any[],key:(r:any)=>string)=>Object.fromEntries([...new Set(rows.map(key))].map(k=>[k,summarize(rows.filter(r=>key(r)===k))]));
const id=(r:any)=>`${r.entryTime}:${r.zoneKey}:${r.kind}`;
const hlMap=new Map(hl.map(r=>[id(r),r])),lhMap=new Map(lh.map(r=>[id(r),r]));
const shared=[...hlMap.keys()].filter(k=>lhMap.has(k));
const disagreement=shared.filter(k=>{const a=hlMap.get(k),b=lhMap.get(k);return a.status!==b.status||Math.abs(a.netR-b.netR)>1e-8||Math.abs(a.remaining-b.remaining)>1e-8;});
const report={method,coverage:Object.fromEntries([['M1',m1],['M5',m5],['M15',m15]].map(([name,bars]:any)=>[name,{bars:bars.length,firstUTC:utc(bars[0].time),lastUTC:utc(bars.at(-1).time)}])),
  signalCount:signals.length,candidateCount:deduplicated.length,filters:counters,
  results:{HL:summarize(hl),LH:summarize(lh)},monthly:{HL:grouping(hl,r=>utc(r.entryTime+20700).slice(0,7)),LH:grouping(lh,r=>utc(r.entryTime+20700).slice(0,7))},
  directions:{HL:grouping(hl,r=>r.direction),LH:grouping(lh,r=>r.direction)},
  routes:{HL:grouping(hl,r=>r.kind),LH:grouping(lh,r=>r.kind)},
  ambiguity:{sharedEntries:shared.length,differentOutcomes:disagreement.length,HLonly:hl.filter(r=>!lhMap.has(id(r))).length,LHonly:lh.filter(r=>!hlMap.has(id(r))).length},
  trades:{HL:hl,LH:lh}};
fs.writeFileSync(stem+'.json',JSON.stringify(report,null,2));
const columns=['entryUTC','direction','kind','zoneName','zoneWidthPips','entry','initialStop','riskPips','bodyPercent','movePips','swingUTC','sweepUTC','referenceUTC','referenceWick','partialTriggerPips','changedStop','target','targetName','targetR','status','partial','remaining','netR','grossUSD','cost020USD','cost050USD'];
for(const [path,rows] of [['HL',hl],['LH',lh]] as const){
  const escape=(v:any)=>JSON.stringify(v??'');
  fs.writeFileSync(stem+`-${path}-trades.csv`,columns.join(',')+'\n'+rows.map(r=>columns.map(k=>escape(r[k])).join(',')).join('\n')+'\n');
}
const fmt=(n:number)=>n.toFixed(2),summary=report.results;
const md=['# 15 Min Sweep Entry: three-month offline backtest','',
  `Period: ${utc(from)} to ${utc(until)} (exclusive). XAUUSD. Initial risk $50/trade.`,
  '', '| Candle path | Closed | TP | Full SL | Partial then SL | Win % | Gross profit | Gross loss | Net | Max closed drawdown | Unresolved |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ...Object.entries(summary).map(([p,s])=>`| ${p} | ${s.closed} | ${s.TP} | ${s.fullSL} | ${s.partialThenSL} | ${fmt(s.gross.winPercent)}% | $${fmt(s.gross.profitUSD)} | $${fmt(s.gross.lossUSD)} | $${fmt(s.gross.netUSD)} | $${fmt(s.gross.maxDrawdownUSD)} | ${s.unresolved} |`),
  '',`Shared entries with differing outcomes: ${disagreement.length}/${shared.length}. Path-dependent admissions: HL ${report.ambiguity.HLonly}, LH ${report.ambiguity.LHonly}.`,
  '', '## Frozen study rules','',...Object.entries(method).map(([k,v])=>`- **${k}:** ${typeof v==='object'?JSON.stringify(v):v}`),
  '', '## Monthly results (Nepal entry month)','',
  '| Path | Month | Closed | TP | Full SL | Partial then SL | Win % | Net USD | Unresolved |',
  '|---|---|---:|---:|---:|---:|---:|---:|---:|',
  ...Object.entries(report.monthly).flatMap(([p,months])=>Object.entries(months).map(([month,s]:any)=>`| ${p} | ${month} | ${s.closed} | ${s.TP} | ${s.fullSL} | ${s.partialThenSL} | ${fmt(s.gross.winPercent)}% | $${fmt(s.gross.netUSD)} | ${s.unresolved} |`)),
  '', 'Unresolved positions are excluded from closed P/L and win percentage. Flat trades remain in denominator. Partial then SL may lose a small amount because the changed SL includes a 3-pip buffer. No production code changed.'];
fs.writeFileSync(stem+'.md',md.join('\n')+'\n');
console.log(JSON.stringify({results:report.results,ambiguity:report.ambiguity,report:stem+'.md'},null,2));
