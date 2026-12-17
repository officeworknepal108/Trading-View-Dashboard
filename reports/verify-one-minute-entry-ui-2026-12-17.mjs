// Built dashboard in an isolated browser. All API requests mocked; no trading access.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
const archive=JSON.parse(fs.readFileSync('reports/scalp-obstacle-research-2026-11-26-market-data.json','utf8'));
const study=JSON.parse(fs.readFileSync('reports/one-minute-entry-study-2026-12-17.json','utf8'));
const expected=study.candidates.find(r=>r.signalIndex===12686);
assert.ok(expected);
const m1=archive.candles.M1.slice(10680,12700);
const end=m1.at(-1).time+60;
const fixture={};
for(const [tf,rows] of Object.entries(archive.candles))fixture[tf]=tf==='M1'?m1:rows.filter(b=>b.time<=end).slice(-1800);
const dist=path.resolve('dist');
const server=http.createServer((req,res)=>{
  const file=path.resolve(dist,'.'+new URL(req.url,'http://localhost').pathname.replace(/\/$/,'/index.html'));
  if(!file.startsWith(dist+path.sep))return res.writeHead(403).end();
  try{res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'})[path.extname(file)]??'application/octet-stream');res.end(fs.readFileSync(file));}
  catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'one-minute-entry-ui-'));
const browser=spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',[
  '--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank',
],{stdio:'ignore',windowsHide:true});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let ws;
try{
  const portFile=path.join(profile,'DevToolsActivePort');
  for(let i=0;!fs.existsSync(portFile)&&i<100;i++)await pause(100);
  assert.ok(fs.existsSync(portFile),'Headless browser unavailable');
  const port=fs.readFileSync(portFile,'utf8').split('\n')[0];
  const target=await(await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json();
  ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  let seq=0;const pending=new Map(),errors=[];
  ws.onmessage=({data})=>{
    const message=JSON.parse(data);
    if(message.id){const p=pending.get(message.id);pending.delete(message.id);message.error?p.reject(new Error(JSON.stringify(message.error))):p.resolve(message.result);}
    if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.exception?.description??message.params.exceptionDetails.text);
  };
  const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
  const waitFor=async(expression,message,attempts=400)=>{
    for(let i=0;i<attempts;i++){if(await evaluate(expression))return;await pause(100);}
    throw Error(message+' '+JSON.stringify(await evaluate('({text:document.body.innerText.slice(-6000),scan:window.__oneMinuteResult,calls:window.__apiCalls})')));
  };
  const click=async selector=>evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing '+${JSON.stringify(selector)});e.click();return true})()`);
  await call('Runtime.enable');await call('Page.enable');
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`
    const fixture=${JSON.stringify(fixture)};window.__apiCalls=[];
    const nativeFetch=window.fetch.bind(window);
    window.fetch=async(input,options)=>{
      const url=new URL(typeof input==='string'?input:input.url,location.href);
      if(!url.pathname.startsWith('/api/'))return nativeFetch(input,options);
      window.__apiCalls.push({path:url.pathname,method:options?.method||'GET',body:typeof options?.body==='string'?options.body:''});
      if(url.pathname==='/api/auth/me')return Response.json({user:{id:'one-minute-ui-test',username:'Chart review test',role:'admin',status:'approved',verified:true,createdAt:1,canAccess:true}});
      if(url.pathname.includes('market-data')){
        const tf=url.searchParams.get('granularity')||url.searchParams.get('timeframe')||'M15';
        return Response.json({ok:true,symbol:'XAUUSD',granularity:tf,candles:fixture[tf]||[],source:'Captured gold candles - isolated chart review'});
      }
      if(url.pathname==='/api/mt5/status')return Response.json({ok:true,bridge:{connected:false},positions:[],recentSignals:[],config:{enabled:false,intradayEnabled:false,scalpingEnabled:false,scalpOneToOneEnabled:false,bollingerM5Enabled:false,telegramMessagesEnabled:false}});
      if(url.pathname.includes('/journal/trades'))return Response.json({ok:true,trades:[]});
      return Response.json({ok:false,error:'Isolated chart review'});
    };
    const NativeWorker=window.Worker;
    window.Worker=class extends NativeWorker{
      constructor(url,options){super(url,options);this.oneMinute=String(url).includes('oneMinuteEntry.worker');
        if(this.oneMinute){window.__activeOneMinute=this;this.addEventListener('message',e=>{if(window.__activeOneMinute===this&&e.data.result)window.__oneMinuteResult=e.data.result;});}}
      postMessage(data,...rest){if(this.oneMinute){window.__oneMinuteInput=data.input;window.__oneMinuteResult=null;}return super.postMessage(data,...rest);}
    };
  `});
  await call('Emulation.setDeviceMetricsOverride',{width:1900,height:1100,deviceScaleFactor:1,mobile:false});
  await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`});
  await waitFor(`!!document.querySelector('[title="Show indicator controls"]')`,'Dashboard unavailable');
  await click('[title="Show indicator controls"]');
  await click('[aria-label="Toggle 1M Entry indicator"]');
  await click('[aria-label="Close indicator controls"]');
  await waitFor(`!!window.__oneMinuteResult?.records.some(r=>r.entryTime===${expected.entryTime})`,'Expected 1M Entry missing');
  const actual=await evaluate(`window.__oneMinuteResult.records.find(r=>r.entryTime===${expected.entryTime})`);
  assert.ok(Math.abs(actual.entry-expected.entry)<1e-8);assert.ok(Math.abs(actual.stop-expected.stop)<1e-8);
  assert.equal(actual.confirmation,'T4');
  await waitFor(`document.querySelector('[aria-label="Selected 1M Entry details"]')?.textContent.includes('Measured 1M fib')`,'Review details unavailable');
  await click('[aria-label="Focus selected 1M Entry drawing"]');
  await pause(500);
  const drawing=await evaluate(`({labels:[...document.querySelectorAll('[aria-label="1M Entry Fibonacci, entry, stop-loss and targets"] text')].map(e=>e.textContent),lines:document.querySelectorAll('[aria-label="1M Entry Fibonacci, entry, stop-loss and targets"] line').length})`);
  assert.ok(drawing.labels.some(t=>t.startsWith('1M FIB 50%')));assert.ok(drawing.labels.some(t=>t.startsWith('SL ')));
  assert.ok(drawing.labels.some(t=>t.startsWith('FINAL 5M')));assert.ok(drawing.lines>=8);
  // Minimize existing zone table for a clear inspection screenshot.
  if(await evaluate(`!!document.querySelector('[title="Minimize zone table"]')`))await click('[title="Minimize zone table"]');
  const screenshot=async filename=>{const shot=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(filename,Buffer.from(shot.data,'base64'));};
  await screenshot('reports/one-minute-entry-dashboard-2026-12-17.png');
  await click('[title="Choose a chart bar, then start candle-by-candle replay from that point"]');
  await evaluate(`(()=>{const e=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='START');if(!e)throw Error('Replay start missing');e.click()})()`);
  await waitFor(`!!window.__oneMinuteResult && document.querySelector('[aria-label="1M Entry review"]')?.textContent.includes('REPLAY')`,'Replay calculation unavailable');
  // Move before the known entry and ensure its marker/details disappear.
  for(let i=0;i<7;i++){await click('[title="Previous candle"]');await pause(120);}
  await waitFor(`!!window.__oneMinuteResult && window.__oneMinuteInput.m1.at(-1).time<${expected.entryTime}`,'Replay did not rewind');
  assert.equal(await evaluate(`window.__oneMinuteResult.records.some(r=>r.entryTime===${expected.entryTime})`),false);
  assert.equal(await evaluate(`!!document.querySelector('[aria-label="Inspect 1M Entry SELL ${expected.entryTime}"]')`),false);
  const before=await evaluate(`({cutoff:window.__oneMinuteInput.cutoff,records:window.__oneMinuteResult.records.length,latestM1:window.__oneMinuteInput.m1.at(-1).time})`);
  for(let i=0;i<10;i++){
    if(await evaluate(`window.__oneMinuteResult?.records.some(r=>r.entryTime===${expected.entryTime})`))break;
    await click('[title="Next candle"]');await pause(250);
  }
  await waitFor(`window.__oneMinuteResult?.records.some(r=>r.entryTime===${expected.entryTime})`,'Entry did not appear after confirmation');
  const replay=await evaluate(`({record:window.__oneMinuteResult.records.find(r=>r.entryTime===${expected.entryTime}),input:window.__oneMinuteInput})`);
  assert.ok(replay.input.m1.every(b=>b.time<=replay.input.cutoff));
  assert.ok(replay.input.m5.every(b=>b.time+300<=replay.input.cutoff));
  assert.ok(replay.input.m15.every(b=>b.time+900<=replay.input.cutoff));
  assert.ok(replay.record.hl.endTime<=replay.input.cutoff);
  await click('[aria-label="Focus selected 1M Entry drawing"]');await pause(400);
  await screenshot('reports/one-minute-entry-replay-2026-12-17.png');
  await click('[title="Show indicator controls"]');await click('[aria-label="Toggle 1M Entry indicator"]');
  assert.equal(await evaluate(`!!document.querySelector('[aria-label="1M Entry drawings"]')`),false);
  assert.equal(await evaluate(`!!document.querySelector('[aria-label="1M Entry review"]')`),false);
  assert.equal(await evaluate(`document.querySelector('[aria-label="Toggle 1M Entry indicator"]').getAttribute('aria-pressed')`),'false');
  const writes=await evaluate(`window.__apiCalls.filter(c=>c.method!=='GET')`);
  assert.deepEqual(writes.filter(c=>c.path!=='/api/journal/trades'),[],'Chart review must not dispatch broker orders or alerts');
  assert.ok(writes.every(c=>!c.body.includes('1M_ENTRY:')),'Review entries must not enter the existing journal autosave');
  assert.deepEqual(errors,[]);
  const results={entry:actual,drawings:drawing,beforeReplayEntry:before,replayEntry:replay.record,
    replayCutoff:replay.input.cutoff,toggleOff:true,noIndicatorOrdersOrJournalWrites:true,existingJournalAutosaves:writes.length,errors};
  fs.writeFileSync('reports/one-minute-entry-ui-2026-12-17.json',JSON.stringify(results,null,2));
  console.log(JSON.stringify({entryTime:actual.entryTime,drawingLabels:drawing.labels,before,replayStatus:replay.record.status,toggleOff:true,noIndicatorOrdersOrJournalWrites:true,errors}));
}finally{ws?.close();browser.kill();server.close();}
