// Read-only native signal/entry components; no signal publication or broker calls.
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { runVolumeStudy,volumeStudyGroup,volumeStudyLevels,type VolumeStudySignal } from '../src/services/volumeEngulfingStudy';
import { bollingerIndicators,bollingerH4Bias,BOLLINGER_M5_MAX_SL_PIPS } from '../src/services/bollingerM5';
import type { StructureCandle as Bar } from '../src/services/marketStructure';
import { scalpOneToOnePullbackSignals } from '../src/services/scalpOneToOne';
const includeAbhi=process.argv.includes('--abhi-entries');
const stem=includeAbhi?'reports/existing-code-methods-abhi-2026-12-18':'reports/existing-code-methods-2026-12-18';
const source='reports/m15-sweep-market-data-2026-12-18.json',higherSource='reports/native-higher-history-2026-12-18.json';
const raw=fs.readFileSync(source,'utf8'),higherRaw=fs.readFileSync(higherSource,'utf8'),archive=JSON.parse(raw),higher=JSON.parse(higherRaw);
const from=Date.UTC(2026,8,18)/1000,until=Date.UTC(2026,11,18)/1000;
const clean=(bars:Bar[],seconds:number)=>[...new Map(bars.filter(b=>b.complete!==false&&b.time+seconds<=until&&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)
  &&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)).map(b=>[b.time,b])).values()].sort((a,b)=>a.time-b.time);
const m1=clean(archive.candles.M1,60),m5=clean(archive.candles.M5,300),m15=clean(archive.candles.M15,900);
const h1=clean(higher.candles.H1,3600).filter(b=>b.time>=m15[0].time),h4=clean(higher.candles.H4,14400).filter(b=>b.time>=m15[0].time);
assert.equal(higher.brokerClockOffsetSeconds,archive.brokerClockOffsetSeconds);
const methods:Record<string,string>={
  m1_volume:'Existing M1 T1/T2/T3 detector candidates at M15 zones + volumeStudyGroup and volumeStudyLevels; retains prior M15 depth/60% body/60-pip move eligibility. Native M1 pattern-wick buffer10pips/max50pips; source next-open/capped-limit entry.',
  m1_volume_qml_tjl2:'Same M1 volume entry, restricted to external QML/QML A+/QML A++/TJL2 M15 zones using repository zone-family research definition. Other entry rules unchanged.',
  m15_volume_h4_ema:'runVolumeStudy M15 with native H4 structure bias + closed H4 EMA20/50. Native M15 pattern-wick30pip buffer and maximum200pip capped-entry calculation. This is an M15 confirmation strategy, not M1 entry.',
  m15_volume_h4_ema_far:'Same native M15 volume entry, with existing H1 continuation/Far support filter enabled.',
  bollinger_m5:'Existing native M5 BB20/2 re-entry geometry, EMA200, SuperTrend ATR10/3, ADX14>=15, and confirmed H4 swing(3) break bias. Two-bar stop+.2ATR14, minimum1ATR14, maximum80pips. Next-open entry. Native target1.5R replaced ONLY in later replay.',
};
if(includeAbhi){
  methods.abhi10='Actual scalpOneToOnePullbackSignals 10% body pullback leg, generated ONLY from native M15 H4-bias/EMA/H1-Far records. Includes minimum250-volume decrease, body>=30%, original pattern SL,60minute expiry and confirmation-time Fib-history availability. Studied ALONE at$50 risk with modified2R/3R exit; NOT native40/60 dual-leg sizing/exits.';
  methods.abhi25=methods.abhi10.replace('10% body','25% body');
}
const plan={createdUTC:new Date().toISOString(),methods,fromUTC:new Date(from*1000).toISOString(),untilExclusiveUTC:new Date(until*1000).toISOString(),
  priceSources:[source,higherSource],riskUSD:50,
  purpose:'Compare different components already in repository. These are modified-target offline studies, not claims of exact native live-strategy parity. No broker/order API calls.',
  outcomes:'Native study outcome/filledAt/resolvedAt/returnR are NEVER used for eligibility. Candidate export contains only signal-time information, source entry/SL, and static evidence. Subsequent2R/3R portfolio scheduling independent.',
  volume:includeAbhi?'Generic volume profiles use declining-volume groups. Abhi profiles additionally call the actual pure adapter for250-unit volume drop/body checks,10%/25% entries and confirmation-time history availability. Individual legs studied separately, no native dual-leg risk split or exits claimed. Current Fib decision code checks history availability, not an entry-price Fib veto.':'Native declining-volume groups; M15 profiles retain H4 bias+EMA and optional H1 support. This is NOT the full Abhi live adapter: no 10%/25% dual-leg split, minimum250-volume-gap or Abhi Fib veto is claimed.',
  pending:'Native volumeStudyLevels capped limit entry retained. Modified target/cancellation guard2R/3R and60-minute expiry will be tested. At creation, native levels may reject an already-missed1R cap; that source entry eligibility remains unchanged.',
  higherHistory:'Native MT5 H1/H4 candles, not synthetic UTC buckets; only bars fully closed at decision time. Trim higher context to M15 archive start for bounded native analyzer context. Past broker DST remains unverified.',
  limitations:'Prior history already inspected many times. Source engines use loaded-history context; no untouched validation. Native outcomes are informational and discarded. Fixed$50 risk and cost assumptions are imposed later, not native volume-step sizing.',
};
fs.writeFileSync(stem+'-generation-plan.json',JSON.stringify(plan,null,2));
const candidates:any[]=[],counts:Record<string,number>={};
const add=(row:any)=>{assert.ok(row.entryTime>=from&&row.entryTime<until);candidates.push(row);counts[row.method]=(counts[row.method]??0)+1;};
const saved=JSON.parse(fs.readFileSync('reports/m15-sweep-all-hours-2026-12-18-candidates.json','utf8'));
assert.equal(saved.method.sourceSHA256,crypto.createHash('sha256').update(raw).digest('hex'));
const names=new Set(['QML','QML A+','QML A++','TJL2']);
const seen=new Set<string>();
for(const r of saved.candidates){
  if(!['T1','T2','T3'].includes(r.kind)||r.entryTime<from||r.entryTime>=until)continue;
  const history=m1.slice(Math.max(0,r.index-1499),r.index+1),next=m1[r.entryIndex];
  const signal:VolumeStudySignal={type:r.kind,direction:r.sign===1?'bullish':'bearish',timeframe:'M1',time:m1[r.index].time,candleCount:r.index-r.start+1};
  const volume=volumeStudyGroup(history,signal);if(!volume)continue;
  const levels=volumeStudyLevels(history,signal,next);if(!levels)continue;
  for(const method of ['m1_volume',...(names.has(r.zoneName)?['m1_volume_qml_tjl2']:[])]){
    const key=`${method}:${r.entryTime}:${r.zoneKey}`;if(seen.has(key))continue;seen.add(key);
    add({method,id:key,key:r.zoneKey,signalTime:signal.time,confirmedAt:r.entryTime,entryTime:r.entryTime,sign:r.sign,entry:levels.entry,stop:levels.stopLoss,
      pending:levels.pendingAtCreation,expirySeconds:3600,signal,volume,zoneName:r.zoneName,zoneKey:r.zoneKey,
      evidence:{sourceFunction:'volumeStudyGroup + volumeStudyLevels',entryOpen:next.open,patternStart:m1[r.start].time,patternEnd:signal.time,levelsCalculatedAt:levels.calculatedAt}});
  }
}
console.log(JSON.stringify({stage:'M1 volume',counts}));
const ind=bollingerIndicators(m5),bias=bollingerH4Bias(h4),m1ByTime=new Map(m1.map(b=>[b.time,b]));let h=-1;
for(let i=200;i<m5.length;i++){
  const b=m5[i],previous=m5[i-1],at=b.time+300;if(at<from||at>=until||b.time!==previous.time+300)continue;
  const a=ind[i],p=ind[i-1];
  const sign=previous.close<p.lower&&b.close>a.lower&&b.close<a.upper&&b.close>b.open?1
    :previous.close>p.upper&&b.close<a.upper&&b.close>a.lower&&b.close<b.open?-1:0;
  if(!sign||a.adx<15||!Number.isFinite(a.adx)||a.trend!==sign||sign*(b.close-a.ema)<=0||!Number.isFinite(a.ema))continue;
  while(h+1<h4.length&&h4[h+1].time+14400<=at)h++;
  if(h<0||!bias[h]||at-(h4[h].time+14400)>14400||bias[h]!==sign)continue;
  const next=m1ByTime.get(at);if(!next)continue;
  const entry=next.open,extreme=sign===1?Math.min(previous.low,b.low)-.2*a.atr:Math.max(previous.high,b.high)+.2*a.atr;
  const risk=Math.max(sign*(entry-extreme),a.atr);if(!(risk>0)||risk*10>BOLLINGER_M5_MAX_SL_PIPS+1e-8)continue;
  add({method:'bollinger_m5',id:`BB:${at}:${sign}`,key:`BB:${at}:${sign}`,signalTime:b.time,confirmedAt:at,entryTime:at,sign,entry,stop:entry-sign*risk,pending:false,expirySeconds:0,
    evidence:{sourceFunction:'bollingerIndicators + bollingerH4Bias; native runBollingerStudy entry/SL predicates',m5Time:b.time,h4Time:h4[h].time,h4Bias:bias[h],adx:a.adx,ema200:a.ema,superTrend:a.trend,atr:a.atr,
      previousOpen:previous.open,previousClose:previous.close,previousHigh:previous.high,previousLow:previous.low,previousLower:p.lower,previousUpper:p.upper,
      confirmationOpen:b.open,confirmationClose:b.close,confirmationHigh:b.high,confirmationLow:b.low,lower:a.lower,upper:a.upper,entryOpen:entry}});
}
console.log(JSON.stringify({stage:'Bollinger',counts}));
for(const far of [false,true]){
  const method=far?'m15_volume_h4_ema_far':'m15_volume_h4_ema';
  const began=Date.now();
  const result=runVolumeStudy({symbol:'XAUUSD',timeframe:'M15',biasTimeframe:'H4',h4EmaFilter:true,h1TrendlineFilter:far,
    cutoff:until,lookback:8000,candles:{M1:m1,M5:m5,M15:m15,H1:h1,H4:h4}},(done,total)=>{if(done%500===0)console.log(JSON.stringify({stage:method,done,total,seconds:Math.round((Date.now()-began)/1000)}));});
  for(const r of result.records){if(r.confirmedAt<from||r.confirmedAt>=until)continue;
    const next=m1ByTime.get(r.confirmedAt);if(!next||r.levels.calculatedAt!==r.confirmedAt)continue;
    add({method,id:`${method}:${r.signal.time}:${r.signal.direction}`,key:`${method}:${r.signal.time}:${r.signal.direction}`,
      signalTime:r.signal.time,confirmedAt:r.confirmedAt,entryTime:r.confirmedAt,sign:r.signal.direction==='bullish'?1:-1,
      entry:r.levels.entry,stop:r.levels.stopLoss,pending:r.levels.pendingAtCreation,expirySeconds:3600,signal:r.signal,
      volume:{group:r.group,v1:r.v1,v2:r.v2,v3:r.v3},evidence:{sourceFunction:'runVolumeStudy',bias:r.bias,h4Ema:r.h4Ema,h1Trendline:r.h1Trendline,
        levelsCalculatedAt:r.levels.calculatedAt,entryOpen:next.open,patternEnd:r.signal.time}});
    if(far&&includeAbhi){
      const sourcePrefix=m15.filter(b=>b.time+900<=r.confirmedAt);
      const entryBar=m15.find(b=>b.time===r.confirmedAt);
      if(!entryBar)continue;
      const freshLevels=volumeStudyLevels(sourcePrefix,r.signal,entryBar);if(!freshLevels)continue;
      const neutralRecord={...r,levels:freshLevels,outcome:'active' as const,filledAt:undefined,resolvedAt:undefined,returnR:undefined};
      const signals=scalpOneToOnePullbackSignals(neutralRecord,{M1:m1,M5:m5,M15:m15,H1:h1,H4:h4},r.confirmedAt,60);
      for(const s of signals){const leg=s.scalpEntry!.leg,method=leg===10?'abhi10':'abhi25';
        add({method,id:`${method}:${r.signal.time}:${r.signal.direction}`,key:`${method}:${r.signal.time}:${r.signal.direction}`,
          signalTime:r.signal.time,confirmedAt:r.confirmedAt,entryTime:r.confirmedAt,sign:r.signal.direction==='bullish'?1:-1,
          entry:s.entry,stop:s.stopLoss,pending:true,expirySeconds:s.expiresAt-r.confirmedAt,signal:r.signal,volume:{group:r.group,v1:r.v1,v2:r.v2,v3:r.v3},
          evidence:{sourceFunction:'scalpOneToOnePullbackSignals',bias:r.bias,h4Ema:r.h4Ema,h1Trendline:r.h1Trendline,scalpEntry:s.scalpEntry,levelsCalculatedAt:r.confirmedAt,
            entryOpen:next.open,patternEnd:r.signal.time,nativeRiskShare:s.scalpEntry!.riskShare,studiedStandalone:true}});
      }
    }
  }
  console.log(JSON.stringify({stage:method,counts,scanned:result.scanned,warnings:result.warnings}));
}
candidates.sort((a,b)=>a.entryTime-b.entryTime||a.id.localeCompare(b.id));
const result={plan,sourceSHA256:crypto.createHash('sha256').update(raw).digest('hex'),higherSHA256:crypto.createHash('sha256').update(higherRaw).digest('hex'),counts,
  coverage:{M1:{bars:m1.length,first:m1[0].time,last:m1.at(-1)!.time},H1:{bars:h1.length,first:h1[0].time,last:h1.at(-1)!.time},H4:{bars:h4.length,first:h4[0].time,last:h4.at(-1)!.time}},candidates};
fs.writeFileSync(stem+'-candidates.json',JSON.stringify(result,null,2));console.log(JSON.stringify({file:stem+'-candidates.json',counts},null,2));
