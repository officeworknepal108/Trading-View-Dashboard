// Shared chart-review and offline-study rules. No broker/order APIs.
import { analyzeMarketStructure, createEngulfingPatternDetector,
  confirmationCandleHasDirectionalBodyStrength, type StructureCandle as Bar,
  type StructureZone, type MarketStructureResult } from './marketStructure';
import { isNepalTradingTime } from './tradingTime';

export function properConfirmation(b: Bar, sign: number): boolean {
  return b.complete !== false && sign * (b.close - b.open) > 0
    && confirmationCandleHasDirectionalBodyStrength(b);
}

export function selectStudyStop(history: Bar[], entry: number, sign: number, buffer = .3) {
  const bars = history.slice(-60);
  const distance = (p: number) => sign * (entry - p);
  const inRange = (p: number) => distance(p) >= 3 - 1e-8 && distance(p) <= 5 + 1e-8;
  const candidates: { price: number; kind: string; time: number }[] = [];
  for (let i = 2; i < bars.length; i++) {
    const a = bars[i - 2], b = bars[i];
    // Three-candle imbalance; reject if its far boundary was subsequently filled.
    const far = sign === 1 ? a.high : a.low;
    const gap = sign === 1 ? b.low > a.high : b.high < a.low;
    const unfilled = bars.slice(i + 1).every(c => sign === 1 ? c.low > far : c.high < far);
    if (gap && unfilled && inRange(far)) candidates.push({ price: far, kind: 'FVG', time: b.time });
    // Explicit OB proxy: opposite candle followed by directional displacement
    // closing beyond its full range. It is not an existing dashboard OB detector.
    const ob = bars[i - 1];
    const boundary = sign === 1 ? ob.low : ob.high;
    const displaced = sign * (ob.close - ob.open) < 0 && sign * (b.close - b.open) > 0
      && (sign === 1 ? b.close > ob.high : b.close < ob.low);
    const intact = bars.slice(i + 1).every(c => sign === 1 ? c.low >= boundary : c.high <= boundary);
    if (displaced && intact && inRange(boundary)) candidates.push({ price: boundary, kind: 'OB-proxy', time: ob.time });
  }
  const wicks = bars.map(b => ({ price: sign === 1 ? b.low : b.high, time: b.time })).filter(b => inRange(b.price));
  const selected = candidates.sort((a,b) => distance(b.price) - distance(a.price) || b.time-a.time)[0];
  let price = selected?.price;
  let kind = selected?.kind ?? 'wick';
  if (price === undefined) price = wicks.sort((a,b) => distance(b.price)-distance(a.price))[0]?.price;
  if (price === undefined) return undefined;
  // A deeper nearby wick must not sit outside the selected protection.
  const deeper = wicks.filter(w => distance(w.price) > distance(price!) && Math.abs(w.price-price!) <= .3)
    .sort((a,b) => distance(b.price)-distance(a.price))[0];
  if (deeper) { price = deeper.price; kind += '+wick'; }
  const equal = wicks.filter(w => Math.abs(w.price-price!) <= .1).length >= 2;
  return { stop: price - sign * buffer, reference: price, kind, equal, bufferPips: buffer / .1 };
}

export interface StudySetup {
  entry: number; stop: number; sign: number; target: number;
}
export interface ReplayResult {
  status: string; endTime: number; netR: number; netCostR: number;
  reached1R: boolean; reached3R: boolean; exitPrice: number; remaining: number;
}

// Both monotone OHLC paths are reported separately; neither is tick history.
export function replayStudy(setup: StudySetup, bars: Bar[], start: number,
  path: 'HL'|'LH', cost = 0): ReplayResult {
  const { entry, stop, sign, target } = setup, risk = sign*(entry-stop);
  if (!(risk > 0 && sign*(target-entry) > 0)) throw new Error('Invalid bracket');
  let remaining=1, netR=0, reached1R=false, reached3R=false;
  let endTime=bars[start].time, exitPrice=entry;
  const finish=(status:string):ReplayResult=>({status,endTime,netR,
    netCostR:netR-cost/risk*(1-remaining),reached1R,reached3R,exitPrice,remaining});
  const realize=(fraction:number,price:number)=>{
    const size=Math.min(remaining,fraction); netR+=size*sign*(price-entry)/risk;
    remaining=Math.max(0,remaining-size);exitPrice=price;
  };
  const visit=(price:number,gap=false)=>{
    const r=sign*(price-entry)/risk, targetR=sign*(target-entry)/risk;
    if(r<=-1+1e-9){realize(remaining,gap?price:stop);return;}
    // Near 5M zones exit before reaching any more distant partial target.
    if(!reached1R && r>=1-1e-9 && targetR>=1-1e-9){realize(.5,gap?price:entry+sign*risk);reached1R=true;}
    if(!reached3R && r>=3-1e-9 && targetR>=3-1e-9){realize(remaining,gap?price:entry+sign*risk*3);reached3R=true;}
    if(r>=targetR-1e-9)realize(remaining,gap?price:target);
  };
  for(let i=start;i<bars.length;i++){
    const b=bars[i];
    if(i>start && b.time!==bars[i-1].time+60)return finish('history-gap');
    endTime=b.time;visit(b.open,true);
    if(remaining<1e-8)return finish(sign*(exitPrice-entry)<0?'SL':reached3R?'3R':'5M-zone');
    const points=path==='HL'?[b.open,b.high,b.low,b.close]:[b.open,b.low,b.high,b.close];
    for(let j=1;j<points.length;j++){
      const from=points[j-1],to=points[j];
      const levels=[stop,target,...(!reached1R?[entry+sign*risk]:[]),...(!reached3R?[entry+sign*risk*3]:[])]
        .filter(p=>p>=Math.min(from,to)-1e-9&&p<=Math.max(from,to)+1e-9)
        .sort((a,b)=>to>=from?a-b:b-a);
      for(const p of [...levels,to]){
        visit(p);
        if(remaining<1e-8)return finish(sign*(exitPrice-entry)<0?'SL':reached3R?'3R':'5M-zone');
      }
    }
  }
  return finish('open-at-end');
}

export const ONE_MINUTE_ENTRY_WINDOW = 1500;
export interface OneMinuteEntrySetup {
  id: string; key: string; direction: 'BUY'|'SELL'; entryTime: number; signalTime: number;
  entry: number; stop: number; riskPips: number; oneR: number; threeR: number;
  target: number; targetR: number; targetName: string; targetBottom: number; targetTop: number;
  nearestTarget: number; nearestTargetR: number; nearestTargetName: string; targetReplaced: boolean;
  zoneName: string; zoneBottom: number; zoneTop: number;
  fibSourceTime: number; fibSourcePrice: number; fibZeroTime: number; fibZeroPrice: number; fib50: number;
  confirmation: string; bodyPercent: number; confirmationHigh: number; confirmationLow: number;
  tapTime: number; tapHigh: number; tapLow: number;
  stopKind: string; stopReference: number; equalLevels: boolean;
}
export interface OneMinuteEntryRecord extends OneMinuteEntrySetup {
  hl: ReplayResult; lh: ReplayResult; status: string; endTime: number;
  netR?: number; realizedR: number; remaining: number; ambiguous: boolean;
}
export interface OneMinuteEntryInput { m1: Bar[]; m5: Bar[]; m15: Bar[]; cutoff: number; from?:number; }
export interface OneMinuteEntryReview {
  records: OneMinuteEntryRecord[]; candidates: number; scanned: number;
  coverage: { first?: number; last?: number; m1: number; m5: number; m15: number };
  note: string;
}
export function activeEntryZone(zone: StructureZone, at: number): boolean {
  return zone.active && zone.status === 'valid' && (zone.activeFromTime ?? zone.startTime) <= at
    && (zone.confirmationTime ?? zone.startTime) <= at;
}

/** Qualify only this closed M1 candle; all three structures must be entry-time snapshots. */
export function qualifyOneMinuteEntry(history: Bar[], next: Bar, one: MarketStructureResult,
  five: MarketStructureResult, fifteen: MarketStructureResult): OneMinuteEntrySetup | undefined {
  const b=history.at(-1), previous=history.at(-2);
  if(!b || !previous || b.complete===false || next.time!==b.time+60
    || !isNepalTradingTime(next.time)) return;
  const sign=b.close>b.open?1:-1, direction=sign===1?'bullish':'bearish';
  const range=b.high-b.low,bodyPercent=Math.abs(b.close-b.open)/range*100;
  if(!properConfirmation(b,sign) || !(bodyPercent+1e-6>=60)
    || ![one.trend,five.trend,fifteen.trend].every(t=>t===direction)) return;
  const zones=one.zones.filter(z=>activeEntryZone(z,next.time)&&z.isBuy===(sign===1)
    &&z.fibStatus==='a-plus'&&z.tradeable!==false&&z.fibLevel50!==undefined
    &&z.fibZeroTime!==undefined&&z.fibSourceTime!==undefined&&z.fibSourcePrice!==undefined&&z.fibZeroPrice!==undefined)
    .sort((a,b)=>(b.fibSourceTime??0)-(a.fibSourceTime??0)||b.startTime-a.startTime);
  let selected: {zone:StructureZone;confirmation:string;tap:Bar}|undefined;
  for(const zone of zones){
    const pattern=createEngulfingPatternDetector(history,{zone})(history.length-1);
    const engulf=pattern?.direction===direction?pattern:undefined;
    if(!engulf&&sign*(previous.close-previous.open)>=0)continue;
    const sequence=history.slice(-(engulf?.candleCount??2));
    const tap=sequence.find(c=>c.time>zone.fibZeroTime!&&c.time>zone.startTime
      &&(zone.activeFromTime??zone.startTime)<=c.time&&c.low<=zone.top&&c.high>=zone.bottom
      &&c.low<=zone.fibLevel50!&&c.high>=zone.fibLevel50!);
    if(tap){selected={zone,confirmation:engulf?.type??'Proper opposite candle',tap};break;}
  }
  if(!selected)return;
  const entry=next.open,sl=selectStudyStop(history,entry,sign);
  if(!sl)return;
  const risk=sign*(entry-sl.stop);
  const targets=five.zones.filter(z=>activeEntryZone(z,next.time)&&z.isBuy!==(sign===1))
    .map(zone=>({zone,price:sign===1?zone.bottom:zone.top}))
    .filter(t=>sign*(t.price-entry)>1e-8).sort((a,b)=>sign*(a.price-b.price));
  const nearest=targets[0];
  if(!nearest || !(risk>0))return;
  const nearestR=sign*(nearest.price-entry)/risk;
  const target=nearestR<1?targets.find(t=>sign*(t.price-entry)/risk>=1):nearest;
  if(!target)return;
  const {zone,tap,confirmation}=selected;
  return {
    id:`1M_ENTRY:${next.time}:${zone.fibSourceTime}:${sign}`,
    key:`${sign}:${zone.fibSourceTime}:${zone.fibSourcePrice}`,
    direction:sign===1?'BUY':'SELL',entryTime:next.time,signalTime:b.time,entry,stop:sl.stop,
    riskPips:risk/.1,oneR:entry+sign*risk,threeR:entry+sign*risk*3,
    target:target.price,targetR:sign*(target.price-entry)/risk,targetName:target.zone.name,
    targetBottom:target.zone.bottom,targetTop:target.zone.top,
    nearestTarget:nearest.price,nearestTargetR:nearestR,nearestTargetName:nearest.zone.name,
    targetReplaced:nearestR<1,zoneName:zone.name,zoneBottom:zone.bottom,zoneTop:zone.top,
    fibSourceTime:zone.fibSourceTime!,fibSourcePrice:zone.fibSourcePrice!,fibZeroTime:zone.fibZeroTime!,
    fibZeroPrice:zone.fibZeroPrice!,fib50:zone.fibLevel50!,
    confirmation,bodyPercent,confirmationHigh:b.high,confirmationLow:b.low,
    tapTime:tap.time,tapHigh:tap.high,tapLow:tap.low,
    stopKind:sl.kind,stopReference:sl.reference,equalLevels:sl.equal,
  };
}

/** Never send future candle prices to the worker or use forming highs/lows for historical results. */
export function oneMinuteReviewInput(input:OneMinuteEntryInput):OneMinuteEntryInput {
  const clean=(bars:Bar[],seconds:number,entryOpen=false)=>[...new Map(bars.filter(b=>
    Number.isFinite(input.cutoff)&&b.time<=input.cutoff&&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)
    &&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close))
    .flatMap(b=>b.complete===false||b.time+seconds>input.cutoff
      ?entryOpen?[{...b,high:b.open,low:b.open,close:b.open,volume:0,complete:false}]:[]
      :[{...b,complete:true}]).map(b=>[b.time,b])).values()].sort((a,b)=>a.time-b.time);
  return {m1:clean(input.m1,60,true),m5:clean(input.m5,300),m15:clean(input.m15,900),cutoff:input.cutoff,
    ...(input.from!==undefined?{from:input.from}:{})};
}

export function oneMinuteRecordStatus(hl:ReplayResult,lh:ReplayResult,admittedBoth=true) {
  const ambiguous=!admittedBoth||hl.status!==lh.status||Math.abs(hl.netR-lh.netR)>1e-8
    ||hl.reached1R!==lh.reached1R||hl.reached3R!==lh.reached3R||Math.abs(hl.remaining-lh.remaining)>1e-8;
  const closed=['SL','5M-zone','3R'].includes(hl.status)&&['SL','5M-zone','3R'].includes(lh.status);
  const status=ambiguous?'UNCERTAIN':hl.status==='history-gap'?'HISTORY GAP'
    :!closed?hl.reached1R?'RISK FREE':'ACTIVE':hl.netR < -1e-8?'SL'
      :Math.abs(hl.netR)<=1e-8?'RF':['5M-zone','3R'].includes(hl.status)?'TP':'PARTIAL PROFIT';
  return {status,ambiguous,netR:closed&&!ambiguous?hl.netR:undefined,
    realizedR:Math.min(hl.netR,lh.netR),remaining:Math.max(hl.remaining,lh.remaining),
    endTime:Math.max(hl.endTime,lh.endTime)};
}

/** Reconstruct each decision on closed prefixes, then apply the same two-path portfolio replay. */
export function buildOneMinuteEntryReview(raw:OneMinuteEntryInput,progress?:(done:number,total:number)=>void):OneMinuteEntryReview {
  const input=oneMinuteReviewInput(raw),{m1,m5,m15}=input;
  const coverage={first:m1[0]?.time,last:m1.at(-1)?.time,m1:m1.length,m5:m5.length,m15:m15.length};
  const empty=(note:string):OneMinuteEntryReview=>({records:[],candidates:0,scanned:0,coverage,note});
  if(m1.length<ONE_MINUTE_ENTRY_WINDOW+2)return empty('Load at least 1,502 M1 candles to include structure context and the next entry candle.');
  if(m5.length<12||m15.length<12)return empty('Waiting for M5 and M15 price history.');
  const cache=new Map<number,{end:number;result:MarketStructureResult}>();
  const snapshot=(bars:Bar[],seconds:number,confirm:number,at:number)=>{
    let low=0,high=bars.length;
    while(low<high){const mid=(low+high)>>>1;if(bars[mid].time+seconds<=at)low=mid+1;else high=mid;}
    const old=cache.get(seconds);if(old?.end===low)return old.result;
    const result=analyzeMarketStructure(bars.slice(Math.max(0,low-ONE_MINUTE_ENTRY_WINDOW),low),{
      allowSupplyDemand:true,sourceBarSeconds:seconds,confirmationBarSeconds:confirm,zoneVisualBars:30});
    cache.set(seconds,{end:low,result});return result;
  };
  const candidates:Array<OneMinuteEntrySetup&{hl:ReplayResult;lh:ReplayResult}>=[];
  for(let i=ONE_MINUTE_ENTRY_WINDOW;i<m1.length-1;i++){
    if(i%100===0)progress?.(i-ONE_MINUTE_ENTRY_WINDOW,m1.length-ONE_MINUTE_ENTRY_WINDOW);
    const b=m1[i],next=m1[i+1],sign=b.close>b.open?1:-1;
    if(next.time<(input.from??0))continue;
    if(b.complete===false||next.time!==b.time+60||!isNepalTradingTime(next.time)
      ||!properConfirmation(b,sign)||Math.abs(b.close-b.open)/(b.high-b.low)+1e-8<.6)continue;
    const five=snapshot(m5,300,900,next.time),fifteen=snapshot(m15,900,3600,next.time);
    const direction=sign===1?'bullish':'bearish';
    if(five.trend!==direction||fifteen.trend!==direction)continue;
    const history=m1.slice(i-ONE_MINUTE_ENTRY_WINDOW+1,i+1);
    const one=analyzeMarketStructure(history,{allowSupplyDemand:true,sourceBarSeconds:60,confirmationBarSeconds:300,zoneVisualBars:30});
    const setup=qualifyOneMinuteEntry(history,next,one,five,fifteen);
    if(!setup)continue;
    const levels={entry:setup.entry,stop:setup.stop,sign,target:setup.target};
    candidates.push({...setup,hl:replayStudy(levels,m1,i+1,'HL'),lh:replayStudy(levels,m1,i+1,'LH')});
  }
  const admitted={hl:new Set<string>(),lh:new Set<string>()};
  for(const path of ['hl','lh'] as const){
    let busy=-Infinity;const used=new Set<string>();
    for(const r of candidates){if(r.entryTime<=busy||used.has(r.key))continue;
      admitted[path].add(r.id);used.add(r.key);busy=r[path].endTime;}
  }
  const records=candidates.filter(r=>admitted.hl.has(r.id)||admitted.lh.has(r.id)).map(r=>({...r,
    ...oneMinuteRecordStatus(r.hl,r.lh,admitted.hl.has(r.id)&&admitted.lh.has(r.id))}));
  return {records,candidates:candidates.length,scanned:m1.length-ONE_MINUTE_ENTRY_WINDOW-1,coverage,
    note:records.length?'':'No qualifying 1M Entry in the loaded history. Entries require aligned M1/M5/M15, a fib50 touch, body >=60%, the SL reference and Nepal trading hours.'};
}
