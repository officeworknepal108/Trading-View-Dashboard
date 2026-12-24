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
  goldScalpingHasFibConfluence, goldScalpingHigherZoneOverlap, goldScalpingOpposingTarget, goldScalpingZoneWidthPips, isGoldScalpingEntryZoneAllowed } from '../src/services/goldScalping';
import { buildAlternatingSwingFibs, buildOneHourSwingFibs } from '../src/services/swingFib';
import { applySwingFibConfluence, applyPostChochH1SwingFibConfluence } from '../src/services/swingFibConfluence';
import { buildDayFibs, selectDayFibForTime } from '../src/services/dayFib';
import { applyDayFibConfluence } from '../src/services/dayFibConfluence';
import { isNepalTradingTime, nepalTradingSessionEnd, NEPAL_TRADING_SESSIONS } from '../src/services/tradingTime';
import { selectExtremeAPlusTjl2Zones } from '../src/services/zoneConfluence';
import type { TradeTimeframe as TF } from '../src/services/tradeLevels';

const stem = 'reports/abhi-15-1-follow-h1-internal-2026-12-24';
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
  'src/services/zoneConfluence.ts','src/services/tradingTime.ts','reports/backtest-abhi-15-1-follow-h1-internal-2026-12-24.ts'];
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

type BiasMode = 'MAIN' | 'INTERNAL_ONLY' | 'INTERNAL_WITH_MAIN_FALLBACK';
let activeBiasMode: BiasMode = 'MAIN';
const h1ContextCache = new Map<number, any>();
function h1Context(at: number) {
 const end = endAt(data.H1, 3600, at);
 if (h1ContextCache.has(end)) return h1ContextCache.get(end)!;
 const snap = rawSnapshot('H1', at), result = snap.result;
 assert.ok(snap.bars.every(b => b.complete !== false && b.time + 3600 <= at));
 const external = [...result.lines.filter(l => l.type === 'choch').map(l => l.toTime),
  ...result.zones.filter(z => z.category !== 'internal').flatMap(z => [z.chochTime, z.doubleChochTime])]
  .filter((t): t is number => t !== undefined && t + 3600 <= at);
 const resetAt = external.length ? Math.max(...external) : undefined;
 const events = result.lines.filter(l => l.type === 'internal-choch' || l.type === 'internal-bos')
  .map(l => ({ time: l.toTime, direction: l.direction, source: l.label ?? l.type }));
 for (const z of result.zones) {
  if (z.category === 'internal') {
   const t = z.doubleChochTime ?? z.chochTime;
   if (t !== undefined) events.push({ time: t, direction: z.isBuy ? 'bullish' : 'bearish', source: z.name });
  }
  if (z.category === 'iss' && z.issCompletionTime !== undefined && z.issDirection)
   events.push({ time: z.issCompletionTime, direction: z.issDirection, source: 'ISS completion' });
 }
 const active = events.filter(e => e.time + 3600 <= at && (resetAt === undefined || e.time > resetAt));
 const latest = active.length ? Math.max(...active.map(e => e.time)) : undefined;
 const evidence = active.filter(e => e.time === latest), directions = [...new Set(evidence.map(e => e.direction))];
 const internal = directions.length === 1 ? directions[0] : 'neutral';
 const value = { main: result.trend, internal, state: directions.length > 1 ? 'ambiguous' : directions.length ? 'known' : 'unknown',
  latest, resetAt, evidence, lastClosed: snap.bars.at(-1)!.time };
 assert.equal(value.main, h1Trend(at));
 h1ContextCache.set(end, value); return value;
}
const selectedH1Trend = (at: number): 'bullish' | 'bearish' | 'neutral' => {
 const context = h1Context(at);
 return activeBiasMode === 'MAIN' ? context.main : context.internal !== 'neutral' ? context.internal
  : activeBiasMode === 'INTERNAL_WITH_MAIN_FALLBACK' ? context.main : 'neutral';
};
const states = Object.fromEntries((['MAIN','INTERNAL_ONLY','INTERNAL_WITH_MAIN_FALLBACK'] as BiasMode[]).map(mode => [mode,
 { first: new Set<string>(), candidates: [] as any[], counters: {} as Record<string,number>, rejected: [] as any[] }])) as Record<BiasMode, any>;
const add = (counts:Record<string,number>,reason:string) => { counts[reason]=(counts[reason]??0)+1; };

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

const eligibleEvents=events.filter(e=>e.eligible);
const started=performance.now();
for(let n=0;n<eligibleEvents.length;n++){
 if(n%200===0)console.log(JSON.stringify({stage:'qualification',done:n,total:eligibleEvents.length,
  candidates:Object.fromEntries(Object.entries(states).map(([k,v])=>[k,v.candidates.length])),seconds:Math.round((performance.now()-started)/1000)}));
 const e=eligibleEvents[n],lower=data[e.lower],b=lower[e.index],direction=b.close>b.open?'bullish':'bearish';
 const snap=zonesAt(e.tf,e.at),h1Zones=zonesAt('H1',e.at).zones,history=lower.slice(e.index-1499,e.index+1);
 const extreme=selectExtremeAPlusTjl2Zones(snap.zones,.1).blockedZoneIds,context=h1Context(e.at);
 const confirmationStructure=lowerSnapshot(e.lower,e.at);
 for(const biasMode of ['MAIN','INTERNAL_ONLY','INTERNAL_WITH_MAIN_FALLBACK'] as BiasMode[]){
  activeBiasMode=biasMode;
  const {first,candidates,counters,rejected}=states[biasMode];
  const count=(key:string)=>{counters[key]=(counters[key]??0)+1;};
  const reject=(reason:string,event:any,z:any,type?:string)=>{count(reason);rejected.push({reason,time:event.at,zoneId:z.id,zoneName:z.name,direction:z.isBuy?'BUY':'SELL',engulfingType:type});};
  if(selectedH1Trend(e.at)!==direction){count('SELECTED_H1_DIRECTION_DISAGREES');continue;}
 for(const zone of [...snap.zones].sort((a,b)=>a.id.localeCompare(b.id))){
  const key=e.tf+':'+zone.id,rec=undefined as any;
  if(first.has(key)||zone.isBuy!==(direction==='bullish'))continue;
  if(!isGoldScalpingEntryZoneAllowed(zone)){count('INTERNAL_ENTRY_DISABLED_SCAN');continue;}
  if(extreme.has(zone.id)){count('EXTREME_TJL2_BLOCKED_SCAN');continue;}
  const signal=findGoldZoneEntrySignal(zone,e.tf,history,confirmationStructure.zones,selectedH1Trend,snap.zones);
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
  const wick=zone.isBuy?Math.min(...pattern.map(c=>c.low)):Math.max(...pattern.map(c=>c.high));
  const stop=wick-sign*(e.lower==='M1'?.5:.8),openRisk=sign*(next.open-stop);
  if(!(openRisk>0)){reject('INVALID_OPEN_STOP',e,zone,signal.type);continue;}
  const entry=stop+sign*Math.min(openRisk,5),target=goldScalpingOpposingTarget(zone,e.tf,snap.zones,entry,e.at);
  if(!target){reject('NO_OPPOSING_TARGET',e,zone,signal.type);continue;}
  if(sign*(target.price-entry)+1e-8<3*sign*(entry-stop)){reject('OPPOSING_ZONE_UNDER_3R',e,zone,signal.type);continue;}
  const levels=goldScalpingEntryLevels(zone,e.tf,[...history,{...next,high:next.open,low:next.open,close:next.open,volume:0,complete:false}],signal,
   'STAGED_1R_3R_ZONE',{opposingZones:snap.zones,h1Zones});
  if(!levels||levels.status==='closed'){reject('INVALID_OR_TARGET_PASSED_AT_PLAN',e,zone,signal.type);continue;}
  if(e.at<from){count('PREPERIOD_FIRST_SIGNAL');continue;}
  const execution=endAt(data.M1,60,e.at);if(data.M1[execution]?.time!==e.at){reject('MISSING_ENTRY_MINUTE',e,zone,signal.type);continue;}
  const risk=Math.abs(levels.entry-levels.stopLoss),expiresAt=Math.min(e.at+240*60,nepalTradingSessionEnd(e.at)!);
  assert.ok(risk<=5+1e-8&&levels.zoneTarget);
  const h1Evidence=h1Zones.filter(z=>z.active&&z.status==='valid'&&Math.max(z.startTime,z.activeFromTime??0,z.confirmationTime??0)<=e.at&&z.bottom<=zone.top&&z.top>=zone.bottom);
  const opposingEvidence=snap.zones.filter(z=>z.active&&z.status==='valid'&&z.isBuy!==zone.isBuy&&Math.max(z.startTime,z.activeFromTime??0,z.confirmationTime??0)<=e.at)
   .map(z=>({id:z.id,bottom:z.bottom,top:z.top,isBuy:z.isBuy,startTime:z.startTime,activeFromTime:z.activeFromTime,confirmationTime:z.confirmationTime}));
  let previousRawLowerMiss=false;
  if(signal.choch){const old=findGoldZoneEntrySignal(zone,e.tf,history,rawSnapshot(e.lower,e.at).result.zones,selectedH1Trend,snap.zones);previousRawLowerMiss=old?.time!==signal.time||!old.choch;}
  candidates.push({id:key+':'+e.at,zoneKey:key,zoneName:zone.name,zoneCategory:zone.category,
   route:e.tf+'/'+e.lower,zoneTimeframe:e.tf,confirmationTimeframe:e.lower,engulfingType:signal.type,confirmationRoute:signal.choch?'MTF_CHOCH':'DIRECT',choch:signal.choch,previousRawLowerMiss,
   signalAt:signal.time,plannedAt:e.at,plannedUTC:iso(e.at),plannedNepal:new Date((e.at+20700)*1000).toISOString().replace('T',' ').slice(0,19),
   direction:zone.isBuy?'BUY':'SELL',sign,orderType:levels.pendingAtCreation?'LIMIT':'MARKET',nextOpen:next.open,
   entry:levels.entry,stop:levels.stopLoss,target:levels.takeProfit,oneR:levels.entry+sign*risk,threeR:levels.entry+sign*3*risk,tp1:levels.riskFree,targetR:sign*(levels.takeProfit-levels.entry)/risk,
   risk,riskPips:levels.riskPips,multiplier:levels.zoneRiskMultiplier,cashRisk:50*levels.zoneRiskMultiplier!,expiresAt,zoneTarget:levels.zoneTarget,fibConfluence:goldScalpingHasFibConfluence(zone,e.at),
   zoneBottom:zone.bottom,zoneTop:zone.top,zoneStart:zone.startTime,zoneActivated:Math.max(zone.startTime,zone.activeFromTime??0,zone.confirmationTime??0),pattern,
   biasMode,mainH1:context.main,internalH1:context.internal,internalEvidence:context.evidence,h1Structure:direction,h1LastClosed:rawSnapshot('H1',e.at).bars.at(-1)!.time,h1OverlapCount:h1Evidence.length,opposingEvidence,executionIndex:execution});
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

const saved = JSON.parse(fs.readFileSync('reports/abhi-15-1-current-qualification-2026-12-24-candidates.json','utf8'));
assert.deepEqual(states.MAIN.candidates.map((r:any)=>r.id),saved.candidates.filter((r:any)=>r.route==='M15/M1').map((r:any)=>r.id),
 'Main-H1 control must reproduce all 11 fresh M15/M1 qualified candidates');
const previous = JSON.parse(fs.readFileSync('reports/abhi-15-1-h1-internal-2026-12-24.json','utf8'));
const runs:any={};
for(const policy of ['OBSERVED_BARS','STRICT_GAP_STOP'] as const){
 runs[policy]={};
 for(const path of ['HL','LH'] as const){
  runs[policy][path]={};
  for(const mode of ['MAIN','INTERNAL_ONLY','INTERNAL_WITH_MAIN_FALLBACK'] as BiasMode[]){
   const rows:any[]=[],used=new Set<string>();let busy=-Infinity;
   for(const r of states[mode].candidates){
    if(r.plannedAt<busy||used.has(r.zoneKey))continue;
    const outcome=replay(r,path,policy,true);busy=outcome.endTime;used.add(r.zoneKey);rows.push({...r,...outcome});
   }
   if(mode==='MAIN'){
    const control=previous.runs[policy][path]['Current rules'].standalone.rows;
    assert.deepEqual(rows.map(r=>r.id),control.map((r:any)=>r.id));
    for(let i=0;i<rows.length;i++){
     assert.equal(rows[i].status,control[i].status);assert.equal(rows[i].filledAt,control[i].filledAt);
     assert.equal(rows[i].endTime,control[i].endTime);assert.ok(Math.abs(rows[i].netR-control[i].netR)<1e-8);
    }
   }
   runs[policy][path][mode]={candidateCount:states[mode].candidates.length,summary:summarize(rows),rows};
  }
 }
}
const experiment={...method,
 qualification:'Fresh M15/M1 candidate qualification separately for main-H1 direction, internal-H1 direction only, and internal-H1 taking precedence with main-H1 fallback. Same M15 zones, M1 engulfing/CHoCH eligibility, H1 overlap priority, pattern stops, risk allocation and fixed target planning.',
 internalDefinition:'Latest completed ISS seed, internal BOS or internal CHoCH after the latest external H1 CHoCH, using only fully closed native H1 bars. No/ambiguous current internal direction is neutral.',
 variants:{MAIN:'Always follow H1 main structure.',INTERNAL_ONLY:'Follow known H1 internal direction; no new entry without known internal direction.',
 INTERNAL_WITH_MAIN_FALLBACK:'Follow H1 internal when known, even against main; otherwise follow H1 main.'},
 controlVerification:'Main-H1 control exactly reproduces all fresh reference M15/M1 candidates, admissions, fills, exit times, statuses and R on both OHLC paths and gap policies.',
 portfolio:'Each variant freshly qualified and independently scheduled as M15/M1 only. Each keeps separate first-signal/used-zone state. No filtering the previously admitted main-direction trades.',
 scope:'Direction is selected at confirmation. Pending orders keep their planned direction and frozen levels. Existing trades retain their original exits; an H1 internal change does not force an early exit.',
 limitation:'Exploratory small-sample historical bid-OHLC research without an independent holdout. Internal-state decoding uses existing production output; it is not an independent market-structure detector. Risk is fixed $50/$25; actual broker costs, lot steps and all live guards are not replicated.'};
const output={method:experiment,runs,candidatesByMode:Object.fromEntries(Object.entries(states).map(([k,v])=>[k,v.candidates])),
 h1Contexts:[...h1ContextCache.entries()].map(([end,value])=>({end,...value}))};
fs.writeFileSync(stem+'.json',JSON.stringify(output,null,2));
fs.writeFileSync(stem+'-plan.json',JSON.stringify(experiment,null,2));
const columns=['biasMode','plannedNepal','direction','zoneName','mainH1','internalH1','engulfingType','orderType','entry','stop','oneR','threeR','target','status','netR','grossUSD','cost020USD','cost050USD','filledAt','endTime','gapCrossings','id'];
const esc=(v:any)=>'"'+String(v??'').replaceAll('"','""')+'"';
const allRows=(['MAIN','INTERNAL_ONLY','INTERNAL_WITH_MAIN_FALLBACK'] as BiasMode[]).flatMap(mode=>runs.OBSERVED_BARS.HL[mode].rows);
fs.writeFileSync(stem+'-trades.csv',columns.join(',')+'\n'+allRows.map((r:any)=>columns.map(k=>esc(r[k])).join(',')).join('\n')+'\n');
let md='# Abhi 15/1 Stratgy: following H1 internal direction\n\n';
md+='September 23–December 22, 2026, Nepal dates. Fresh qualification for every variant. H1 internal bullish allows BUY even with bearish main H1; bearish internal allows SELL even with bullish main H1. M15 structural locations, M1 confirmation and staged exits remain the same.\n\n';
md+='| H1 direction rule | Candidates | Closed | Profitable | TP2 | Full SL | Gross | After assumed 0.20 cost | Closed drawdown |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|\n';
for(const mode of ['MAIN','INTERNAL_ONLY','INTERNAL_WITH_MAIN_FALLBACK'] as BiasMode[]){
 const run=runs.OBSERVED_BARS.HL[mode],s=run.summary;
 md+=`| ${mode} | ${run.candidateCount} | ${s.closed} | ${s.wins} | ${s.TP2} | ${s.SL} | $${s.grossUSD.toFixed(2)} | $${s.cost020USD.toFixed(2)} | $${s.maxDrawdownUSD.toFixed(2)} |\n`;
}
md+='\nMAIN: follow main H1. INTERNAL_ONLY: use known H1 internal direction and wait if none exists. INTERNAL_WITH_MAIN_FALLBACK: internal direction overrides main whenever known, otherwise main direction applies.\n\n';
md+='Fixed full/half setup risk $50/$25, no compounding, before actual costs. Profitable includes partial-profit exits with remaining size stopped at entry, not only TP2. Cost sensitivity uses assumed 0.20 Gold-price-unit round trip, not measured actual costs.\n\n';
md+='## Every observed-bars HL trade\n\n| Mode | Entry Nepal | Side | Zone | H1 main | H1 internal | Outcome | Gross |\n|---|---|---|---|---|---|---|---:|\n';
for(const r of allRows)md+=`| ${r.biasMode} | ${r.plannedNepal} | ${r.direction} | ${r.zoneName} | ${r.mainH1} | ${r.internalH1} | ${r.status} | ${r.grossUSD===undefined?'unfilled':'$'+r.grossUSD.toFixed(2)} |\n`;
md+='\n## Audit and limits\n\n- Freshly qualifies all three variants, rather than deleting previously admitted main-H1 trades. Main-H1 control exactly reproduces the independently audited reference.\n';
md+='- Only fully closed H1 bars available at the historical confirmation time select direction; no later fill-time or outcome information is used.\n';
md+='- Separate first-confirmation state, one-position/pending reservation scheduling and one attempt per zone for each variant.\n';
md+='- HL and LH M1 paths plus observed-bars and strict-gap policies are in JSON; missing bars are never reconstructed.\n';
md+='- Internal direction means latest completed ISS/internal BOS/internal CHoCH after the external H1 reset. Neutral is missing/ambiguous state, not proof of agreement.\n';
md+='- Small sample, no independent holdout; actual spreads, commissions, slippage, lot-step constraints and all live guards are not replicated. No protected strategy code, live settings or orders changed.\n';
fs.writeFileSync(stem+'.md',md);
console.log(JSON.stringify({stage:'done',seconds:Math.round((performance.now()-started)/1000),comparisons:Object.fromEntries(Object.entries(runs.OBSERVED_BARS.HL).map(([k,r]:[string,any])=>[k,r.summary])),report:stem+'.md'}));
