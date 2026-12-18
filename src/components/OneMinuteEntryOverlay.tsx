import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { UTCTimestamp } from 'lightweight-charts';
import { formatChartTime, type ChartTimeZone } from '../services/chartTime';
import { oneMinuteReviewInput, type OneMinuteEntryRecord, type OneMinuteEntryReview } from '../services/oneMinuteEntry';
import type { StructureCandle } from '../services/marketStructure';

interface Props {
  m1: StructureCandle[]; m5: StructureCandle[]; m15: StructureCandle[];
  cutoff: number; replay: boolean; timeframe: string; timeZone: ChartTimeZone;
  chartRef: React.RefObject<any>; seriesRef: React.RefObject<any>; hostRef: React.RefObject<HTMLDivElement>;
  onClose:()=>void; onShowM1:()=>void;
}
const button='rounded border border-cyan-200 bg-white px-2 py-1 text-[10px] font-bold text-cyan-900 hover:bg-cyan-50';
const price=(n:number)=>n.toFixed(3);
const date=(t:number,tz:ChartTimeZone)=>formatChartTime(t as UTCTimestamp,tz);

/** Visual review only. Its records never enter the journal, alert, or MT5 execution pipeline. */
export function OneMinuteEntryOverlay(props:Props) {
  const [output,setOutput]=useState<{key:string;result:OneMinuteEntryReview}|null>(null);
  const [progress,setProgress]=useState('Preparing 1M Entry drawings...');
  const [error,setError]=useState('');
  const [selectedId,setSelectedId]=useState('');
  const [expanded,setExpanded]=useState(true);
  const [revision,setRevision]=useState(0);
  const [viewport,setViewport]=useState(0);
  const initialFocus=useRef(false);
  const seq=useRef(0);
  const input=useMemo(()=>oneMinuteReviewInput({m1:props.m1,m5:props.m5,m15:props.m15,
    cutoff:Math.floor(props.cutoff/60)*60}),[props.m1,props.m5,props.m15,props.cutoff]);
  const inputKey=useMemo(()=>JSON.stringify(input),[input]);
  const review=output?.key===inputKey?output.result:null;
  const records=review?.records??[];
  const selected=records.find(r=>r.id===selectedId)??records.at(-1);
  useEffect(()=>{
    setError('');setProgress('Checking closed M1 candles...');
    if(props.timeframe!=='M1')return;
    if(typeof Worker==='undefined'){setError('This browser cannot run the 1M Entry review worker.');return;}
    const taskId=++seq.current;
    const task=new Worker(new URL('../services/oneMinuteEntry.worker.ts',import.meta.url),{type:'module'});
    task.onmessage=(event:MessageEvent<{taskId:number;result?:OneMinuteEntryReview;error?:string;progress?:{done:number;total:number}}>)=>{
      if(event.data.taskId!==taskId)return;
      if(event.data.progress)setProgress(`Checking 1M history: ${Math.min(100,Math.round(event.data.progress.done/Math.max(1,event.data.progress.total)*100))}%`);
      if(event.data.error)setError(event.data.error);
      if(event.data.result)setOutput({key:inputKey,result:event.data.result});
    };
    task.onerror=()=>setError('1M Entry could not finish. Use Recheck to try again.');
    task.postMessage({taskId,input:JSON.parse(inputKey)});
    return ()=>{task.onmessage=null;task.terminate();};
  },[inputKey,props.timeframe,revision]);

  const focus=(r:OneMinuteEntryRecord)=>{
    const chart=props.chartRef.current;
    if(!chart)return;
    const first=props.m1[0]?.time??r.entryTime;
    const last=props.m1.at(-1)?.time??r.entryTime;
    const from=Math.max(first,Math.min(r.fibSourceTime,r.signalTime-10*60)-5*60);
    const to=Math.max(r.entryTime+10*60,Math.min(last,Math.max(r.entryTime+25*60,Math.min(r.endTime+5*60,r.entryTime+120*60))));
    chart.timeScale().setVisibleRange({from:from as UTCTimestamp,to:to as UTCTimestamp});
    setViewport(n=>n+1);
  };
  useEffect(()=>{
    if(selected&&!initialFocus.current){initialFocus.current=true;requestAnimationFrame(()=>focus(selected));}
  },[selected?.id]);
  useEffect(()=>{
    const chart=props.chartRef.current,host=props.hostRef.current;
    if(!chart||!host)return;
    let frame=0;
    const update=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;setViewport(n=>n+1);});};
    const resize=new ResizeObserver(update);resize.observe(host);
    chart.timeScale().subscribeVisibleLogicalRangeChange(update);
    const timer=window.setInterval(update,300);update();
    return ()=>{resize.disconnect();window.clearInterval(timer);cancelAnimationFrame(frame);
      try{chart.timeScale().unsubscribeVisibleLogicalRangeChange(update);}catch{}};
  },[props.timeframe,review!==null]);

  // Re-evaluate coordinates on viewport and price-scale changes, without rescanning strategy history.
  const geometry=useMemo(()=>{
    const chart=props.chartRef.current,series=props.seriesRef.current,host=props.hostRef.current;
    if(!chart||!series||!host||props.timeframe!=='M1')return null;
    const width=Math.max(0,host.clientWidth-(chart.priceScale('right').width()||65)),height=Math.max(0,host.clientHeight-28);
    const x=(time:number):number|null=>{
      const exact=chart.timeScale().timeToCoordinate(time as UTCTimestamp);
      if(exact!==null)return exact;
      const bars=props.m1;let low=0,high=bars.length;
      while(low<high){const mid=(low+high)>>>1;if(bars[mid].time<time)low=mid+1;else high=mid;}
      const logical=low===bars.length?bars.length-1+(time-(bars.at(-1)?.time??time))/60:low;
      return chart.timeScale().logicalToCoordinate(logical);
    };
    const y=(p:number):number|null=>series.priceToCoordinate(p);
    const markers=records.flatMap(r=>{
      const px=x(r.entryTime),py=y(r.entry);
      return px===null||py===null||px<0||px>width||py<0||py>height?[]:[{r,x:px,y:py}];
    });
    if(!selected)return {width,height,markers,lines:[],boxes:[],highlights:[],fib:null};
    const entryX=x(selected.entryTime),originX=x(selected.fibSourceTime),zeroX=x(selected.fibZeroTime);
    if(entryX===null||entryX>width||entryX< -width)return {width,height,markers,lines:[],boxes:[],highlights:[],fib:null};
    const left=Math.max(0,entryX),right=Math.min(width-8,Math.max(left+100,entryX+320));
    const line=(label:string,p:number,color:string,dash='5 3',start=left)=>({label:`${label} ${price(p)}`,y:y(p),color,dash,left:start,right});
    const lines=[line('1M ENTRY',selected.entry,'#0369a1',''),line('SL',selected.stop,'#dc2626',''),
      line('1R - CLOSE 50%',selected.oneR,'#b45309'),line('3R - CLOSE ALL REMAINING',selected.threeR,'#7c3aed'),
      line(`5M ${selected.targetName}${selected.targetR>3?' - BEYOND 3R EXIT':''}`,selected.target,'#047857',''),
      line('1M FIB 50%',selected.fib50,'#c026d3','3 3',Math.max(0,originX??left)),
      line('FIB 1',selected.fibSourcePrice,'#a21caf','2 4',Math.max(0,originX??left)),
      line('FIB 0',selected.fibZeroPrice,'#a21caf','2 4',Math.max(0,zeroX??left)),
      ...(selected.targetReplaced?[line(`NEAR 5M ${selected.nearestTargetName} - BELOW 1R`,selected.nearestTarget,'#64748b','2 5')]:[])];
    const box=(low:number,high:number,color:string,start=left)=>({x:start,width:Math.max(0,right-start),y:y(Math.max(low,high)),bottom:y(Math.min(low,high)),color});
    const boxes=[box(selected.entry,selected.stop,'#ef44441c'),box(selected.entry,selected.target,'#10b98115'),
      box(selected.zoneBottom,selected.zoneTop,'#d946ef20',Math.max(0,originX??left)),
      box(selected.targetBottom,selected.targetTop,'#05966925')];
    const highlights=[{time:selected.signalTime,high:selected.confirmationHigh,low:selected.confirmationLow,color:'#7c3aed',label:'CONFIRM'},
      {time:selected.tapTime,high:selected.tapHigh,low:selected.tapLow,color:'#d97706',label:'FIB TOUCH'}]
      .map(h=>({...h,x:x(h.time),y:y(h.high),bottom:y(h.low)}));
    const fib=originX===null||zeroX===null?null:{x1:originX,y1:y(selected.fibSourcePrice),x2:zeroX,y2:y(selected.fibZeroPrice)};
    return {width,height,markers,lines,boxes,highlights,fib};
  },[viewport,selected,records,props.timeframe,props.m1]);

  const selectedInView=!!geometry?.markers.some(m=>m.r.id===selected?.id);
  useEffect(()=>{
    const series=props.seriesRef.current;
    if(!series||!selected||!selectedInView)return;
    const original=series.options().autoscaleInfoProvider;
    const levels=[selected.stop,selected.entry,selected.target,selected.oneR,selected.threeR,
      selected.fibSourcePrice,selected.fibZeroPrice];
    series.applyOptions({autoscaleInfoProvider:(base:()=>any)=>{
      const current=original?original(base):base();
      return current?{...current,priceRange:{minValue:Math.min(current.priceRange.minValue,...levels),
        maxValue:Math.max(current.priceRange.maxValue,...levels)}}:current;
    }});
    return ()=>{try{series.applyOptions({autoscaleInfoProvider:original??((base:()=>any)=>base())});}catch{}};
  },[selected?.id,selectedInView]);

  const heading=<div className="flex items-center justify-between gap-2">
    <button type="button" className="font-black text-cyan-950" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>1M ENTRY {expanded?'−':'+'}</button>
    <span className="text-[9px] font-bold text-slate-500">CHART REVIEW{props.replay?' · REPLAY':''}</span>
    <button type="button" className={button} aria-label="Turn off 1M Entry" onClick={props.onClose}>OFF</button>
  </div>;
  return <>
    {geometry&&<div className="pointer-events-none absolute inset-0 z-[29] overflow-hidden" aria-label="1M Entry drawings">
      <svg width={geometry.width} height={geometry.height} className="absolute left-0 top-0 overflow-hidden" role="img" aria-label="1M Entry Fibonacci, entry, stop-loss and targets">
        {geometry.boxes.map((b,i)=>b.y!==null&&b.bottom!==null&&<rect key={i} x={b.x} y={b.y} width={b.width} height={Math.max(1,b.bottom-b.y)} fill={b.color}/>)}
        {geometry.fib&&geometry.fib.y1!==null&&geometry.fib.y2!==null&&<line {...geometry.fib} stroke="#a21caf" strokeWidth="2" strokeDasharray="4 4"/>}
        {geometry.highlights.map(h=>h.x!==null&&h.y!==null&&h.bottom!==null&&<g key={h.label}>
          <rect x={h.x-5} y={h.y-3} width="10" height={Math.max(6,h.bottom-h.y+6)} fill="none" stroke={h.color} strokeWidth="2"/>
          <text x={h.x+7} y={Math.max(12,h.y-7)} fontSize="10" fontWeight="bold" fill={h.color}>{h.label}</text>
        </g>)}
        {geometry.lines.map(l=>l.y!==null&&<g key={l.label}>
          <line x1={l.left} x2={l.right} y1={l.y} y2={l.y} stroke={l.color} strokeWidth="1.5" strokeDasharray={l.dash}/>
          <text x={Math.max(3,l.left+4)} y={l.y-5} fontSize="10" fontWeight="bold" fill={l.color}
            stroke="white" strokeWidth="3" paintOrder="stroke">{l.label}</text>
        </g>)}
      </svg>
      {geometry.markers.map(({r,x,y})=><button key={r.id} type="button" aria-label={`Inspect 1M Entry ${r.direction} ${r.entryTime}`}
        title={`1M Entry ${r.direction} · ${date(r.entryTime,props.timeZone)} · ${r.status}`}
        className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 rounded bg-white/90 px-1 text-[11px] font-black shadow-sm"
        style={{left:x,top:y,color:r.direction==='BUY'?'#0369a1':'#9333ea',outline:r.id===selected?.id?'2px solid #0891b2':undefined}}
        onClick={()=>{setSelectedId(r.id);setExpanded(true);}}>{r.direction==='BUY'?'▲':'▼'} 1M</button>)}
    </div>}
    <section data-journal-exclude="true" aria-label="1M Entry review" className="pointer-events-auto absolute bottom-3 left-3 z-[35] max-h-[70%] w-[min(355px,calc(100%_-_24px))] overflow-y-auto rounded-lg border border-cyan-300 bg-white/95 p-3 text-[11px] text-slate-700 shadow-lg">
      {heading}
      {expanded&&<div className="mt-2 space-y-2">
        {props.timeframe!=='M1'?<button type="button" className={button} onClick={props.onShowM1}>Show on 1-minute chart</button>
          :error?<p role="alert" className="text-rose-700">{error}</p>:!review?<p role="status">{progress}</p>:<>
            <p className="text-[10px] text-slate-500">{review.coverage.m1.toLocaleString()} loaded M1 bars · {records.length} setups · Nepal sessions</p>
            {!records.length&&<p role="status">{review.note}</p>}
            {!!records.length&&<label className="block text-[10px] font-bold">Inspect setup
              <select aria-label="Select 1M Entry setup" className="mt-1 w-full rounded border border-cyan-200 bg-white p-1.5 text-[11px]"
                value={selected?.id??''} onChange={e=>{setSelectedId(e.target.value);const r=records.find(v=>v.id===e.target.value);if(r)focus(r);}}>
                {[...records].reverse().map(r=><option key={r.id} value={r.id}>{r.direction} · {date(r.entryTime,props.timeZone)} · {r.status}</option>)}
              </select>
            </label>}
            {selected&&<div aria-label="Selected 1M Entry details" className="space-y-2">
              <div className="flex items-center justify-between"><b className={selected.direction==='BUY'?'text-emerald-700':'text-violet-700'}>{selected.direction} · {selected.zoneName}</b>
                <b>{selected.status}{selected.netR!==undefined?` · ${selected.netR>=0?'+':''}${selected.netR.toFixed(2)}R`:''}</b></div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 tabular-nums">
                <span>Entry <b>{price(selected.entry)}</b></span><span>SL <b className="text-rose-700">{price(selected.stop)}</b></span>
                <span>Risk <b>{selected.riskPips.toFixed(1)} pips</b></span><span>Fib 50% <b>{price(selected.fib50)}</b></span>
                <span>1R <b>{price(selected.oneR)}</b></span><span>3R <b>{price(selected.threeR)}</b></span>
                <span className="col-span-2">5M target{selected.targetR>3?' (exit at 3R first)':''} <b className="text-emerald-700">{price(selected.target)} · {selected.targetName} · {selected.targetR.toFixed(2)}R</b></span>
              </div>
              <div className="rounded bg-fuchsia-50 p-2 text-[10px] text-fuchsia-900">
                <b>Measured 1M fib</b><br/>1: {price(selected.fibSourcePrice)} · {date(selected.fibSourceTime,props.timeZone)}<br/>
                0: {price(selected.fibZeroPrice)} · {date(selected.fibZeroTime,props.timeZone)}<br/>
                Fib touch: {date(selected.tapTime,props.timeZone)}
              </div>
              <p><b>Confirmation:</b> {selected.confirmation} · body {selected.bodyPercent.toFixed(1)}% · {date(selected.signalTime,props.timeZone)}<br/>
                <b>Alignment at entry:</b> M1 / M5 / M15 {selected.direction==='BUY'?'bullish':'bearish'}<br/>
                <b>SL reference:</b> {selected.stopKind} at {price(selected.stopReference)} + 3-pip buffer{selected.equalLevels?' · equal highs/lows':''}</p>
              {selected.targetReplaced&&<p className="rounded bg-amber-50 p-2 text-[10px] text-amber-900">Nearest 5M {selected.nearestTargetName} at {price(selected.nearestTarget)} offered {selected.nearestTargetR.toFixed(3)}R. Final TP uses the next opposing 5M zone at least 1R away.</p>}
              <p className="text-[10px] text-slate-500">50% at 1R; close all remaining at 3R or the earlier 5M TP. Original SL retained. {selected.remaining>0?`${(selected.remaining*100).toFixed(0)}% remains; simulated partial result ${selected.realizedR.toFixed(2)}R.`:''}</p>
              {(selected.ambiguous||selected.status==='HISTORY GAP')&&<p className="text-amber-800">{selected.ambiguous?'Candle paths disagree; no confirmed result is assigned.':'A history gap prevents a complete result.'}</p>}
              <button type="button" className={button} aria-label="Focus selected 1M Entry drawing" onClick={()=>focus(selected)}>Focus drawing</button>
            </div>}
          </>}
        <div className="flex items-center justify-between gap-2 border-t border-cyan-100 pt-2 text-[9px] text-slate-500">
          <span>Visual simulation · SL/OB study rules</span><button type="button" className={button} onClick={()=>setRevision(n=>n+1)}>Recheck</button>
        </div>
      </div>}
    </section>
  </>;
}
