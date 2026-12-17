// Offline target-policy comparison; reuses existing signals and replay engine.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { analyzeMarketStructure, type StructureCandle as Bar, type StructureZone } from '../src/services/marketStructure';
import { isNepalTradingTime } from '../src/services/tradingTime';
import { replayStudy } from './one-minute-entry-engine';

const root='reports/',stem=root+'one-minute-target-fallback-2026-12-17';
const read=(name:string)=>JSON.parse(fs.readFileSync(root+name,'utf8'));
const prior=read('one-minute-body60-trading-hours-2026-12-17.json');
const plan={
  createdUTC:new Date().toISOString(),initialRiskUSD:50,
  policies:{baseline:'Nearest opposing M5 zone, unchanged.',
    fixed3R:'Only when nearest opposing M5 target is below 1R, replace final target with 3R. Otherwise keep original target.',
    nextZone:'Only when nearest opposing M5 target is below 1R, select the nearest entry-time opposing M5 zone at least 1R away. Skip if none exists.'},
  preserved:'All-three alignment, body>=60%, existing Nepal entry hours, next-open entry, original SL, half closed at 1R and 80% of remaining at 3R. Fixed 3R final exit therefore pays 2R total with these partials, not 3R.',
  cutoff:'Reconstruct M5 from last 1500 bars fully closed at entry time. Use all active valid opposing types; retain original confirmation mapping M5->M15. Never use later zones.',
  portfolio:'Reschedule all eligible saved candidates per policy/path, one position and one fib-source entry. Longer holding can block later entries. No entry outside trading hours; no forced session-end exit.',
  evaluation:'Report all policies on original and newer cohorts. Both periods already inspected; exploratory comparison, no untouched holdout or policy selection from this run.',
  limits:'Same bid-OHLC two-path replay, approximate SL/OB, fractional volume, gap censoring, static target and assumed costs as original. Ignoring a nearby zone as TP does not remove its price-rejection risk.',
};
fs.writeFileSync(stem+'-plan.json',JSON.stringify(plan,null,2));
// Guard against mistakenly pricing a 3R final target as 3R full-position profit.
assert.ok(Math.abs(replayStudy({entry:100,stop:90,sign:1,target:130},
  [{time:0,open:100,high:131,low:99,close:130,complete:true}],0,'HL').netR-2)<1e-9);

type Policy='baseline'|'fixed3R'|'nextZone';
type Path='hl'|'lh';
const policies:Policy[]=['baseline','fixed3R','nextZone'];
const paths:Path[]=['hl','lh'];
const all:any={};
const byCohort:any={};
const nepalMonth=(time:number)=>new Date((time+20700)*1000).toISOString().slice(0,7);
function clean(bars:Bar[]){return [...new Map(bars.filter(b=>b.complete!==false&&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)
  &&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)).map(b=>[b.time,b])).values()].sort((a,b)=>a.time-b.time);}
function eligible(zone:StructureZone,at:number){return zone.active&&zone.status==='valid'
  &&(zone.activeFromTime??zone.startTime)<=at&&(zone.confirmationTime??zone.startTime)<=at;}
function summarize(selected:any[],path:Path){
  const closed=selected.filter(r=>['SL','5M-zone'].includes(r[path].status));
  const metrics=(cost:number)=>{
    let net=0,peak=0,dd=0,profit=0,loss=0,wins=0,losses=0,flat=0;
    for(const r of closed){const value=r[path].netR*50-cost/(r.riskPips*.1)*50;
      net+=value;peak=Math.max(peak,net);dd=Math.max(dd,peak-net);
      if(value>1e-7){wins++;profit+=value;}else if(value<-1e-7){losses++;loss+=value;}else flat++;}
    return {closed:closed.length,wins,losses,flat,winPercent:closed.length?wins/closed.length*100:0,
      profitUSD:profit,lossUSD:loss,netUSD:net,drawdownUSD:dd};
  };
  return {gross:metrics(0),cost020:metrics(.2),cost050:metrics(.5),
    unresolved:selected.filter(r=>!closed.includes(r)).map(r=>({entryUTC:r.entryUTC,status:r[path].status,realizedUSD:r[path].netR*50,remaining:r[path].remaining})),
    TP:closed.filter(r=>r[path].status==='5M-zone').length,
    profitablePartialThenSL:closed.filter(r=>r[path].status==='SL'&&r[path].netR>1e-8).length,
    fullSL:closed.filter(r=>r[path].netR< -1e-8).length,
    reached1R:closed.filter(r=>r[path].reached1R).length,reached3R:closed.filter(r=>r[path].reached3R).length,
    changedTargetTrades:closed.filter(r=>r.changedTarget).length,
    signalIndices:selected.map(r=>r.signalIndex)};
}

for(const [cohort,studyName,priceName] of [
  ['original','one-minute-entry-study-2026-12-17.json','scalp-obstacle-research-2026-11-26-market-data.json'],
  ['newer','one-minute-entry-newer-study-2026-12-17.json','one-minute-entry-newer-market-data-2026-12-17.json'],
]){
  const saved=read(studyName),archive=read(priceName),m1=clean(archive.candles.M1),m5=clean(archive.candles.M5);
  const positions=new Map(m1.map((b,i)=>[b.time,i]));
  const rows:any[]=[];let reconstructed=0;
  for(const r of saved.candidates){
    if(!r.aligned||!isNepalTradingTime(r.entryTime))continue;
    const signalTime=Date.parse(r.signalUTC)/1000,index=positions.get(signalTime)!;
    const b=m1[index];
    if(!isNepalTradingTime(signalTime+60)||Math.abs(b.close-b.open)/(b.high-b.low)+1e-8<.6)continue;
    assert.equal(m1[index+1].time,r.entryTime);
    assert.ok(Math.abs(m1[index+1].open-r.entry)<1e-8);
    let alternative:any=undefined,targets:any[]=[];
    const sign=r.direction==='BUY'?1:-1,risk=sign*(r.entry-r.stop);
    assert.ok(risk>0);
    if(r.targetR<1){
      const history=m5.filter(c=>c.time+300<=r.entryTime).slice(-1500);
      assert.ok(history.every(c=>c.time+300<=r.entryTime));
      const snapshot=analyzeMarketStructure(history,{allowSupplyDemand:true,sourceBarSeconds:300,confirmationBarSeconds:900,zoneVisualBars:30});
      targets=snapshot.zones.filter(z=>eligible(z,r.entryTime)&&z.isBuy!==(sign===1))
        .map(z=>({price:sign===1?z.bottom:z.top,name:z.name,startTime:z.startTime,availableAt:Math.max(z.activeFromTime??z.startTime,z.confirmationTime??z.startTime)}))
        .filter(t=>sign*(t.price-r.entry)>1e-8).sort((a,b)=>sign*(a.price-b.price));
      assert.ok(targets.length);
      assert.ok(Math.abs(targets[0].price-r.target)<1e-7,'Entry-time nearest M5 target must reproduce saved target');
      alternative=targets.find(t=>sign*(t.price-r.entry)/risk>=1);
      reconstructed++;
    }
    const outcomes:any={};
    for(const policy of policies){
      if(policy==='nextZone'&&r.targetR<1&&!alternative){outcomes[policy]=null;continue;}
      const target=policy==='fixed3R'&&r.targetR<1?r.entry+sign*risk*3
        :policy==='nextZone'&&r.targetR<1?alternative.price:r.target;
      const targetKind=policy==='fixed3R'&&r.targetR<1?'3R fallback'
        :policy==='nextZone'&&r.targetR<1?alternative.name:r.targetZone;
      if(policy==='nextZone'&&r.targetR<1){assert.ok(alternative.availableAt<=r.entryTime);assert.ok(sign*(target-r.entry)/risk>=1);}
      const setup={entry:r.entry,stop:r.stop,sign,target};
      const hl=replayStudy(setup,m1,index+1,'HL'),lh=replayStudy(setup,m1,index+1,'LH');
      if(policy==='baseline')for(const path of paths){const o=path==='hl'?hl:lh;
        assert.equal(o.status,r[path].status);assert.equal(o.endTime,r[path].endTime);assert.ok(Math.abs(o.netR-r[path].netR)<1e-8);}
      outcomes[policy]={...r,originalTarget:r.target,originalTargetR:r.targetR,target,targetKind,
        targetR:sign*(target-r.entry)/risk,changedTarget:Math.abs(target-r.target)>1e-8,hl,lh};
    }
    rows.push({signalIndex:r.signalIndex,entryUTC:r.entryUTC,originalTargetR:r.targetR,knownAlternatives:targets,outcomes});
  }
  const result:any={candidateCount:rows.length,reconstructedSub1R:reconstructed,
    nextZoneMissing:rows.filter(r=>r.outcomes.nextZone===null).length};
  for(const policy of policies){
    result[policy]={};
    for(const path of paths){
      const selected:any[]=[],used=new Set<string>();let busy=-Infinity;
      for(const candidate of rows){const r=candidate.outcomes[policy];if(!r||r.entryTime<=busy||used.has(r.key))continue;
        selected.push(r);used.add(r.key);busy=r[path].endTime;}
      const monthly=Object.fromEntries([...new Set(selected.map(r=>nepalMonth(r.entryTime)))].sort()
        .map(month=>[month,summarize(selected.filter(r=>nepalMonth(r.entryTime)===month),path)]));
      result[policy][path]={...summarize(selected,path),monthly};
      if(policy==='baseline'){
        const expected=prior.results[cohort].trading_hours[path];
        assert.deepEqual(result[policy][path].signalIndices,expected.signalIndices);
        assert.ok(Math.abs(result[policy][path].gross.netUSD-expected.total.netUSD)<1e-8);
      }
      const header=['entryUTC','direction','entry','stop','originalTarget','originalTargetR','target','targetKind','targetR','changedTarget'];
      fs.writeFileSync(`${stem}-${cohort}-${policy}-${path}-trades.csv`,[
        [...header,'status','grossR','grossUSD','netUSD_cost020','reached1R','reached3R','remaining'].join(','),
        ...selected.map(r=>{
          const o=r[path],closed=['SL','5M-zone'].includes(o.status);
          return [...header.map(k=>r[k]),o.status,closed?o.netR:'',closed?o.netR*50:'',closed?(o.netR-.2/(r.riskPips*.1))*50:'',o.reached1R,o.reached3R,o.remaining].join(',');
        }),
      ].join('\n'));
    }
  }
  all[cohort]=result;byCohort[cohort]=rows;
  console.log(JSON.stringify({cohort,candidates:rows.length,sub1R:reconstructed,missingNextZone:result.nextZoneMissing}));
}
const hashes=Object.fromEntries(['reports/one-minute-entry-engine.ts','reports/study-one-minute-target-fallback-2026-12-17.ts','src/services/marketStructure.ts','src/services/tradingTime.ts']
  .map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')]));
fs.writeFileSync(stem+'.json',JSON.stringify({plan,results:all,candidates:byCohort,hashes},null,2));
const monthlyRows:string[]=[],totalRows:string[]=[];
for(const [cohort,result] of Object.entries(all) as [string,any][]){
  for(const policy of policies){
    for(const path of paths){
      const s=result[policy][path];
      totalRows.push(`| ${cohort} | ${policy} | ${path} | ${s.gross.closed} | ${s.gross.wins}/${s.gross.losses}/${s.gross.flat} | ${s.gross.winPercent.toFixed(1)}% | ${s.gross.netUSD.toFixed(2)} | ${s.cost020.netUSD.toFixed(2)} | ${s.gross.drawdownUSD.toFixed(2)} | ${s.unresolved.length} |`);
      if(path==='hl')for(const [month,m] of Object.entries(s.monthly) as [string,any][])monthlyRows.push(`| ${cohort} | ${month} | ${policy} | ${m.gross.closed} | ${m.TP} | ${m.profitablePartialThenSL} | ${m.fullSL} | ${m.gross.flat} | ${m.gross.winPercent.toFixed(1)}% | ${m.gross.profitUSD.toFixed(2)} | ${m.gross.lossUSD.toFixed(2)} | ${m.gross.netUSD.toFixed(2)} | ${m.cost020.netUSD.toFixed(2)} | ${m.unresolved.length} |`);
    }
  }
}
const md=['# 1M trading-hours study: target fallback below 1R','',
  'Fixed initial risk $50 per trade. Only sub-1R nearest targets are replaced; all other targets and management stay unchanged. These are exploratory results on previously inspected data.','',
  '| Cohort | Policy | OHLC path | Closed | Wins/losses/flat | Win rate | Gross USD | USD at 0.20 cost | Gross drawdown USD | Unresolved |',
  '|---|---|---|---:|---|---:|---:|---:|---:|---:|',...totalRows,'',
  '| Cohort | Month (Nepal) | Policy | Closed | TP | Partial profit then SL | Full SL | RF | Win rate | Profit USD | Loss USD | Net USD | USD at 0.20 cost | Unresolved |',
  '|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',...monthlyRows,'',
  ...Object.entries(plan).map(([k,v])=>`- **${k}:** ${typeof v==='object'?JSON.stringify(v):v}`),
  '', 'Validation: baseline portfolio IDs, target levels and exact returns reproduced; alternative M5 zones reconstructed using entry-time closed history only; 3R partial-exit payout verified. JSON includes both paths, every candidate alternative and all unresolved outcomes.',
].join('\n');
fs.writeFileSync(stem+'.md',md);
console.log(JSON.stringify({report:stem+'.md',results:all},null,2));
