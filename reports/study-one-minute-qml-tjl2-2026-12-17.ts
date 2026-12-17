// Offline entry-zone restriction study. Calls the dashboard's shared qualifier/replay unchanged.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { analyzeMarketStructure, type StructureZone, type MarketStructureResult, type StructureCandle as Bar } from '../src/services/marketStructure';
import { qualifyOneMinuteEntry, properConfirmation, replayStudy, ONE_MINUTE_ENTRY_WINDOW } from '../src/services/oneMinuteEntry';
import { isNepalTradingTime } from '../src/services/tradingTime';
const root='reports/',stem=root+'one-minute-qml-tjl2-2026-12-17';
const read=(name:string)=>JSON.parse(fs.readFileSync(root+name,'utf8'));
const definitions={
  baseline:'All currently qualified entry-zone types; reproduce current aligned strategy.',
  exact:'External QML and external TJL2 only. Excludes QML A+/A++ and all internal zones.',
  external_family:'External QML, QML A+, QML A++ and TJL2 only.',
  family_internal:'QML/QML A+/QML A++/TJL2 and their corresponding internal equivalents.',
};
type Mode=keyof typeof definitions;
type Path='hl'|'lh';
const keys=Object.keys(definitions) as Mode[];
const externalNames=new Set(['QML','QML A+','QML A++','TJL2']);
const familyNames=new Set([...externalNames,...[...externalNames].map(name=>'Internal '+name)]);
const allowed=(zone:StructureZone,mode:Mode)=>mode==='baseline'?true:mode==='exact'
  ?zone.category==='mg'&&(zone.name==='QML'||zone.name==='TJL2'):mode==='external_family'
    ?zone.category==='mg'&&externalNames.has(zone.name):familyNames.has(zone.name);
const plan={createdUTC:new Date().toISOString(),riskPerTradeUSD:50,definitions,
  preserved:'M1/M5/M15 alignment; native M1 fib50 touch and active-zone overlap; proper body>=60% candle; Nepal entry sessions; next-open entry; existing FVG/OB/wick SL and 3-pip buffer; half at 1R, 80% of remaining at 3R; next opposing M5 target >=1R.',
  entryOnly:'Restrict entry-zone types only. Final M5 target can still be any supported opposing zone type.',
  reconstruction:'Recompute every potentially eligible closed M1 prefix using existing analyzer and shared qualifyOneMinuteEntry. Restrict candidate entry zones BEFORE selecting a qualifying zone. This allows a valid QML/TJL2 on a candle where the unrestricted strategy had chosen another zone.',
  portfolio:'Independent one-position/one-fib-source replay for each mode and OHLC path. Results cannot be obtained by deleting rows from the existing 28-trade ledger.',
  cutoff:'Last 1500 closed bars per timeframe, existing M1->M5 / M5->M15 / M15->H1 confirmation mappings; no later candles for signal or target selection.',
  limits:'Small, previously inspected original and newer cohorts, initialized separately. Inherits approximate OB/SL, bid-OHLC paths, fractional sizing and history-gap censoring. Cost sensitivities are not actual broker fees. Dashboard not changed.'};
fs.writeFileSync(stem+'-plan.json',JSON.stringify(plan,null,2));
assert.ok(allowed({name:'QML',category:'mg'} as StructureZone,'exact'));
assert.ok(!allowed({name:'QML A+',category:'mg'} as StructureZone,'exact'));
assert.ok(!allowed({name:'Internal TJL2',category:'internal'} as StructureZone,'external_family'));
assert.ok(allowed({name:'Internal QML A++',category:'internal'} as StructureZone,'family_internal'));
const prior=read('one-minute-target-fallback-2026-12-17.json');
const results:any={},details:any={},began=performance.now();
const month=(t:number)=>new Date((t+20700)*1000).toISOString().slice(0,7);
function stats(rows:any[],path:Path){
  const closed=rows.filter(r=>['SL','5M-zone'].includes(r[path].status));
  const metrics=(cost:number)=>{
    let net=0,peak=0,dd=0,wins=0,losses=0,flat=0,profit=0,loss=0;
    for(const r of closed){const v=(r[path].netR-cost/(r.riskPips*.1))*50;
      net+=v;peak=Math.max(peak,net);dd=Math.max(dd,peak-net);
      if(v>1e-7){wins++;profit+=v;}else if(v<-1e-7){losses++;loss+=v;}else flat++;}
    return {closed:closed.length,wins,losses,flat,winPercent:closed.length?wins/closed.length*100:0,
      profitUSD:profit,lossUSD:loss,netUSD:net,drawdownUSD:dd};
  };
  return {gross:metrics(0),cost020:metrics(.2),cost050:metrics(.5),
    TP:closed.filter(r=>r[path].status==='5M-zone').length,
    profitablePartialThenSL:closed.filter(r=>r[path].status==='SL'&&r[path].netR>1e-8).length,
    reached1R:closed.filter(r=>r[path].reached1R).length,reached3R:closed.filter(r=>r[path].reached3R).length,
    entryZoneCounts:Object.fromEntries([...new Set(closed.map(r=>r.zoneName))].map(name=>[name,closed.filter(r=>r.zoneName===name).length])),
    unresolved:rows.filter(r=>!closed.includes(r)).map(r=>({entryUTC:new Date(r.entryTime*1000).toISOString(),status:r[path].status,realizedUSD:r[path].netR*50,remaining:r[path].remaining})),
    entryTimes:rows.map(r=>r.entryTime)};
}
for(const [cohort,pricefile,studyfile] of [
  ['original','scalp-obstacle-research-2026-11-26-market-data.json','one-minute-entry-study-2026-12-17.json'],
  ['newer','one-minute-entry-newer-market-data-2026-12-17.json','one-minute-entry-newer-study-2026-12-17.json'],
]){
  const raw=read(pricefile),saved=read(studyfile),from=cohort==='newer'?1795656480:0;
  const clean=(bars:Bar[])=>[...new Map(bars.filter(b=>b.complete!==false&&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)
    &&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)).map(b=>[b.time,b])).values()].sort((a,b)=>a.time-b.time);
  const m1=clean(raw.candles.M1),m5=clean(raw.candles.M5),m15=clean(raw.candles.M15);
  const cache=new Map<number,{end:number;result:MarketStructureResult}>();
  const snapshot=(bars:Bar[],seconds:number,confirmation:number,at:number)=>{
    let lo=0,hi=bars.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(bars[mid].time+seconds<=at)lo=mid+1;else hi=mid;}
    const old=cache.get(seconds);if(old?.end===lo)return old.result;
    const result=analyzeMarketStructure(bars.slice(Math.max(0,lo-ONE_MINUTE_ENTRY_WINDOW),lo),{
      allowSupplyDemand:true,sourceBarSeconds:seconds,confirmationBarSeconds:confirmation,zoneVisualBars:30});
    cache.set(seconds,{end:lo,result});return result;
  };
  const candidates:Record<Mode,any[]>={baseline:[],exact:[],external_family:[],family_internal:[]};
  for(let i=ONE_MINUTE_ENTRY_WINDOW;i<m1.length-1;i++){
    if(i%5000===0)console.log(JSON.stringify({cohort,scanned:i,total:m1.length,seconds:Math.round((performance.now()-began)/1000)}));
    const b=m1[i],next=m1[i+1],sign=b.close>b.open?1:-1,direction=sign===1?'bullish':'bearish';
    if(next.time<from||next.time!==b.time+60||!isNepalTradingTime(next.time)
      ||!properConfirmation(b,sign)||Math.abs(b.close-b.open)/(b.high-b.low)+1e-8<.6)continue;
    const five=snapshot(m5,300,900,next.time),fifteen=snapshot(m15,900,3600,next.time);
    if(five.trend!==direction||fifteen.trend!==direction)continue;
    const history=m1.slice(i-ONE_MINUTE_ENTRY_WINDOW+1,i+1);
    const one=analyzeMarketStructure(history,{allowSupplyDemand:true,sourceBarSeconds:60,confirmationBarSeconds:300,zoneVisualBars:30});
    if(one.trend!==direction)continue;
    for(const mode of keys){
      const setup=qualifyOneMinuteEntry(history,next,{...one,zones:one.zones.filter(z=>allowed(z,mode))},five,fifteen);
      if(!setup)continue;
      assert.ok(mode==='baseline'||(mode==='exact'?['QML','TJL2']:mode==='external_family'?[...externalNames]:[...familyNames]).includes(setup.zoneName));
      const levels={entry:setup.entry,stop:setup.stop,sign,target:setup.target};
      candidates[mode].push({...setup,hl:replayStudy(levels,m1,i+1,'HL'),lh:replayStudy(levels,m1,i+1,'LH')});
    }
  }
  const cohortResult:any={};
  for(const mode of keys){
    cohortResult[mode]={};
    for(const path of ['hl','lh'] as Path[]){
      const selected:any[]=[],used=new Set<string>();let busy=-Infinity;
      for(const r of candidates[mode]){if(r.entryTime<=busy||used.has(r.key))continue;
        selected.push(r);used.add(r.key);busy=r[path].endTime;}
      const output={...stats(selected,path),monthly:Object.fromEntries([...new Set(selected.map(r=>month(r.entryTime)))].sort()
        .map(m=>[m,stats(selected.filter(r=>month(r.entryTime)===m),path)]))};
      cohortResult[mode][path]=output;
      assert.equal(output.gross.closed,output.gross.wins+output.gross.losses+output.gross.flat);
      if(mode==='baseline'){
        const expected=prior.results[cohort].nextZone[path];
        const times=expected.signalIndices.map((index:number)=>saved.candidates.find((r:any)=>r.signalIndex===index).entryTime);
        assert.deepEqual(output.entryTimes,times);assert.ok(Math.abs(output.gross.netUSD-expected.gross.netUSD)<1e-8);
      }
      const fields=['direction','zoneName','entry','stop','riskPips','confirmation','bodyPercent','target','targetName','targetR'];
      fs.writeFileSync(`${stem}-${cohort}-${mode}-${path}-trades.csv`,[
        ['entryUTC',...fields,'status','grossR','grossUSD','USD_cost020'].join(','),...selected.map(r=>{
          const known=['SL','5M-zone'].includes(r[path].status);
          return [new Date(r.entryTime*1000).toISOString(),...fields.map(k=>r[k]),r[path].status,known?r[path].netR:'',
            known?r[path].netR*50:'',known?(r[path].netR-.2/(r.riskPips*.1))*50:''].join(',');
        }),
      ].join('\n'));
    }
  }
  results[cohort]=cohortResult;details[cohort]=candidates;
}
const hashes=Object.fromEntries(['src/services/oneMinuteEntry.ts','src/services/marketStructure.ts','src/services/tradingTime.ts',
  'reports/scalp-obstacle-research-2026-11-26-market-data.json','reports/one-minute-entry-newer-market-data-2026-12-17.json']
  .map(p=>[p,crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')]));
fs.writeFileSync(stem+'.json',JSON.stringify({plan,results,candidates:details,hashes},null,2));
const rows:string[]=[];
for(const [cohort,res] of Object.entries(results) as [string,any][])for(const mode of keys)for(const path of ['hl','lh'] as Path[]){
  const s=res[mode][path],g=s.gross;
  rows.push(`| ${cohort} | ${mode} | ${path} | ${g.closed} | ${g.wins}/${g.losses}/${g.flat} | ${g.winPercent.toFixed(1)}% | ${g.netUSD.toFixed(2)} | ${s.cost020.netUSD.toFixed(2)} | ${s.cost050.netUSD.toFixed(2)} | ${g.drawdownUSD.toFixed(2)} | ${s.unresolved.length} |`);
}
fs.writeFileSync(stem+'.md',['# 1M Entry: QML / TJL2 entries only','',
  'All-three alignment, body>=60%, Nepal sessions, original SL and next opposing M5 target >=1R retained. Fixed $50 initial risk. Entry-zone filter applied before choosing each signal.','',
  '| Cohort | Entry scope | Path | Closed | Wins/losses/RF | Win rate | Gross USD | USD at 0.20 cost | USD at 0.50 cost | Gross drawdown USD | Unresolved |',
  '|---|---|---|---:|---|---:|---:|---:|---:|---:|---:|',...rows,'',
  ...Object.entries(plan).map(([k,v])=>`- **${k}:** ${typeof v==='object'?JSON.stringify(v):v}`),
].join('\n'));
console.log(JSON.stringify({report:stem+'.md',results,seconds:(performance.now()-began)/1000},null,2));
