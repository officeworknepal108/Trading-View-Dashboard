// Offline comparison only. The dashboard's alignment rule is not changed.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { analyzeMarketStructure, type StructureCandle as Bar } from '../src/services/marketStructure';
import { isNepalTradingTime } from '../src/services/tradingTime';
import { replayStudy } from '../src/services/oneMinuteEntry';

const root='reports/',stem=root+'one-minute-alignment-comparison-2026-12-17';
const read=(name:string)=>JSON.parse(fs.readFileSync(root+name,'utf8'));
const modes={
  aligned:'M1, M5 and M15 structure trend all match trade direction.',
  m1_only:'M1 trend matches trade; M5 and M15 are free to agree or disagree.',
  unrestricted:'No requirement for the three overall structure trends to agree; retain the direction-matching M1 fib-zone setup.',
  conflicting_only:'Only setups failing the original all-three alignment condition; includes M1 or higher-timeframe conflicts.',
};
const plan={createdUTC:new Date().toISOString(),riskPerTradeUSD:50,modes,
  preserved:'Existing M1 native fib50 touch/zone overlap, proper candle body >=60%, Nepal entry hours, next-open entry, original SL and stop reference, half at 1R, 80% of remaining at 3R, final opposing M5 zone at least 1R away.',
  target:'If nearest entry-time opposing M5 zone is below 1R, use nearest valid opposing zone at least 1R away. Skip if none. Reconstruct last 1500 M5 closed bars at entry with existing analyzer.',
  selection:'Independent one-position/one-fib-source portfolio per mode and OHLC path. Removing entries changes later opportunities; do not subtract aggregate results.',
  interpretation:'m1_only isolates removing higher-timeframe agreement while retaining M1 trend. unrestricted also allows a zone entry against current overall M1 trend. conflicting_only is a separate portfolio, not the incremental return of adding those trades.',
  limitations:'Exploratory on already inspected original and newer cohorts, initialized separately. Same OHLC replay, approximate FVG/OB SL, 3-pip buffer, gap censoring and fractional sizing assumptions. Costs are sensitivity assumptions, not measured execution. No trading code or live configuration changed.'};
fs.writeFileSync(stem+'-plan.json',JSON.stringify(plan,null,2));
type Mode=keyof typeof modes;
type Path='hl'|'lh';
const modeKeys=Object.keys(modes) as Mode[];
const qualifies=(r:any,mode:Mode)=>mode==='aligned'?r.aligned:mode==='m1_only'
  ?r.m1Trend===(r.direction==='BUY'?'bullish':'bearish'):mode==='conflicting_only'?!r.aligned:true;
const month=(t:number)=>new Date((t+20700)*1000).toISOString().slice(0,7);
const prior=read('one-minute-target-fallback-2026-12-17.json');
const results:any={},details:any={};
function stats(rows:any[],path:Path){
  const closed=rows.filter(r=>['SL','5M-zone'].includes(r[path].status));
  const metrics=(cost:number)=>{
    let net=0,peak=0,dd=0,profit=0,loss=0,wins=0,losses=0,flat=0;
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
    unresolved:rows.filter(r=>!closed.includes(r)).map(r=>({entryUTC:r.entryUTC,status:r[path].status,realizedUSD:r[path].netR*50,remaining:r[path].remaining})),
    conflictingTrades:closed.filter(r=>!r.aligned).length,
    signalIndices:rows.map(r=>r.signalIndex)};
}
for(const [cohort,studyfile,pricefile] of [
  ['original','one-minute-entry-study-2026-12-17.json','scalp-obstacle-research-2026-11-26-market-data.json'],
  ['newer','one-minute-entry-newer-study-2026-12-17.json','one-minute-entry-newer-market-data-2026-12-17.json'],
]){
  const saved=read(studyfile),prices=read(pricefile);
  const clean=(bars:Bar[])=>[...new Map(bars.filter(b=>b.complete!==false&&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)
    &&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)).map(b=>[b.time,b])).values()].sort((a,b)=>a.time-b.time);
  const m1=clean(prices.candles.M1),m5=clean(prices.candles.M5),positions=new Map(m1.map((b,i)=>[b.time,i]));
  const candidates:any[]=[];let missingTarget=0;
  for(const r of saved.candidates){
    if(!isNepalTradingTime(r.entryTime))continue;
    const signalTime=Date.parse(r.signalUTC)/1000,i=positions.get(signalTime)!;
    const b=m1[i];
    if(!isNepalTradingTime(signalTime+60)||Math.abs(b.close-b.open)/(b.high-b.low)+1e-8<.6)continue;
    assert.equal(m1[i+1].time,r.entryTime);assert.equal(m1[i+1].open,r.entry);
    const sign=r.direction==='BUY'?1:-1,risk=sign*(r.entry-r.stop);
    let target=r.target,targetName=r.targetZone;
    if(r.targetR<1){
      const history=m5.filter(c=>c.time+300<=r.entryTime).slice(-1500);
      const snapshot=analyzeMarketStructure(history,{allowSupplyDemand:true,sourceBarSeconds:300,confirmationBarSeconds:900,zoneVisualBars:30});
      const zones=snapshot.zones.filter(z=>z.active&&z.status==='valid'&&z.isBuy!==(sign===1)
        &&(z.activeFromTime??z.startTime)<=r.entryTime&&(z.confirmationTime??z.startTime)<=r.entryTime)
        .map(z=>({zone:z,price:sign===1?z.bottom:z.top})).filter(t=>sign*(t.price-r.entry)>1e-8)
        .sort((a,b)=>sign*(a.price-b.price));
      assert.ok(zones.length);assert.ok(Math.abs(zones[0].price-r.target)<1e-7);
      const next=zones.find(t=>sign*(t.price-r.entry)/risk>=1);
      if(!next){missingTarget++;continue;}
      target=next.price;targetName=next.zone.name;
    }
    const levels={entry:r.entry,stop:r.stop,sign,target};
    candidates.push({...r,originalTarget:r.target,target,targetName,targetR:sign*(target-r.entry)/risk,
      hl:replayStudy(levels,m1,i+1,'HL'),lh:replayStudy(levels,m1,i+1,'LH')});
  }
  const cohortResults:any={candidateCount:candidates.length,missingTarget};
  for(const mode of modeKeys){
    cohortResults[mode]={};
    for(const path of ['hl','lh'] as Path[]){
      const selected:any[]=[],used=new Set<string>();let busy=-Infinity;
      for(const r of candidates){if(!qualifies(r,mode)||r.entryTime<=busy||used.has(r.key))continue;
        selected.push(r);used.add(r.key);busy=r[path].endTime;}
      const output={...stats(selected,path),monthly:Object.fromEntries([...new Set(selected.map(r=>month(r.entryTime)))].sort()
        .map(m=>[m,stats(selected.filter(r=>month(r.entryTime)===m),path)]))};
      cohortResults[mode][path]=output;
      assert.ok(selected.every(r=>qualifies(r,mode)));
      assert.ok(selected.every(r=>r.targetR>=1));
      assert.equal(output.gross.closed,output.gross.wins+output.gross.losses+output.gross.flat);
      if(mode==='aligned'){
        assert.deepEqual(output.signalIndices,prior.results[cohort].nextZone[path].signalIndices);
        assert.ok(Math.abs(output.gross.netUSD-prior.results[cohort].nextZone[path].gross.netUSD)<1e-8);
      }
      const columns=['entryUTC','direction','entry','stop','target','targetName','targetR','m1Trend','m5Trend','m15Trend','aligned'];
      fs.writeFileSync(`${stem}-${cohort}-${mode}-${path}-trades.csv`,[
        [...columns,'status','grossR','grossUSD','USD_cost020'].join(','),...selected.map(r=>{
          const known=['SL','5M-zone'].includes(r[path].status);
          return [...columns.map(k=>r[k]),r[path].status,known?r[path].netR:'',known?r[path].netR*50:'',known?(r[path].netR-.2/(r.riskPips*.1))*50:''].join(',');
        }),
      ].join('\n'));
    }
  }
  results[cohort]=cohortResults;details[cohort]=candidates;
}
const sourceHashes=Object.fromEntries(['reports/one-minute-entry-study-2026-12-17.json','reports/one-minute-entry-newer-study-2026-12-17.json',
  'src/services/oneMinuteEntry.ts','src/services/marketStructure.ts','src/services/tradingTime.ts'].map(p=>[p,crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')]));
fs.writeFileSync(stem+'.json',JSON.stringify({plan,results,candidates:details,sourceHashes},null,2));
const rows:string[]=[];
for(const [cohort,res] of Object.entries(results) as [string,any][])
  for(const mode of modeKeys)for(const path of ['hl','lh'] as Path[]){const s=res[mode][path],g=s.gross;
    rows.push(`| ${cohort} | ${mode} | ${path} | ${g.closed} | ${g.wins}/${g.losses}/${g.flat} | ${g.winPercent.toFixed(1)}% | ${g.netUSD.toFixed(2)} | ${s.cost020.netUSD.toFixed(2)} | ${s.cost050.netUSD.toFixed(2)} | ${g.drawdownUSD.toFixed(2)} | ${s.unresolved.length} |`);}
fs.writeFileSync(stem+'.md',['# 1M Entry alignment comparison','',
  'Fixed initial risk $50 per trade. Body >=60%, Nepal trading windows and next opposing 5M zone >=1R retained. Dashboard unchanged.','',
  '| Cohort | Alignment mode | Path | Closed | Wins/losses/RF | Win rate | Gross USD | USD at 0.20 cost | USD at 0.50 cost | Gross drawdown USD | Unresolved |',
  '|---|---|---|---:|---|---:|---:|---:|---:|---:|---:|',...rows,'',
  ...Object.entries(plan).map(([k,v])=>`- **${k}:** ${typeof v==='object'?JSON.stringify(v):v}`),
].join('\n'));
console.log(JSON.stringify({report:stem+'.md',results},null,2));
