import fs from 'node:fs';
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { analyzeMarketStructure, createEngulfingPatternDetector,
  type StructureCandle as Bar, type MarketStructureResult, type StructureZone } from '../src/services/marketStructure';
import { properConfirmation, selectStudyStop, replayStudy } from './one-minute-entry-engine';

const input=process.argv[3]??'reports/scalp-obstacle-research-2026-11-26-market-data.json';
const raw=fs.readFileSync(input,'utf8'), archive=JSON.parse(raw);
function clean(a:Bar[]) {
  return [...new Map(a.filter(b=>b.complete!==false && [b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)
    && b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)).map(b=>[b.time,b])).values()].sort((a,b)=>a.time-b.time);
}
const m1=clean(archive.candles.M1), m5=clean(archive.candles.M5), m15=clean(archive.candles.M15);
const limit=Number(process.argv[2]??m1.length), window=1500;
const stem=process.argv[4]??(limit<m1.length?'reports/one-minute-entry-pilot':'reports/one-minute-entry-study-2026-12-17');
const minimumEntryTime=Number(process.argv[5]??0);
const utc=(t:number)=>new Date(t*1000).toISOString();
const cache=new Map<string, {end:number,result:MarketStructureResult}>();
function snapshot(bars:Bar[],seconds:number,confirm:number,cutoff:number) {
  let lo=0,hi=bars.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(bars[mid].time+seconds<=cutoff)lo=mid+1;else hi=mid;}
  const key=String(seconds),old=cache.get(key);
  if(old?.end===lo)return old.result;
  const result=analyzeMarketStructure(bars.slice(Math.max(0,lo-window),lo),{
    allowSupplyDemand:true,sourceBarSeconds:seconds,confirmationBarSeconds:confirm,zoneVisualBars:30,
  });
  cache.set(key,{end:lo,result});return result;
}
function live(z:StructureZone,cutoff:number) {
  return z.active&&z.status==='valid'&&(z.activeFromTime??z.startTime)<=cutoff
    &&(z.confirmationTime??z.startTime)<=cutoff;
}
const candidates:any[]=[], skipped:Record<string,number>={};
function skip(s:string){skipped[s]=(skipped[s]??0)+1;}
const began=performance.now();
for(let i=window;i<Math.min(m1.length-1,limit);i++){
  if(i%2500===0)console.log(JSON.stringify({scanned:i,total:Math.min(m1.length,limit),candidates:candidates.length,seconds:Math.round((performance.now()-began)/1000)}));
  const b=m1[i],next=m1[i+1],sign=b.close>b.open?1:-1;
  if(next.time<minimumEntryTime)continue;
  if(!properConfirmation(b,sign))continue;
  if(next.time!==b.time+60){skip('next-candle-gap');continue;}
  const cutoff=b.time+60, hist=m1.slice(i-window+1,i+1);
  const structure=analyzeMarketStructure(hist,{allowSupplyDemand:true,sourceBarSeconds:60,confirmationBarSeconds:300,zoneVisualBars:30});
  const zones=structure.zones.filter(z=>live(z,cutoff)&&z.isBuy===(sign===1)&&z.fibStatus==='a-plus'
    &&z.tradeable!==false&&z.fibLevel50!==undefined&&z.fibZeroTime!==undefined);
  zones.sort((a,b)=>(b.fibSourceTime??0)-(a.fibSourceTime??0)||b.startTime-a.startTime);
  const qualifying=zones.map(zone=>{
    const pattern=createEngulfingPatternDetector(hist,{zone})(hist.length-1);
    const engulf=pattern?.direction===(sign===1?'bullish':'bearish')?pattern:undefined;
    if(!engulf&&sign*(m1[i-1].close-m1[i-1].open)>=0)return undefined;
    const sequence=hist.slice(-(engulf?.candleCount??2));
    return sequence.some(c=>c.time>zone.fibZeroTime!&&c.time>zone.startTime&&(zone.activeFromTime??zone.startTime)<=c.time
      &&c.low<=zone.top&&c.high>=zone.bottom&&c.low<=zone.fibLevel50!&&c.high>=zone.fibLevel50!)?{zone,engulf}:undefined;
  }).find(Boolean);
  if(!qualifying)continue;
  const {zone,engulf}=qualifying,entry=next.open,sl=selectStudyStop(hist,entry,sign);
  if(!sl){skip('no-SL-reference-30-to-50-pips');continue;}
  const five=snapshot(m5,300,900,cutoff),fifteen=snapshot(m15,900,3600,cutoff);
  const targets=five.zones.filter(z=>live(z,cutoff)&&z.isBuy!==(sign===1))
    .map(z=>({zone:z,price:sign===1?z.bottom:z.top}))
    .filter(t=>sign*(t.price-entry)>1e-8).sort((a,b)=>sign*(a.price-b.price));
  if(!targets.length){skip('no-known-opposing-5M-zone');continue;}
  const target=targets[0],risk=sign*(entry-sl.stop),targetR=sign*(target.price-entry)/risk;
  const key=`${sign}:${zone.fibSourceTime}:${zone.fibSourcePrice}`;
  const setup={entry,stop:sl.stop,sign,target:target.price};
  const hl=replayStudy(setup,m1,i+1,'HL'),lh=replayStudy(setup,m1,i+1,'LH');
  candidates.push({key,signalIndex:i,signalUTC:utc(b.time),entryUTC:utc(next.time),entryTime:next.time,
    direction:sign===1?'BUY':'SELL',entry,stop:sl.stop,riskPips:risk/.1,slKind:sl.kind,equalLevels:sl.equal,
    slReference:sl.reference,confirmation:engulf?.type??'proper-opposite',entryZone:zone.name,
    fibSourceTime:zone.fibSourceTime,fibZeroTime:zone.fibZeroTime,fib50:zone.fibLevel50,
    target:target.price,targetZone:target.zone.name,targetZoneStart:target.zone.startTime,targetR,
    m1Trend:structure.trend,m5Trend:five.trend,m15Trend:fifteen.trend,
    aligned:[structure.trend,five.trend,fifteen.trend].every(t=>t===(sign===1?'bullish':'bearish')),
    hl,lh});
}
function portfolio(rows:any[],path:'hl'|'lh') {
  const selected:any[]=[],used=new Set<string>();let busyUntil=-Infinity;
  for(const r of rows){if(r.entryTime<=busyUntil||used.has(r.key))continue;
    selected.push(r);used.add(r.key);busyUntil=r[path].endTime;}
  const closed=selected.filter(r=>['SL','5M-zone'].includes(r[path].status));
  function metrics(cost:number){
    let net=0,peak=0,drawdown=0,profit=0,loss=0,win=0,lose=0,flat=0;
    for(const r of closed){const v=r[path].netR-cost/(r.riskPips*.1);net+=v;peak=Math.max(peak,net);drawdown=Math.max(drawdown,peak-net);
      if(v>1e-8){win++;profit+=v;}else if(v<-1e-8){lose++;loss-=v;}else flat++;}
    return {closed:closed.length,win,lose,flat,winPercent:closed.length?win/closed.length*100:0,
      netR:net,meanR:closed.length?net/closed.length:0,maxDrawdownR:drawdown,profitFactor:loss?profit/loss:null};
  }
  return {trades:selected.length,unresolved:selected.filter(r=>!closed.includes(r)).map(r=>({entryUTC:r.entryUTC,status:r[path].status,realizedR:r[path].netR,remaining:r[path].remaining})),
    gross:metrics(0),cost020:metrics(.2),cost050:metrics(.5),
    reached1R:closed.filter(r=>r[path].reached1R).length,reached3R:closed.filter(r=>r[path].reached3R).length,
    equalLevelTrades:closed.filter(r=>r.equalLevels).length,
    engulfingTrades:closed.filter(r=>r.confirmation!=='proper-opposite').length,
    buys:closed.filter(r=>r.direction==='BUY').length,sells:closed.filter(r=>r.direction==='SELL').length,
    tradeIndices:selected.map(r=>r.signalIndex)};
}
const groups={
  m1_exit_at_near_5m:candidates,
  m1_skip_5m_before_3r:candidates.filter(r=>r.targetR>=3),
  aligned_exit_at_near_5m:candidates.filter(r=>r.aligned),
  aligned_skip_5m_before_3r:candidates.filter(r=>r.aligned&&r.targetR>=3),
};
const variants=Object.fromEntries(Object.entries(groups).map(([k,rows])=>[k,{HL:portfolio(rows,'hl'),LH:portfolio(rows,'lh')}]));
const method={
  status:'Exploratory research; discretionary rules approximated, no untouched holdout, no live strategy enabled.',
  instrument:'XAUUSD',pipSize:.1,source:input,sourceSHA256:crypto.createHash('sha256').update(raw).digest('hex'),
  sourceNote:archive.source,timestampNote:'Saved normalized timestamps; historical export reported brokerClockOffsetSeconds=7200. No second offset applied.',
  dataStart:utc(m1[0].time),dataEnd:utc(m1.at(-1)!.time+60),m1Bars:m1.length,
  firstEligible:utc(Math.max(m1[window].time,minimumEntryTime)),lastScanned:utc(m1[Math.min(m1.length-2,limit-1)].time),window,
  structure:'Existing analyzeMarketStructure, last 1500 closed bars per timeframe; M1->M5, M5->M15, M15->H1 confirmation mapping. Rolling-window genesis can change with loaded history.',
  fib:'Active valid A+ native M1 structure zone, own M1 fib50 touched by the two-candle reversal or engulfing sequence; zone active and fib extreme formed before the touch. Confirmation sequence overlaps zone. Engulfing preferred label, not mandatory.',
  confirmation:'Shared existing directional body/wick rule; ordinary route follows previous opposite-color candle. Engulfing T1-T4 uses existing detector. Next contiguous M1 open entry.',
  stop:'Last 60 closed M1 bars; search protective far boundary 30-50 pips from entry. Unfilled three-bar FVG or intact opposite candle displaced beyond its range (OB proxy). Deepest qualifying boundary chosen; nearby deeper wick within 3 pips overrides it. Else deepest wick in range. Fixed 3-pip buffer in this first study. Equal extrema within 1 pip are tagged, not required. Buffer can take total SL beyond 50 pips.',
  target:'Nearest active valid opposing M5 zone of any type, including internal and ISS. Static target selected at entry; not hindsight or future newly formed zones. No known target => no entry.',
  management:'50% original volume closed at +1R, original SL retained. At +3R close 80% of remaining (=40% original); last 10% original exits at M5 zone. Near M5 zone variant closes remaining there even before 1R/3R; skip variant requires initial M5 target >=3R.',
  alignment:'M1-only study and separate all-three-direction-aligned study; direction agreement was not finalized in conversation.',
  execution:'Two OHLC paths O-H-L-C and O-L-H-C, sequential event levels; gaps past stops fill at open. Neither path is tick-level proof or a strict bound for every possible intrabar path. Missing minute censors open trade. Open/end and gap-censored trades excluded from closed metrics and shown separately.',
  portfolio:'One running position at a time per variant/path. One entry per direction+fib source pivot. Initial risk fixed at 1R per trade, no compounding.',
  costs:'Gross plus 0.20 / 0.50 price-unit round-trip sensitivity per original volume; not measured historical ask/bid spread, commissions or swap. Fractional sizes, no broker lot rounding.',
};
const output={createdUTC:new Date().toISOString(),method,skipped,candidateCount:candidates.length,
  ambiguityCount:candidates.filter(r=>Math.abs(r.hl.netR-r.lh.netR)>1e-8||r.hl.status!==r.lh.status).length,variants,candidates};
fs.writeFileSync(`${stem}.json`,JSON.stringify(output,null,2));
const columns=['signalUTC','entryUTC','direction','entry','stop','riskPips','slKind','equalLevels','confirmation','entryZone','fib50','target','targetZone','targetR','aligned'];
fs.writeFileSync(`${stem}-trades.csv`,[columns.join(',')+',HL_status,HL_R,LH_status,LH_R',...candidates.map(r=>columns.map(k=>r[k]).join(',')+`,${r.hl.status},${r.hl.netR},${r.lh.status},${r.lh.netR}`)].join('\n'));
const table=Object.entries(variants).flatMap(([name,v])=>(['HL','LH'] as const).map(p=>{
  const s=v[p];return `| ${name} | ${p} | ${s.gross.closed} | ${s.unresolved.length} | ${s.gross.winPercent.toFixed(1)}% | ${s.gross.netR.toFixed(2)} | ${s.cost020.netR.toFixed(2)} | ${s.cost050.netR.toFixed(2)} | ${s.gross.maxDrawdownR.toFixed(2)} |`;
}));
fs.writeFileSync(`${stem}.md`,[
 '# 1M Entry: exploratory backtest', '',`Generated ${output.createdUTC}. Saved XAUUSD data ${method.dataStart} to ${method.dataEnd}.`,
 '', '| Variant | OHLC path | Closed | Unresolved | Gross win rate | Gross R | R at 0.20 cost | R at 0.50 cost | Gross drawdown R |',
 '|---|---|---:|---:|---:|---:|---:|---:|---:|',...table,'',
 ...Object.entries(method).map(([k,v])=>`- **${k}:** ${typeof v==='object'?JSON.stringify(v):v}`),'',
 `Candidates: ${candidates.length}; differing OHLC-path outcomes: ${output.ambiguityCount}.`,
 'CSV contains all qualified candidates, including candidates skipped by the single-position portfolio. Use tradeIndices in JSON to identify each portfolio.',
].join('\n'));
console.log(JSON.stringify({stem,candidates:candidates.length,skipped,variants,seconds:(performance.now()-began)/1000},null,2));
