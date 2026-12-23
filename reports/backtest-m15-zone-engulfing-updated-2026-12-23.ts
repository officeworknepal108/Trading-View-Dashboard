// Offline price research only. Imports production rules; never publishes signals or orders.
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { analyzeMarketStructure, applyTradeableZoneEngulfingFallback, hasEngulfingGeometryAt,
  isGoldZoneEntryBlocked, confirmationCandleHasDirectionalBodyStrength,
  DISABLED_HIGHER_TIMEFRAME_CONFIRMATION, type StructureCandle as Bar,
  type StructureZone, type MarketStructureResult } from '../src/services/marketStructure';
import { findGoldScalpingCandleSignal, goldScalpingEntryLevels, goldScalpingH1TrendResolver,
  goldScalpingHasFibConfluence } from '../src/services/goldScalping';
import { buildAlternatingSwingFibs, buildOneHourSwingFibs } from '../src/services/swingFib';
import { applySwingFibConfluence, applyPostChochH1SwingFibConfluence } from '../src/services/swingFibConfluence';
import { buildDayFibs, selectDayFibForTime } from '../src/services/dayFib';
import { applyDayFibConfluence } from '../src/services/dayFibConfluence';
import { isNepalTradingTime, NEPAL_TRADING_SESSIONS } from '../src/services/tradingTime';
import { selectExtremeAPlusTjl2Zones } from '../src/services/zoneConfluence';
import type { TradeTimeframe as TF } from '../src/services/tradeLevels';

const stem = 'reports/m15-zone-engulfing-updated-backtest-2026-12-23';
const source = 'reports/gold-zone-market-data-2026-12-23.json';
const raw = fs.readFileSync(source, 'utf8'), archive = JSON.parse(raw);
const from = Date.UTC(2026, 8, 23) / 1000 - 20700;
const until = Date.UTC(2026, 11, 23) / 1000 - 20700;
const seconds: Record<TF, number> = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D: 86400 };
const confirmation: Record<TF, number> = { M1: 300, M5: DISABLED_HIGHER_TIMEFRAME_CONFIRMATION,
  M15: 3600, M30: 3600, H1: 14400, H4: 86400, D: 604800 };
const data = Object.fromEntries(Object.entries(seconds).map(([tf, step]) => [tf,
  [...new Map((archive.candles[tf] as Bar[]).filter(b => b.complete !== false && b.time + step <= until
    && [b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)
    && b.high >= Math.max(b.open,b.close) && b.low <= Math.min(b.open,b.close))
    .map(b => [b.time,b])).values()].sort((a,b) => a.time-b.time)])) as Record<TF, Bar[]>;
const iso = (t: number) => new Date(t * 1000).toISOString();
const sha = (p: string) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const sourceFiles = ['src/services/goldScalping.ts','src/services/marketStructure.ts','src/services/tradeLevels.ts',
  'src/services/swingFib.ts','src/services/swingFibConfluence.ts','src/services/dayFib.ts','src/services/dayFibConfluence.ts',
  'src/services/zoneConfluence.ts','src/services/tradingTime.ts'];
const method = { createdUTC: new Date().toISOString(), source, sourceSHA256: sha(source),
  sourceFiles: Object.fromEntries(sourceFiles.map(p => [p,sha(p)])),
  periodNepal: '2026-09-23 00:00 inclusive through 2026-12-23 00:00 exclusive (last full Nepal day: December 22)',
  fromUTC: iso(from), untilExclusiveUTC: iso(until), selectedRiskUSD: 50, fullRiskUSD: 50, otherZoneRiskUSD: 25,
  modes: ['FULL_3R','HALF_1R_BE'], routes: ['M15/M1'], paths: ['HL','LH'],
  riskAllocation: 'TJL2, QML grades and ISS L4 use full selected risk; other eligible zones use full risk with numerical Fib confluence, otherwise half. Extreme A+ blocks the higher structural BUY TJL2 and grouped Internal DB when within 50 pips.',
  qualification: 'Current production engulfing finder and entry/SL/risk-allocation functions. Closed H1 bias, 60% body, valid zone depth and existing zone opportunity guards. No separate sweep.',
  structure: 'Rolling 1500 FULLY CLOSED native bars. Same source/confirmation mappings, higher-timeframe VIP support, structure/Swing/Day/H1-swing Fib as server; no future bars or current completed HTF extrema.',
  firstSignal: 'First qualifying signal per zone. Earlier qualifying signals returned by production finder retire later entries. Seven calendar days before study initialize used/first-signal state; portfolios reset flat at study start.',
  portfolio: 'M15/M1 route only; one position at a time and one entry per zone. Same-time candidates choose stable zone ID. No outcome-based zone or type selection.',
  replay: 'All executions resolved on observed M1 bid OHLC, including H1/M5 entries. Separate monotone O-H-L-C and O-L-H-C scenarios and independent portfolio schedules. Carry across observed price gaps; adverse opening gaps fill stop at opening price. No assumed ticks inside gaps. Gap-exposed outcomes disclosed separately.',
  costs: 'Gross USD before measured costs. Separate assumed 0.20 and 0.50 price-unit round-trip cost sensitivities. Fractional lot sizing, fixed dollars, no compounding. No actual spread, commissions, slippage distribution or broker volume-step enforcement.',
  limits: 'Core strategy research, not broker-execution replication: historical news calendar, daily-loss cap, live spread/freshness/volatility/repeat-area broker guards are not reconstructed. Current broker UTC offset applied across history; historical DST not independently verified. No profitability filter optimization.',
  sessionsNepal: NEPAL_TRADING_SESSIONS,
  coverage: Object.fromEntries(Object.entries(data).map(([tf,b]) => [tf, { bars:b.length,firstUTC:iso(b[0].time),lastUTC:iso(b.at(-1)!.time) }])) };
fs.writeFileSync(stem+'-plan.json', JSON.stringify(method,null,2));
assert.ok(data.M1[0].time < from - 3*86400 && data.M1.at(-1)!.time >= until-3600, 'M1 study coverage incomplete');

const endAt = (bars: Bar[], step: number, at: number) => {
  let lo=0,hi=bars.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(bars[mid].time+step<=at)lo=mid+1;else hi=mid;}return lo;
};
type Snapshot = { end: number; bars: Bar[]; result: MarketStructureResult };
const rawCache = new Map<TF, Snapshot>(), zoneCache = new Map<TF,{key:string;zones:StructureZone[];bars:Bar[]}>();
const support: Partial<Record<TF,TF[]>> = { M15:['H1','H4'],H1:['H4','D'] };
const fallback: Partial<Record<TF,TF[]>> = { M15:['M30'],H1:['M15','M30'] };
function rawSnapshot(tf:TF, at:number):Snapshot {
  const end=endAt(data[tf],seconds[tf],at),old=rawCache.get(tf);
  if(old?.end===end)return old;
  assert.ok(end>=1500,`Not enough ${tf} warmup`);
  const bars=data[tf].slice(end-1500,end);
  assert.ok(bars.at(-1)!.time+seconds[tf]<=at);
  const result=analyzeMarketStructure(bars,{allowSupplyDemand:['H1','H4','D'].includes(tf),
    sourceBarSeconds:seconds[tf],confirmationBarSeconds:confirmation[tf],zoneVisualBars:30});
  const snap={end,bars,result};rawCache.set(tf,snap);return snap;
}
function zonesAt(tf:'M15'|'H1',at:number){
  const base=rawSnapshot(tf,at),h4=rawSnapshot('H4',at),h1=rawSnapshot('H1',at);
  const day=rawSnapshot('D',at);
  const key=[base.end,h4.end,h1.end,day.end].join(':');
  const old=zoneCache.get(tf);if(old?.key===key)return old;
  const vipSupport=(support[tf]??[]).map(timeframe=>({timeframe,zones:rawSnapshot(timeframe,at).result.zones}));
  const structure=analyzeMarketStructure(base.bars,{allowSupplyDemand:tf==='H1',sourceBarSeconds:seconds[tf],
    confirmationBarSeconds:confirmation[tf],zoneVisualBars:30,vipSupport});
  const seed=h4.result.lines.filter(l=>l.type==='swing'&&l.fromTime!==l.toTime&&l.fromPrice!==l.toPrice)
    .sort((a,b)=>a.toTime-b.toTime)[0];
  const moves=seed?buildAlternatingSwingFibs(h4.bars,{sourceTime:seed.fromTime,sourcePrice:seed.fromPrice,
    zeroTime:seed.toTime,zeroPrice:seed.toPrice}):[];
  let zones=applySwingFibConfluence(base.bars,structure.zones,moves).zones;
  if(tf==='M15'){
    const days=buildDayFibs(base.bars);
    zones=applyDayFibConfluence(base.bars,zones,selectDayFibForTime(days,at),10,at).zones;
    zones=applyPostChochH1SwingFibConfluence(base.bars,zones,structure.lines,buildOneHourSwingFibs(h1.bars,h1.result.markers));
  }
  for(const lower of fallback[tf]??[]){
    const end=endAt(data[lower],seconds[lower],at);
    zones=applyTradeableZoneEngulfingFallback(data[lower].slice(Math.max(0,end-1500),end),zones,lower,tf==='H1');
  }
  const blocked=selectExtremeAPlusTjl2Zones(zones,.1).blockedZoneIds;
  zones=zones.filter(z=>!blocked.has(z.id));
  const output={key,zones,bars:base.bars};zoneCache.set(tf,output);return output;
}

const h1Trend=goldScalpingH1TrendResolver(data.H1);
const first=new Set<string>(),counters:Record<string,number>={},candidates:any[]=[];
const count=(key:string)=>{counters[key]=(counters[key]??0)+1;};
const events:Array<{tf:'M15'|'H1';lower:'M1'|'M5';index:number;at:number}>=[];
for(const [tf,lower]of[['M15','M1']]as const){
  const bars=data[lower],step=seconds[lower];
  for(let i=1500;i<bars.length-1;i++){
    const b=bars[i],at=b.time+step;
    if(at<from-7*86400||at>=until||bars[i+1].time!==at||!isNepalTradingTime(at))continue;
    if(!(b.high>b.low)||Math.abs(b.close-b.open)/(b.high-b.low)+1e-9<.6
      ||!confirmationCandleHasDirectionalBodyStrength(b)||!hasEngulfingGeometryAt(bars,i))continue;
    events.push({tf,lower,index:i,at});
  }
}
events.sort((a,b)=>a.at-b.at||a.tf.localeCompare(b.tf));
console.log(JSON.stringify({stage:'events',events:events.length}));
const started=performance.now();
for(let n=0;n<events.length;n++){
  if(n%100===0)console.log(JSON.stringify({stage:'qualification',done:n,total:events.length,candidates:candidates.length,
    seconds:Math.round((performance.now()-started)/1000)}));
  const e=events[n],lower=data[e.lower],b=lower[e.index],direction=b.close>b.open?'bullish':'bearish';
  if(h1Trend(e.at)!==direction){count('h1-disagrees');continue;}
  const snap=zonesAt(e.tf,e.at),history=lower.slice(e.index-1499,e.index+1);
  for(const zone of [...snap.zones].sort((a,b)=>a.id.localeCompare(b.id))){
    const key=`${e.tf}:${zone.id}`;
    if(first.has(key)||zone.isBuy!==(direction==='bullish'))continue;
    const signal=findGoldScalpingCandleSignal(zone,e.tf,history,h1Trend,snap.zones);
    if(!signal)continue;
    if(signal.time!==b.time){first.add(key);count('older-first-confirmation');continue;}
    if(isGoldZoneEntryBlocked(zone,snap.bars,e.tf,.1,signal.time)){count('zone-opportunity-guard');continue;}
    const next=lower[e.index+1];
    const levels=goldScalpingEntryLevels(zone,e.tf,[...history,{...next,high:next.open,low:next.open,
      close:next.open,volume:0,complete:false}],signal);
    if(!levels){count('invalid-entry');continue;}
    first.add(key);
    if(e.at<from){count('preperiod-first-signal');continue;}
    const execution=endAt(data.M1,60,e.at); // First M1 opening at entry follows all bars closed by entry.
    if(data.M1[execution]?.time!==e.at){count('missing-entry-minute');continue;}
    const risk=Math.abs(levels.entry-levels.stopLoss);
    candidates.push({id:`${key}:${e.at}`,zoneKey:key,zoneName:zone.name,zoneTimeframe:e.tf,confirmationTimeframe:e.lower,
      engulfingType:signal.type,signalAt:signal.time,entryAt:e.at,entryUTC:iso(e.at),
      entryNepal:new Date((e.at+20700)*1000).toISOString().replace('T',' ').slice(0,19),
      direction:zone.isBuy?'BUY':'SELL',sign:zone.isBuy?1:-1,entry:levels.entry,stop:levels.stopLoss,
      target:levels.takeProfit,oneR:levels.riskFree,risk,riskPips:levels.riskPips,
      multiplier:levels.zoneRiskMultiplier,cashRisk:50*levels.zoneRiskMultiplier!,
      fibConfluence:goldScalpingHasFibConfluence(zone,e.at),zoneBottom:zone.bottom,zoneTop:zone.top,
      zoneStart:zone.startTime,zoneActivated:Math.max(zone.startTime,zone.activeFromTime??0,zone.confirmationTime??0),
      pattern:history.slice(-signal.candleCount),h1LastClosed:rawSnapshot('H1',e.at).bars.at(-1)!.time,
      executionIndex:execution});
  }
}
fs.writeFileSync(stem+'-candidates.json',JSON.stringify({method,counters,candidates},null,2));
console.log(JSON.stringify({stage:'candidates-complete',candidates:candidates.length,counters}));

type Mode='FULL_3R'|'HALF_1R_BE';type Path='HL'|'LH';
function replay(r:any,mode:Mode,path:Path){
  let remaining=1,netR=0,partial=false,gapCrossings=0,lastTime=r.entryAt,exitPrice=r.entry;
  let status='OPEN AT END',endTime=until;
  const close=(price:number,fraction:number)=>{netR+=fraction*r.sign*(price-r.entry)/r.risk;remaining-=fraction;exitPrice=price;};
  const visit=(price:number,gap=false)=>{
    const value=r.sign*(price-r.entry)/r.risk;
    if(value<=(partial?0:-1)+1e-9){close(gap?price:partial?r.entry:r.stop,remaining);status=partial?'PARTIAL THEN BE':'SL';return;}
    if(mode==='HALF_1R_BE'&&!partial&&value>=1-1e-9){close(r.oneR,.5);partial=true;}
    if(value>=3-1e-9){close(r.target,remaining);status='TP';}
  };
  for(let i=r.executionIndex;i<data.M1.length;i++){
    const b=data.M1[i];
    if(b.time>=until)break;
    if(i>r.executionIndex&&b.time!==data.M1[i-1].time+60)gapCrossings++;
    lastTime=b.time;visit(b.open,true);
    const points=path==='HL'?[b.open,b.high,b.low,b.close]:[b.open,b.low,b.high,b.close];
    for(let j=1;j<points.length&&remaining>1e-8;j++){
      const a=points[j-1],z=points[j];
      const levels=[r.stop,r.entry,r.oneR,r.target].filter(v=>v>=Math.min(a,z)&&v<=Math.max(a,z)).sort((x,y)=>z>=a?x-y:y-x);
      for(const p of [...levels,z]){visit(p);if(remaining<1e-8)break;}
    }
    if(remaining<1e-8){endTime=b.time+60;break;}
  }
  return {status,endTime,endUTC:iso(endTime),lastTime,remaining,partial,netR,exitPrice,gapCrossings,
    grossUSD:remaining<1e-8?netR*r.cashRisk:undefined,
    cost020USD:remaining<1e-8?netR*r.cashRisk-.2/r.risk*r.cashRisk:undefined,
    cost050USD:remaining<1e-8?netR*r.cashRisk-.5/r.risk*r.cashRisk:undefined};
}
function summarize(rows:any[]){
  const closed=rows.filter(r=>r.remaining<1e-8),wins=closed.filter(r=>r.grossUSD>1e-7),losses=closed.filter(r=>r.grossUSD< -1e-7);
  let cumulative=0,peak=0,drawdown=0;for(const r of closed){cumulative+=r.grossUSD;peak=Math.max(peak,cumulative);drawdown=Math.max(drawdown,peak-cumulative);}
  const sum=(key:string)=>closed.reduce((s,r)=>s+r[key],0);
  return {entries:rows.length,closed:closed.length,TP:closed.filter(r=>r.status==='TP').length,
    SL:closed.filter(r=>r.status==='SL').length,partialThenBE:closed.filter(r=>r.status==='PARTIAL THEN BE').length,
    wins:wins.length,losses:losses.length,flat:closed.length-wins.length-losses.length,
    winPercent:closed.length?wins.length/closed.length*100:0,lossPercent:closed.length?losses.length/closed.length*100:0,
    finalTPPercent:closed.length?closed.filter(r=>r.status==='TP').length/closed.length*100:0,
    unresolved:rows.length-closed.length,grossUSD:sum('grossUSD'),cost020USD:sum('cost020USD'),cost050USD:sum('cost050USD'),
    maxDrawdownUSD:drawdown,gapExposed:closed.filter(r=>r.gapCrossings>0).length,
    gapExposedGrossUSD:closed.filter(r=>r.gapCrossings>0).reduce((s,r)=>s+r.grossUSD,0)};
}
const output:any={method,counters,candidateCount:candidates.length,results:{}};
for(const mode of ['FULL_3R','HALF_1R_BE']as const){
  output.results[mode]={};
  for(const path of ['HL','LH']as const){
    const rows:any[]=[],used=new Set<string>();let busy=-Infinity;
    for(const r of candidates){
      if(r.entryAt<busy||used.has(r.zoneKey))continue;
      const outcome=replay(r,mode,path);busy=outcome.endTime;used.add(r.zoneKey);rows.push({...r,...outcome});
    }
    const group=(key:(r:any)=>string)=>Object.fromEntries([...new Set(rows.map(key))].sort().map(k=>[k,summarize(rows.filter(r=>key(r)===k))]));
    output.results[mode][path]={summary:summarize(rows),byType:group(r=>r.engulfingType),
      byRoute:group(r=>`${r.zoneTimeframe}/${r.confirmationTimeframe}`),byRouteType:group(r=>`${r.zoneTimeframe}/${r.confirmationTimeframe} ${r.engulfingType}`),
      byMonth:group(r=>r.entryNepal.slice(0,7)),byZone:group(r=>r.zoneName),byRisk:group(r=>`${r.cashRisk} USD`),rows};
    console.log(JSON.stringify({mode,path,...summarize(rows)}));
  }
  const hl=output.results[mode].HL.rows,lh=output.results[mode].LH.rows;
  const map=new Map(lh.map((r:any)=>[r.id,r]));
  output.results[mode].pathComparison={sameAdmitted:hl.filter((r:any)=>map.has(r.id)).length,
    differentOutcome:hl.filter((r:any)=>{const other:any=map.get(r.id);return other&&(r.status!==other.status||Math.abs(r.netR-other.netR)>1e-7||r.endTime!==other.endTime);}).length,
    hlOnly:hl.filter((r:any)=>!map.has(r.id)).length,lhOnly:lh.filter((r:any)=>!hl.some((x:any)=>x.id===r.id)).length};
}
fs.writeFileSync(stem+'.json',JSON.stringify(output,null,2));
const columns=['id','entryUTC','entryNepal','zoneTimeframe','confirmationTimeframe','zoneName','engulfingType','direction',
  'entry','stop','target','riskPips','multiplier','cashRisk','fibConfluence','status','endUTC','partial','remaining','netR',
  'grossUSD','cost020USD','cost050USD','gapCrossings'];
const esc=(x:any)=>{const s=String(x??'');return /[",\n\r]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;};
for(const mode of ['FULL_3R','HALF_1R_BE'])for(const path of ['HL','LH']){
  const rows=output.results[mode][path].rows;
  fs.writeFileSync(`${stem}-${mode}-${path}-trades.csv`,columns.join(',')+'\n'+rows.map((r:any)=>columns.map(k=>esc(r[k])).join(',')).join('\n')+'\n');
}
const f=(n:number)=>n.toFixed(2);
const table=(entries:Array<[string,any]>)=>['| Group | Closed | TP | SL | Partial + BE | Win % | Loss % | Gross USD | Open |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|',...entries.map(([k,s])=>`| ${k} | ${s.closed} | ${s.TP} | ${s.SL} | ${s.partialThenBE} | ${f(s.winPercent)} | ${f(s.lossPercent)} | ${f(s.grossUSD)} | ${s.unresolved} |`)];
const md=['# Updated M15 zone / M1 engulfing backtest — September 23–December 22, 2026','',
  '$50 selected risk: full-risk zones $50, other non-Fib zones $25. Fixed dollars, no compounding. Gross bid-OHLC simulation; not live fills.',
  '',...table(['FULL_3R','HALF_1R_BE'].flatMap(mode=>['HL','LH'].map(path=>[`${mode} ${path}`,output.results[mode][path].summary]as[string,any]))),
  '', 'M15/M1 only. Includes Extreme A+ TJL2 filtering and ISS L4 at full selected risk. H1/M5 entries are excluded.',
  '', 'Win % counts every positive closed P/L, including partial + BE. Final TP hit rate is a separate metric. Open trades are excluded.',
  ''];
for(const mode of ['FULL_3R','HALF_1R_BE'])for(const path of ['HL','LH']){
  const r=output.results[mode][path];
  md.push(`## ${mode} ${path}`,'',...table(Object.entries(r.byRouteType)),'',...table(Object.entries(r.byMonth)),'',
    `Gross $${f(r.summary.grossUSD)}; assumed 0.20 cost sensitivity $${f(r.summary.cost020USD)}; 0.50 sensitivity $${f(r.summary.cost050USD)}.`,
    `Final TP rate ${f(r.summary.finalTPPercent)}%; maximum closed-equity drawdown $${f(r.summary.maxDrawdownUSD)}.`,
    `${r.summary.gapExposed} closed trades crossed missing observed price intervals; their gross subtotal is $${f(r.summary.gapExposedGrossUSD)}.`,'');
}
md.push('## Method and limits','',...Object.entries(method).map(([k,v])=>`- **${k}:** ${typeof v==='object'?JSON.stringify(v):v}`),'',
  'No mode was enabled on the dashboard and no protected source file was edited. The strategy and reports remain separate from actual broker execution.');
fs.writeFileSync(stem+'.md',md.join('\n')+'\n');
console.log(JSON.stringify({stage:'done',seconds:Math.round((performance.now()-started)/1000),stem}));
