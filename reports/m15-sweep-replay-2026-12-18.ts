// Offline research only; deliberately has no broker or order interfaces.
import assert from 'node:assert/strict';
import type { StructureCandle as Bar } from '../src/services/marketStructure';

export interface SweepBracket {
  entry:number; stop:number; sign:number; sweepWick:number; target:number; triggerBuffer?:number; partialFraction?:number;
  firstBarPoints?:number[];
  targetCapR?:number;
}
export function replaySweep(setup:SweepBracket,bars:Bar[],start:number,path:'HL'|'LH') {
  const {entry,stop,sign,sweepWick,target}=setup;
  const risk=sign*(entry-stop), triggerDistance=sign*(entry-sweepWick)+(setup.triggerBuffer??0);
  assert.ok(risk>0&&triggerDistance>0&&sign*(target-entry)>0);
  const trigger=entry+sign*triggerDistance;
  const partialFraction=setup.partialFraction??.5;
  assert.ok(partialFraction>=0&&partialFraction<=1);
  const targetCapR=setup.targetCapR??3;
  assert.ok(Number.isFinite(targetCapR)&&targetCapR>0);
  const final=entry+sign*Math.min(targetCapR*risk,sign*(target-entry));
  const targetKind=sign*(target-entry)<=targetCapR*risk?'M5 TP':`${targetCapR}R TP`;
  let currentStop=stop,remaining=1,netR=0,partial=false,endTime=bars[start].time,exitPrice=entry;
  let status='OPEN';
  const realize=(amount:number,price:number)=>{
    const quantity=Math.min(amount,remaining);
    netR+=quantity*sign*(price-entry)/risk;remaining-=quantity;exitPrice=price;
  };
  const visit=(price:number,gap=false)=>{
    if(sign*(price-currentStop)<=1e-9){realize(remaining,gap?price:currentStop);status=partial?'PARTIAL THEN SL':'FULL SL';return;}
    // A nearer final target closes everything before any more distant partial.
    if(sign*(price-final)>=-1e-9&&sign*(final-trigger)<-1e-9){
      realize(remaining,gap?price:final);status=targetKind;return;
    }
    if(partialFraction>0&&!partial&&sign*(price-trigger)>=-1e-9){
      realize(partialFraction,gap?price:trigger);partial=true;
      // Only tighten: never widen a stop that is already more protective.
      const buffered=sweepWick-sign*.3;
      currentStop=sign===1?Math.max(stop,buffered):Math.min(stop,buffered);
    }
    if(sign*(price-final)>=-1e-9){realize(remaining,gap?price:final);status=targetKind;}
  };
  for(let i=start;i<bars.length;i++){
    const b=bars[i];
    if(i>start&&b.time!==bars[i-1].time+60){status='HISTORY GAP';break;}
    endTime=b.time;visit(i===start&&setup.firstBarPoints?setup.firstBarPoints[0]:b.open,true);if(remaining<1e-8)break;
    const points=i===start&&setup.firstBarPoints?setup.firstBarPoints:path==='HL'?[b.open,b.high,b.low,b.close]:[b.open,b.low,b.high,b.close];
    for(let j=1;j<points.length&&remaining>1e-8;j++){
      let from=points[j-1];const to=points[j];
      // Rebuild event levels after a partial changes the stop inside this leg.
      for(let event=0;event<5&&remaining>1e-8;event++){
        const levels=[currentStop,final,...(partialFraction>0&&!partial?[trigger]:[])]
          .filter(p=>to>from?p>from+1e-9&&p<=to+1e-9:p<from-1e-9&&p>=to-1e-9)
          .sort((a,b)=>to>from?a-b:b-a);
        if(!levels.length){visit(to);break;}
        from=levels[0];visit(from);
      }
    }
    if(remaining<1e-8)break;
  }
  return {status,endTime,netR,remaining,partial,exitPrice,risk,triggerDistance,currentStop};
}

export function verifyReplay(){
  const bar=(time:number,open:number,high:number,low:number,close:number):Bar=>({time,open,high,low,close,complete:true});
  const buy={entry:100,stop:90,sign:1,sweepWick:96,target:140};
  const full=replaySweep(buy,[bar(0,100,101,89,95)],0,'HL');assert.equal(full.netR,-1);
  const partial=replaySweep(buy,[bar(0,100,105,95,96)],0,'HL');
  assert.equal(partial.status,'PARTIAL THEN SL');assert.ok(Math.abs(partial.netR+.015)<1e-9);
  const tp=replaySweep(buy,[bar(0,100,131,99,130)],0,'HL');
  assert.equal(tp.status,'3R TP');assert.ok(Math.abs(tp.netR-1.7)<1e-9);
  const near=replaySweep({...buy,target:102},[bar(0,100,131,99,130)],0,'HL');
  assert.equal(near.netR,.2);assert.equal(near.partial,false);
  const sell=replaySweep({entry:100,stop:110,sign:-1,sweepWick:104,target:60},[bar(0,100,101,69,70)],0,'LH');
  assert.ok(Math.abs(sell.netR-tp.netR)<1e-9);
  const adverse=replaySweep(buy,[bar(0,100,131,89,100)],0,'LH');assert.equal(adverse.netR,-1);
  const gap=replaySweep(buy,[bar(0,100,101,99,100),bar(120,100,131,99,130)],0,'HL');
  assert.equal(gap.status,'HISTORY GAP');assert.equal(gap.remaining,1);
  const stopGap=replaySweep(buy,[bar(0,100,101,99,100),bar(60,85,86,84,85)],0,'HL');
  assert.equal(stopGap.netR,-1.5);
  const buffered=replaySweep({...buy,triggerBuffer:.3},[bar(0,100,105,95,96)],0,'HL');
  assert.equal(buffered.status,'PARTIAL THEN SL');assert.ok(Math.abs(buffered.netR)<1e-9);
  const noPartial=replaySweep({...buy,partialFraction:0,target:108},[bar(0,100,109,99,108)],0,'HL');
  assert.equal(noPartial.netR,.8);assert.equal(noPartial.partial,false);assert.equal(noPartial.remaining,0);
  const noPartialStop=replaySweep({...buy,partialFraction:0},[bar(0,100,105,89,95)],0,'HL');
  assert.equal(noPartialStop.netR,-1);assert.equal(noPartialStop.partial,false);
  const largerPartial=replaySweep({...buy,partialFraction:.75},[bar(0,100,105,95,96)],0,'HL');
  assert.equal(largerPartial.status,'PARTIAL THEN SL');assert.ok(Math.abs(largerPartial.netR-.1925)<1e-9);
  const suffix=replaySweep({entry:98,stop:90,sign:1,sweepWick:94,target:110,partialFraction:0,firstBarPoints:[98,94,99]},
    [bar(0,100,120,94,99)],0,'HL');
  assert.equal(suffix.status,'OPEN');assert.equal(suffix.netR,0);
  const fourR=replaySweep({...buy,partialFraction:0,target:150,targetCapR:4},[bar(0,100,145,99,140)],0,'HL');
  assert.equal(fourR.netR,4);assert.equal(fourR.exitPrice,140);assert.equal(fourR.status,'4R TP');
  const halfAtOne=replaySweep({...buy,target:130,partialFraction:.5,triggerBuffer:6,targetCapR:3},[bar(0,100,131,99,130)],0,'HL');
  assert.equal(halfAtOne.netR,2);assert.equal(halfAtOne.remaining,0);
  return '15 replay checks passed';
}
if(process.argv.includes('--selftest'))console.log(verifyReplay());
