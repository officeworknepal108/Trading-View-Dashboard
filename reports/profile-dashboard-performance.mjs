// Local browser benchmark: captured candles, isolated storage, mocked APIs.
// The running dashboard, broker, Telegram and saved journals are never contacted.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';

const label = process.argv[2] ?? 'before';
if (!/^[a-z0-9-]+$/i.test(label)) throw Error('Use a simple report label');
const fixture = process.argv.includes('--dec28') ? 'reports/dec28-fib-exit-candles.json' : 'tests/fixtures/abhi-m15-fib-path-2026-11-25.json';
const captured = JSON.parse(fs.readFileSync(fixture));
const feeds = captured.candles;
const root = path.resolve('dist');
const server = http.createServer((req, res) => {
  const file = path.resolve(root, '.' + new URL(req.url, 'http://localhost').pathname.replace(/\/$/, '/index.html'));
  if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
  try {
    res.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' })[path.extname(file)] ?? 'application/octet-stream');
    res.end(fs.readFileSync(file));
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dashboard-performance-'));
const browser = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--remote-debugging-port=0', `--user-data-dir=${profileDir}`, 'about:blank',
], { stdio: 'ignore', windowsHide: true });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let ws;
const errors = [];
try {
  const portFile = path.join(profileDir, 'DevToolsActivePort');
  for (let i = 0; !fs.existsSync(portFile) && i < 100; i++) await pause(100);
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let seq = 0;
  const pending = new Map();
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const request = pending.get(message.id); pending.delete(message.id);
      message.error ? request?.reject(Error(JSON.stringify(message.error))) : request?.resolve(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
  };
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  await call('Runtime.enable'); await call('Page.enable'); await call('Profiler.enable');
  await call('Profiler.setSamplingInterval', { interval: 1000 });
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `
    const feeds=${JSON.stringify(feeds)};
    const abhiEnabled=${process.argv.includes('--abhi')};
    window.__longTasks=[]; window.__requests=[]; window.__commits=[];
    window.__idleComponents={};
    window.__REACT_DEVTOOLS_GLOBAL_HOOK__={supportsFiber:true,inject(){window.__rendererConnected=true;return 1},onCommitFiberRoot(id,root){window.__commits.push(performance.now());if(window.__trackIdle){const visit=n=>{if(!n)return;if(n.tag===0&&(n.flags&1)){const key=(n.type.name||'anonymous')+':'+Object.keys(n.memoizedProps||{}).slice(0,8).join(',');window.__idleComponents[key]=(window.__idleComponents[key]||0)+1;}visit(n.child);visit(n.sibling);};visit(root.current);}},onCommitFiberUnmount(){}};
    new PerformanceObserver(list => { for(const entry of list.getEntries()) window.__longTasks.push({start:entry.startTime,duration:entry.duration}); }).observe({type:'longtask',buffered:true});
    const originalFetch=window.fetch.bind(window);
    window.fetch=async(input,options)=>{
      const url=new URL(typeof input==='string'?input:input.url,location.href);
      if(!url.pathname.startsWith('/api/'))return originalFetch(input,options);
      window.__requests.push({path:url.pathname,time:performance.now()});
      if(url.pathname==='/api/auth/me')return Response.json({user:{id:'performance-fixture',username:'Performance test',role:'admin',status:'approved',verified:true,createdAt:1,canAccess:true}});
      if(url.pathname.includes('market-data')){
        const tf=url.searchParams.get('granularity')||url.searchParams.get('timeframe')||'M15';
        return Response.json({ok:true,symbol:'XAUUSD',candles:feeds[tf]||[],source:'Captured local fixture',fetchedAt:'2026-11-25T12:00:00Z'});
      }
      if(url.pathname.includes('/journal/trades'))return Response.json({ok:true,trades:[]});
      if(url.pathname==='/api/mt5/status')return Response.json({ok:true,bridge:{connected:false},positions:[],recentSignals:[],counts:{QUEUED:0},marketData:{fresh:false},config:{enabled:false,dryRun:true,riskPercent:0.5,enabledTimeframes:['M1','M5','M15','M30','H1'],scalpingEnabled:true,abhi15OneEnabled:true,intradayEnabled:true,scalpOneToOneEnabled:abhiEnabled,bollingerM5Enabled:false,telegramMessagesEnabled:false,pendingExpiryMinutes:240}});
      if(url.pathname==='/api/mt5/accounts')return Response.json({ok:true,accounts:[]});
      return Response.json({ok:false,error:'Isolated performance benchmark'});
    };
  ` });
  await call('Emulation.setDeviceMetricsOverride', { width: 1700, height: 950, deviceScaleFactor: 1, mobile: false });
  const clickExpression = title => `(()=>{const element=[...document.querySelectorAll('button')].find(e=>e.title===${JSON.stringify(title)}||e.getAttribute('aria-label')===${JSON.stringify(title)}||e.textContent.trim()===${JSON.stringify(title)});if(!element)throw Error('Missing button '+${JSON.stringify(title)});element.click();})()`;
  const click = title => evaluate(clickExpression(title));
  const measureClick = title => evaluate(`(async()=>{const start=performance.now();${clickExpression(title)};await new Promise(r=>requestAnimationFrame(r));while([...document.querySelectorAll('button')].find(e=>e.title===${JSON.stringify(title)})?.getAttribute('aria-busy')==='true')await new Promise(r=>requestAnimationFrame(r));await new Promise(r=>requestAnimationFrame(r));return performance.now()-start;})()`);
  await call('Profiler.start');
  const loadStart = performance.now();
  await call('Page.navigate', { url: `http://127.0.0.1:${server.address().port}` });
  for (let i = 0; i < 300; i++) {
    if (await evaluate(`!![...document.querySelectorAll('button')].find(e=>e.title==='Choose a chart bar, then start candle-by-candle replay from that point'&&!e.disabled)&&window.__requests.filter(r=>r.path.includes('market-data')).length>=7`)) break;
    await pause(100);
  }
  await pause(1000);
  const initialLoadMs = performance.now()-loadStart;
  const loadingProfile = (await call('Profiler.stop')).profile;
  await evaluate('window.__commits=[];window.__trackIdle=true'); await pause(1200);
  const idleCommits = await evaluate('({connected:!!window.__rendererConnected,count:window.__commits.length,components:window.__idleComponents})');
  await evaluate('window.__trackIdle=false');
  if (idleCommits.connected && idleCommits.count > 30) throw Error('Idle dashboard is continuously rendering: '+idleCommits.count+' commits in 1.2 seconds');
  await click('Choose a chart bar, then start candle-by-candle replay from that point');
  await click('START'); await pause(1500);
  await evaluate('window.__longTasks=[]');
  await call('Profiler.start');
  const nextMs = [], previousMs = [], panelMs = [];
  const facts = [];
  for (let i = 0; i < 6; i++) {
    nextMs.push(await measureClick('Next candle'));
    facts.push(await evaluate(`[...document.querySelectorAll('tr')].map(row=>row.textContent)`));
  }
  for (let i = 0; i < 6; i++) previousMs.push(await measureClick('Previous candle'));
  for (let i = 0; i < 4; i++) {
    panelMs.push(await measureClick(i%2 ? 'Close indicator controls' : 'Show indicator controls'));
  }
  const replayProfile = (await call('Profiler.stop')).profile;
  const replayLongTasks = await evaluate('window.__longTasks');
  const sectionChecks = [];
  if (process.argv.includes('--sections')) {
    await click('Show indicator controls');
    await click('Open structure indicator options');
    const toggles = await evaluate(`[...document.querySelectorAll('.indicator-controls-panel button')].filter(e=>/(ON|OFF)$/i.test(e.textContent.trim())&&/^(STRUCTURE|ZONE|S.D|ISS|INT STRUCTURE|ENGULFING|INVALID|INTERNAL|TREND LINES|SWING FIB|DAY FIB|TRADE LEVELS|SUPPLY|MG|ENTRY)/i.test(e.textContent.trim())&&e.title).map(e=>e.title)`);
    if(toggles.length<6)throw Error('Indicator coverage is incomplete: '+toggles.length+' toggles');
    for (const title of toggles) sectionChecks.push({ name: title, onMs: Math.round(await measureClick(title)), offMs: Math.round(await measureClick(title)) });
    await click('Close indicator controls');
    const toolHints = ['Mark a price and time area','Draw Fibonacci retracement levels','Measure bars and price movement','Draw connected custom segments','Connect two chart points','Attach a written note to a price'];
    const pointerClick = async (x, y, count=1) => {
      await call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
      await call('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:count});
      await call('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:count});
    };
    for (const hint of toolHints) {
      await click('Open chart drawing tools');
      const selectMs = await measureClick(hint);
      const box = await evaluate(`(()=>{const r=document.querySelector('[title="Click on the chart to place drawing points"]').getBoundingClientRect();return {x:r.left,y:r.top,width:r.width,height:r.height}})()`);
      await pointerClick(box.x+box.width*.35,box.y+box.height*.4);
      await pointerClick(box.x+box.width*.5,box.y+box.height*.6,hint==='Draw connected custom segments'?2:1);
      await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
      await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
      sectionChecks.push({name:hint,selectMs:Math.round(selectMs)});
    }
    const savedTools = await evaluate(`JSON.parse(localStorage.getItem('dashboard:performance-fixture:oanda-dashboard-chart-drawings-v1')||'[]').map(d=>d.tool)`);
    for (const tool of ['rectangle','fib','measure','path','trend','note']) if (!savedTools.includes(tool)) throw Error('Drawing tool did not save: '+tool+'; saved '+savedTools);
    sectionChecks.push({name:'All six drawing tools save successfully',savedTools});
    await click('Show indicator controls');
    await click('Show or hide completed engulfing SL, RF, TP, total, and accuracy results');
    await click('Close indicator controls');
    await click('Close accuracy table');
    sectionChecks.push({name:'Accuracy table opens and closes'});
    await click('Show indicator controls');
    await click('Open the saved trading journal and export Excel or Word reports');
    await click('Close indicator controls');
    await click('Close journal');
    sectionChecks.push({name:'Journal opens and closes'});
    await click('Show indicator controls');
    const hasBacktestingMenu=await evaluate(`!!document.querySelector('summary[aria-label="Backtesting studies"]')`);
    await click('Close indicator controls');
    if(!hasBacktestingMenu)sectionChecks.push({name:'Backtesting menu removed from indicator controls'});
    for (const [name,aria] of (hasBacktestingMenu?[['Trendline','Trendline study'],['Volume Engulfing','Volume engulfing study'],['Bollinger M5','Bollinger M5 Study']]:[])) {
      await click('Show indicator controls');
      await evaluate(`document.querySelector('summary[aria-label="Backtesting studies"]').click()`);
      await click('Open '+name+' Study');
      await evaluate(`document.querySelector('[aria-label="Close indicator controls"]')?.click()`);
      for(let i=0;i<100;i++) { if(await evaluate(`!!document.querySelector('section[aria-label=${JSON.stringify(aria)}]')`))break;await pause(50); }
      await evaluate(`(()=>{const panel=document.querySelector('section[aria-label=${JSON.stringify(aria)}]');if(!panel)throw Error('Study did not open');[...panel.querySelectorAll('button')].find(b=>b.textContent.trim()==='Close').click()})()`);
      sectionChecks.push({name:name+' study opens and closes'});
    }
    await click('Open MT5 automatic execution settings');
    await click('Open MT5 automatic execution settings');
    sectionChecks.push({name:'MT5 settings opens and closes'});
    await pause(600);
    const shot=await call('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(`reports/dashboard-performance-${label}.png`,Buffer.from(shot.data,'base64'));
  }
  const maps = new Map();
  const summarize = profile => {
    const totals = new Map();
    const nodes = new Map(profile.nodes.map(node=>[node.id,node]));
    for(let i=0;i<(profile.samples??[]).length;i++) {
      const node=nodes.get(profile.samples[i]); const frame=node.callFrame;
      let name=frame.functionName||'(anonymous)';
      if(frame.url.includes('/assets/')) {
        const mapFile=path.join(root,new URL(frame.url).pathname+'.map');
        if(!maps.has(mapFile))maps.set(mapFile,fs.existsSync(mapFile)?new TraceMap(JSON.parse(fs.readFileSync(mapFile))):null);
        const map=maps.get(mapFile);
        if(map){const source=originalPositionFor(map,{line:frame.lineNumber+1,column:frame.columnNumber});name=(source.name||name)+' '+(source.source??'')+':'+source.line;}
      }
      totals.set(name,(totals.get(name)??0)+(profile.timeDeltas[i]??1000)/1000);
    }
    return [...totals].sort((a,b)=>b[1]-a[1]).slice(0,25).map(([name,ms])=>({name,ms:Math.round(ms)}));
  };
  const stats=values=>{const sorted=[...values].sort((a,b)=>a-b),middle=Math.floor(sorted.length/2);return {medianMs:Math.round(sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2),maxMs:Math.round(Math.max(...values)),samples:values.map(Math.round)};};
  const baselinePath='reports/dashboard-performance-before.json';
  const tableFactsMatchBaseline=label==='before'||process.argv.includes('--dec28')||process.argv.includes('--abhi')||!fs.existsSync(baselinePath)?null:
    JSON.stringify(facts)===JSON.stringify(JSON.parse(fs.readFileSync(baselinePath)).facts);
  if(tableFactsMatchBaseline===false)throw Error('Replay table facts differ from the baseline');
  const result={label,fixture,abhiEnabled:process.argv.includes('--abhi'),fixtureCounts:Object.fromEntries(Object.entries(feeds).map(([k,v])=>[k,v.length])),initialLoadMs:Math.round(initialLoadMs),idleCommits,tableFactsMatchBaseline,next:stats(nextMs),previous:stats(previousMs),indicatorPanel:stats(panelMs),longTasks:replayLongTasks,loadingTop:summarize(loadingProfile),replayTop:summarize(replayProfile),sectionChecks,facts,errors};
  fs.writeFileSync(`reports/dashboard-performance-${label}.json`,JSON.stringify(result,null,2));
  fs.writeFileSync(`reports/dashboard-performance-${label}.cpuprofile`,JSON.stringify(replayProfile));
  console.log(JSON.stringify({...result,facts:undefined,longTasks:result.longTasks.map(e=>Math.round(e.duration))},null,2));
  if(errors.length)process.exitCode=1;
} finally { ws?.close(); browser.kill(); server.close(); }
