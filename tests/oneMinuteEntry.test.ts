import test from 'node:test';
import assert from 'node:assert/strict';
import { qualifyOneMinuteEntry, oneMinuteReviewInput, oneMinuteRecordStatus, replayStudy,
  type OneMinuteEntryInput } from '../src/services/oneMinuteEntry';
import type { StructureCandle, StructureZone, MarketStructureResult } from '../src/services/marketStructure';

const bar=(time:number,open:number,high:number,low:number,close:number):StructureCandle=>({time,open,high,low,close,complete:true});
const market=(zones:StructureZone[],trend:MarketStructureResult['trend']='bullish'):MarketStructureResult=>({
  trend,zones,markers:[],issMarkers:[],internalMarkers:[],engulfingMarkers:[],lines:[],
});
function fixture(at=Date.UTC(2026,9,20,0,8)/1000){
  const history=[bar(at-300,100,101,97,100.5),bar(at-240,100.5,103,100,102),
    bar(at-180,102,102.5,101.5,102),bar(at-120,101.5,101.6,99.9,100.2),bar(at-60,100.2,101.5,100,101.3)];
  const zone:StructureZone={id:'m1',name:'QML',category:'mg',isBuy:true,startTime:at-300,endTime:at+600,
    activeFromTime:at-180,top:100.5,bottom:99.5,active:true,status:'valid',fibStatus:'a-plus',
    fibSourceTime:at-300,fibSourcePrice:97,fibZeroTime:at-240,fibZeroPrice:103,fibLevel50:100};
  const target=(id:string,name:StructureZone['name'],bottom:number,top:number):StructureZone=>({
    id,name,category:'mg',isBuy:false,startTime:at-3000,endTime:at+600,top,bottom,active:true,status:'valid'});
  return {history,next:bar(at,101.3,102,101,101.5),one:market([zone]),
    five:market([target('near','TJL1',102,102.3),target('far','ISS L3',108,108.5)]),fifteen:market([]),zone};
}
test('proper nonengulfing M1 reversal qualifies and replaces sub-1R target with next all-type M5 zone',()=>{
  const f=fixture(),r=qualifyOneMinuteEntry(f.history,f.next,f.one,f.five,f.fifteen)!;
  assert.ok(r);assert.equal(r.confirmation,'Proper opposite candle');
  assert.equal(r.entry,f.next.open);assert.equal(r.fib50,100);assert.ok(r.bodyPercent>=60);
  assert.equal(r.targetName,'ISS L3');assert.equal(r.target,108);assert.ok(r.targetR>=1);
  assert.ok(r.nearestTargetR<1);assert.equal(r.targetReplaced,true);
  assert.equal(r.stopReference,97);assert.equal(r.stop,96.7);
});
test('nearest M5 zone stays target when already at least 1R away; no eligible farther zone means no entry',()=>{
  const f=fixture();
  f.five.zones[0].bottom=107;f.five.zones[0].top=107.5;
  const r=qualifyOneMinuteEntry(f.history,f.next,f.one,f.five,f.fifteen)!;
  assert.equal(r.target,107);assert.equal(r.targetReplaced,false);
  f.five.zones[0].bottom=102;f.five.zones[0].top=102.3;f.five.zones.pop();
  assert.equal(qualifyOneMinuteEntry(f.history,f.next,f.one,f.five,f.fifteen),undefined);
});
test('each timeframe must agree and candle must be complete, at least 60% body and touch the structure fib50',()=>{
  const run=(f:ReturnType<typeof fixture>)=>qualifyOneMinuteEntry(f.history,f.next,f.one,f.five,f.fifteen);
  for(const field of ['one','five','fifteen'] as const){const f=fixture();f[field].trend='bearish';assert.equal(run(f),undefined);}
  {const f=fixture();f.history.at(-1)!.complete=false;assert.equal(run(f),undefined);}
  {const f=fixture();f.history.at(-1)!.high=102.3;assert.equal(run(f),undefined);}
  {const f=fixture();f.zone.fibLevel50=99.5;assert.equal(run(f),undefined);}
  {const f=fixture();f.next.time+=60;assert.equal(run(f),undefined);}
});
test('Nepal trading windows gate next-open entry and pending or future M5 zones cannot supply a target',()=>{
  const f=fixture(Date.UTC(2026,9,20,2,31)/1000);
  assert.equal(qualifyOneMinuteEntry(f.history,f.next,f.one,f.five,f.fifteen),undefined);
  const current=fixture();current.five.zones[1].confirmationTime=current.next.time+300;
  assert.equal(qualifyOneMinuteEntry(current.history,current.next,current.one,current.five,current.fifteen),undefined);
});
test('entry uses only next open, independent of unseen next-candle high/low/close',()=>{
  const f=fixture(),a=qualifyOneMinuteEntry(f.history,f.next,f.one,f.five,f.fifteen);
  f.next={...f.next,high:10000,low:1,close:9000,complete:false};
  assert.deepEqual(qualifyOneMinuteEntry(f.history,f.next,f.one,f.five,f.fifteen),a);
});
test('replay input excludes future candles and unfinished higher bars; partial M1 exposes only its open',()=>{
  const input:OneMinuteEntryInput={cutoff:600,m1:[bar(480,100,101,99,100),bar(600,100,9000,1,8000),bar(660,100,9000,1,8000)],
    m5:[bar(0,100,101,99,100),bar(300,100,102,99,101),bar(600,100,9000,1,8000)],
    m15:[bar(0,100,9000,1,8000)]};
  const view=oneMinuteReviewInput(input);
  assert.equal(view.m1.length,2);assert.equal(view.m5.length,2);assert.equal(view.m15.length,0);
  assert.deepEqual(view.m1[1],{...input.m1[1],high:100,low:100,close:100,volume:0,complete:false});
  const mutated=structuredClone(input);mutated.m1[2].open=7000;mutated.m5[2].high=99000;
  assert.deepEqual(oneMinuteReviewInput(mutated),view);
});
test('OHLC disagreement cannot be displayed as a definite win; active half-close is not a final result',()=>{
  const setup={entry:100,stop:90,sign:1,target:130},bars=[bar(0,100,131,89,100)];
  const hl=replayStudy(setup,bars,0,'HL'),lh=replayStudy(setup,bars,0,'LH');
  assert.equal(hl.netR,2);assert.equal(lh.netR,-1);
  assert.equal(hl.status,'3R');assert.equal(hl.remaining,0);
  assert.equal(oneMinuteRecordStatus(hl,hl).status,'TP');
  assert.equal(oneMinuteRecordStatus(hl,hl).netR,2);
  const uncertain=oneMinuteRecordStatus(hl,lh);
  assert.equal(uncertain.status,'UNCERTAIN');assert.equal(uncertain.netR,undefined);
  const partial=replayStudy(setup,[bar(0,100,111,99,105)],0,'HL');
  const state=oneMinuteRecordStatus(partial,partial);
  assert.equal(state.status,'RISK FREE');assert.equal(state.realizedR,.5);assert.equal(state.remaining,.5);assert.equal(state.netR,undefined);
});
test('missing history is disclosed; a path-dependent entry admission cannot become a definite record',()=>{
  const setup={entry:100,stop:90,sign:1,target:130};
  const r=replayStudy(setup,[bar(0,100,101,99,100),bar(120,100,131,99,130)],0,'HL');
  assert.equal(oneMinuteRecordStatus(r,r).status,'HISTORY GAP');
  assert.equal(oneMinuteRecordStatus(r,r,false).status,'UNCERTAIN');
});
