import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
const archive=JSON.parse(fs.readFileSync('reports/gold-zone-market-data-2026-12-23.json','utf8'));
const end=Date.UTC(2026,10,30,7,15)/1000;
const step={M1:60,M5:300,M15:900,M30:1800,H1:3600,H4:14400,D:86400};
const fixture={candles:Object.fromEntries(Object.entries(step).map(([tf,s])=>[tf,archive.candles[tf].filter(b=>b.time+s<=end).slice(-320)]))};
// Weekly bars are aggregated from captured daily data for this isolated UI fixture.
const weekly=new Map();
for(const b of fixture.candles.D){const time=Math.floor((b.time+3*86400)/604800)*604800-3*86400;const w=weekly.get(time);if(w){w.high=Math.max(w.high,b.high);w.low=Math.min(w.low,b.low);w.close=b.close;}else weekly.set(time,{...b,time});}
fixture.candles.W=[...weekly.values()];
const resultsFile=JSON.parse(fs.readFileSync('reports/gold-zone-entry-audit-2026-12-23.json','utf8'));
const sample=resultsFile.results.OBSERVED_BARS.HL.rows.find(r=>r.route==='M15/M1'&&r.plannedNepal.startsWith('2026-11-30'));
const mockSignal={id:'MOCK-BROKER-ZONE',source:'ENGULFING',tradeStyle:'SCALPING',symbol:'XAUUSD',
  zoneTimeframe:sample.zoneTimeframe,signalTimeframe:sample.confirmationTimeframe,zoneName:sample.zoneName,
  engulfingType:sample.engulfingType,direction:sample.direction,orderType:sample.orderType,
  entry:sample.entry,executionPrice:sample.entry,stopLoss:sample.stop,takeProfit:sample.target,riskFree:sample.tp1,
  riskPips:sample.riskPips,rewardRisk:sample.targetR,zoneRiskMultiplier:sample.multiplier,zoneExitMode:'STAGED_1R_3R_ZONE',
  zoneEntry:{id:sample.zoneKey,name:sample.zoneName,timeframe:sample.zoneTimeframe,bottom:sample.zoneBottom,top:sample.zoneTop,startTime:sample.zoneStart,knownAt:sample.plannedAt},
  zoneTarget:sample.zoneTarget,calculatedAt:sample.plannedAt,signalAt:sample.signalAt,openedAt:sample.filledAt,
  expiresAt:sample.expiresAt,status:'ACTIVE',account:'display-test-account',server:'display-test-server',brokerSymbol:'XAUUSD',
  createdAt:sample.plannedAt,updatedAt:sample.filledAt,brokerTicket:7654321};
const root = path.resolve('dist');
const server = http.createServer((req, res) => {
  const file = path.resolve(root, '.' + new URL(req.url, 'http://localhost').pathname.replace(/\/$/, '/index.html'));
  if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
  try { res.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' })[path.extname(file)] ?? 'application/octet-stream'); res.end(fs.readFileSync(file)); }
  catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'abhi-fib-dashboard-'));
const browser = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore', windowsHide: true });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let ws;
try {
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; !fs.existsSync(portFile) && i < 100; i++) await pause(100);
  assert.ok(fs.existsSync(portFile), 'Headless browser unavailable');
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let seq = 0;
  const pending = new Map(), errors = [];
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  };
  const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => {
    const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  await call('Runtime.enable'); await call('Page.enable');
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`
    const fixture=${JSON.stringify(fixture)},mockSignal=${JSON.stringify(mockSignal)};
    const originalFetch=window.fetch.bind(window);window.__apiCalls=[];
    window.fetch=async(input,options)=>{
      const url=new URL(typeof input==='string'?input:input.url,location.href);
      if(url.origin!==location.origin)throw Error('External network blocked in display verification');
      if(!url.pathname.startsWith('/api/'))return originalFetch(input,options);
      window.__apiCalls.push(url.pathname+url.search);
      if(url.pathname==='/api/auth/me')return Response.json({user:{id:'zone-display-test',username:'Isolated test',role:'admin',status:'approved',verified:true,createdAt:1,canAccess:true}});
      if(url.pathname.includes('market-data')){
        const tf=url.searchParams.get('granularity')||url.searchParams.get('timeframe')||'M15';
        return Response.json({ok:true,symbol:'XAUUSD',candles:fixture.candles[tf]||[],source:'Captured native archive'});
      }
      if(url.pathname.includes('/journal/trades'))return Response.json({ok:true,trades:[]});
      if(url.pathname==='/api/mt5/status')return Response.json({ok:true,bridge:{connected:false,account:'display-test-account',server:'display-test-server',brokerSymbol:'XAUUSD'},positions:[],recentSignals:[mockSignal],counts:{},config:{enabled:false,dryRun:true,scalpingEnabled:true,intradayEnabled:false,scalpOneToOneEnabled:false,bollingerM5Enabled:false,telegramMessagesEnabled:false,zoneEngulfingExitMode:'STAGED_1R_3R_ZONE',scalpingEngulfingTimeframes:['M1','M5'],scalpingMtfTimeframes:[],enabledTimeframes:['M1','M5','M15','H1'],riskPercent:.5,maximumOpenTrades:1,maximumDailyLossPercent:5,maximumSpreadPoints:80,signalMaxAgeSeconds:120,pendingExpiryMinutes:240,moveStopToBreakEvenAtR:1}});
      return Response.json({ok:false,error:'Isolated display verification'});
    };
  `});
  await call('Emulation.setDeviceMetricsOverride',{width:1900,height:1100,deviceScaleFactor:1,mobile:false});
  await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`});
  const waitFor=async(expression,label)=>{for(let i=0;i<180;i++){if(await evaluate(expression))return;await pause(100);}throw Error(label+': '+JSON.stringify(await evaluate(`({text:document.body.innerText.slice(-4000),calls:window.__apiCalls,arrows:document.querySelectorAll('[data-testid="gold-zone-entry-arrow"]').length})`)));};
  const click=async(text)=>evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().toLowerCase()===${JSON.stringify(text.toLowerCase())}||b.title===${JSON.stringify(text)});if(!b)throw Error('Missing button '+${JSON.stringify(text)});b.click()})()`);
  await waitFor(`!!document.querySelector('[data-testid="gold-zone-trade-details"]')`,'Initial details');
  const results=[];
  for(const tf of ['15m','1m','1h','5m']){
    await click(tf);
    await pause(1000);
    assert.equal(await evaluate(`document.querySelectorAll('[data-trade-id^="BACKTEST:"]').length`),0,'saved backtest trades must never be injected into the chart');
    const count = await evaluate(`document.querySelectorAll('[data-testid="gold-zone-trade-row"]').length`);
    if (!count) {
      assert.ok(tf==='1h'||tf==='5m','the confirmed mock M15/M1 entry must be visible');
      assert.equal(await evaluate(`document.querySelectorAll('[data-testid="gold-zone-trade-details"]').length`),0,'no entry means no entry details');
      results.push({tf,arrows:[],zones:0,levels:0,entryRows:0});
      continue;
    }
    await waitFor(`document.querySelectorAll('[data-testid="gold-zone-entry-arrow"]').length>0`,'Outlined arrows '+tf);
    await evaluate(`document.querySelector('[data-testid="gold-zone-fit-drawing"]').click()`);
    await pause(700);
    const view=await evaluate(`({tf:${JSON.stringify(tf)},arrows:[...document.querySelectorAll('[data-testid="gold-zone-entry-arrow"]')].map(e=>({fill:e.getAttribute('fill'),stroke:e.getAttribute('stroke')})),zones:document.querySelectorAll('[data-testid="gold-zone-traded-zone"]').length,levels:document.querySelectorAll('[data-gold-zone-trade]').length,details:document.querySelector('[data-testid="gold-zone-trade-details"]')?.innerText,row:document.querySelector('[data-testid="gold-zone-trade-row"]')?.innerText,headers:[...document.querySelector('[data-testid="gold-zone-trade-row"]').closest('table').querySelectorAll('thead th')].map(e=>e.innerText),paired:[...document.querySelectorAll('[data-testid="gold-zone-trade-row"]')].every(e=>e.nextElementSibling?.dataset.testid==='gold-zone-trade-details')})`);
    assert.deepEqual(view.headers,['ZONE','TYPE','PRICE RANGE','ENGULF','TAP / TRADE']);
    assert.ok(view.paired,'entry details must immediately follow their zone row');
    assert.ok(['ENTRY','SL','RF','TP1','TP2','R:R','PIPS','Status:'].every(label=>view.details.includes(label)));
    assert.ok(/BUY|SELL/.test(view.row) && /T[123]/.test(view.row));
    assert.ok(view.arrows.every(x=>x.fill==='#16a34a'&&x.stroke==='#facc15'));
    assert.ok(view.zones>0&&view.levels>=3,JSON.stringify(view));
    assert.ok(!view.details.includes('First partial')&&!view.details.includes('Final zone')); 
    const ticks = await evaluate(`([...document.querySelectorAll('[data-testid="gold-zone-trade-details"]')].map(e=>({status:e.innerText.split('Status: ')[1]?.split('Fit drawing')[0].trim(),ticks:[...e.querySelectorAll('[role="img"]')].map(t=>t.getAttribute('aria-label'))})))`);
    for (const row of ticks) {
      const expected = row.status === 'TP2' ? ['RF completed','TP1 completed','TP2 completed']
        : ['TP1 → BE','TP1 ACTIVE'].includes(row.status) ? ['RF completed','TP1 completed']
        : ['1R → BE','RF ACTIVE'].includes(row.status) ? ['RF completed'] : [];
      assert.deepEqual(row.ticks, expected, `${tf}: ${row.status}`);
    }
    view.completionTicks = ticks;
    if(tf==='15m'||tf==='1m')assert.ok(view.details.includes('MT5 trade'),JSON.stringify(view));
    results.push(view);
    const shot=await call('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(`reports/gold-zone-table-layout-${tf}-2026-12-23.png`,Buffer.from(shot.data,'base64'));
  }
  await click('15m');
  await pause(800);
  await click('Choose a chart bar, then start candle-by-candle replay from that point');
  await waitFor(`!![...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='START')`,'Replay start selector');
  await click('START');
  await pause(1200);
  assert.equal(await evaluate(`document.querySelectorAll('[data-trade-id^="BACKTEST:"]').length`),0,'replay must use formed entries, not the saved report');
  const replayRows = await evaluate(`document.querySelectorAll('[data-testid="gold-zone-trade-details"]').length`);
  if (replayRows) {
    assert.ok(await evaluate(`[...document.querySelectorAll('[data-testid="gold-zone-trade-details"]')].every(e=>e.innerText.includes('REPLAY'))`));
    await evaluate(`document.querySelector('[data-testid="gold-zone-fit-drawing"]').click()`);
  }
  const replayShot=await call('Page.captureScreenshot',{format:'png'});
  fs.writeFileSync('reports/gold-zone-table-layout-replay-2026-12-23.png',Buffer.from(replayShot.data,'base64'));
  const replay=await evaluate(`({arrows:document.querySelectorAll('[data-testid="gold-zone-entry-arrow"]').length,entryRows:document.querySelectorAll('[data-testid="gold-zone-trade-row"]').length,text:document.querySelector('[data-testid="gold-zone-trade-details"]')?.innerText??null})`);
  assert.equal(errors.length,0,JSON.stringify(errors));
  const output={passed:true,views:results,replay,browserErrors:errors};
  fs.writeFileSync('reports/gold-zone-table-layout-browser-2026-12-23.json',JSON.stringify(output,null,2));
  console.log(JSON.stringify({passed:true,views:results.map(r=>({tf:r.tf,arrows:r.arrows.length,zones:r.zones,levels:r.levels})),replayArrows:replay.arrows,browserErrors:errors}));
  await Promise.race([call('Browser.close'),pause(1000)]);
} finally {ws?.close();browser.kill();server.close();}
