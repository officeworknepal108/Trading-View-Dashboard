// Offline fixed user contract: M15 zone, M1 sweep, partial protection, Nepal hours, H1 structure,3R.
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { analyzeMarketStructure,type StructureCandle as Bar,type MarketStructureResult } from '../src/services/marketStructure';
import { bollingerIndicators } from '../src/services/bollingerM5';
import { isNepalTradingTime,NEPAL_TRADING_SESSIONS } from '../src/services/tradingTime';
import { replaySweep,verifyReplay } from './m15-sweep-replay-2026-12-18';
const stem='reports/h1-m15-m1-contract-2026-12-18';
const definitions:Record<string,string>={
  baseline:'Both valid candle-sweep cases; all fixed user requirements.',
  different:'Different-color sweep only.',same:'Same-color sweep followed by confirmation only.',
  wick10:'Confirmation rejection wick >=10% of full range.',
  m5ema:'Last closed M5 close on EMA200 trade side.',m5structure:'Closed M5 structure trend agrees with trade.',
  decliningVolume:'Confirmation tick volume below the swept-reference candle tick volume.',
  firstTouch:'First observed M1 zone contact occurs inside the qualifying pattern. Exclude if zone activation predates available M1 history. This is a true price-contact test, not first saved signal.',
  clear2R:'Nearest known opposing M5 zone is >=2R away; still hold final target at3R.',
  clear3R:'Nearest known opposing M5 zone is >=3R away.',
  differentWick:'Different-color sweep plus wick10.',sameWick:'Same-color sweep plus wick10.',
};
const trials=Object.keys(definitions),from=Date.UTC(2026,8,18)/1000,split=Date.UTC(2026,10,1)/1000,until=Date.UTC(2026,11,18)/1000;
const method={createdUTC:new Date().toISOString(),definitions,riskUSD:50,pipSize:.1,
  fixedContract:'M15 valid structure zone; native M1 candle sweep (same/different-color cases); 50% partial risk protection; existing Nepal entry sessions; CLOSED H1 market-structure direction; fixed3R final target. No standalone engulfing, no outside-session entries, no sub-3R final TP.',
  zone:'Under60pips: zone touch. At least60pips: midpoint or deeper internally. Retain original signal-time active/valid/tradeable zone and60-pip move maximum from confirmed M1 swing.',
  confirmation:'Different-color sweep can confirm itself by directional close back inside swept level. Same-color adverse sweep needs later directional close beyond sweep candle opposite wick. Confirmation body>=60% and existing directional-wick strength; next contiguous M1 open.',
  h1Direction:'analyzeMarketStructure on last1500 FULLY CLOSED native H1 bars at entry, H1->H4 confirmation mapping, allowSupplyDemand=true. Only bullish BUY/bearish SELL; neutral excluded. No EMA substitution.',
  initialSL:'50pips beyond confirmation low BUY/high SELL. Fixed$50 initial risk; fractional size. Initial R remains fixed.',
  riskFree:'Retain user-defined half-close at favorable distance equal to entry-to-sweep wick (no trigger buffer), then tighten SL to sweep wick plus3 adverse pips, never widen. Buffer means small residual loss is possible; not exact break-even and not a guaranteed cost-free trade.',
  final:'Remaining half targets3R of ORIGINAL initial risk. No M5 early exit. If half at0.3R and remainder at3R, total is1.65R, not3R full-position profit. Final-TP count separate from partial-then-SL.',
  sessionsNepal:NEPAL_TRADING_SESSIONS,
  reentries:'One position globally. Used M15 zone requires at least5minutes after previous exit plus new reference/start candle formed after exit. No stacking, no increased concurrent exposure.',
  selection:'Sep18-Oct31 training only. Eligible filters: at least12 closed trades BOTH paths, unresolved<=20% of entries, worst-path cost020 net >baseline, no more FULL SL than baseline, at least75% of baseline closed trade count. Rank worst-path cost020 net then lower drawdown. Freeze before Nov1-Dec17 check. If none, retain baseline.',
  later:'Nov1-Dec17 reset flat; check same relative criteria and positive cost020 net. All periods previously inspected repeatedly; not untouched validation or proof of future results.',
  costsAndGaps:'Gross bid OHLC, hypothetical HL/LH paths, fractional size, assumed .20/.50 price-unit round-trip sensitivity. Missing minute censors, unresolved excluded and stressed at original SL separately. Historical broker DST unverified; no measured execution fees.',
  scope:'Research files only. Production code protected and unchanged in this task.',
};
fs.writeFileSync(stem+'-plan.json',JSON.stringify(method,null,2));console.log(verifyReplay());
const source='reports/m15-sweep-market-data-2026-12-18.json',higherSource='reports/native-higher-history-2026-12-18.json';
const raw=fs.readFileSync(source,'utf8'),higherRaw=fs.readFileSync(higherSource,'utf8'),archive=JSON.parse(raw),higher=JSON.parse(higherRaw);
assert.equal(archive.brokerClockOffsetSeconds,higher.brokerClockOffsetSeconds);
const clean=(bars:Bar[],seconds:number)=>[...new Map(bars.filter(b=>b.complete!==false&&b.time+seconds<=until&&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)
  &&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)).map(b=>[b.time,b])).values()].sort((a,b)=>a.time-b.time);
const m1=clean(archive.candles.M1,60),m5=clean(archive.candles.M5,300),h1=clean(higher.candles.H1,3600),ind5=bollingerIndicators(m5);
const saved=JSON.parse(fs.readFileSync('reports/m15-sweep-all-hours-2026-12-18-candidates.json','utf8'));
assert.equal(saved.method.sourceSHA256,crypto.createHash('sha256').update(raw).digest('hex'));
const lastClosed=(bars:Bar[],seconds:number,at:number)=>{let lo=0,hi=bars.length;while(lo<hi){const mid=(lo+hi)>>>1;if(bars[mid].time+seconds<=at)lo=mid+1;else hi=mid;}return lo;};
const h1Cache=new Map<number,MarketStructureResult['trend']>(),m5Cache=new Map<number,MarketStructureResult['trend']>();
function trend(bars:Bar[],seconds:number,at:number,cache:Map<number,MarketStructureResult['trend']>){const end=lastClosed(bars,seconds,at);
  assert.ok(end>=1500);if(!cache.has(end))cache.set(end,analyzeMarketStructure(bars.slice(end-1500,end),{allowSupplyDemand:true,sourceBarSeconds:seconds,
    confirmationBarSeconds:seconds===3600?14400:900,zoneVisualBars:30}).trend);
  return {trend:cache.get(end)!,lastTime:bars[end-1].time,historyEnd:end,firstTime:bars[end-1500].time};
}
const firstTouches=new Map<string,number>();
const candidates:any[]=[];const excluded:Record<string,number>={};
for(const r of saved.candidates){
  if(!['SAME-COLOR SWEEP','DIFFERENT-COLOR SWEEP'].includes(r.kind)||!isNepalTradingTime(r.entryTime))continue;
  const h=trend(h1,3600,r.entryTime,h1Cache),direction=r.sign===1?'bullish':'bearish';
  if(h.trend!==direction){excluded.h1Disagrees=(excluded.h1Disagrees??0)+1;continue;}
  const j=lastClosed(m5,300,r.entryTime)-1,m=trend(m5,300,r.entryTime,m5Cache),b=m1[r.index],ref=m1[r.reference];
  let first=firstTouches.get(r.zoneKey);
  if(first===undefined){
    if(r.zoneActivated<m1[0].time)first=-1;
    else{let lo=0,hi=m1.length;while(lo<hi){const mid=(lo+hi)>>>1;if(m1[mid].time<r.zoneActivated)lo=mid+1;else hi=mid;}
      for(let i=lo;i<=r.index;i++)if(m1[i].low<=r.zoneTop&&m1[i].high>=r.zoneBottom){first=i;break;}}
    if(first!==undefined)firstTouches.set(r.zoneKey,first);
  }
  candidates.push({...r,features:{h1Trend:h.trend,h1LastTime:h.lastTime,h1HistoryEnd:h.historyEnd,h1FirstTime:h.firstTime,m5Trend:m.trend,m5LastTime:m.lastTime,
    m5Close:m5[j].close,ema200:ind5[j].ema,wick:(r.sign===1?Math.min(b.open,b.close)-b.low:b.high-Math.max(b.open,b.close))/(b.high-b.low),
    volume:b.volume??0,referenceVolume:ref.volume??0,firstTouchIndex:first??-1}});
}
console.log(JSON.stringify({stage:'eligible fixed-contract candidates',candidates:candidates.length,excluded,h1Snapshots:h1Cache.size}));
function allow(r:any,id:string){const f=r.features,same=r.kind==='SAME-COLOR SWEEP',different=r.kind==='DIFFERENT-COLOR SWEEP',wick=f.wick+1e-9>=.1;
  switch(id){case 'baseline':return true;case 'different':return different;case 'same':return same;case 'wick10':return wick;
    case 'm5ema':return r.sign*(f.m5Close-f.ema200)>0;case 'm5structure':return f.m5Trend===(r.sign===1?'bullish':'bearish');
    case 'decliningVolume':return f.volume<f.referenceVolume;case 'firstTouch':return f.firstTouchIndex>=r.start&&f.firstTouchIndex<=r.index;
    case 'clear2R':return r.targetR>=2-1e-9;case 'clear3R':return r.targetR>=3-1e-9;
    case 'differentWick':return different&&wick;case 'sameWick':return same&&wick;default:throw Error(id);
  }
}
const paths=['HL','LH']as const;
function summarize(rows:any[]){const closed=rows.filter(r=>r.remaining<1e-8),unknown=rows.filter(r=>r.remaining>=1e-8);
  const metric=(key:string)=>{let net=0,peak=0,dd=0;const vs=closed.map(r=>r[key]);for(const v of vs){net+=v;peak=Math.max(peak,net);dd=Math.max(dd,peak-net);}
    return {netUSD:net,profitUSD:vs.filter(v=>v>0).reduce((a,b)=>a+b,0),lossUSD:vs.filter(v=>v<0).reduce((a,b)=>a+b,0),wins:vs.filter(v=>v>1e-7).length,
      losses:vs.filter(v=>v< -1e-7).length,flat:vs.filter(v=>Math.abs(v)<=1e-7).length,winPercent:closed.length?vs.filter(v=>v>1e-7).length/closed.length*100:0,maxDrawdownUSD:dd};};
  const gross=metric('grossUSD'),TP=closed.filter(r=>r.status==='FINAL TP').length;
  return {entries:rows.length,closed:closed.length,unresolved:unknown.length,TP,TPPercent:closed.length?TP/closed.length*100:0,
    fullSL:closed.filter(r=>r.status==='FULL SL').length,partialSL:closed.filter(r=>r.status==='PARTIAL THEN SL').length,
    profitablePartialSL:closed.filter(r=>r.status==='PARTIAL THEN SL'&&r.grossUSD>1e-7).length,
    losingPartialSL:closed.filter(r=>r.status==='PARTIAL THEN SL'&&r.grossUSD< -1e-7).length,
    gross,cost020:metric('cost020USD'),cost050:metric('cost050USD'),stressNetOriginalSL:gross.netUSD+unknown.reduce((s,r)=>s+(r.netR-r.remaining)*50,0)};
}
function run(id:string,start:number,end:number,path:'HL'|'LH'){
  const bars=m1.filter(b=>b.time+60<=end),seen=new Set<string>(),used=new Map<string,number>(),rows:any[]=[];let busy=-Infinity;
  for(const r of candidates){if(r.entryTime<start||r.entryTime>=end||!allow(r,id))continue;
    const key=`${r.entryTime}:${r.zoneKey}`;if(seen.has(key))continue;seen.add(key);if(r.entryTime<=busy)continue;
    const previous=used.get(r.zoneKey);if(previous!==undefined&&(r.entryTime<previous+300||m1[r.start].time<=previous))continue;
    const risk=r.sign*(r.entry-r.stop),target=r.entry+r.sign*3*risk;
    assert.ok(risk>0);const outcome=replaySweep({entry:r.entry,stop:r.stop,sign:r.sign,sweepWick:r.referenceWick,target,targetCapR:3,partialFraction:.5},bars,r.entryIndex,path);
    const status=['M5 TP','3R TP'].includes(outcome.status)?'FINAL TP':outcome.status;
    rows.push({...r,...outcome,status,variant:id,initialStop:r.stop,risk,originalM5Target:r.target,originalM5TargetR:r.targetR,target,targetR:3,
      previousZoneExit:previous??null,grossUSD:outcome.netR*50,cost020USD:outcome.netR*50-.2/risk*(1-outcome.remaining)*50,
      cost050USD:outcome.netR*50-.5/risk*(1-outcome.remaining)*50});busy=outcome.endTime;used.set(r.zoneKey,busy);
  }return {summary:summarize(rows),rows};
}
const training:any={};for(const id of trials)training[id]=Object.fromEntries(paths.map(p=>[p,run(id,from,split,p)]));
const goal=(a:any,b:any)=>a.closed>=12&&a.closed>=.75*b.closed&&a.unresolved<=.2*a.entries&&a.fullSL<=b.fullSL&&a.cost020.netUSD>b.cost020.netUSD+1e-7;
const net=(v:any)=>Math.min(...paths.map(p=>v[p].summary.cost020.netUSD)),dd=(v:any)=>Math.max(...paths.map(p=>v[p].summary.cost020.maxDrawdownUSD));
const eligible=trials.filter(id=>id!=='baseline'&&paths.every(p=>goal(training[id][p].summary,training.baseline[p].summary)))
  .sort((a,b)=>net(training[b])-net(training[a])||dd(training[a])-dd(training[b])||a.localeCompare(b));
const selected=eligible[0]??'baseline',selection={frozenUTC:new Date().toISOString(),selected,eligible,trainingOnly:true};
fs.writeFileSync(stem+'-frozen-selection.json',JSON.stringify(selection,null,2));
const later:any={},full:any={},monthly:any={};
for(const id of trials){later[id]=Object.fromEntries(paths.map(p=>[p,run(id,split,until,p)]));full[id]=Object.fromEntries(paths.map(p=>[p,run(id,from,until,p)]));monthly[id]={};
  for(const p of paths){const rows=full[id][p].rows,month=(r:any)=>new Date((r.entryTime+20700)*1000).toISOString().slice(0,7);
    monthly[id][p]=Object.fromEntries([...new Set(rows.map(month))].map(m=>[m,summarize(rows.filter((r:any)=>month(r)===m))]));}}
const laterPass=selected!=='baseline'&&paths.every(p=>goal(later[selected][p].summary,later.baseline[p].summary)&&later[selected][p].summary.cost020.netUSD>0);
const conclusion={selected,laterPass,decision:laterPass?'Chosen filter improved this already-inspected chronological comparison under fixed user contract; new-data validation still required.':'No added filter demonstrated all declared chronological improvements. Fixed user contract is preserved; no live change.'};
const output={method,sourceSHA256:crypto.createHash('sha256').update(raw).digest('hex'),higherSHA256:crypto.createHash('sha256').update(higherRaw).digest('hex'),candidateCount:candidates.length,excluded,selection,conclusion,training,later,full,monthly};
fs.writeFileSync(stem+'.json',JSON.stringify(output,null,2));
const f=(n:number)=>n.toFixed(2),md=['# H1 direction +M15 zone +M1 sweep +risk protection +Nepal time +3R','',JSON.stringify(conclusion),'',
  'Sep18–Dec17,2026. $50 initial risk. Final TP means remaining position actually reached3R; partial-then-SL is separate. HL scenario shown.',
  '', '| Filter | Closed | Final TP | Full SL | Partial then SL | Final TP % | Positive P/L % | Gross HL | Gross LH | Net .20 HL | Net .50 HL | Unresolved |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ...trials.map(id=>{const s=full[id].HL.summary,l=full[id].LH.summary;return `| ${id} | ${s.closed} | ${s.TP} | ${s.fullSL} | ${s.partialSL} | ${f(s.TPPercent)}% | ${f(s.gross.winPercent)}% | $${f(s.gross.netUSD)} | $${f(l.gross.netUSD)} | $${f(s.cost020.netUSD)} | $${f(s.cost050.netUSD)} | ${s.unresolved} |`;}),
  '', '## Frozen rules','',...Object.entries(method).map(([k,v])=>`- **${k}:** ${typeof v==='object'?JSON.stringify(v):v}`),
  '', '## Frozen selection','',JSON.stringify(selection,null,2),'','## Monthly gross HL P/L','',
  '| Filter | Sep18–30 | October | November | Dec1–17 |','|---|---:|---:|---:|---:|',
  ...trials.map(id=>`| ${id} | ${['2026-09','2026-10','2026-11','2026-12'].map(m=>'$'+f(monthly[id].HL[m]?.gross.netUSD??0)).join(' | ')} |`),
  '', 'No production edits. The previous sweep-distance trigger plus3pip buffered SL is not exact risk-free; partial-then-SL can leave a small loss. Repeated historical research, not untouched validation.'];
fs.writeFileSync(stem+'.md',md.join('\n')+'\n');
const cols=['variant','entryUTC','direction','kind','zoneKey','entry','initialStop','risk','referenceWick','target','targetR','previousZoneExit','status','partial','remaining','netR','grossUSD','cost020USD','cost050USD'];
for(const p of paths){const rows=trials.flatMap(id=>full[id][p].rows),esc=(x:any)=>{const s=String(x??'');return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;};fs.writeFileSync(stem+`-${p}-trades.csv`,cols.join(',')+'\n'+rows.map(r=>cols.map(k=>esc(r[k])).join(',')).join('\n')+'\n');}
console.log(JSON.stringify({selection,conclusion,results:trials.map(id=>{const s=full[id].HL.summary,l=full[id].LH.summary;return {id,closed:s.closed,TP:s.TP,SL:s.fullSL,partialSL:s.partialSL,TPPercent:s.TPPercent,
  net:s.gross.netUSD,LH:l.gross.netUSD,cost050:s.cost050.netUSD,unresolved:s.unresolved};})},null,2));
