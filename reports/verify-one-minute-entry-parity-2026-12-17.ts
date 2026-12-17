import fs from 'node:fs';
import assert from 'node:assert/strict';
import { buildOneMinuteEntryReview } from '../src/services/oneMinuteEntry';
const read=(name:string)=>JSON.parse(fs.readFileSync('reports/'+name,'utf8'));
const expected=read('one-minute-target-fallback-2026-12-17.json');
const audit:any[]=[];
for(const [cohort,filename,studyfile] of [
  ['original','scalp-obstacle-research-2026-11-26-market-data.json','one-minute-entry-study-2026-12-17.json'],
  ['newer','one-minute-entry-newer-market-data-2026-12-17.json','one-minute-entry-newer-study-2026-12-17.json'],
]){
  const raw=read(filename),study=read(studyfile),start=performance.now();
  // The saved studies excluded the final forming bar; preserve that cohort exactly.
  const cutoff=cohort==='newer'?1795656480:0;
  const input={m1:raw.candles.M1.filter((b:any)=>b.complete!==false),m5:raw.candles.M5,m15:raw.candles.M15,
    cutoff:Date.parse(study.method.dataEnd)/1000,from:cutoff};
  const output=buildOneMinuteEntryReview(input,(done,total)=>{if(done%5000===0)console.log(cohort,done,total);});
  // Recreate each independent cohort's selection from its candidate start. The newer
  // archive includes older warmup; those trades must not consume the newer cohort.
  const rows=output.records;
  const wanted=expected.results[cohort].nextZone.hl;
  const wantedTimes=wanted.signalIndices.map((i:number)=>read(studyfile).candidates.find((r:any)=>r.signalIndex===i).entryTime);
  assert.deepEqual(rows.map(r=>r.entryTime),wantedTimes);
  assert.ok(Math.abs(rows.reduce((sum,r)=>sum+(r.netR??0)*50,0)-wanted.gross.netUSD)<1e-7);
  audit.push({cohort,trades:rows.length,netUSD:rows.reduce((sum,r)=>sum+(r.netR??0)*50,0),seconds:(performance.now()-start)/1000});
}
fs.writeFileSync('reports/one-minute-entry-chart-parity-2026-12-17.json',JSON.stringify(audit,null,2));
console.log(JSON.stringify(audit,null,2));
