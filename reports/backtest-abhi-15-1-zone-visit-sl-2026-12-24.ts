import { findGoldZoneEntrySignal, matchMtfChochEvents } from '../src/services/mtf';
// Offline price research only. Imports production rules; never publishes signals or orders.
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { analyzeMarketStructure, applyTradeableZoneEngulfingFallback, hasEngulfingGeometryAt, createEngulfingPatternDetector, detectEngulfingPatternAt, isZoneEligibleForEngulfingEntry,
  isGoldZoneEntryBlocked, confirmationCandleHasDirectionalBodyStrength,
  DISABLED_HIGHER_TIMEFRAME_CONFIRMATION, type StructureCandle as Bar,
  type StructureZone, type MarketStructureResult } from '../src/services/marketStructure';
import { findGoldScalpingCandleSignal, goldScalpingEntryLevels, goldScalpingH1TrendResolver,
  goldScalpingRiskAllocation, goldScalpingHasFibConfluence, goldScalpingHigherZoneOverlap, goldScalpingOpposingTarget, goldScalpingZoneWidthPips, isGoldScalpingEntryZoneAllowed } from '../src/services/goldScalping';
import { buildAlternatingSwingFibs, buildOneHourSwingFibs } from '../src/services/swingFib';
import { applySwingFibConfluence, applyPostChochH1SwingFibConfluence } from '../src/services/swingFibConfluence';
import { buildDayFibs, selectDayFibForTime } from '../src/services/dayFib';
import { applyDayFibConfluence } from '../src/services/dayFibConfluence';
import { isNepalTradingTime, nepalTradingSessionEnd, NEPAL_TRADING_SESSIONS } from '../src/services/tradingTime';
import { selectExtremeAPlusTjl2Zones } from '../src/services/zoneConfluence';
import type { TradeTimeframe as TF } from '../src/services/tradeLevels';

const stem = 'reports/abhi-15-1-zone-visit-sl-2026-12-24';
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
  'src/services/zoneConfluence.ts','src/services/tradingTime.ts','reports/backtest-abhi-15-1-zone-visit-sl-2026-12-24.ts'];
const method = { createdUTC: new Date().toISOString(), source, sourceSHA256: sha(source),
  sourceFiles: Object.fromEntries(sourceFiles.map(p => [p,sha(p)])),
  periodNepal: '2026-09-23 00:00 inclusive through 2026-12-23 00:00 exclusive (last full Nepal day: December 22)',
  fromUTC: iso(from), untilExclusiveUTC: iso(until), selectedRiskUSD: 50, fullRiskUSD: 50, otherZoneRiskUSD: 25,
  mode: 'STAGED_1R_3R_ZONE', routes: ['M15/M1','H1/M5'], paths: ['HL','LH'], gapPolicies: ['OBSERVED_BARS','STRICT_GAP_STOP'], pendingExpiryMinutes: 240,
  riskAllocation: 'TJL2, QML grades and ISS L4 use full selected risk; other eligible zones use full risk with numerical Fib confluence, otherwise half. Extreme A+ selects lower BUY / higher SELL structural TJL2 within 50 pips; Internal zones are disabled for entries, including CHOCH retests, but valid Internal opposing zones remain targets.',
  qualification: 'Current production direct/CHOCH engulfing finder and entry/SL/risk-allocation functions. CHOCH fallback on zones wider than 100 pips, exact MTF source pair, derived-zone midpoint retest, no Fib entry filter. Closed H1 bias, 60% body, valid zone depth and existing zone opportunity guards. No separate sweep. Entry planning calls STAGED_1R_3R_ZONE with all same-timeframe opposing zones and H1 context.',
  structure: 'Rolling 1500 FULLY CLOSED native bars. Same source/confirmation mappings, higher-timeframe VIP support on BOTH zone and lower confirmation structure, structure/Swing/Day/H1-swing Fib as server; no future bars or current completed HTF extrema.',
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


const productionH1Trend=goldScalpingH1TrendResolver(data.H1),trendCache=new Map<number,ReturnType<typeof productionH1Trend>>();
const h1Trend=(at:number)=>{const key=endAt(data.H1,3600,at);if(!trendCache.has(key))trendCache.set(key,productionH1Trend(at));return trendCache.get(key)!;};


const lowerCache=new Map<string,{key:string;result:MarketStructureResult}>();
function lowerSnapshot(tf:'M1'|'M5',at:number){
  const base=rawSnapshot(tf,at),supportFrames:TF[]=tf==='M1'?['M5','M15']:['H1'];
  const supporting=supportFrames.map(timeframe=>({timeframe,snapshot:rawSnapshot(timeframe,at)}));
  const key=[base.end,...supporting.map(v=>v.snapshot.end)].join(':');
  if(lowerCache.get(tf)?.key===key)return lowerCache.get(tf)!.result;
  const result=analyzeMarketStructure(base.bars,{allowSupplyDemand:false,sourceBarSeconds:seconds[tf],
    confirmationBarSeconds:confirmation[tf],zoneVisualBars:30,
    vipSupport:supporting.map(v=>({timeframe:v.timeframe,zones:v.snapshot.result.zones}))});
  lowerCache.set(tf,{key,result});return result;
}


type SlMode='PATTERN_CONTROL'|'CURRENT_VISIT_WICKS'|'FIRST_TOUCH_WICKS';
type SetupRange={ok:true;wick:number;extremeTime:number;startTime:number;endTime:number;count:number;visitStart:number}
 |{ok:false;reason:string};
function lowerTime(bars:readonly Bar[],time:number){
 let lo=0,hi=bars.length;while(lo<hi){const mid=(lo+hi)>>>1;if(bars[mid].time<time)lo=mid+1;else hi=mid;}return lo;
}
function findSetupRange(bars:readonly Bar[],zone:StructureZone,signalAt:number,patternStart:number,mode:SlMode):SetupRange{
 const validFrom=Math.max(zone.startTime+60,zone.activeFromTime??zone.startTime,zone.confirmationTime??zone.startTime);
 const begin=lowerTime(bars,validFrom),end=lowerTime(bars,signalAt),patternIndex=lowerTime(bars,patternStart);
 if(bars[end]?.time!==signalAt||bars[patternIndex]?.time!==patternStart)return{ok:false,reason:'SL_RANGE_HISTORY_UNAVAILABLE'};
 let visitIndex:number|undefined,knownReset=bars[begin]?.time===validFrom,visitKnown=false;
 let unknownCause=knownReset?'':'SL_RANGE_LEFT_CENSORED';
 for(let i=begin;i<=end;i++){
  const b=bars[i];
  if(b.complete===false)return{ok:false,reason:'SL_RANGE_FORMING_CANDLE'};
  if(i>begin&&b.time!==bars[i-1].time+60){knownReset=false;visitKnown=false;unknownCause='SL_RANGE_HISTORY_GAP';}
  const away=zone.isBuy?b.low>zone.top:b.high<zone.bottom;
  // The engulfing formation itself is never cut into different visits.
  if(mode==='CURRENT_VISIT_WICKS'&&away&&b.time<patternStart){visitIndex=undefined;knownReset=true;visitKnown=false;unknownCause='';continue;}
  const touches=b.low<=zone.top&&b.high>=zone.bottom;
  if(visitIndex===undefined&&touches){visitIndex=i;visitKnown=knownReset;}
 }
 if(visitIndex===undefined)return{ok:false,reason:'SL_RANGE_NO_OBSERVED_VISIT'};
 if(!visitKnown)return{ok:false,reason:unknownCause||'SL_RANGE_LEFT_CENSORED'};
 const start=Math.min(visitIndex,patternIndex);
 let extreme=bars[start];
 for(let i=start;i<=end;i++){
  const b=bars[i];
  if(i>start&&b.time!==bars[i-1].time+60)return{ok:false,reason:'SL_RANGE_HISTORY_GAP'};
  if(zone.isBuy?b.low<extreme.low:b.high>extreme.high)extreme=b;
 }
 return{ok:true,wick:zone.isBuy?extreme.low:extreme.high,extremeTime:extreme.time,
  startTime:bars[start].time,endTime:signalAt,count:end-start+1,visitStart:bars[visitIndex].time};
}
// Focused range checks cover arbitrary wick candles, stop-side overshoots,
// fresh visits, complete-pattern coverage, and missing historical evidence.
const testBar=(time:number,high:number,low:number):Bar=>({time,open:(high+low)/2,close:(high+low)/2,high,low,complete:true});
const testZone={startTime:-60,activeFromTime:0,bottom:100,top:105,isBuy:false} as StructureZone;
const arbitrary=[testBar(0,110,100),testBar(60,118,106),testBar(120,111,99)];
const sellRange=findSetupRange(arbitrary,testZone,120,120,'CURRENT_VISIT_WICKS');
assert.ok(sellRange.ok);if(sellRange.ok){assert.equal(sellRange.wick,118);assert.equal(sellRange.extremeTime,60);}
const mirrored=arbitrary.map(b=>({...b,open:200-b.open,close:200-b.close,high:200-b.low,low:200-b.high}));
const buyRange=findSetupRange(mirrored,{...testZone,isBuy:true,bottom:95,top:100},120,120,'CURRENT_VISIT_WICKS');
assert.ok(buyRange.ok);if(buyRange.ok)assert.equal(buyRange.wick,82);
const retap=[testBar(0,118,102),testBar(60,99,96),testBar(120,108,101),testBar(180,107,98)];
const freshRange=findSetupRange(retap,testZone,180,120,'CURRENT_VISIT_WICKS');
const firstRange=findSetupRange(retap,testZone,180,120,'FIRST_TOUCH_WICKS');
assert.ok(freshRange.ok&&firstRange.ok);if(freshRange.ok&&firstRange.ok){assert.equal(freshRange.wick,108);assert.equal(firstRange.wick,118);}
assert.equal(findSetupRange([arbitrary[0],arbitrary[2]],testZone,120,120,'CURRENT_VISIT_WICKS').ok,false);
assert.equal(findSetupRange(arbitrary,{...testZone,startTime:-1200,activeFromTime:-600},120,120,'CURRENT_VISIT_WICKS').ok,false);
assert.equal(findSetupRange([...arbitrary,testBar(180,999,0)],testZone,120,120,'CURRENT_VISIT_WICKS').ok,true);
if(process.argv.includes('--self-test')){console.log('PASS: arbitrary wick, BUY/SELL symmetry, stop-side overshoot, retap reset, first-touch sensitivity, gap/censoring and no future bars.');process.exit(0);}
const events:Array<{tf:'M15'|'H1';lower:'M1'|'M5';index:number;at:number;eligible:boolean;rawType?:string}>=[];
for(const [tf,lower]of[['M15','M1']]as const){
 const bars=data[lower],step=seconds[lower];
 for(let i=1500;i<bars.length-1;i++){
  const b=bars[i],at=b.time+step;if(at<from-7*86400||at>=until)continue;
  const local=bars.slice(i-9,i+1),rawPattern=detectEngulfingPatternAt(local,local.length-1,10,local.map(()=>true));
  const eligible=bars[i+1].time===at&&isNepalTradingTime(at)&&b.high>b.low
   &&Math.abs(b.close-b.open)/(b.high-b.low)+1e-9>=.6&&confirmationCandleHasDirectionalBodyStrength(b)&&!!rawPattern;
  if(at<from&&!eligible)continue;
  events.push({tf,lower,index:i,at,eligible,rawType:rawPattern?.type});
 }
}
events.sort((a,b)=>a.at-b.at||(a.tf==='H1'?-1:1));
console.log(JSON.stringify({stage:'events',allClosedBars:events.length,entryGeometryEvents:events.filter(e=>e.eligible).length}));


const states=Object.fromEntries((['PATTERN_CONTROL','CURRENT_VISIT_WICKS','FIRST_TOUCH_WICKS'] as SlMode[]).map(mode=>[mode,
 {first:new Set<string>(),candidates:[] as any[],counters:{} as Record<string,number>,rejected:[] as any[]}])) as Record<SlMode,any>;
const add=(counts:Record<string,number>,reason:string)=>{counts[reason]=(counts[reason]??0)+1;};
const eligibleEvents=events.filter(e=>e.eligible),started=performance.now();
for(let n=0;n<eligibleEvents.length;n++){
 if(n%200===0)console.log(JSON.stringify({stage:'qualification',done:n,total:eligibleEvents.length,
  candidates:Object.fromEntries(Object.entries(states).map(([k,v])=>[k,v.candidates.length])),seconds:Math.round((performance.now()-started)/1000)}));
 const e=eligibleEvents[n],lower=data[e.lower],b=lower[e.index],direction=b.close>b.open?'bullish':'bearish';
 if(h1Trend(e.at)!==direction)continue;
 const snap=zonesAt(e.tf,e.at),h1Zones=zonesAt('H1',e.at).zones,history=lower.slice(e.index-1499,e.index+1);
 const extreme=selectExtremeAPlusTjl2Zones(snap.zones,.1).blockedZoneIds;
 const confirmationStructure=lowerSnapshot(e.lower,e.at);
 for(const slMode of ['PATTERN_CONTROL','CURRENT_VISIT_WICKS','FIRST_TOUCH_WICKS'] as SlMode[]){
  const {first,candidates,counters,rejected}=states[slMode];
  const count=(key:string)=>{counters[key]=(counters[key]??0)+1;};
  const reject=(reason:string,event:any,z:any,type?:string)=>{count(reason);rejected.push({reason,time:event.at,zoneId:z.id,zoneName:z.name,direction:z.isBuy?'BUY':'SELL',engulfingType:type});};
 for(const zone of [...snap.zones].sort((a,b)=>a.id.localeCompare(b.id))){
  const key=e.tf+':'+zone.id,rec=undefined as any;
  if(first.has(key)||zone.isBuy!==(direction==='bullish'))continue;
  if(!isGoldScalpingEntryZoneAllowed(zone)){count('INTERNAL_ENTRY_DISABLED_SCAN');continue;}
  if(extreme.has(zone.id)){count('EXTREME_TJL2_BLOCKED_SCAN');continue;}
  const signal=findGoldZoneEntrySignal(zone,e.tf,history,confirmationStructure.zones,h1Trend,snap.zones);
  if(!signal){
   if(rec&&rec.sessionTouchBars&&isZoneEligibleForEngulfingEntry(zone)&&goldScalpingZoneWidthPips(zone)>100){
    const matched=matchMtfChochEvents(history,confirmationStructure.zones,[zone],false,false).find(v=>v.chochSequence===1&&v.higherTimeframeTouch.sourcePairOverlaps);
    const reason=!matched?'NO_MATCHED_FIRST_CHOCH_PAIR':!history.some(c=>c.time===matched.event.time)?'CHOCH_BREAK_OUTSIDE_LOADED_HISTORY'
     :matched.event.zones.every(z=>!isGoldScalpingEntryZoneAllowed(z))?'INTERNAL_CHOCH_RETEST_DISABLED':'CHOCH_WAITING_FOR_VALID_RETEST_ENGULFING';
    add(rec.chochReasons,reason);
   }
   continue;
  }
  if(signal.time!==b.time){first.add(key);reject('EARLIER_FIRST_CONFIRMATION',e,zone,signal.type);continue;}
  first.add(key);if(rec){rec.firstQualifiedSignal=signal.time;rec.confirmationRoute=signal.choch?'MTF_CHOCH':'DIRECT';}
  if(isGoldZoneEntryBlocked(zone,snap.bars,e.tf,.1,signal.time)){reject('ZONE_OPPORTUNITY_GUARD',e,zone,signal.type);continue;}
  if(goldScalpingHigherZoneOverlap(zone,e.tf,h1Zones,e.at)){reject('H1_OVERLAP_PRIORITY',e,zone,signal.type);continue;}
  const next=lower[e.index+1],pattern=history.slice(-signal.candleCount),sign=zone.isBuy?1:-1;
  const patternWick=zone.isBuy?Math.min(...pattern.map(c=>c.low)):Math.max(...pattern.map(c=>c.high));
  const slRange:SetupRange=slMode==='PATTERN_CONTROL'?{ok:true,wick:patternWick,extremeTime:pattern.find(c=>zone.isBuy?c.low===patternWick:c.high===patternWick)!.time,
    startTime:pattern[0].time,endTime:signal.time,count:pattern.length,visitStart:pattern[0].time}
    :findSetupRange(data.M1,zone,signal.time,pattern[0].time,slMode);
  if(slRange.ok===false){reject(slRange.reason,e,zone,signal.type);continue;}
  const wick=slRange.wick;
  const stop=wick-sign*(e.lower==='M1'?.5:.8),openRisk=sign*(next.open-stop);
  if(!(openRisk>0)){reject('INVALID_OPEN_STOP',e,zone,signal.type);continue;}
  const entry=stop+sign*Math.min(openRisk,5),target=goldScalpingOpposingTarget(zone,e.tf,snap.zones,entry,e.at);
  if(!target){reject('NO_OPPOSING_TARGET',e,zone,signal.type);continue;}
  if(sign*(target.price-entry)+1e-8<3*sign*(entry-stop)){reject('OPPOSING_ZONE_UNDER_3R',e,zone,signal.type);continue;}
  const pending=openRisk>5+1e-9;
  if(pending&&sign*(next.open-target.price)>=-1e-9){reject('INVALID_OR_TARGET_PASSED_AT_PLAN',e,zone,signal.type);continue;}
  const levels=slMode==='PATTERN_CONTROL'?goldScalpingEntryLevels(zone,e.tf,[...history,{...next,high:next.open,low:next.open,close:next.open,volume:0,complete:false}],signal,
   'STAGED_1R_3R_ZONE',{opposingZones:snap.zones,h1Zones}):{
    entry,stopLoss:stop,takeProfit:target.price,zoneTarget:target,pendingAtCreation:pending,status:pending?'pending':'active',
    riskPips:Math.round(Math.abs(entry-stop)*1000)/100,
    zoneRiskMultiplier:goldScalpingRiskAllocation(zone,e.at),riskFree:entry+sign*Math.abs(entry-stop)};
  if(!levels||levels.status==='closed'){reject('INVALID_OR_TARGET_PASSED_AT_PLAN',e,zone,signal.type);continue;}
  if(e.at<from){count('PREPERIOD_FIRST_SIGNAL');continue;}
  const execution=endAt(data.M1,60,e.at);if(data.M1[execution]?.time!==e.at){reject('MISSING_ENTRY_MINUTE',e,zone,signal.type);continue;}
  const risk=Math.abs(levels.entry-levels.stopLoss),expiresAt=Math.min(e.at+240*60,nepalTradingSessionEnd(e.at)!);
  assert.ok(risk<=5+1e-8&&levels.zoneTarget);
  const h1Evidence=h1Zones.filter(z=>z.active&&z.status==='valid'&&Math.max(z.startTime,z.activeFromTime??0,z.confirmationTime??0)<=e.at&&z.bottom<=zone.top&&z.top>=zone.bottom);
  const opposingEvidence=snap.zones.filter(z=>z.active&&z.status==='valid'&&z.isBuy!==zone.isBuy&&Math.max(z.startTime,z.activeFromTime??0,z.confirmationTime??0)<=e.at)
   .map(z=>({id:z.id,bottom:z.bottom,top:z.top,isBuy:z.isBuy,startTime:z.startTime,activeFromTime:z.activeFromTime,confirmationTime:z.confirmationTime}));
  let previousRawLowerMiss=false;
  if(signal.choch){const old=findGoldZoneEntrySignal(zone,e.tf,history,rawSnapshot(e.lower,e.at).result.zones,h1Trend,snap.zones);previousRawLowerMiss=old?.time!==signal.time||!old.choch;}
  candidates.push({id:key+':'+e.at,zoneKey:key,zoneName:zone.name,zoneCategory:zone.category,
   route:e.tf+'/'+e.lower,zoneTimeframe:e.tf,confirmationTimeframe:e.lower,engulfingType:signal.type,confirmationRoute:signal.choch?'MTF_CHOCH':'DIRECT',choch:signal.choch,previousRawLowerMiss,
   signalAt:signal.time,plannedAt:e.at,plannedUTC:iso(e.at),plannedNepal:new Date((e.at+20700)*1000).toISOString().replace('T',' ').slice(0,19),
   direction:zone.isBuy?'BUY':'SELL',sign,orderType:levels.pendingAtCreation?'LIMIT':'MARKET',nextOpen:next.open,
   entry:levels.entry,stop:levels.stopLoss,target:levels.takeProfit,oneR:levels.entry+sign*risk,threeR:levels.entry+sign*3*risk,tp1:levels.riskFree,targetR:sign*(levels.takeProfit-levels.entry)/risk,
   risk,riskPips:levels.riskPips,multiplier:levels.zoneRiskMultiplier,cashRisk:50*levels.zoneRiskMultiplier!,expiresAt,zoneTarget:levels.zoneTarget,fibConfluence:goldScalpingHasFibConfluence(zone,e.at),
   zoneBottom:zone.bottom,zoneTop:zone.top,zoneStart:zone.startTime,zoneActivated:Math.max(zone.startTime,zone.activeFromTime??0,zone.confirmationTime??0),pattern,
   slMode,slRange,originalPatternWick:patternWick,originalPatternStop:patternWick-sign*.5,h1Structure:direction,h1LastClosed:rawSnapshot('H1',e.at).bars.at(-1)!.time,h1OverlapCount:h1Evidence.length,opposingEvidence,executionIndex:execution});
  if(rec)rec.candidateId=candidates.at(-1).id;
 }
 }
}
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

const controlStudy=JSON.parse(fs.readFileSync('reports/abhi-15-1-follow-h1-internal-2026-12-24.json','utf8'));
assert.deepEqual(states.PATTERN_CONTROL.candidates.map((r:any)=>r.id),controlStudy.candidatesByMode.MAIN.map((r:any)=>r.id),
 'Original stop control must reproduce the fresh current-rule candidate set');
function resultSummary(rows:any[]){
 const cash=summarize(rows);
 return{...cash,cashPositiveTrades:cash.wins,cashNegativeTrades:cash.losses,
  wins:cash.TP2,losses:cash.SL,RF:cash.oneRThenBE+cash.threeRThenBE,
  winPercent:cash.closed?100*cash.TP2/cash.closed:0,
  classification:'TP2=win; full SL=loss; final RF/BE=neutral. Cash proceeds are reported separately.'};
}
const runs:any={};
for(const policy of ['OBSERVED_BARS','STRICT_GAP_STOP'] as const){
 runs[policy]={};
 for(const path of ['HL','LH'] as const){
  runs[policy][path]={};
  for(const slMode of ['PATTERN_CONTROL','CURRENT_VISIT_WICKS','FIRST_TOUCH_WICKS'] as SlMode[]){
   const rows:any[]=[],used=new Set<string>();let busy=-Infinity;
   for(const r of states[slMode].candidates){
    if(r.plannedAt<busy||used.has(r.zoneKey))continue;
    const outcome=replay(r,path,policy,true);busy=outcome.endTime;used.add(r.zoneKey);rows.push({...r,...outcome});
   }
   if(slMode==='PATTERN_CONTROL'){
    const expected=controlStudy.runs[policy][path].MAIN.rows;
    assert.deepEqual(rows.map(r=>r.id),expected.map((r:any)=>r.id));
    for(let i=0;i<rows.length;i++){
     for(const key of ['status','filledAt','endTime'])assert.equal(rows[i][key],expected[i][key]);
     assert.ok(Math.abs(rows[i].netR-expected[i].netR)<1e-8);
    }
   }
   for(const r of rows){assert.ok(r.riskPips<=50+1e-8);assert.ok(r.slRange.endTime<=r.signalAt);
    if(slMode!=='PATTERN_CONTROL')assert.ok(r.sign*(r.originalPatternStop-r.stop)>=-1e-8,'Range stop cannot cut off a pattern wick');}
   runs[policy][path][slMode]={candidateCount:states[slMode].candidates.length,summary:resultSummary(rows),rows};
  }
 }
}
const experiment={...method,routes:['M15/M1'],
 qualification:'Fresh independent candidate qualification for original pattern-wick SL and corrected current-zone-visit wick SL. Same production M15 zones, M1 engulfing/CHoCH confirmations, H1 MAIN direction, H1 overlap priority, risk allocation, session and opposing-zone target rules.',
 stopVariants:{PATTERN_CONTROL:'Original production highest/lowest wick across T1/T2/T3 pattern candles only.',
 CURRENT_VISIT_WICKS:'Start at first observed M1 touch of the current active M15 zone visit. A full M1 candle below a sell zone / above a buy zone before the engulfing formation resets the visit. Include stop-side overshoots. End at completed confirmation. Always retain every engulfing-pattern candle too.',
 FIRST_TOUCH_WICKS:'Sensitivity only: keep every candle from the first observed zone touch since activation, without visit resets. Require observation of activation and continuous range history; otherwise mark unknown rather than invent earlier prices.'},
 stopBufferPips:5,maximumTotalStopPips:50,
 rangeEvidence:'Any candle may supply the extreme, regardless of color or HH/HL/LH/LL/engulfing label. Exact range start/end and wick timestamp are saved. No future candle is used.',
 capRule:'Keep the wick-based SL fixed. If next-open risk exceeds 50 pips including buffer, move the LIMIT entry to exactly 50 pips from that stop. Recalculate the nearest opposing target, minimum 3R clearance, cash sizing and pending validity.',
 missingRange:'Current-visit history crossing a missing M1 bar is unknown unless a later complete approach-side candle resets it before a new visit. Left-censored first-touch sensitivity is reported as unknown/rejected.',
 classification:'RF is neither win nor loss. Wins are TP2 only; losses are full SL only. Actual cash proceeds remain separate and use the same prior staged partial-exit assumptions.',
 controlVerification:'Original-stop control exactly reproduces all main-H1 qualified candidates, admitted rows, fills, exit times, outcomes and R on both paths and both gap policies.',
 scope:'Offline SL-only comparison. No protected source, live settings, trade orders or dashboard behavior changed. Range boundary is a research definition pending user preference.',
 limitations:'Small sample; no independent holdout or significance claim. Gross P/L before actual costs, using $50 full/$25 half risk and fractional lot sizing. Opposing targets and partial exits are unchanged from the prior backtest.'};
const output={method:experiment,runs,candidatesByMode:Object.fromEntries(Object.entries(states).map(([k,v])=>[k,v.candidates])),
 countersByMode:Object.fromEntries(Object.entries(states).map(([k,v])=>[k,v.counters])),
 rejectedByMode:Object.fromEntries(Object.entries(states).map(([k,v])=>[k,v.rejected]))};
fs.writeFileSync(stem+'.json',JSON.stringify(output,null,2));
fs.writeFileSync(stem+'-plan.json',JSON.stringify(experiment,null,2));
const allRows=(['PATTERN_CONTROL','CURRENT_VISIT_WICKS','FIRST_TOUCH_WICKS'] as SlMode[]).flatMap(mode=>runs.OBSERVED_BARS.HL[mode].rows);
const columns=['slMode','plannedNepal','direction','zoneName','engulfingType','orderType','entry','stop','originalPatternStop','riskPips','oneR','threeR','target','status','netR','grossUSD','cost020USD','filledAt','endTime','id'];
const esc=(v:any)=>'"'+String(v??'').replaceAll('"','""')+'"';
fs.writeFileSync(stem+'-trades.csv',columns.join(',')+'\n'+allRows.map((r:any)=>columns.map(k=>esc(r[k])).join(',')).join('\n')+'\n');
const oldById=new Map(runs.OBSERVED_BARS.HL.PATTERN_CONTROL.rows.map((r:any)=>[r.id,r]));
const comparisons=runs.OBSERVED_BARS.HL.CURRENT_VISIT_WICKS.rows.map((r:any)=>{
 const old:any=oldById.get(r.id);
 return{id:r.id,plannedNepal:r.plannedNepal,direction:r.direction,zoneName:r.zoneName,
  oldEntry:old?.entry,newEntry:r.entry,oldStop:old?.stop,newStop:r.stop,range:r.slRange,
  oldOutcome:old?.status,newOutcome:r.status,oldGrossUSD:old?.grossUSD,newGrossUSD:r.grossUSD};});
(output as any).comparisons=comparisons;
fs.writeFileSync(stem+'.json',JSON.stringify(output,null,2));
let md='# Abhi 15/1 Stratgy: complete zone-visit wick SL\n\n';
md+='XAUUSD, September 23–December 22, 2026 (Nepal dates). H1 MAIN direction, M15 zones and M1 confirmation retained. Compare original pattern-only wick SL with extreme wick across the current M15-zone visit. Five-pip buffer included within the 50-pip total cap.\n\n';
md+='| Stop rule | Candidates | Closed | TP2 wins | SL losses | RF neutral | Unfilled | Gross cash proceeds | Closed drawdown |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|\n';
for(const mode of ['PATTERN_CONTROL','CURRENT_VISIT_WICKS','FIRST_TOUCH_WICKS'] as SlMode[]){
 const r=runs.OBSERVED_BARS.HL[mode],s=r.summary;
 md+=`| ${mode} | ${r.candidateCount} | ${s.closed} | ${s.wins} | ${s.losses} | ${s.RF} | ${s.admitted-s.filled} | $${s.grossUSD.toFixed(2)} | $${s.maxDrawdownUSD.toFixed(2)} |\n`;
}
md+='\nRF is neither win nor loss. Cash proceeds are separate and retain the original partial-profit assumptions (50% at 1R, 30% at 3R, 20% at final zone). Initial setup risk $50/$25, no compounding, before actual costs.\n\n';
md+='## Range definition\n\n- Current visit begins at a touch after activation. Before the engulfing formation, a full candle below a sell zone or above a buy zone ends that visit; a new touch starts a fresh range. Excursions above sell zones / below buy zones remain included.\n';
md+='- End at the completed M1 confirmation. All engulfing-pattern candles are retained even if the first one precedes the touch. Any candle can supply the SL wick.\n';
md+='- First-touch-without-reset is a separate sensitivity, not a selected improvement. Missing earlier history is not reconstructed.\n\n';
md+='## Current-visit SL trade comparison\n\n| Confirmation Nepal | Side | Zone | Old stop | New stop | Old entry | New entry | Old outcome | New outcome |\n|---|---|---|---:|---:|---:|---:|---|---|\n';
for(const r of comparisons)md+=`| ${r.plannedNepal} | ${r.direction} | ${r.zoneName} | ${r.oldStop??'new candidate'} | ${r.newStop} | ${r.oldEntry??'—'} | ${r.newEntry} | ${r.oldOutcome??'not admitted'} | ${r.newOutcome} |\n`;
md+='\n## Audit and limits\n\n- Original control reproduces the fresh audited main-H1 baseline on both OHLC paths and both gap policies. Each stop rule has independent qualification and chronological scheduling.\n';
md+='- New SL stays outside all pattern wicks; every entry/SL distance is at most 50 pips including the buffer. Limit entries, targets, risk sizing and minimum target clearance are recalculated.\n';
md+='- Range gaps and left-censoring are rejected as unknown rather than treated as complete observations. Full evidence and rejected counts are in JSON.\n';
md+='- Small sample, no independent holdout, actual spreads/commissions/slippage/volume steps and all live guards not reconstructed. No protected source or live settings changed.\n';
fs.writeFileSync(stem+'.md',md);
console.log(JSON.stringify({stage:'done',seconds:Math.round((performance.now()-started)/1000),comparisons:Object.fromEntries(Object.entries(runs.OBSERVED_BARS.HL).map(([k,r]:[string,any])=>[k,r.summary])),counters:output.countersByMode,report:stem+'.md'}));

