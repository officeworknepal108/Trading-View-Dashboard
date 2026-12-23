import { findGoldZoneEntrySignal } from '../src/services/mtf';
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
  goldScalpingHasFibConfluence, goldScalpingHigherZoneOverlap, goldScalpingOpposingTarget } from '../src/services/goldScalping';
import { buildAlternatingSwingFibs, buildOneHourSwingFibs } from '../src/services/swingFib';
import { applySwingFibConfluence, applyPostChochH1SwingFibConfluence } from '../src/services/swingFibConfluence';
import { buildDayFibs, selectDayFibForTime } from '../src/services/dayFib';
import { applyDayFibConfluence } from '../src/services/dayFibConfluence';
import { isNepalTradingTime, nepalTradingSessionEnd, NEPAL_TRADING_SESSIONS } from '../src/services/tradingTime';
import { selectExtremeAPlusTjl2Zones } from '../src/services/zoneConfluence';
import type { TradeTimeframe as TF } from '../src/services/tradeLevels';

const stem = 'reports/gold-zone-staged-exits-backtest-2026-12-23';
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
const sourceFiles = ['src/services/mtf.ts','src/services/goldScalping.ts','src/services/marketStructure.ts','src/services/tradeLevels.ts',
  'src/services/swingFib.ts','src/services/swingFibConfluence.ts','src/services/dayFib.ts','src/services/dayFibConfluence.ts',
  'src/services/zoneConfluence.ts','src/services/tradingTime.ts','reports/backtest-gold-zone-staged-exits-2026-12-23.ts'];
const method = { createdUTC: new Date().toISOString(), source, sourceSHA256: sha(source),
  sourceFiles: Object.fromEntries(sourceFiles.map(p => [p,sha(p)])),
  periodNepal: '2026-09-23 00:00 inclusive through 2026-12-23 00:00 exclusive (last full Nepal day: December 22)',
  fromUTC: iso(from), untilExclusiveUTC: iso(until), selectedRiskUSD: 50, fullRiskUSD: 50, otherZoneRiskUSD: 25,
  mode: 'STAGED_1R_3R_ZONE', routes: ['M15/M1','H1/M5'], paths: ['HL','LH'], gapPolicies: ['OBSERVED_BARS','STRICT_GAP_STOP'], pendingExpiryMinutes: 240,
  riskAllocation: 'TJL2, QML grades and ISS L4 use full selected risk; other eligible zones use full risk with numerical Fib confluence, otherwise half. Extreme A+ selects lower BUY / higher SELL structural TJL2 within 50 pips; internal DB/DT remain independent.',
  qualification: 'Current production direct/CHOCH engulfing finder and entry/SL/risk-allocation functions. CHOCH fallback on zones wider than 100 pips, exact MTF source pair, derived-zone midpoint retest, no Fib entry filter. Closed H1 bias, 60% body, valid zone depth and existing zone opportunity guards. No separate sweep. Entry planning calls STAGED_1R_3R_ZONE with all same-timeframe opposing zones and H1 context.',
  structure: 'Rolling 1500 FULLY CLOSED native bars. Same source/confirmation mappings, higher-timeframe VIP support, structure/Swing/Day/H1-swing Fib as server; no future bars or current completed HTF extrema.',
  firstSignal: 'First qualifying signal per zone. Earlier qualifying signals returned by production finder retire later entries. Seven calendar days before study initialize used/first-signal state; portfolios reset flat at study start.',
  portfolio: 'Both routes together, one position or pending reservation at a time; one attempt per zone. Overlapping valid H1 areas suppress M15. Same-time unrelated candidates choose H1 then zone ID. No outcome-based selection.',
  exits: 'Maximum 50-pip initial entry/SL distance on both routes, otherwise limit. Nearest active valid opposing same-timeframe zone facing edge must offer at least 3R. Close 50% of original at 1R and move the remainder SL to entry; close another 30% of original at 3R (80% cumulatively); final 20% at the opposing zone. Exactly 3R final zone closes all remaining volume there. Minimum 3R clearance retained to make these stages possible. Legacy exits are replayed on the same candidates and independently rescheduled as a comparison. Frozen planned targets. Cancel unfilled limits at final opposing target or current session expiry.',
  gapStudy: 'OBSERVED_BARS carries positions through missing observed intervals, flags all affected rows and applies adverse opening-stop gaps at observed open. STRICT_GAP_STOP leaves outcomes unresolved at the first missing M1 minute and conservatively reserves the portfolio through study end. Neither reconstructs unseen prices.',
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
  const output={key,zones,bars:base.bars};zoneCache.set(tf,output);return output;
}


const h1Trend=goldScalpingH1TrendResolver(data.H1);
const first=new Set<string>(), counters:Record<string,number>={}, candidates:any[]=[], rejected:any[]=[];
const count=(key:string)=>{counters[key]=(counters[key]??0)+1;};
const reject=(reason:string,e:any,z:any,type?:string)=>{count(reason);rejected.push({reason,time:e.at,route:e.tf+'/'+e.lower,zoneId:z.id,zoneName:z.name,direction:z.isBuy?'BUY':'SELL',engulfingType:type});};
const events:Array<{tf:'M15'|'H1';lower:'M1'|'M5';index:number;at:number}>=[];
for(const [tf,lower]of[['M15','M1'],['H1','M5']]as const){
  const bars=data[lower],step=seconds[lower];
  for(let i=1500;i<bars.length-1;i++){
    const b=bars[i],at=b.time+step;
    if(at<from-7*86400||at>=until||bars[i+1].time!==at||!isNepalTradingTime(at))continue;
    if(!(b.high>b.low)||Math.abs(b.close-b.open)/(b.high-b.low)+1e-9<.6
      ||!confirmationCandleHasDirectionalBodyStrength(b)||!hasEngulfingGeometryAt(bars,i))continue;
    events.push({tf,lower,index:i,at});
  }
}
events.sort((a,b)=>a.at-b.at||(a.tf==='H1'?-1:1));
console.log(JSON.stringify({stage:'events',events:events.length}));
const started=performance.now();
for(let n=0;n<events.length;n++){
  if(n%200===0)console.log(JSON.stringify({stage:'qualification',done:n,total:events.length,candidates:candidates.length,seconds:Math.round((performance.now()-started)/1000)}));
  const e=events[n],lower=data[e.lower],b=lower[e.index],direction=b.close>b.open?'bullish':'bearish';
  if(h1Trend(e.at)!==direction){count('H1_STRUCTURE_DISAGREES');continue;}
  const snap=zonesAt(e.tf,e.at),h1Zones=zonesAt('H1',e.at).zones,history=lower.slice(e.index-1499,e.index+1);
  const extreme=selectExtremeAPlusTjl2Zones(snap.zones,.1).blockedZoneIds;
  for(const zone of [...snap.zones].sort((a,b)=>a.id.localeCompare(b.id))){
    const key=e.tf+':'+zone.id;
    if(first.has(key)||zone.isBuy!==(direction==='bullish'))continue;
    if(extreme.has(zone.id)){count('EXTREME_TJL2_BLOCKED_SCAN');continue;}
    const signal=findGoldZoneEntrySignal(zone,e.tf,history,rawSnapshot(e.lower,e.at).result.zones,h1Trend,snap.zones);
    if(!signal)continue;
    if(signal.time!==b.time){first.add(key);reject('EARLIER_FIRST_CONFIRMATION',e,zone,signal.type);continue;}
    first.add(key);
    if(isGoldZoneEntryBlocked(zone,snap.bars,e.tf,.1,signal.time)){reject('ZONE_OPPORTUNITY_GUARD',e,zone,signal.type);continue;}
    if(goldScalpingHigherZoneOverlap(zone,e.tf,h1Zones,e.at)){reject('H1_OVERLAP_PRIORITY',e,zone,signal.type);continue;}
    const next=lower[e.index+1],pattern=history.slice(-signal.candleCount),sign=zone.isBuy?1:-1;
    const wick=zone.isBuy?Math.min(...pattern.map(c=>c.low)):Math.max(...pattern.map(c=>c.high));
    const stop=wick-sign*(e.lower==='M1'?.5:.8),openRisk=sign*(next.open-stop);
    if(!(openRisk>0)){reject('INVALID_OPEN_STOP',e,zone,signal.type);continue;}
    const entry=stop+sign*Math.min(openRisk,5);
    const target=goldScalpingOpposingTarget(zone,e.tf,snap.zones,entry,e.at);
    if(!target){reject('NO_OPPOSING_TARGET',e,zone,signal.type);continue;}
    if(sign*(target.price-entry)+1e-8<3*sign*(entry-stop)){reject('OPPOSING_ZONE_UNDER_3R',e,zone,signal.type);continue;}
    const levels=goldScalpingEntryLevels(zone,e.tf,[...history,{...next,high:next.open,low:next.open,close:next.open,volume:0,complete:false}],signal,
      'STAGED_1R_3R_ZONE',{opposingZones:snap.zones,h1Zones});
    if(!levels||levels.status==='closed'){reject('INVALID_OR_TARGET_PASSED_AT_PLAN',e,zone,signal.type);continue;}
    if(e.at<from){count('PREPERIOD_FIRST_SIGNAL');continue;}
    const execution=endAt(data.M1,60,e.at);
    if(data.M1[execution]?.time!==e.at){reject('MISSING_ENTRY_MINUTE',e,zone,signal.type);continue;}
    const risk=Math.abs(levels.entry-levels.stopLoss),expiresAt=Math.min(e.at+240*60,nepalTradingSessionEnd(e.at)!);
    assert.ok(risk<=5+1e-8&&levels.zoneTarget);
    const h1Evidence=h1Zones.filter(z=>z.active&&z.status==='valid'
      &&Math.max(z.startTime,z.activeFromTime??0,z.confirmationTime??0)<=e.at&&z.bottom<=zone.top&&z.top>=zone.bottom);
    const opposingEvidence=snap.zones.filter(z=>z.active&&z.status==='valid'&&z.isBuy!==zone.isBuy
      &&Math.max(z.startTime,z.activeFromTime??0,z.confirmationTime??0)<=e.at)
      .map(z=>({id:z.id,bottom:z.bottom,top:z.top,isBuy:z.isBuy,startTime:z.startTime,activeFromTime:z.activeFromTime,confirmationTime:z.confirmationTime}));
    candidates.push({id:key+':'+e.at,zoneKey:key,zoneName:zone.name,zoneCategory:zone.category,
      route:e.tf+'/'+e.lower,zoneTimeframe:e.tf,confirmationTimeframe:e.lower,engulfingType:signal.type,confirmationRoute:signal.choch?'MTF_CHOCH':'DIRECT',choch:signal.choch,
      signalAt:signal.time,plannedAt:e.at,plannedUTC:iso(e.at),plannedNepal:new Date((e.at+20700)*1000).toISOString().replace('T',' ').slice(0,19),
      direction:zone.isBuy?'BUY':'SELL',sign,orderType:levels.pendingAtCreation?'LIMIT':'MARKET',nextOpen:next.open,
      entry:levels.entry,stop:levels.stopLoss,target:levels.takeProfit,oneR:levels.entry+sign*risk,threeR:levels.entry+sign*3*risk,tp1:levels.riskFree,targetR:sign*(levels.takeProfit-levels.entry)/risk,
      risk,riskPips:levels.riskPips,multiplier:levels.zoneRiskMultiplier,cashRisk:50*levels.zoneRiskMultiplier!,
      expiresAt,zoneTarget:levels.zoneTarget,fibConfluence:goldScalpingHasFibConfluence(zone,e.at),
      zoneBottom:zone.bottom,zoneTop:zone.top,zoneStart:zone.startTime,
      zoneActivated:Math.max(zone.startTime,zone.activeFromTime??0,zone.confirmationTime??0),pattern,
      h1Structure:direction,h1LastClosed:rawSnapshot('H1',e.at).bars.at(-1)!.time,
      h1OverlapCount:h1Evidence.length,opposingEvidence,executionIndex:execution});
  }
}
fs.writeFileSync(stem+'-candidates.json',JSON.stringify({method,counters,candidates,rejected},null,2));
console.log(JSON.stringify({stage:'candidates-complete',candidates:candidates.length,counters}));

type Path='HL'|'LH';type Gap='OBSERVED_BARS'|'STRICT_GAP_STOP';
function replay(r:any,path:Path,gapPolicy:Gap,staged=true){
  let filled=r.orderType==='MARKET',filledAt:number|undefined=filled?r.plannedAt:undefined;
  let partial=false,tp1Hit=false,threeRHit=false,oneRHit=false,netR=0,remaining=1,status='OPEN_AT_END',endTime=until,gapCrossings=0;
  let partialAt:number|undefined,exitPrice:number|undefined;
  const close=(price:number,fraction:number)=>{netR+=fraction*r.sign*(price-r.entry)/r.risk;remaining-=fraction;exitPrice=price;};
  let done=false;
  const visit=(price:number,time:number,opening=false)=>{
    if(!filled){
      if(time>=r.expiresAt||!isNepalTradingTime(time)){status='CANCELLED_SESSION';endTime=Math.min(time,r.expiresAt);done=true;return;}
      if(r.sign*(price-r.target)>=-1e-9){status='CANCELLED_TARGET';endTime=time+60;done=true;return;}
      if(r.sign*(price-r.entry)>1e-9)return;
      filled=true;filledAt=time;
    }
    const stop=staged&&partial?r.entry:r.stop;
    if(r.sign*(price-stop)<=1e-9){close(opening?price:stop,remaining);status=staged&&partial?(threeRHit?'THREE_R_THEN_BE':'ONE_R_THEN_BE'):partial?'TP1_THEN_SL':'SL';endTime=time+60;done=true;return;}
    if(staged&&!partial&&r.sign*(price-r.oneR)>=-1e-9){close(r.oneR,.5);partial=true;oneRHit=true;tp1Hit=true;partialAt=time;}
    if(staged&&!threeRHit&&r.sign*(price-r.threeR)>=-1e-9){close(r.threeR,.3);threeRHit=true;}
    if(!staged&&!partial&&r.targetR>3+1e-8&&r.sign*(price-r.threeR)>=-1e-9){close(r.threeR,.5);partial=true;tp1Hit=true;threeRHit=true;partialAt=time;}
    if(r.sign*(price-r.target)>=-1e-9){tp1Hit=true;threeRHit=true;close(r.target,remaining);status='TP2';endTime=time+60;done=true;}
  };
  for(let i=r.executionIndex;i<data.M1.length&&!done;i++){
    const b=data.M1[i];if(b.time>=until)break;
    if(i>r.executionIndex&&b.time!==data.M1[i-1].time+60){
      gapCrossings++;
      if(gapPolicy==='STRICT_GAP_STOP'){status='HISTORY_GAP';endTime=until;break;}
    }
    visit(b.open,b.time,true);
    const points=path==='HL'?[b.open,b.high,b.low,b.close]:[b.open,b.low,b.high,b.close];
    for(let j=1;j<points.length&&!done;j++){
      const a=points[j-1],z=points[j];
      const levels=[r.entry,r.stop,...(staged?[r.oneR]:[]),r.threeR,r.target].filter(p=>p>=Math.min(a,z)&&p<=Math.max(a,z)).sort((x,y)=>z>=a?x-y:y-x);
      for(const p of [...levels,z]){visit(p,b.time);if(done)break;}
    }
  }
  const closed=filled&&remaining<1e-8;
  return {status,filled,filledAt,filledUTC:filledAt===undefined?undefined:iso(filledAt),
    filledNepal:filledAt===undefined?undefined:new Date((filledAt+20700)*1000).toISOString().replace('T',' ').slice(0,19),
    partial,tp1Hit,threeRHit,oneRHit,partialAt,remaining,netR,endTime,endUTC:iso(endTime),exitPrice,gapCrossings,
    grossUSD:closed?netR*r.cashRisk:undefined,cost020USD:closed?netR*r.cashRisk-.2/r.risk*r.cashRisk:undefined,
    cost050USD:closed?netR*r.cashRisk-.5/r.risk*r.cashRisk:undefined,
    realizedPartialUSD:!closed?netR*r.cashRisk:0,
    waitMinutes:filledAt===undefined?undefined:(filledAt-r.plannedAt)/60,
    holdingMinutes:closed?(endTime-filledAt!)/60:undefined};
}
function summarize(rows:any[]){
  const closed=rows.filter(r=>r.filled&&r.remaining<1e-8),wins=closed.filter(r=>r.grossUSD>1e-7),losses=closed.filter(r=>r.grossUSD< -1e-7);
  const sum=(key:string)=>closed.reduce((s,r)=>s+(r[key]??0),0);
  let equity=0,peak=0,dd=0,streak=0,maxLossStreak=0;
  for(const r of [...closed].sort((a,b)=>a.endTime-b.endTime)){equity+=r.grossUSD;peak=Math.max(peak,equity);dd=Math.max(dd,peak-equity);streak=r.grossUSD< -1e-7?streak+1:0;maxLossStreak=Math.max(maxLossStreak,streak);}
  const profit=wins.reduce((s,r)=>s+r.grossUSD,0),loss=losses.reduce((s,r)=>s-r.grossUSD,0);
  return {admitted:rows.length,filled:rows.filter(r=>r.filled).length,closed:closed.length,
    TP2:closed.filter(r=>r.status==='TP2').length,SL:closed.filter(r=>r.status==='SL').length,
    TP1ThenSL:closed.filter(r=>r.status==='TP1_THEN_SL').length,oneRThenBE:closed.filter(r=>r.status==='ONE_R_THEN_BE').length,threeRThenBE:closed.filter(r=>r.status==='THREE_R_THEN_BE').length,oneRReached:rows.filter(r=>r.oneRHit).length,threeRReached:rows.filter(r=>r.threeRHit).length,tp1Reached:rows.filter(r=>r.tp1Hit).length,
    cancelledTarget:rows.filter(r=>r.status==='CANCELLED_TARGET').length,cancelledSession:rows.filter(r=>r.status==='CANCELLED_SESSION').length,
    unresolved:rows.filter(r=>['OPEN_AT_END','HISTORY_GAP'].includes(r.status)).length,
    historyGap:rows.filter(r=>r.status==='HISTORY_GAP').length,
    wins:wins.length,losses:losses.length,flat:closed.length-wins.length-losses.length,
    winPercent:closed.length?100*wins.length/closed.length:0,grossProfitUSD:profit,grossLossUSD:loss,
    grossUSD:sum('grossUSD'),cost020USD:sum('cost020USD'),cost050USD:sum('cost050USD'),
    netR:sum('netR'),profitFactor:loss>0?profit/loss:null,maxDrawdownUSD:dd,maxLossStreak,
    averageRiskPips:closed.length?closed.reduce((s,r)=>s+r.riskPips,0)/closed.length:0,
    averageTargetR:closed.length?closed.reduce((s,r)=>s+r.targetR,0)/closed.length:0,
    averageHoldMinutes:closed.length?sum('holdingMinutes')/closed.length:0,
    bestTradeUSD:closed.length?Math.max(...closed.map(r=>r.grossUSD)):0,worstTradeUSD:closed.length?Math.min(...closed.map(r=>r.grossUSD)):0,
    gapExposedClosed:closed.filter(r=>r.gapCrossings>0).length,
    gapExposedGrossUSD:closed.filter(r=>r.gapCrossings>0).reduce((s,r)=>s+r.grossUSD,0),
    realizedPartialOpenUSD:rows.reduce((s,r)=>s+r.realizedPartialUSD,0)};
}
const output:any={method,counters,candidateCount:candidates.length,rejected,results:{},baselineResults:{}};
const sessionLabel=(r:any)=>{
  const at=r.filledAt??r.plannedAt,minute=Math.floor((at+20700)/60)%1440;
  return NEPAL_TRADING_SESSIONS.find(s=>minute>=s.startMinute&&minute<=s.endMinute)?.label??'OUTSIDE';
};
for(const staged of [false,true])for(const policy of ['OBSERVED_BARS','STRICT_GAP_STOP']as const){
  const destination=staged?output.results:output.baselineResults;
  destination[policy]={};
  for(const path of ['HL','LH']as const){
    const rows:any[]=[],skipped:any[]=[],used=new Set<string>();let busy=-Infinity;
    for(const r of candidates){
      if(r.plannedAt<busy||used.has(r.zoneKey)){skipped.push({id:r.id,reason:r.plannedAt<busy?'PORTFOLIO_OCCUPIED':'ZONE_ALREADY_USED'});continue;}
      const outcome=replay(r,path,policy,staged);busy=outcome.endTime;used.add(r.zoneKey);rows.push({...r,...outcome});
    }
    const group=(key:(r:any)=>string)=>Object.fromEntries([...new Set(rows.map(key))].sort().map(k=>[k,summarize(rows.filter(r=>key(r)===k))]));
    const groups={byConfirmationRoute:group(r=>r.confirmationRoute),byType:group(r=>r.engulfingType),byRoute:group(r=>r.route),byRouteType:group(r=>r.route+' '+r.engulfingType),
      byDirection:group(r=>r.direction),byOrderType:group(r=>r.orderType),byMonth:group(r=>(r.filledNepal??r.plannedNepal).slice(0,7)),
      byZone:group(r=>r.zoneName),byRisk:group(r=>r.cashRisk+' USD'),bySession:group(sessionLabel),
      byTargetR:group(r=>r.targetR<4?'3R to <4R':r.targetR<6?'4R to <6R':'6R or more')};
    destination[policy][path]={summary:summarize(rows),...groups,rows,skipped};
    console.log(JSON.stringify({staged,policy,path,...summarize(rows)}));
  }
  const hl=destination[policy].HL.rows,lh=destination[policy].LH.rows,map=new Map(lh.map((r:any)=>[r.id,r]));
  destination[policy].pathComparison={sameAdmitted:hl.filter((r:any)=>map.has(r.id)).length,
    differentOutcome:hl.filter((r:any)=>{const other:any=map.get(r.id);return other&&(r.status!==other.status||r.filledAt!==other.filledAt||Math.abs(r.netR-other.netR)>1e-7||r.endTime!==other.endTime);}).length,
    hlOnly:hl.filter((r:any)=>!map.has(r.id)).length,lhOnly:lh.filter((r:any)=>!hl.some((x:any)=>x.id===r.id)).length};
}
fs.writeFileSync(stem+'.json',JSON.stringify(output,null,2));
const columns=['id','plannedNepal','filledNepal','route','zoneName','engulfingType','confirmationRoute','direction','orderType','entry','stop','oneR','threeR','target','targetR','riskPips','cashRisk','fibConfluence','status','oneRHit','threeRHit','tp1Hit','partial','endUTC','grossUSD','cost020USD','cost050USD','netR','gapCrossings','waitMinutes','holdingMinutes'];
const esc=(x:any)=>{const s=String(x??'');return /[",\n\r]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;};
for(const policy of ['OBSERVED_BARS','STRICT_GAP_STOP'])for(const path of ['HL','LH']){
  const rows=output.results[policy][path].rows;
  fs.writeFileSync(stem+'-'+policy+'-'+path+'-trades.csv',columns.join(',')+'\n'+rows.map((r:any)=>columns.map(k=>esc(r[k])).join(',')).join('\n')+'\n');
}
console.log(JSON.stringify({stage:'done',seconds:Math.round((performance.now()-started)/1000),stem}));
