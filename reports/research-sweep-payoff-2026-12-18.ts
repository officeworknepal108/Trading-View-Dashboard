// Offline research: larger first partials and confirmation-body pullback entries.
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { analyzeMarketStructure,type StructureCandle as Bar } from '../src/services/marketStructure';
import { isNepalTradingTime } from '../src/services/tradingTime';
import { replaySweep,verifyReplay } from './m15-sweep-replay-2026-12-18';
import { bollingerIndicators } from '../src/services/bollingerM5';
const structuralStudy=process.argv.includes('--structural-r');
const stem=structuralStudy?'reports/structural-r-entry-study-2026-12-18':'reports/sweep-payoff-research-2026-12-18';
type Rule={id:string;partial:number;buffer:number;cooldown:number;distance?:number;retrace?:number;benchmark?:string;structural?:boolean;targetR?:number;filter?:'hybrid'|'ema200'|'adxRange'};
const rules:Rule[]=[
  {id:'hold69',partial:.5,buffer:5,cooldown:900,benchmark:'hold-benchmark'},
  {id:'early76',partial:0,buffer:5,cooldown:900,distance:1,benchmark:'early-benchmark'},
  {id:'middle80',partial:.5,buffer:3.5,cooldown:300,distance:1.25,benchmark:'B3.5-D1.25-P0.5-C5'},
];
for(const partial of [.75,.8])for(const buffer of [3.5,5])for(const cooldown of [300,900])rules.push({id:`market-P${partial}-B${buffer}-C${cooldown/60}`,partial,buffer,cooldown});
for(const partial of [.75,.8])for(const cooldown of [300,900])rules.push({id:`market-D2-P${partial}-C${cooldown/60}`,partial,buffer:5,cooldown,distance:2});
for(const retrace of [.25,.5])for(const partial of [.5,.75])for(const buffer of [3.5,5])rules.push({id:`limit-R${retrace}-P${partial}-B${buffer}`,retrace,partial,buffer,cooldown:300});
if(structuralStudy){
  rules.splice(3);
  for(const filter of ['hybrid','ema200','adxRange'] as const)for(const retrace of [0,.25,.5])for(const targetR of [2,3])for(const partial of [0,.5])
    rules.push({id:`${filter}-pull${retrace}-${targetR}R-P${partial}`,partial,buffer:.3,cooldown:300,retrace:retrace||undefined,structural:true,targetR,filter});
}
const from=Date.UTC(2026,8,18)/1000,split=Date.UTC(2026,10,1)/1000,until=Date.UTC(2026,11,18)/1000;
const method:any={createdUTC:new Date().toISOString(),rules,riskUSD:50,pipSize:.1,
  focus:'Higher positive-P/L win rate, higher dollar profit, fewer full losses and enough trades. Win rate includes profitable partial-then-SL; TP count is separately disclosed.',
  largerPartial:'Close 75%/80% at original raw entry-to-sweep distance; retain changed SL 3 pips beyond sweep wick and final M5/3R target. This changes the original half-close rule. It may raise win rate while reducing large winners.',
  limits:'After confirmation closes, place a limit 25%/50% of its BODY behind the next-open price. Good for three consecutive M1 candles. Cancel if planned target hits before fill, history gaps, opening price is beyond initial SL, or fill is outside sessions. One pending order or position globally.',
  fills:'Intrabar fill on each hypothetical OHLC path; opening marketable limits fill at better open. No high/low before fill can affect P/L: replay only remaining path suffix. M15 zone must still be valid in fully closed M15 structure at fill. Original signal-time M5 target remains static. No spread/queue/tick execution model; touches do not guarantee real fills.',
  preservation:'Keep all three existing benchmarks. Candidate patterns, 60% body, 60-pip move, midpoint gate, Nepal sessions and fixed $50 initial risk remain; trial stops 35/50 pips beyond confirmation wick. Fresh reference after prior zone exit and cooldown required; no stacking.',
  targets:'Original known opposing M5 zone or3R of actual initial risk, whichever closer. D2 caps at2x actual entry-to-sweep distance. Initial dollar risk stays50 for every filled order.',
  selection:'Sep18-Oct31 only, both paths: at least holding benchmark closed count and 65% gross positive-P/L win rate, full SL no greater than holding benchmark, cost020 net above holding benchmark, and cost020 drawdown <=1.25x holding benchmark. Rank worst-path cost020 net, then drawdown. Freeze before later/full comparison. If no rule qualifies, retain hold69.',
  later:'Nov1-Dec17 reset flat. Apply same criteria. All months already inspected, so neither selection nor this check is untouched validation. Adaptive repeated search; full-period best must not be portrayed as validated.',
  costs:'Gross bid OHLC, fractional position size, $50 initial risk. .20/.50 price-unit round-trip cost sensitivities are not measured fees. Missing minute censors, unresolved excluded. Historical broker DST unverified.',
  sources:[{title:'Investor.gov: order types and fill limitations',url:'https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins/investor-bulletins-14'}],
};
if(structuralStudy)Object.assign(method,{
  focus:'Different risk geometry: structural3-pip sweep-wick stop and next-open or25%/50% body-pullback entry. Literal2R/3R targets; no sub-2R final exit. Three old benchmarks retained for parity only.',
  largerPartial:'New structural trials use NO partial, or50% at exactly1R of ORIGINAL risk. Remaining position exits only at literal2R/3R. Half-close then original structural SL is gross breakeven, not a final TP.',
  limits:'After confirmation, body-pullback limit good for three contiguous M1 candles. Cancel on target-before-fill, gap-past-SL or expiry. Filled zone must still be valid in fully closed M15 structure. Only post-fill OHLC suffix replayed. All-hours permitted according to trial filter; one pending order/position globally.',
  preservation:'Original M15 zone/depth/M1 different-color sweep, body60%, move60pips retained. Initial SL is CHANGED to sweep wick plus3 adverse pips, not50 beyond confirmation. Fixed$50 initial risk means larger position sizes and higher cost sensitivity.5-minute fresh re-entry. No production changes.',
  targets:'For structural trials target=actual entry plus/minus2 or3 times actual entry-to-structural-SL distance. Ignore nearer M5 zones as exits; they remain potential obstacles. No partial full-position target pays$100/$150 before costs. Half-at1R then2R/3R pays$75/$100 total.',
  selection:'Training Sep18-Oct31 only: structural trials must have at least12 closed trades on both paths, FINAL-TP count greater than FULL-SL count, unresolved<=20% of entries, and positive cost020 net on both paths. Rank worst-path cost020 net then lower drawdown. Freeze before later/full check. If none qualifies, select no structural candidate.',
  later:'Nov1-Dec17 reset flat, same structural eligibility criteria. History previously inspected many times. This is adaptive exploratory comparison, not untouched validation.',
});
fs.writeFileSync(stem+'-plan.json',JSON.stringify(method,null,2));
console.log(verifyReplay());
const saved=JSON.parse(fs.readFileSync(structuralStudy?'reports/m15-sweep-all-hours-2026-12-18-candidates.json':'reports/m15-sweep-backtest-2026-12-18-candidates.json','utf8'));
const old=JSON.parse(fs.readFileSync('reports/sweep-exit-refinement-2026-12-18.json','utf8'));
const raw=fs.readFileSync(saved.method.source,'utf8'),hash=crypto.createHash('sha256').update(raw).digest('hex');assert.equal(hash,saved.method.sourceSHA256);
const archive=JSON.parse(raw);
const clean=(bars:Bar[],seconds:number)=>[...new Map(bars.filter(b=>b.complete!==false&&b.time+seconds<=until&&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)
  &&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)).map(b=>[b.time,b])).values()].sort((a,b)=>a.time-b.time);
const m1=clean(archive.candles.M1,60),m15=clean(archive.candles.M15,900),candidates:any[]=saved.candidates.filter((r:any)=>r.kind==='DIFFERENT-COLOR SWEEP');
const m5=clean(archive.candles.M5,300),ind5=bollingerIndicators(m5),ind1=bollingerIndicators(m1);
function allowed(r:any,rule:Rule,at=r.entryTime){
  if(!rule.structural)return isNepalTradingTime(at);
  let lo=0,hi=m5.length;while(lo<hi){const mid=(lo+hi)>>>1;if(m5[mid].time+300<=r.entryTime)lo=mid+1;else hi=mid;}
  const j=lo-1,b=m1[r.index],ref=m1[r.reference],ema=r.sign*(m5[j].close-ind5[j].ema)>0;
  if(rule.filter==='ema200')return ema;
  if(rule.filter==='adxRange')return Number.isFinite(ind5[j].adx)&&ind5[j].adx<25;
  const wick=(r.sign===1?Math.min(b.open,b.close)-b.low:b.high-Math.max(b.open,b.close))/(b.high-b.low),depth=r.sign===1?ref.low-b.low:b.high-ref.high;
  return wick+1e-9>=.1&&(isNepalTradingTime(at)||(ema&&depth>=.3-1e-9&&depth<=.5*ind1[r.index-1].atr+1e-9));
}
const zoneCache=new Map<number,Set<string>>();
function zoneValid(r:any,at:number){let lo=0,hi=m15.length;while(lo<hi){const mid=(lo+hi)>>>1;if(m15[mid].time+900<=at)lo=mid+1;else hi=mid;}
  if(!zoneCache.has(lo)){const structure=analyzeMarketStructure(m15.slice(Math.max(0,lo-1500),lo),{allowSupplyDemand:true,sourceBarSeconds:900,confirmationBarSeconds:3600,zoneVisualBars:30});
    zoneCache.set(lo,new Set(structure.zones.filter(z=>z.active&&z.status==='valid'&&z.tradeable!==false&&(z.activeFromTime??z.startTime)<=at&&(z.confirmationTime??z.startTime)<=at)
      .map(z=>`${z.isBuy?1:-1}:${z.name}:${z.startTime}:${z.bottom}:${z.top}`)));}
  return zoneCache.get(lo)!.has(r.zoneKey);
}
type Fill={index:number;price:number;points:number[];endTime:number;status:string};
function fillPending(bars:Bar[],start:number,limit:number,stop:number,target:number,sign:number,path:'HL'|'LH'):Fill{
  let endTime=bars[start]?.time??0;
  for(let i=start;i<Math.min(start+3,bars.length);i++){
    const b=bars[i];if(i>start&&b.time!==bars[i-1].time+60)return {index:-1,price:0,points:[],endTime,status:'PENDING GAP'};endTime=b.time;
    const points=path==='HL'?[b.open,b.high,b.low,b.close]:[b.open,b.low,b.high,b.close];
    if(sign*(b.open-stop)<=0)return {index:-1,price:0,points:[],endTime,status:'GAPPED PAST SL'};
    if(sign*(b.open-target)>=0)return {index:-1,price:0,points:[],endTime,status:'TARGET BEFORE FILL'};
    if(sign*(b.open-limit)<=0)return {index:i,price:b.open,points,endTime,status:'FILLED OPEN'};
    for(let j=1;j<points.length;j++){
      const a=points[j-1],z=points[j];
      const events=[{p:limit,fill:true},{p:target,fill:false}].filter(e=>e.p>=Math.min(a,z)-1e-9&&e.p<=Math.max(a,z)+1e-9)
        .sort((x,y)=>z>=a?x.p-y.p:y.p-x.p);
      if(events.length){if(!events[0].fill)return {index:-1,price:0,points:[],endTime,status:'TARGET BEFORE FILL'};
        return {index:i,price:limit,points:[limit,...points.slice(j)],endTime,status:'FILLED INTRABAR'};}
    }
  }
  return {index:-1,price:0,points:[],endTime,status:'EXPIRED'};
}
const testBar:Bar={time:0,open:100,high:120,low:94,close:99,complete:true};
assert.equal(fillPending([testBar],0,98,90,110,1,'HL').status,'TARGET BEFORE FILL');
assert.deepEqual(fillPending([testBar],0,98,90,110,1,'LH').points,[98,94,120,99]);
const summarize=(rows:any[],orders:any[])=>{const closed=rows.filter(r=>r.remaining<1e-8);
  const metrics=(key:string)=>{let net=0,peak=0,dd=0;const values=closed.map(r=>r[key]);for(const v of values){net+=v;peak=Math.max(peak,net);dd=Math.max(dd,peak-net);}
    return {netUSD:net,profitUSD:values.filter(v=>v>0).reduce((a,b)=>a+b,0),lossUSD:values.filter(v=>v<0).reduce((a,b)=>a+b,0),wins:values.filter(v=>v>1e-7).length,
      losses:values.filter(v=>v< -1e-7).length,flat:values.filter(v=>Math.abs(v)<=1e-7).length,winPercent:closed.length?values.filter(v=>v>1e-7).length/closed.length*100:0,maxDrawdownUSD:dd};};
  return {orders:orders.length,unfilled:orders.filter(o=>!o.filled).length,entries:rows.length,closed:closed.length,unresolved:rows.length-closed.length,
    TP:closed.filter(r=>r.status.endsWith('TP')).length,fullSL:closed.filter(r=>r.status==='FULL SL').length,
    profitablePartialSL:closed.filter(r=>r.status==='PARTIAL THEN SL'&&r.grossUSD>1e-7).length,losingPartialSL:closed.filter(r=>r.status==='PARTIAL THEN SL'&&r.grossUSD<-1e-7).length,
    flatPartialSL:closed.filter(r=>r.status==='PARTIAL THEN SL'&&Math.abs(r.grossUSD)<=1e-7).length,
    gross:metrics('grossUSD'),cost020:metrics('cost020USD'),cost050:metrics('cost050USD')};
};
const paths=['HL','LH'] as const;
function run(rule:Rule,start:number,end:number,path:'HL'|'LH'){
  const bars=m1.filter(b=>b.time+60<=end),seen=new Set<string>(),zoneEnds=new Map<string,number>(),rows:any[]=[],orders:any[]=[];let busy=-Infinity;
  for(const r of candidates){if(r.entryTime<start||r.entryTime>=end||!allowed(r,rule))continue;const key=`${r.entryTime}:${r.zoneKey}`;if(seen.has(key))continue;seen.add(key);
    if(r.entryTime<=busy)continue;const previous=zoneEnds.get(r.zoneKey);if(previous!==undefined&&(r.entryTime<previous+rule.cooldown||m1[r.start].time<=previous))continue;
    const confirmation=m1[r.index],stop=rule.structural?r.referenceWick-r.sign*.3:(r.sign===1?confirmation.low:confirmation.high)-r.sign*rule.buffer;
    const planned=r.entry-r.sign*(rule.retrace??0)*Math.abs(confirmation.close-confirmation.open);
    const plannedRisk=r.sign*(planned-stop),plannedDistance=r.sign*(planned-r.referenceWick);if(plannedRisk<=0||plannedDistance<=0)continue;
    const plannedTarget=rule.structural?planned+r.sign*rule.targetR!*plannedRisk:planned+r.sign*Math.min(r.sign*(r.target-planned),3*plannedRisk,rule.distance?rule.distance*plannedDistance:Infinity);
    if(r.sign*(plannedTarget-planned)<=0)continue;
    let fill:Fill={index:r.entryIndex,price:r.entry,points:[],endTime:r.entryTime,status:'MARKET'};
    if(rule.retrace)fill=fillPending(bars,r.entryIndex,planned,stop,plannedTarget,r.sign,path);
    if(fill.index<0){busy=fill.endTime;orders.push({signalTime:r.entryTime,zoneKey:r.zoneKey,filled:false,...fill});continue;}
    const entryTime=bars[fill.index].time;
    if(rule.retrace&&(!allowed(r,rule,entryTime)||!zoneValid(r,entryTime))){busy=entryTime;orders.push({signalTime:r.entryTime,zoneKey:r.zoneKey,filled:false,...fill,status:'INVALID ZONE OR SESSION'});continue;}
    const entry=fill.price,risk=r.sign*(entry-stop),distance=r.sign*(entry-r.referenceWick);
    if(risk<=0||distance<=0){busy=entryTime;orders.push({signalTime:r.entryTime,zoneKey:r.zoneKey,filled:false,...fill,status:'INVALID FILL BRACKET'});continue;}
    const target=rule.structural?entry+r.sign*rule.targetR!*risk:entry+r.sign*Math.min(r.sign*(r.target-entry),3*risk,rule.distance?rule.distance*distance:Infinity);
    if(r.sign*(target-entry)<=0)continue;
    const outcome=replaySweep({entry,stop,sign:r.sign,sweepWick:r.referenceWick,target,partialFraction:rule.partial,
      ...(rule.structural?{targetCapR:rule.targetR,triggerBuffer:risk-distance}:{}),
      ...(rule.retrace?{firstBarPoints:fill.points}:{})},bars,fill.index,path);
    const status=['M5 TP','3R TP'].includes(outcome.status)?rule.structural?'FINAL TP':Math.abs(target-r.target)<1e-8?'M5 TP':rule.distance?'DISTANCE TP':'3R TP':outcome.status;
    rows.push({...r,...outcome,status,variant:rule.id,signalEntryTime:r.entryTime,entryTime,entryUTC:new Date(entryTime*1000).toISOString(),entryIndex:fill.index,entry,
      initialStop:stop,risk,riskPips:risk/.1,originalTarget:r.target,target,targetR:r.sign*(target-entry)/risk,partialFraction:rule.partial,previousZoneExit:previous??null,
      fill,plannedEntry:planned,plannedTarget,stopBuffer:rule.buffer,cooldown:rule.cooldown,structural:rule.structural??false,grossUSD:outcome.netR*50,
      cost020USD:outcome.netR*50-.2/risk*(1-outcome.remaining)*50,cost050USD:outcome.netR*50-.5/risk*(1-outcome.remaining)*50});
    orders.push({signalTime:r.entryTime,zoneKey:r.zoneKey,filled:true,...fill});busy=outcome.endTime;zoneEnds.set(r.zoneKey,busy);
  }
  return {summary:summarize(rows,orders),rows,orders};
}
const training:any={};for(const rule of rules)training[rule.id]=Object.fromEntries(paths.map(p=>[p,run(rule,from,split,p)]));
const goal=(a:any,b:any)=>a.closed>=b.closed&&a.gross.winPercent>=65&&a.fullSL<=b.fullSL&&a.cost020.netUSD>b.cost020.netUSD+1e-7&&a.cost020.maxDrawdownUSD<=1.25*b.cost020.maxDrawdownUSD+1e-7;
const net=(p:any)=>Math.min(...paths.map(k=>p[k].summary.cost020.netUSD)),dd=(p:any)=>Math.max(...paths.map(k=>p[k].summary.cost020.maxDrawdownUSD));
const structuralEligible=(v:any)=>paths.every(p=>{const s=v[p].summary;return s.closed>=12&&s.TP>s.fullSL&&s.unresolved<=.2*s.entries&&s.cost020.netUSD>0;});
const eligible=rules.filter(r=>!r.benchmark&&(structuralStudy?structuralEligible(training[r.id]):paths.every(p=>goal(training[r.id][p].summary,training.hold69[p].summary))))
  .sort((a,b)=>net(training[b.id])-net(training[a.id])||dd(training[a.id])-dd(training[b.id])||a.id.localeCompare(b.id));
const selected=eligible[0]??rules[0];const selection={frozenUTC:new Date().toISOString(),selected,eligible:eligible.map(r=>r.id),trainingOnly:true};
fs.writeFileSync(stem+'-frozen-selection.json',JSON.stringify(selection,null,2));
const later:any={},full:any={},monthly:any={};
for(const rule of rules){later[rule.id]=Object.fromEntries(paths.map(p=>[p,run(rule,split,until,p)]));full[rule.id]=Object.fromEntries(paths.map(p=>[p,run(rule,from,until,p)]));monthly[rule.id]={};
  for(const p of paths){const rows=full[rule.id][p].rows,month=(r:any)=>new Date((r.entryTime+20700)*1000).toISOString().slice(0,7);
    monthly[rule.id][p]=Object.fromEntries([...new Set(rows.map(month))].map(m=>[m,summarize(rows.filter((r:any)=>month(r)===m),[])]));
    if(rule.benchmark){const expected=old.full[rule.benchmark][p].rows;assert.equal(rows.length,expected.length);for(let i=0;i<rows.length;i++){
      assert.equal(rows[i].entryTime,expected[i].entryTime);assert.equal(rows[i].zoneKey,expected[i].zoneKey);assert.ok(Math.abs(rows[i].netR-expected[i].netR)<1e-8);}}
  }
}
const laterPass=eligible.length>0&&(structuralStudy?structuralEligible(later[selected.id]):paths.every(p=>goal(later[selected.id][p].summary,later.hold69[p].summary)));
const conclusion={selected:selected.id,laterPass,fullPeriodGoals:rules.filter(r=>!r.benchmark&&(structuralStudy?structuralEligible(full[r.id]):paths.every(p=>goal(full[r.id][p].summary,full.hold69[p].summary)))).map(r=>r.id),
  decision:laterPass?'Selected candidate met goals in this previously inspected chronological check; fresh-data validation still required.':'Keep existing benchmarks; no new rule met all chronological criteria.'};
const output={method,sourceSHA256:hash,selection,conclusion,training,later,full,monthly};fs.writeFileSync(stem+'.json',JSON.stringify(output,null,2));
const f=(n:number)=>n.toFixed(2);
const md=[structuralStudy?'# Structural sweep-wick stop and true2R/3R targets':'# Sweep payoff research: larger partials and pullback entries','',JSON.stringify(conclusion),'',
  'Sep18–Dec17,2026; fixed $50 initial risk. Win rate counts positive total P/L, including profitable partial-then-SL. Gross HL scenario shown; all other paths in JSON.',
  '', '| Rule | Closed | TP | Profitable partial then SL | Full SL | Losing partial then SL | Flat partial then SL | Win % | Gross HL | Gross LH | Net at .20 HL | Net at .50 HL | Drawdown HL | Unfilled orders HL |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ...rules.map(r=>{const s=full[r.id].HL.summary,l=full[r.id].LH.summary;return `| ${r.id} | ${s.closed} | ${s.TP} | ${s.profitablePartialSL} | ${s.fullSL} | ${s.losingPartialSL} | ${s.flatPartialSL} | ${f(s.gross.winPercent)}% | $${f(s.gross.netUSD)} | $${f(l.gross.netUSD)} | $${f(s.cost020.netUSD)} | $${f(s.cost050.netUSD)} | $${f(s.gross.maxDrawdownUSD)} | ${s.unfilled} |`;}),
  '', '## Frozen plan','',...Object.entries(method).map(([k,v])=>`- **${k}:** ${typeof v==='object'?JSON.stringify(v):v}`),'','## Frozen selection','',JSON.stringify(selection,null,2),
  '', '## Monthly gross P/L (HL)','', '| Rule | Sep18–30 | October | November | Dec1–17 |','|---|---:|---:|---:|---:|',
  ...rules.map(r=>`| ${r.id} | ${['2026-09','2026-10','2026-11','2026-12'].map(m=>'$'+f(monthly[r.id].HL[m]?.gross.netUSD??0)).join(' | ')} |`),
  '', 'Adaptive repeated same-history research, not evidence of reliable future returns. No live changes.'];fs.writeFileSync(stem+'.md',md.join('\n')+'\n');
const columns=['variant','entryUTC','direction','zoneKey','entry','initialStop','risk','referenceWick','target','targetR','partialFraction','stopBuffer','signalEntryTime','plannedEntry','previousZoneExit','status','partial','remaining','netR','grossUSD','cost020USD','cost050USD'];
for(const p of paths){const rows=rules.flatMap(r=>full[r.id][p].rows),esc=(v:any)=>{const s=String(v??'');return /[",\n\r]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;};
  fs.writeFileSync(stem+`-${p}-trades.csv`,columns.join(',')+'\n'+rows.map(r=>columns.map(k=>esc(r[k])).join(',')).join('\n')+'\n');}
console.log(JSON.stringify({selection,conclusion,results:rules.map(r=>{const s=full[r.id].HL.summary,l=full[r.id].LH.summary;return {id:r.id,closed:s.closed,TP:s.TP,profitablePartialSL:s.profitablePartialSL,SL:s.fullSL,
  losingPartialSL:s.losingPartialSL,win:s.gross.winPercent,net:s.gross.netUSD,netLH:l.gross.netUSD,cost050:s.cost050.netUSD,dd:s.gross.maxDrawdownUSD,unfilled:s.unfilled};})},null,2));
