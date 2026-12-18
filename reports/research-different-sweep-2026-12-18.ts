// Offline research; frozen finite trials, chronological selection, preserved baseline.
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { bollingerIndicators } from '../src/services/bollingerM5';
import { replaySweep, verifyReplay } from './m15-sweep-replay-2026-12-18';
import type { StructureCandle as Bar } from '../src/services/marketStructure';

const stem='reports/different-sweep-research-2026-12-18';
type Rule={id:string;name:string;minR?:number;buffer?:number};
const rules:Rule[]=[
  {id:'baseline',name:'Preserved different-color sweep'},
  {id:'target05',name:'Nearest M5 target at least 0.5R',minR:.5},
  {id:'target1',name:'Nearest M5 target at least 1R',minR:1},
  {id:'target15',name:'Nearest M5 target at least 1.5R',minR:1.5},
  {id:'ema200',name:'M5 close on trade side of EMA200'},
  {id:'ema2050',name:'M5 EMA20/50 agree with trade'},
  {id:'ema15',name:'M15 close on trade side of EMA50'},
  {id:'adxtrend',name:'M5 ADX14 >=25 and DI direction agrees'},
  {id:'adxrange',name:'M5 ADX14 <25 (reversal regime)'},
  {id:'atr',name:'Confirmation range <=2 previous M1 ATR14'},
  {id:'strongClose',name:'Sweep closes beyond swept candle opposite wick'},
  {id:'buffer',name:'Include 3-pip buffer in 50% partial trigger',buffer:.3},
];
const from=Date.UTC(2026,8,18)/1000,split=Date.UTC(2026,10,1)/1000,until=Date.UTC(2026,11,18)/1000;
const method={createdUTC:new Date().toISOString(),rules,riskUSD:50,pipSize:.1,
  training:'2026-09-18 through 2026-10-31 UTC',laterCheck:'2026-11-01 through 2026-12-17 UTC',
  selection:'Training only: at least 12 closed trades; worse-path net at 0.20 price-unit round-trip cost must beat baseline; worst closed drawdown cannot exceed baseline. Rank by worse-path 0.20-cost net, then lower drawdown, then rule id. No rule combinations or parameter retuning. If none qualifies, retain baseline.',
  leakage:'Indicators use only fully closed bars available at entry; prior M1 ATR excludes confirmation candle. Each period starts flat, and history ends at its cutoff. Full-period results computed only AFTER writing frozen selection. This is not untouched validation: all periods were previously viewed when developing the base strategy.',
  preservation:'The accepted different-color sweep remains the baseline. No source/dashboard/MT5 execution changes. All existing depth, body, SL, M5/3R target, sessions and sizing rules preserved except stated single trial.',
  scheduling:'All eligible saved candidates, filtered before portfolio scheduling. One position, one zone entry. Independently reschedule every variant and period for both OHLC paths. Unresolved excluded and disclosed.',
  buffer:'Only buffer trial adds 0.30 price units (3 pips) to raw entry-to-sweep distance for the half-close trigger. Changed stop remains 3 pips beyond sweep wick. Initial SL unchanged.',
  indicators:'Reuse repository bollingerIndicators for Wilder ATR14/ADX14 and SMA-seeded EMA200. SMA-seeded EMA20/50 and Wilder +/-DM direction are calculated on full closed history with no future values.',
  sources:[
    {title:'Fidelity: EMA',url:'https://www.fidelity.com/learning-center/trading-investing/technical-analysis/technical-indicator-guide/ema'},
    {title:'Fidelity: ATR',url:'https://www.fidelity.com/learning-center/trading-investing/technical-analysis/technical-indicator-guide/atr'},
    {title:'Fidelity: DMI / ADX',url:'https://www.fidelity.com/learning-center/trading-investing/technical-analysis/technical-indicator-guide/dmi'},
  ],
  limits:'Exploratory small-sample bid-OHLC; fractional position sizing; no measured broker spread, commissions or slippage. 0.20/0.50 price-unit costs are sensitivity assumptions. Current broker UTC offset used historically; past broker DST unverified. Multiple trials inflate chance of apparent improvement; literature explains indicators, not profitability of this strategy.',
};
fs.writeFileSync(stem+'-plan.json',JSON.stringify(method,null,2));
const saved=JSON.parse(fs.readFileSync('reports/m15-sweep-backtest-2026-12-18-candidates.json','utf8'));
const existing=JSON.parse(fs.readFileSync('reports/m15-sweep-improvements-2026-12-18.json','utf8'));
const raw=fs.readFileSync(saved.method.source,'utf8');
assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),saved.method.sourceSHA256);
const archive=JSON.parse(raw);
const clean=(bars:Bar[],seconds:number)=>[...new Map(bars.filter(b=>b.complete!==false&&b.time+seconds<=until
  &&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)).map(b=>[b.time,b])).values()].sort((a,b)=>a.time-b.time);
const m1=clean(archive.candles.M1,60),m5=clean(archive.candles.M5,300),m15=clean(archive.candles.M15,900);
function ema(bars:Bar[],length:number){let value=NaN,sum=0;return bars.map((b,i)=>{
  if(i<length)sum+=b.close;if(i===length-1)value=sum/length;else if(i>=length)value+=2/(length+1)*(b.close-value);return value;
});}
function dmDirection(bars:Bar[]){let plus=0,minus=0;return bars.map((b,i)=>{
  const up=i?b.high-bars[i-1].high:0,down=i?bars[i-1].low-b.low:0;
  const p=up>down&&up>0?up:0,m=down>up&&down>0?down:0;
  if(i<14){plus+=p;minus+=m;if(i===13){plus/=14;minus/=14;}}
  else{plus=(plus*13+p)/14;minus=(minus*13+m)/14;}
  return i<13?0:Math.sign(plus-minus);
});}
console.log(verifyReplay());
const constant:Bar[]=Array.from({length:210},(_,i)=>({time:i*60,open:100,high:101,low:99,close:100,complete:true}));
assert.equal(ema(constant,50)[209],100);assert.equal(bollingerIndicators(constant)[209].atr,2);
const prefix=m5.slice(0,300),a=bollingerIndicators(prefix),b=bollingerIndicators(m5);
for(const i of [199,250,299])assert.deepEqual(a[i],b[i],'Indicator prefix causality');
const i1=bollingerIndicators(m1),i5=b,ema20=ema(m5,20),ema50=ema(m5,50),ema15=ema(m15,50),dm=dmDirection(m5);
const lastClosed=(bars:Bar[],seconds:number,at:number)=>{let lo=0,hi=bars.length;while(lo<hi){const mid=(lo+hi)>>>1;if(bars[mid].time+seconds<=at)lo=mid+1;else hi=mid;}return lo-1;};
const candidates:any[]=saved.candidates.filter((r:any)=>r.kind==='DIFFERENT-COLOR SWEEP').map((r:any)=>{
  const j=lastClosed(m5,300,r.entryTime),k=lastClosed(m15,900,r.entryTime),c=m1[r.index],ref=m1[r.reference];
  assert.ok(m5[j].time+300<=r.entryTime&&m15[k].time+900<=r.entryTime&&c.time+60===r.entryTime);
  return {...r,features:{m5Time:m5[j].time,m15Time:m15[k].time,m5Close:m5[j].close,m15Close:m15[k].close,
    ema200:i5[j].ema,ema20:ema20[j],ema50:ema50[j],ema15:ema15[k],adx:i5[j].adx,dm:dm[j],
    atrPrevious:i1[r.index-1].atr,confirmationRange:c.high-c.low,strongClose:r.sign===1?c.close>ref.high:c.close<ref.low}};
});
function allow(r:any,rule:Rule){const f=r.features;
  if(rule.minR&&r.targetR+1e-9<rule.minR)return false;
  switch(rule.id){
    case 'ema200':return r.sign*(f.m5Close-f.ema200)>0;
    case 'ema2050':return r.sign*(f.ema20-f.ema50)>0;
    case 'ema15':return r.sign*(f.m15Close-f.ema15)>0;
    case 'adxtrend':return f.adx>=25&&f.dm===r.sign;
    case 'adxrange':return Number.isFinite(f.adx)&&f.adx<25;
    case 'atr':return Number.isFinite(f.atrPrevious)&&f.confirmationRange<=2*f.atrPrevious;
    case 'strongClose':return f.strongClose;
    default:return true;
  }
}
function summary(rows:any[]){const closed=rows.filter(r=>r.remaining<1e-8);
  const metric=(key:string)=>{let net=0,peak=0,dd=0;const vs=closed.map(r=>r[key]);
    for(const v of vs){net+=v;peak=Math.max(peak,net);dd=Math.max(dd,peak-net);}
    return {netUSD:net,profitUSD:vs.filter(v=>v>0).reduce((x,y)=>x+y,0),lossUSD:vs.filter(v=>v<0).reduce((x,y)=>x+y,0),
      wins:vs.filter(v=>v>1e-7).length,losses:vs.filter(v=>v< -1e-7).length,flat:vs.filter(v=>Math.abs(v)<=1e-7).length,
      winPercent:closed.length?vs.filter(v=>v>1e-7).length/closed.length*100:0,maxDrawdownUSD:dd};};
  return {entries:rows.length,closed:closed.length,unresolved:rows.length-closed.length,
    TP:closed.filter(r=>r.status.endsWith('TP')).length,fullSL:closed.filter(r=>r.status==='FULL SL').length,
    partialThenSL:closed.filter(r=>r.status==='PARTIAL THEN SL').length,gross:metric('grossUSD'),cost020:metric('cost020USD'),cost050:metric('cost050USD')};
}
function run(rule:Rule,start:number,end:number,path:'HL'|'LH'){
  const bars=m1.filter(b=>b.time+60<=end),used=new Set<string>(),seen=new Set<string>(),rows:any[]=[];let busy=-Infinity;
  for(const r of candidates){
    if(r.entryTime<start||r.entryTime>=end||!allow(r,rule))continue;
    const key=`${r.entryTime}:${r.zoneKey}`;if(seen.has(key))continue;seen.add(key);
    if(r.entryTime<=busy||used.has(r.zoneKey))continue;
    const outcome=replaySweep({entry:r.entry,stop:r.stop,sign:r.sign,sweepWick:r.referenceWick,target:r.target,triggerBuffer:rule.buffer??0},bars,r.entryIndex,path);
    const triggerDistance=r.sign*(r.entry-r.referenceWick)+(rule.buffer??0);
    rows.push({...r,...outcome,variant:rule.id,triggerBuffer:rule.buffer??0,triggerDistance,initialStop:r.stop,
      grossUSD:outcome.netR*50,cost020USD:outcome.netR*50-.2/r.risk*(1-outcome.remaining)*50,
      cost050USD:outcome.netR*50-.5/r.risk*(1-outcome.remaining)*50});
    used.add(r.zoneKey);busy=outcome.endTime;
  }
  return {summary:summary(rows),rows};
}
const paths=['HL','LH'] as const,training:any={};
for(const rule of rules)training[rule.id]=Object.fromEntries(paths.map(p=>[p,run(rule,from,split,p)]));
const worstNet=(r:any)=>Math.min(r.HL.summary.cost020.netUSD,r.LH.summary.cost020.netUSD);
const worstDD=(r:any)=>Math.max(r.HL.summary.cost020.maxDrawdownUSD,r.LH.summary.cost020.maxDrawdownUSD);
const baseNet=worstNet(training.baseline),baseDD=worstDD(training.baseline);
const eligible=rules.filter(r=>r.id!=='baseline'&&Math.min(...paths.map(p=>training[r.id][p].summary.closed))>=12
  &&worstNet(training[r.id])>baseNet+1e-7&&worstDD(training[r.id])<=baseDD+1e-7)
  .sort((a,b)=>worstNet(training[b.id])-worstNet(training[a.id])||worstDD(training[a.id])-worstDD(training[b.id])||a.id.localeCompare(b.id));
const selected=eligible[0]??rules[0];
const selection={frozenUTC:new Date().toISOString(),selected,eligible:eligible.map(r=>r.id),trainingBaselineNet020:baseNet,
  trainingSelectedNet020:worstNet(training[selected.id]),trainingOnly:true,warning:'Previously inspected cohort; chronological check is not untouched validation.'};
fs.writeFileSync(stem+'-frozen-selection.json',JSON.stringify(selection,null,2));
// Only after selection has been frozen may the later/full-period results be calculated.
const later:any={},full:any={},monthly:any={};
for(const rule of rules){
  later[rule.id]=Object.fromEntries(paths.map(p=>[p,run(rule,split,until,p)]));
  full[rule.id]=Object.fromEntries(paths.map(p=>[p,run(rule,from,until,p)]));
  monthly[rule.id]={};
  for(const p of paths){const rows=full[rule.id][p].rows;
    const month=(r:any)=>new Date((r.entryTime+20700)*1000).toISOString().slice(0,7);
    monthly[rule.id][p]=Object.fromEntries([...new Set(rows.map(month))].map(m=>[m,summary(rows.filter((r:any)=>month(r)===m))]));
    if(rule.id==='baseline'){
      const expected=existing.trades.different[p];assert.equal(rows.length,expected.length);
      for(let i=0;i<rows.length;i++){assert.equal(rows[i].entryTime,expected[i].entryTime);assert.equal(rows[i].zoneKey,expected[i].zoneKey);assert.ok(Math.abs(rows[i].netR-expected[i].netR)<1e-8);}
    }
  }
}
const success=worstNet(later[selected.id])>worstNet(later.baseline)+1e-7&&worstDD(later[selected.id])<=worstDD(later.baseline)+1e-7;
const conclusion={selected: selected.id,laterNetImproves:worstNet(later[selected.id])>worstNet(later.baseline)+1e-7,
  laterDrawdownNoWorse:worstDD(later[selected.id])<=worstDD(later.baseline)+1e-7,meetsBoth:success,
  retainedBaseline:!success,decision:success?'Candidate passed this previously inspected chronological comparison; forward validation still required.':'Keep preserved different-color baseline. No validated improvement established.'};
const output={method,selection,conclusion,sourceSHA256:saved.method.sourceSHA256,candidateCount:candidates.length,training,later,full,monthly};
fs.writeFileSync(stem+'.json',JSON.stringify(output,null,2));
const f=(n:number)=>n.toFixed(2);
const md=['# Different-color sweep: further research','',JSON.stringify(conclusion),'',
  '| Single change | Closed HL | TP | Full SL | Partial then SL | Win % | Full gross HL | Full gross LH | Full net at 0.20 HL | Full net at 0.50 HL | Training net 0.20 HL | Later net 0.20 HL |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ...rules.map(r=>{const s=full[r.id].HL.summary,t=full[r.id].LH.summary;return `| ${r.name} | ${s.closed} | ${s.TP} | ${s.fullSL} | ${s.partialThenSL} | ${f(s.gross.winPercent)}% | $${f(s.gross.netUSD)} | $${f(t.gross.netUSD)} | $${f(s.cost020.netUSD)} | $${f(s.cost050.netUSD)} | $${f(training[r.id].HL.summary.cost020.netUSD)} | $${f(later[r.id].HL.summary.cost020.netUSD)} |`;}),
  '', '## Frozen selection','',JSON.stringify(selection,null,2),'','## Method','',
  ...Object.entries(method).map(([k,v])=>`- **${k}:** ${typeof v==='object'?JSON.stringify(v):v}`),
  '', '## Full-period monthly P/L before costs (HL path)','',
  '| Rule | September from 18th | October | November | December through 17th |','|---|---:|---:|---:|---:|',
  ...rules.map(r=>`| ${r.name} | ${['2026-09','2026-10','2026-11','2026-12'].map(m=>'$'+f(monthly[r.id].HL[m]?.gross.netUSD??0)).join(' | ')} |`),
  '', 'Full history is exploratory, not untouched validation. Baseline unchanged; no live deployment.'];
fs.writeFileSync(stem+'.md',md.join('\n')+'\n');
const columns=['variant','entryUTC','direction','zoneKey','entry','initialStop','risk','referenceWick','triggerDistance','triggerBuffer','target','targetR','status','partial','remaining','netR','grossUSD','cost020USD','cost050USD'];
for(const p of paths){const rows=rules.flatMap(r=>full[r.id][p].rows),esc=(x:any)=>{const s=String(x??'');return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;};
  fs.writeFileSync(stem+`-${p}-trades.csv`,columns.join(',')+'\n'+rows.map(r=>columns.map(k=>esc(r[k])).join(',')).join('\n')+'\n');}
console.log(JSON.stringify({selection,conclusion,results:rules.map(r=>({id:r.id,name:r.name,
  train:training[r.id].HL.summary.cost020.netUSD,later:later[r.id].HL.summary.cost020.netUSD,
  HL:full[r.id].HL.summary,LH:full[r.id].LH.summary})),report:stem+'.md'},null,2));
