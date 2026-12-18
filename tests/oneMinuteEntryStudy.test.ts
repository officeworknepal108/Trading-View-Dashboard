import test from 'node:test';
import assert from 'node:assert/strict';
import { properConfirmation, replayStudy, selectStudyStop } from '../reports/one-minute-entry-engine';
const bar=(time:number,open:number,high:number,low:number,close:number)=>({time,open,high,low,close,complete:true});
const bracket={entry:100,stop:90,sign:1,target:150};
test('proper candle accepts a nonengulfing reversal; rejects equal body/wick, doji and forming candle',()=>{
  assert.equal(properConfirmation(bar(0,100,104,99,103),1),true);
  assert.equal(properConfirmation(bar(0,100,104,99,102),1),false);
  assert.equal(properConfirmation(bar(0,100,101,99,100),1),false);
  assert.equal(properConfirmation({...bar(0,100,104,99,103),complete:false},1),false);
  assert.equal(properConfirmation(bar(0,103,104,99,100),-1),true);
});
test('1R half plus all remaining at 3R equals 2R before a farther M5 target',()=>{
  const r=replayStudy(bracket,[bar(0,100,151,99,150)],0,'HL');
  assert.ok(Math.abs(r.netR-2)<1e-10);assert.equal(r.remaining,0);assert.equal(r.status,'3R');
  assert.equal(r.reached1R,true);assert.equal(r.reached3R,true);
});
test('1R half offsets remaining original stop, gross',()=>{
  const r=replayStudy(bracket,[bar(0,100,111,89,95)],0,'HL');
  assert.ok(Math.abs(r.netR)<1e-10);assert.equal(r.status,'SL');
  assert.equal(replayStudy(bracket,[bar(0,100,111,89,95)],0,'LH').netR,-1);
});
test('near 5M target closes full volume before 1R',()=>{
  const r=replayStudy({...bracket,target:105},[bar(0,100,140,99,120)],0,'HL');
  assert.equal(r.netR,.5);assert.equal(r.reached1R,false);assert.equal(r.reached3R,false);
});

test('M5 target at 2R exits the remaining half before the 3R cap',()=>{
  const r=replayStudy({...bracket,target:120},[bar(0,100,151,99,150)],0,'HL');
  assert.equal(r.netR,1.5);assert.equal(r.remaining,0);
  assert.equal(r.status,'5M-zone');assert.equal(r.reached3R,false);
});

test('3R exit ends the position immediately without waiting for later candles',()=>{
  const r=replayStudy(bracket,[bar(0,100,131,99,125),bar(60,125,151,89,100)],0,'HL');
  assert.equal(r.netR,2);assert.equal(r.remaining,0);assert.equal(r.endTime,0);
  assert.equal(r.exitPrice,130);assert.equal(r.status,'3R');
});
test('3R full exit banks 2R before reversal to stop, mirrors to sells',()=>{
  const bars=[bar(0,100,131,89,95)];
  const buy=replayStudy(bracket,bars,0,'HL');
  assert.ok(Math.abs(buy.netR-2)<1e-10);assert.equal(buy.status,'3R');
  const sell=replayStudy({entry:100,stop:110,sign:-1,target:50},[bar(0,100,111,69,105)],0,'LH');
  assert.ok(Math.abs(sell.netR-buy.netR)<1e-10);
});
test('gap through original stop fills at worse open; missing minute is unresolved',()=>{
  assert.equal(replayStudy(bracket,[bar(0,100,101,99,100),bar(60,85,88,84,86)],0,'HL').netR,-1.5);
  assert.equal(replayStudy(bracket,[bar(0,100,101,99,100),bar(120,100,151,99,150)],0,'HL').status,'history-gap');
});
test('wick fallback uses deepest in-range wick, recognizes equal lows and buffers 3 pips',()=>{
  const r=selectStudyStop([bar(0,99,100,96,98),bar(60,98,99,96.05,98.5)],100,1)!;
  assert.equal(r.kind,'wick');assert.equal(r.reference,96);assert.equal(r.equal,true);
  assert.equal(r.stop,95.7);
  assert.equal(selectStudyStop([bar(0,99,100,98,99)],100,1),undefined);
});
test('FVG uses far boundary and rejects a subsequently filled gap',()=>{
  const bars=[bar(0,96,97,95,96.5),bar(60,97,99,96.5,98),bar(120,99,100,98,99.5)];
  const r=selectStudyStop(bars,100,1)!;
  assert.equal(r.kind,'FVG');assert.equal(r.reference,97);assert.equal(r.stop,96.7);
  assert.equal(selectStudyStop([...bars,bar(180,99,99.5,96.8,97)],100,1)!.kind,'wick');
});
test('OB proxy requires opposite candle then displacement through its range',()=>{
  const r=selectStudyStop([bar(0,96,99,95,98),bar(60,97,98,96,96.5),bar(120,96.6,100,96.5,99)],100,1)!;
  assert.equal(r.kind,'OB-proxy');assert.equal(r.reference,96);assert.equal(r.stop,95.7);
});
