// Offline finite filter study. True full-position TP; no partial wins relabeled TP.
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { bollingerIndicators } from '../src/services/bollingerM5';
import { replaySweep,verifyReplay } from './m15-sweep-replay-2026-12-18';
import { isNepalTradingTime } from '../src/services/tradingTime';
import type { StructureCandle as Bar } from '../src/services/marketStructure';
const hybridCheck=process.argv.includes('--hybrid-check');
const stem=hybridCheck?'reports/true-tp-hybrid-check-2026-12-18':'reports/true-tp-filters-2026-12-18';
const filters=[
  {id:'rsiReversal',tests:['rsiReversal']}, {id:'rsiMomentum',tests:['rsiMomentum']},
  {id:'volume',tests:['volume']},{id:'wick',tests:['wick']},{id:'depth',tests:['depth']},
  {id:'body75',tests:['body75']},{id:'narrowZone',tests:['narrowZone']},{id:'recentZone',tests:['recentZone']},
  {id:'ema200',tests:['ema200']},{id:'h1Trend',tests:['h1Trend']},
  {id:'rsiReversal-wick',tests:['rsiReversal','wick']},{id:'rsiReversal-volume',tests:['rsiReversal','volume']},
  {id:'ema200-volume',tests:['ema200','volume']},{id:'depth-recentZone',tests:['depth','recentZone']},
];
type Trial={id:string;hours:'sessions'|'all';tests:string[];cooldown:number;benchmark?:string};
const trials:Trial[]=[
  {id:'baseline76',hours:'sessions',tests:[],cooldown:900,benchmark:'sessions-wick'},
  {id:'sessions5-control',hours:'sessions',tests:[],cooldown:300},
  {id:'all15-control',hours:'all',tests:[],cooldown:900,benchmark:'all-wick'},
  {id:'all5-control',hours:'all',tests:[],cooldown:300},
];
for(const hours of ['sessions','all'] as const)for(const f of filters)trials.push({id:`${hours}-${f.id}`,hours,tests:f.tests,cooldown:300});
if(hybridCheck){
  for(const test of ['wick','recentZone','depth'])trials.push({id:`all-ema200-${test}-followup`,hours:'all',tests:['ema200',test],cooldown:300});
  for(const test of ['volume','depth','recentZone'])trials.push({id:`hybrid-${test}`,hours:'all',tests:[`hybrid-${test}`],cooldown:300});
}
const from=Date.UTC(2026,8,18)/1000,split=Date.UTC(2026,10,1)/1000,until=Date.UTC(2026,11,18)/1000;
const method={createdUTC:new Date().toISOString(),trials,riskUSD:50,pipSize:.1,
  goal:'More ACTUAL final TP and fewer absolute full SL than early-exit baseline (65 TP/11 SL). No partial closes in this study; every closed trade is final TP or full SL.',
  fixedExit:'Entire position exits at raw entry-to-sweep-wick distance in profit, or original known opposing M5 zone/3R if nearer. Same price-based exit rule for every trial, never tuned per filter. Initial SL50 pips beyond confirmation wick; $50 initial risk.',
  filters:{rsiReversal:'Last closed M5 RSI14 <=50 BUY / >=50 SELL.',rsiMomentum:'Last closed M5 RSI14 >50 BUY / <50 SELL.',
    volume:'Confirmation M1 tick volume >=mean of previous20 closed M1 bars. Tick volume is quote-update activity, not centralized traded volume.',
    wick:'BUY lower wick / confirmation full range >=10%; SELL upper wick >=10%.',
    depth:'Sweep beyond reference wick >=3 pips and <=0.5 times previous M1 ATR14; confirmation excluded from ATR.',
    body75:'Confirmation body >=75% of full range (original minimum60).',narrowZone:'M15 zone width <=60 pips.',
    recentZone:'M15 zone activation0–24 hours before entry. This is activation AGE, not a first-touch claim.',
    ema200:'Last closed M5 close above EMA200 BUY/below SELL.',h1Trend:'EMA20 > EMA50 BUY / < SELL on fully closed H1 bars aggregated from exactly four complete contiguous M15 candles.'},
  indicators:'Wilder RSI14 seeded on first14 close changes; flat RSI50. Reuse repository Wilder ATR14/EMA200; H1 SMA-seeded EMA20/50. Feature cutoffs exclude forming higher bars. Fixed thresholds; no parameter search.',
  scheduling:'One position globally; fresh reference strictly after previous zone exit; cooldown5 minutes in filter trials. Controls include original15-minute cooldown. All signals filtered before independent rescheduling, not filtered admitted ledger.',
  sessions:'sessions uses existing Nepal windows; all explicitly expands entry hours. Same fully closed M15 zone/midpoint, M1 sweep/60% body and60-pip move rules.',
  selection:'Sep18-Oct31 only: BOTH candle paths must have MORE TP and FEWER full SL than baseline76, cost020 net >=baseline and cost020 drawdown <=1.25x baseline. Rank by worst-path cost020 net then lower drawdown. Freeze before Nov1-Dec17. If none qualifies keep baseline.',
  later:'Reset flat Nov1; same goal criteria. All history previously viewed, so no untouched validation. Adaptive follow-up after many trials; apparent best may be sampling noise.',
  costs:'Fixed $50 risk; fractional sizing/bid-OHLC, .20/.50 price-unit round-trip sensitivities are assumptions, not measured broker costs. Missing minute censors; unresolved excluded/disclosed. Past broker DST unverified.',
  sources:[{title:'Fidelity RSI',url:'https://www.fidelity.com/learning-center/trading-investing/technical-analysis/technical-indicator-guide/rsi'},
    {title:'Fidelity EMA',url:'https://www.fidelity.com/learning-center/trading-investing/technical-analysis/technical-indicator-guide/ema'},
    {title:'Fidelity ATR',url:'https://www.fidelity.com/learning-center/trading-investing/technical-analysis/technical-indicator-guide/atr'}],
  deployment:'Offline research only. Existing production and accepted benchmarks preserved.',
  adaptiveFollowup:hybridCheck?'Six additional fixed combinations informed by first32 trials: all-hours EMA200+wick/age/depth, plus hybrid inside-Nepal wick filter / outside-Nepal EMA200+wick+volume/depth/age. Another adaptive same-history search, not untouched validation.':'Initial32 configurations.',
};
fs.writeFileSync(stem+'-plan.json',JSON.stringify(method,null,2));console.log(verifyReplay());
const saved=JSON.parse(fs.readFileSync('reports/m15-sweep-backtest-2026-12-18-candidates.json','utf8'));
const all=JSON.parse(fs.readFileSync('reports/m15-sweep-all-hours-2026-12-18-candidates.json','utf8'));
const previous=JSON.parse(fs.readFileSync('reports/more-sweep-trades-2026-12-18.json','utf8'));
const raw=fs.readFileSync(saved.method.source,'utf8'),hash=crypto.createHash('sha256').update(raw).digest('hex');assert.equal(hash,saved.method.sourceSHA256);assert.equal(hash,all.method.sourceSHA256);
const archive=JSON.parse(raw);
const clean=(bars:Bar[],seconds:number)=>[...new Map(bars.filter(b=>b.complete!==false&&b.time+seconds<=until&&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)
  &&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)).map(b=>[b.time,b])).values()].sort((a,b)=>a.time-b.time);
const m1=clean(archive.candles.M1,60),m5=clean(archive.candles.M5,300),m15=clean(archive.candles.M15,900);
const i1=bollingerIndicators(m1),i5=bollingerIndicators(m5);
function ema(bars:Bar[],n:number){let value=NaN,sum=0;return bars.map((b,i)=>{if(i<n)sum+=b.close;if(i===n-1)value=sum/n;else if(i>=n)value+=2/(n+1)*(b.close-value);return value;});}
function rsi(bars:Bar[]){let gain=0,loss=0;return bars.map((b,i)=>{if(!i)return NaN;const change=b.close-bars[i-1].close,g=Math.max(0,change),l=Math.max(0,-change);
  if(i<=14){gain+=g;loss+=l;if(i===14){gain/=14;loss/=14;}}else{gain=(gain*13+g)/14;loss=(loss*13+l)/14;}
  return i<14?NaN:gain+loss===0?50:loss===0?100:100-100/(1+gain/loss);});}
const h1:Bar[]=[];const groups=new Map<number,Bar[]>();for(const b of m15){const key=Math.floor(b.time/3600)*3600;const g=groups.get(key)??[];g.push(b);groups.set(key,g);}
for(const [time,g]of groups)if(g.length===4&&g.every((b,i)=>b.time===time+i*900))h1.push({time,open:g[0].open,high:Math.max(...g.map(b=>b.high)),low:Math.min(...g.map(b=>b.low)),close:g[3].close,volume:g.reduce((s,b)=>s+(b.volume??0),0),complete:true});
const h20=ema(h1,20),h50=ema(h1,50),r5=rsi(m5);
const last=(bars:Bar[],seconds:number,at:number)=>{let lo=0,hi=bars.length;while(lo<hi){const mid=(lo+hi)>>>1;if(bars[mid].time+seconds<=at)lo=mid+1;else hi=mid;}return lo-1;};
const testBars:Bar[]=Array.from({length:70},(_,i)=>({time:i*60,open:100,high:101,low:99,close:100,complete:true}));assert.equal(rsi(testBars)[69],50);
assert.equal(rsi(testBars.map((b,i)=>({...b,close:100+i})))[69],100);
const rsiPrefix=rsi(m5.slice(0,300));assert.equal(rsiPrefix[299],r5[299]);
function decorate(rows:any[]){return rows.filter(r=>r.kind==='DIFFERENT-COLOR SWEEP').map(r=>{
  const j=last(m5,300,r.entryTime),k=last(h1,3600,r.entryTime),b=m1[r.index],ref=m1[r.reference];
  const volume=m1.slice(r.index-20,r.index).reduce((s,c)=>s+(c.volume??0),0)/20;
  assert.ok(m5[j].time+300<=r.entryTime&&h1[k].time+3600<=r.entryTime);
  return {...r,features:{m5Time:m5[j].time,h1Time:h1[k].time,rsi:r5[j],ema200:i5[j].ema,m5Close:m5[j].close,h20:h20[k],h50:h50[k],
    relativeVolume:volume>0?(b.volume??0)/volume:NaN,wickFraction:(r.sign===1?Math.min(b.open,b.close)-b.low:b.high-Math.max(b.open,b.close))/(b.high-b.low),
    depth:r.sign===1?ref.low-b.low:b.high-ref.high,atrPrevious:i1[r.index-1].atr,zoneAge:r.entryTime-r.zoneActivated}};
});}
const sources={sessions:decorate(saved.candidates),all:decorate(all.candidates)};
function allow(r:any,t:Trial){const f=r.features;return t.tests.every(test=>{
  if(test.startsWith('hybrid-')){
    const wick=f.wickFraction+1e-9>=.1;
    if(isNepalTradingTime(r.entryTime))return wick;
    const ema=r.sign*(f.m5Close-f.ema200)>0;
    const extra=test==='hybrid-volume'?f.relativeVolume>=1:test==='hybrid-depth'?f.depth>=.3-1e-9&&f.depth<=.5*f.atrPrevious+1e-9:f.zoneAge>=0&&f.zoneAge<=86400;
    return wick&&ema&&extra;
  }
  switch(test){case 'rsiReversal':return r.sign===1?f.rsi<=50:f.rsi>=50;case 'rsiMomentum':return r.sign===1?f.rsi>50:f.rsi<50;
    case 'volume':return f.relativeVolume>=1;case 'wick':return f.wickFraction+1e-9>=.1;
    case 'depth':return f.depth>=.3-1e-9&&f.depth<=.5*f.atrPrevious+1e-9;case 'body75':return r.bodyPercent>=75-1e-9;
    case 'narrowZone':return r.zoneWidthPips<=60+1e-9;case 'recentZone':return f.zoneAge>=0&&f.zoneAge<=86400;
    case 'ema200':return r.sign*(f.m5Close-f.ema200)>0;case 'h1Trend':return r.sign*(f.h20-f.h50)>0;default:throw Error(test);
  }});}
const paths=['HL','LH']as const;
function summarize(rows:any[]){const closed=rows.filter(r=>r.remaining<1e-8);
  const metric=(key:string)=>{let net=0,peak=0,dd=0;const v=closed.map(r=>r[key]);for(const x of v){net+=x;peak=Math.max(peak,net);dd=Math.max(dd,peak-net);}
    return {netUSD:net,profitUSD:v.filter(x=>x>0).reduce((a,b)=>a+b,0),lossUSD:v.filter(x=>x<0).reduce((a,b)=>a+b,0),wins:v.filter(x=>x>1e-7).length,
      losses:v.filter(x=>x< -1e-7).length,winPercent:closed.length?v.filter(x=>x>1e-7).length/closed.length*100:0,maxDrawdownUSD:dd};};
  return {entries:rows.length,closed:closed.length,unresolved:rows.length-closed.length,TP:closed.filter(r=>r.status==='TP').length,SL:closed.filter(r=>r.status==='FULL SL').length,
    gross:metric('grossUSD'),cost020:metric('cost020USD'),cost050:metric('cost050USD')};}
function run(t:Trial,start:number,end:number,path:'HL'|'LH'){
  const bars=m1.filter(b=>b.time+60<=end),seen=new Set<string>(),used=new Map<string,number>(),rows:any[]=[];let busy=-Infinity;
  for(const r of sources[t.hours]){if(r.entryTime<start||r.entryTime>=end||!allow(r,t))continue;const key=`${r.entryTime}:${r.zoneKey}`;if(seen.has(key))continue;seen.add(key);
    if(r.entryTime<=busy)continue;const prior=used.get(r.zoneKey);if(prior!==undefined&&(r.entryTime<prior+t.cooldown||m1[r.start].time<=prior))continue;
    const target=r.entry+r.sign*Math.min(r.sign*(r.entry-r.referenceWick),r.sign*(r.target-r.entry),3*r.risk);
    const outcome=replaySweep({entry:r.entry,stop:r.stop,sign:r.sign,sweepWick:r.referenceWick,target,partialFraction:0},bars,r.entryIndex,path);
    const status=['M5 TP','3R TP'].includes(outcome.status)?'TP':outcome.status;
    rows.push({...r,...outcome,status,variant:t.id,initialStop:r.stop,originalTarget:r.target,target,targetR:r.sign*(target-r.entry)/r.risk,previousZoneExit:prior??null,
      grossUSD:outcome.netR*50,cost020USD:outcome.netR*50-.2/r.risk*(1-outcome.remaining)*50,cost050USD:outcome.netR*50-.5/r.risk*(1-outcome.remaining)*50});
    busy=outcome.endTime;used.set(r.zoneKey,busy);
  }return {summary:summarize(rows),rows};}
const training:any={};for(const t of trials)training[t.id]=Object.fromEntries(paths.map(p=>[p,run(t,from,split,p)]));
const goal=(a:any,b:any)=>a.TP>b.TP&&a.SL<b.SL&&a.cost020.netUSD>=b.cost020.netUSD-1e-7&&a.cost020.maxDrawdownUSD<=1.25*b.cost020.maxDrawdownUSD+1e-7;
const net=(p:any)=>Math.min(...paths.map(k=>p[k].summary.cost020.netUSD)),dd=(p:any)=>Math.max(...paths.map(k=>p[k].summary.cost020.maxDrawdownUSD));
const eligible=trials.filter(t=>!t.benchmark&&paths.every(p=>goal(training[t.id][p].summary,training.baseline76[p].summary)))
  .sort((a,b)=>net(training[b.id])-net(training[a.id])||dd(training[a.id])-dd(training[b.id])||a.id.localeCompare(b.id));
const selected=eligible[0]??trials[0],selection={frozenUTC:new Date().toISOString(),selected,eligible:eligible.map(t=>t.id),trainingOnly:true};fs.writeFileSync(stem+'-frozen-selection.json',JSON.stringify(selection,null,2));
const later:any={},full:any={},monthly:any={};
for(const t of trials){later[t.id]=Object.fromEntries(paths.map(p=>[p,run(t,split,until,p)]));full[t.id]=Object.fromEntries(paths.map(p=>[p,run(t,from,until,p)]));monthly[t.id]={};
  for(const p of paths){const rows=full[t.id][p].rows,month=(r:any)=>new Date((r.entryTime+20700)*1000).toISOString().slice(0,7);
    monthly[t.id][p]=Object.fromEntries([...new Set(rows.map(month))].map(m=>[m,summarize(rows.filter((r:any)=>month(r)===m))]));
    if(t.benchmark){const expected=previous.full[t.benchmark][p].rows;assert.equal(rows.length,expected.length);for(let i=0;i<rows.length;i++){
      assert.equal(rows[i].entryTime,expected[i].entryTime);assert.equal(rows[i].zoneKey,expected[i].zoneKey);assert.ok(Math.abs(rows[i].netR-expected[i].netR)<1e-8);}}
  }}
const laterPass=selected.id!=='baseline76'&&paths.every(p=>goal(later[selected.id][p].summary,later.baseline76[p].summary));
const conclusion={selected:selected.id,laterPass,fullPeriodAllGoals:trials.filter(t=>!t.benchmark&&paths.every(p=>goal(full[t.id][p].summary,full.baseline76[p].summary))).map(t=>t.id),
  decision:laterPass?'Frozen filter passed this previously inspected chronological check; fresh data still required.':'No filter established every requested improvement in chronological selection/check; baseline remains.'};
const output={method,sourceSHA256:hash,selection,conclusion,training,later,full,monthly};fs.writeFileSync(stem+'.json',JSON.stringify(output,null,2));
const f=(n:number)=>n.toFixed(2),md=['# Actual TP vs SL: additional filters','',JSON.stringify(conclusion),'',
  'Sep18–Dec17,2026. $50 initial risk. All-position final exit; no partial profits counted as TP. HL path shown.',
  '', '| Filter | Closed | TP | SL | Win % | Gross HL | Gross LH | Net at .20 HL | Net at .50 HL | Drawdown HL | Unresolved |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ...trials.map(t=>{const s=full[t.id].HL.summary,l=full[t.id].LH.summary;return `| ${t.id} | ${s.closed} | ${s.TP} | ${s.SL} | ${f(s.gross.winPercent)}% | $${f(s.gross.netUSD)} | $${f(l.gross.netUSD)} | $${f(s.cost020.netUSD)} | $${f(s.cost050.netUSD)} | $${f(s.gross.maxDrawdownUSD)} | ${s.unresolved} |`;}),
  '', '## Frozen plan','',...Object.entries(method).map(([k,v])=>`- **${k}:** ${typeof v==='object'?JSON.stringify(v):v}`),'','## Frozen selection','',JSON.stringify(selection,null,2),
  '', '## Monthly gross HL P/L','', '| Filter | Sep18–30 | October | November | Dec1–17 |','|---|---:|---:|---:|---:|',
  ...trials.map(t=>`| ${t.id} | ${['2026-09','2026-10','2026-11','2026-12'].map(m=>'$'+f(monthly[t.id].HL[m]?.gross.netUSD??0)).join(' | ')} |`),
  '', 'Repeated/adaptive same-history research. No live rule changes. Literal TP is not synonymous with profit after costs; very small TP can lose after fees.'];fs.writeFileSync(stem+'.md',md.join('\n')+'\n');
const cols=['variant','entryUTC','direction','zoneKey','entry','initialStop','risk','referenceWick','originalTarget','target','targetR','previousZoneExit','status','remaining','netR','grossUSD','cost020USD','cost050USD'];
for(const p of paths){const rows=trials.flatMap(t=>full[t.id][p].rows),esc=(v:any)=>{const s=String(v??'');return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;};
  fs.writeFileSync(stem+`-${p}-trades.csv`,cols.join(',')+'\n'+rows.map(r=>cols.map(k=>esc(r[k])).join(',')).join('\n')+'\n');}
console.log(JSON.stringify({selection,conclusion,results:trials.map(t=>{const s=full[t.id].HL.summary,l=full[t.id].LH.summary;return {id:t.id,trades:s.closed,TP:s.TP,SL:s.SL,win:s.gross.winPercent,
  net:s.gross.netUSD,LH:l.gross.netUSD,cost050:s.cost050.netUSD,dd:s.gross.maxDrawdownUSD};})},null,2));
