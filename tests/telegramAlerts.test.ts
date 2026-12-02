import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'node:net';
import { seedDashboardSession } from './helpers/dashboardSession';

test('Telegram numbering covers all alert kinds, shared styles, retries, restarts and Nepal midnight', { timeout: 120_000 }, async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'telegram-numbering-test-'));
  const clockFile = path.join(workspace, 'clock.txt');
  const captureFile = path.join(workspace, 'messages.jsonl');
  const failOnceFile = path.join(workspace, 'fail-once.txt');
  const beforeMidnight = Date.parse('2026-10-26T18:14:59Z') / 1000;
  const enabledTimeframes = ['M1', 'M5', 'M15', 'M30', 'H1'];
  const cookie = await seedDashboardSession(workspace, beforeMidnight * 1000);
  await mkdir(path.join(workspace, 'data'));
  await writeFile(clockFile, String(beforeMidnight));
  await writeFile(path.join(workspace, 'data', 'mt5-automation.json'), JSON.stringify({
    enabled: false, telegramMessagesEnabled: true, scalpingEnabled: true, intradayEnabled: true, enabledTimeframes,
  }));
  const preload = path.join(workspace, 'telegram-test-preload.mjs');
  // Intercept every Telegram request before networking: these tests never send messages.
  await writeFile(preload, `
    import { appendFileSync, existsSync, readFileSync, unlinkSync } from 'node:fs';
    Date.now = () => Number(readFileSync(${JSON.stringify(clockFile)}, 'utf8')) * 1000;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (input, options) => {
      const url = new URL(typeof input === 'string' ? input : input.url ?? input.href);
      if (url.hostname === 'api.telegram.org') {
        if (existsSync(${JSON.stringify(failOnceFile)})) {
          unlinkSync(${JSON.stringify(failOnceFile)});
          return new Response(JSON.stringify({ ok: false }), { status: 503 });
        }
        appendFileSync(${JSON.stringify(captureFile)}, JSON.stringify(JSON.parse(options.body).text) + '\\n');
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return originalFetch(input, options);
    };
  `);
  const port = await new Promise<number>((resolve, reject) => {
    const listener = createServer();
    listener.on('error', reject);
    listener.listen(0, '127.0.0.1', () => {
      const address = listener.address();
      assert.ok(address && typeof address !== 'string');
      listener.close(() => resolve(address.port));
    });
  });
  const base = `http://127.0.0.1:${port}`;
  const dashboardFetch: typeof fetch = (input, options) => {
    const headers = new Headers(options?.headers);
    headers.set('Cookie', cookie);
    headers.set('Origin', base);
    return fetch(input, { ...options, headers });
  };
  let child: ChildProcess | undefined;
  const stop = async () => {
    if (!child || child.exitCode !== null) return;
    const closed = new Promise<void>(resolve => child!.once('close', () => resolve()));
    child.kill();
    await closed;
  };
  const start = async () => {
    child = spawn(process.execPath, ['--import', pathToFileURL(preload).href,
      '--import', new URL('../node_modules/tsx/dist/loader.mjs', import.meta.url).href,
      fileURLToPath(new URL('../server.ts', import.meta.url))], {
      cwd: workspace, windowsHide: true,
      env: { ...process.env, PORT: String(port), NODE_ENV: 'production',
        TELEGRAM_BOT_TOKEN: 'fake-test-token', TELEGRAM_CHAT_ID: 'fake-test-chat', MT5_BRIDGE_TOKEN: 'fake-bridge-test', AUTH_PUBLIC_URL: base },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout!.on('data', chunk => { output += chunk.toString(); });
    child.stderr!.on('data', chunk => { output += chunk.toString(); });
    for (let attempt = 0; attempt < 400; attempt++) {
      try { if ((await dashboardFetch(`${base}/api/health`)).ok) return; } catch { /* Starting. */ }
      if (child.exitCode !== null) throw new Error(output);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(`Isolated server did not become ready: ${output}`);
  };
  const send = async (alerts: unknown[], expectedStatus = 200, terminal = 'primary') => {
    const response = await dashboardFetch(`${base}/api/telegram/alerts?terminal=${terminal}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ alerts }),
    });
    assert.equal(response.status, expectedStatus, await response.text());
  };
  const messages = async (): Promise<string[]> => (await readFile(captureFile, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  const entry = (id: string, overrides: Record<string, unknown> = {}) => ({
    id, kind: 'entry', symbol: 'XAUUSD', direction: 'BUY', zoneName: 'TJL2',
    zoneTimeframe: 'M15', signalTimeframe: 'M15', engulfingType: 'T1',
    entry: 100, stopLoss: 99, takeProfit: 102, riskPips: 10, rewardRisk: 2,
    tradeStyle: 'INTRADAY', openedAt: beforeMidnight, ...overrides,
  });
  try {
    await start();
    const initial = [entry('intraday'), entry('scalping', { tradeStyle: 'SCALPING', riskFree: 101 }),
      entry('mtf-intraday', { zoneTimeframe: 'H1', signalTimeframe: 'M5' }),
      entry('mtf-scalping', { tradeStyle: 'SCALPING', signalTimeframe: 'M1', riskFree: 101 })];
    await Promise.all(initial.map(alert => send([alert])));
    const first = await messages();
    assert.deepEqual(first.map(text => text.split('\n')[0]).sort(), [1, 2, 3, 4].map(number => `Trade #${number} \u2014 NEW ENTRY`));
    const sentState = JSON.parse(await readFile(path.join(workspace, 'data', 'telegram-alerts.json'), 'utf8'));
    const scalpNumber = sentState.scalping.tradeNumber;
    const intradayNumber = sentState.intraday.tradeNumber;
    await send([entry('broker-order', { kind: 'pending', tradeKey: 'filled-order' })]);
    await send([entry('filled-order')]);
    await send([entry('scalping', { kind: 'rf', tradeStyle: 'SCALPING', riskFree: 101,
      rfAt: beforeMidnight, partialClosedVolume: 0.5, remainingVolume: 0.5 })]);
    await send([entry('intraday', { kind: 'tp', closedAt: beforeMidnight, exitPrice: 102, returnR: 2 })]);
    await send([entry('cancel-order', { kind: 'pending' })]);
    await send([entry('cancel-order', { kind: 'cancelled', closedAt: beforeMidnight })]);
    const resultHistory = JSON.parse(await readFile(path.join(workspace, 'data', 'telegram-alerts.json'), 'utf8'));
    assert.equal(resultHistory.intraday.returnR, 2, 'delivered result R is saved for daily reporting');
    const lifecycle = await messages();
    assert.match(lifecycle[4], /^Trade #5 \u2014/);
    assert.match(lifecycle[5], /^Trade #5 \u2014/);
    assert.ok(lifecycle[6].startsWith(`Trade #${scalpNumber} \u2014`));
    assert.ok(lifecycle[7].startsWith(`Trade #${intradayNumber} \u2014`));
    assert.match(lifecycle[8], /^Trade #6 \u2014/);
    assert.match(lifecycle[9], /^Trade #6 \u2014/);
    await send(initial);
    assert.equal((await messages()).length, 10, 'duplicates must not send again');
    await stop();
    await start();
    await send([entry('after-restart')]);
    assert.match((await messages()).at(-1)!, /^Trade #7 \u2014/);
    await writeFile(clockFile, String(beforeMidnight + 1));
    await send([entry('next-day', { openedAt: beforeMidnight + 1 })]);
    assert.match((await messages()).at(-1)!, /^Trade #1 \u2014/);
    await send([entry('scalping', { kind: 'sl', tradeStyle: 'SCALPING', closedAt: beforeMidnight + 1,
      exitPrice: 99, returnR: -1 })]);
    assert.ok((await messages()).at(-1)!.startsWith(`Trade #${scalpNumber} \u2014 STOP LOSS HIT`));
    await send([entry('next-day-2', { openedAt: beforeMidnight + 1 })]);
    assert.match((await messages()).at(-1)!, /^Trade #2 \u2014/);
    await writeFile(failOnceFile, 'fail');
    const retry = entry('retry', { openedAt: beforeMidnight + 1 });
    const countBeforeFailure = (await messages()).length;
    await send([retry], 502);
    assert.equal((await messages()).length, countBeforeFailure);
    await send([retry]);
    assert.match((await messages()).at(-1)!, /^Trade #3 \u2014/);
    await writeFile(path.join(workspace, 'data', 'mt5-automation.json'), JSON.stringify({
      enabled: false, telegramMessagesEnabled: true, scalpingEnabled: false, intradayEnabled: true, enabledTimeframes,
    }));
    const beforeDisabled = (await messages()).length;
    await send([entry('disabled-scalp', { openedAt: beforeMidnight + 1, tradeStyle: 'SCALPING', riskFree: 101 })]);
    assert.equal((await messages()).length, beforeDisabled);
    await send([entry('after-disabled', { openedAt: beforeMidnight + 1 })]);
    assert.match((await messages()).at(-1)!, /^Trade #4 \u2014/);
    const signalKey = `XAUUSD:bearish:M1:${beforeMidnight + 1}`;
    const priceAlert = entry(`${signalKey}:4021.54000`, {
      direction: 'SELL', signalTimeframe: 'M1', openedAt: beforeMidnight + 1,
      entry: 4021.54, stopLoss: 4024.05, takeProfit: 4014.01,
    });
    const beforeSlippage = (await messages()).length;
    await send([priceAlert]);
    await send([{ ...priceAlert, id: `${signalKey}:4021.48000`, entry: 4021.48 }]);
    assert.equal((await messages()).length, beforeSlippage + 1, 'broker slippage must not send a second entry');
    await stop();
    await start();
    await send([{ ...priceAlert, id: `${signalKey}:4021.48000`, entry: 4021.48,
      kind: 'sl', closedAt: beforeMidnight + 1, exitPrice: 4024.05, returnR: -1 }]);
    await send([{ ...priceAlert, kind: 'sl', closedAt: beforeMidnight + 1, exitPrice: 4024.05, returnR: -1 }]);
    const afterSlippage = await messages();
    assert.equal(afterSlippage.length, beforeSlippage + 2, 'one result across both prices and restart');
    assert.equal(afterSlippage.at(-1)!.match(/^Trade #\d+/)![0], afterSlippage.at(-2)!.match(/^Trade #\d+/)![0]);
    // Both accounts may report the same event concurrently, with different IDs/prices.
    const sharedKey = `XAUUSD:bullish:M15:${beforeMidnight + 1}`;
    const shared = entry(`${sharedKey}:100.00000`, { tradeKey: sharedKey, openedAt: beforeMidnight + 1,
      tradeStyle: 'SCALPING', riskFree: 101 });
    await writeFile(path.join(workspace, 'data', 'mt5-automation.json'), JSON.stringify({
      enabled: false, telegramMessagesEnabled: true, scalpingEnabled: true, intradayEnabled: true, enabledTimeframes,
    }));
    const beforeShared = (await messages()).length;
    for (const kind of ['pending', 'entry', 'rf', 'tp']) {
      const event = { ...shared, kind, rfAt: beforeMidnight + 1, partialClosedVolume: 0.5,
        remainingVolume: 0.5, closedAt: beforeMidnight + 1, exitPrice: 102, returnR: 2 };
      await Promise.all([
        send([event]), send([{ ...event, id: `${sharedKey}:100.01000`, entry: 100.01 }], 200, 'secondary'),
      ]);
    }
    const sharedMessages = (await messages()).slice(beforeShared);
    assert.equal(sharedMessages.length, 4, 'one pending, entry, RF and result across both accounts');
    assert.equal(new Set(sharedMessages.map(message => message.match(/^Trade #\d+/)![0])).size, 1);
    await stop();
    await start();
    await send([{ ...shared, kind: 'entry' }], 200, 'secondary');
    await send([{ ...shared, kind: 'tp', closedAt: beforeMidnight + 1, exitPrice: 102, returnR: 2 }]);
    assert.equal((await messages()).length, beforeShared + 4, 'shared delivery survives restart');
    const secondaryOnly = entry('secondary-only', { openedAt: beforeMidnight + 1 });
    await send([secondaryOnly], 200, 'secondary');
    await send([secondaryOnly]);
    assert.equal((await messages()).length, beforeShared + 5, 'a secondary-first signal is sent once');
    const legacyKey = `EURUSD:bullish:M15:${beforeMidnight + 1}`;
    await writeFile(path.join(workspace, 'data', 'telegram-alerts.secondary.json'), JSON.stringify({
      [legacyKey]: { tradeNumber: 40, tradeDate: '2026-10-27', entry: true },
    }));
    await send([entry(`${legacyKey}:100.00000`, { symbol: 'EURUSD', openedAt: beforeMidnight + 1 })]);
    assert.equal((await messages()).length, beforeShared + 5, 'old secondary delivery history prevents replay');
    await send([entry('after-history-merge', { openedAt: beforeMidnight + 1 })]);
    assert.match((await messages()).at(-1)!, /^Trade #41 \u2014/);
    const crossAccountRetry = entry('cross-account-retry', { openedAt: beforeMidnight + 1 });
    const beforeCrossAccountRetry = (await messages()).length;
    await writeFile(failOnceFile, 'fail');
    await send([crossAccountRetry], 502);
    await send([crossAccountRetry], 200, 'secondary');
    await send([crossAccountRetry]);
    assert.equal((await messages()).length, beforeCrossAccountRetry + 1,
      'Account 2 can retry a failed Account 1 delivery without a later duplicate');
    assert.match((await messages()).at(-1)!, /^Trade #42 \u2014/);
    for (const kind of ['pending', 'cancelled']) {
      const cancellation = entry('shared-cancellation', { kind, openedAt: beforeMidnight + 1,
        closedAt: beforeMidnight + 1 });
      await Promise.all([send([cancellation]), send([cancellation], 200, 'secondary')]);
    }
    assert.equal((await messages()).length, beforeCrossAccountRetry + 3,
      'the pending order and its cancellation each send once across both accounts');
    // Many broker reports must share one signal even when all order IDs and fills differ.
    const manyKey = `XAUUSD:bearish:M15:${beforeMidnight - 900}`;
    const reports = Array.from({ length: 24 }, (_, index) => entry(`terminal-${index}-order`, {
      tradeKey: `${manyKey}:${(100 + index / 100).toFixed(5)}`,
      direction: 'SELL', openedAt: beforeMidnight + 1, entry: 100 + index / 100,
    }));
    const beforeMany = (await messages()).length;
    for (const kind of ['pending', 'entry', 'rf', 'tp']) {
      await Promise.all(reports.map((report, index) => send([{
        ...report, kind, tradeStyle: 'SCALPING', riskFree: 99,
        rfAt: beforeMidnight + 1, partialClosedVolume: 0.5, remainingVolume: 0.5,
        closedAt: beforeMidnight + 1, exitPrice: 98, returnR: 2,
      }], 200, index % 2 ? 'secondary' : 'primary')));
    }
    const manyMessages = (await messages()).slice(beforeMany);
    assert.equal(manyMessages.length, 4, '24 reports produce one message per lifecycle event');
    assert.equal(new Set(manyMessages.map(message => message.match(/^Trade #\d+/)![0])).size, 1);
    await stop();
    await start();
    await Promise.all(reports.map((report, index) => send([report], 200, index % 2 ? 'secondary' : 'primary')));
    assert.equal((await messages()).length, beforeMany + 4, 'all terminal aliases survive restart');
    await send([{ ...reports[0], id: `${manyKey.replace(String(beforeMidnight - 900), String(beforeMidnight - 1800))}:100.00000`,
      tradeKey: undefined }]);
    assert.equal((await messages()).length, beforeMany + 5, 'a different signal candle still sends');
    const futureKey = `EURUSD:bearish:M15:${beforeMidnight - 900}`;
    await writeFile(path.join(workspace, 'data', 'telegram-alerts.terminal-3.json'), JSON.stringify({
      [`${futureKey}:100.01000`]: { entry: true },
    }));
    await send([entry(`${futureKey}:100.02000`, {
      symbol: 'EURUSD', direction: 'SELL', openedAt: beforeMidnight + 1,
    })]);
    assert.equal((await messages()).length, beforeMany + 5, 'delivery history from additional terminals prevents replay');
    // The day-end report recovers real trades missed by Telegram and survives restart.
    await writeFile(clockFile, String(beforeMidnight + 62));
    const closedSignal = { id: 'closed', account: 'account-A', server: 'Broker', status: 'SL',
      closedAt: beforeMidnight, updatedAt: beforeMidnight, brokerTicket: 123 };
    await writeFile(path.join(workspace, 'data', 'mt5-signals.json'), JSON.stringify({ signals: [
      closedSignal, { ...closedSignal, id: 'price-copy' },
      { ...closedSignal, id: 'another-account', account: 'account-B', brokerTicket: 124 },
      { ...closedSignal, id: 'simulated', status: 'SIMULATED', brokerTicket: 125 },
      { ...entry('missed-entry'), account: 'account-A', server: 'Broker',
        signalAt: beforeMidnight - 900, calculatedAt: beforeMidnight - 1,
        status: 'TP', brokerTicket: 126, updatedAt: beforeMidnight + 1,
        closedAt: beforeMidnight, closePrice: 102 },
    ] }));
    const heartbeat = async () => {
      const response = await dashboardFetch(`${base}/api/mt5/heartbeat`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', authorization: 'Bearer fake-bridge-test' },
        body: JSON.stringify({ bridgeId: 'test-summary-bridge', account: 'account-A', server: 'Broker',
          terminalConnected: true, tradeHistorySynchronized: true }),
      });
      assert.equal(response.status, 200, await response.text());
      for (let attempt = 0; attempt < 100; attempt++) {
        if ((await messages()).some(text => text.includes('DAILY SUMMARY'))) return;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      assert.fail('Daily summary was not delivered');
    };
    const secondaryHeartbeat = async () => {
      const response = await dashboardFetch(`${base}/api/mt5/heartbeat?terminal=secondary`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', authorization: 'Bearer fake-bridge-test' },
        body: JSON.stringify({ bridgeId: 'second-summary-bridge', account: 'account-B', server: 'Broker', terminalConnected: true }),
      });
      assert.equal(response.status, 200, await response.text());
      await new Promise(resolve => setTimeout(resolve, 200));
    };
    await secondaryHeartbeat();
    assert.equal((await messages()).filter(text => text.includes('DAILY SUMMARY')).length, 0,
      'Account 2 must not send a report even if it connects before Account 1');
    const unsynchronized = await dashboardFetch(`${base}/api/mt5/heartbeat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', authorization: 'Bearer fake-bridge-test' },
      body: JSON.stringify({ bridgeId: 'test-summary-bridge', account: 'account-A', server: 'Broker', terminalConnected: true }),
    });
    assert.equal(unsynchronized.status, 200);
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal((await messages()).filter(text => text.includes('DAILY SUMMARY')).length, 0,
      'the summary waits for bridge trade recovery after reconnecting');
    await heartbeat();
    assert.equal((await messages()).filter(text => text.includes('DAILY SUMMARY')).length, 1);
    assert.match((await messages()).at(-1)!, /Total trades: \d+/);
    const reportText = (await messages()).at(-1)!;
    assert.match(reportText, /Entry alerts missed: 1/);
    assert.ok(['SCALP 1:1', 'INTRADAY', 'SCALPING'].every(style => reportText.includes(style)));
    assert.ok(!(await messages()).at(-1)!.includes('$'));
    const reportFile = path.join(workspace, 'data', 'telegram-alerts.json');
    const reportState = JSON.parse(await readFile(reportFile, 'utf8'));
    const reportKey = Object.keys(reportState).find(key => key.startsWith('DAILY:') && reportState[key].summarySent)!;
    reportState[`DAILY:account-A:Broker:${reportKey.slice('DAILY:'.length)}`] = reportState[reportKey];
    delete reportState[reportKey];
    await writeFile(reportFile, JSON.stringify(reportState));
    await stop();
    await start();
    await heartbeat();
    await secondaryHeartbeat();
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal((await messages()).filter(text => text.includes('DAILY SUMMARY')).length, 1,
      'both terminal heartbeats and a restart still produce only one daily summary');
    const switched = await dashboardFetch(`${base}/api/mt5/heartbeat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', authorization: 'Bearer fake-bridge-test' },
      body: JSON.stringify({ bridgeId: 'test-summary-bridge', account: 'account-C', server: 'Broker', terminalConnected: true }),
    });
    assert.equal(switched.status, 200);
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.equal((await messages()).filter(text => text.includes('DAILY SUMMARY')).length, 1,
      'switching the primary login cannot send a second report for the same day');
    const stateBeforeDemos = await readFile(path.join(workspace, 'data', 'telegram-alerts.json'), 'utf8');
    const denied = await dashboardFetch(`${base}/api/telegram/demo`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
    assert.equal(denied.status, 400);
    await writeFile(failOnceFile, 'fail');
    const failedDemo = await dashboardFetch(`${base}/api/telegram/demo`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirmDemo: true }),
    });
    assert.equal(failedDemo.status, 502);
    assert.equal((await failedDemo.json()).sent, 0);
    const demo = await dashboardFetch(`${base}/api/telegram/demo`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirmDemo: true }),
    });
    assert.equal(demo.status, 200, await demo.text());
    const demos = (await messages()).filter(text => text.startsWith('DEMO '));
    assert.equal(demos.length, 10);
    assert.ok(demos.every(text => text.includes('NOT A LIVE TRADE')));
    assert.equal(await readFile(path.join(workspace, 'data', 'telegram-alerts.json'), 'utf8'), stateBeforeDemos,
      'demos must not consume live numbers or change live delivery/report state');

    // Entry timeframe checkboxes apply to every alert kind, from either account.
    const selectTimeframes = async (selected: string[]) => {
      const response = await dashboardFetch(`${base}/api/mt5/config`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabledTimeframes: selected }),
      });
      assert.equal(response.status, 200, await response.text());
    };
    for (const timeframe of enabledTimeframes) {
      await selectTimeframes(enabledTimeframes);
      const alert = (suffix: string, overrides: Record<string, unknown> = {}) => entry(`timeframe-${timeframe}-${suffix}`, {
        zoneTimeframe: 'H1', signalTimeframe: timeframe, openedAt: beforeMidnight + 62,
        tradeStyle: 'SCALPING', riskFree: 101, ...overrides,
      });
      // Seed real delivery evidence so RF, TP, SL and cancellation would otherwise send.
      await send([alert('rf'), alert('tp'), alert('sl'), alert('cancelled', { kind: 'pending' })]);
      await selectTimeframes(enabledTimeframes.filter(value => value !== timeframe));
      const beforeMuted = (await messages()).length;
      const stateBeforeMuted = await readFile(reportFile, 'utf8');
      const muted = [
        alert('entry'), alert('pending', { kind: 'pending' }),
        alert('rf', { kind: 'rf', rfAt: beforeMidnight + 62, partialClosedVolume: 0.5, remainingVolume: 0.5 }),
        alert('tp', { kind: 'tp', closedAt: beforeMidnight + 62, exitPrice: 102, returnR: 2 }),
        alert('sl', { kind: 'sl', closedAt: beforeMidnight + 62, exitPrice: 99, returnR: -1 }),
        alert('cancelled', { kind: 'cancelled', closedAt: beforeMidnight + 62 }),
      ];
      await send(muted);
      await send(muted, 200, 'secondary');
      assert.equal((await messages()).length, beforeMuted, `${timeframe} OFF suppresses all alert kinds on both accounts`);
      assert.equal(await readFile(reportFile, 'utf8'), stateBeforeMuted,
        'muted alerts never reserve a trade number or change delivery evidence');
      // An enabled entry timeframe still sends, even when its parent-zone timeframe is unticked.
      await send([alert('other-enabled', { signalTimeframe: timeframe === 'M1' ? 'M5' : 'M1', zoneTimeframe: timeframe })]);
      assert.equal((await messages()).length, beforeMuted + 1);
      await selectTimeframes(enabledTimeframes);
      await send([alert('new-after-enabling')]);
      assert.equal((await messages()).length, beforeMuted + 2, `${timeframe} ON allows new entry alerts again`);
    }
    // Chart fills reserve one number. A short second-entry update survives
    // duplicate delivery, either terminal, failures and process restarts.
    const chart = entry('CHART_SETUP:INTRADAY:sample', { chartSetup: true, tradeKey: 'CHART_SETUP:INTRADAY:sample',
      signalTimeframe: 'M15', tradeStyle: 'INTRADAY', openedAt: beforeMidnight + 62,
      pullback: { firstEntry: 100, secondEntry: 99.5, firstRiskPips: 10, secondRiskPips: 5, secondOnly: false } });
    const beforeChart = (await messages()).length;
    await send([chart]);
    const firstChartText = (await messages()).at(-1)!;
    assert.match(firstChartText, /TRADE #\d+/);
    assert.match(firstChartText, /2nd Entry: 99.500 ⏳ Waiting/);
    assert.ok(!firstChartText.includes('MT5'));
    await writeFile(failOnceFile, 'fail');
    await send([{ ...chart, kind: 'entry2' }], 502);
    await send([{ ...chart, kind: 'entry2' }]);
    assert.equal((await messages()).at(-1), '2nd Entry: 99.500 ✓ Filled');
    await stop(); await start();
    await send([chart, { ...chart, kind: 'entry2' }], 200, 'secondary');
    assert.equal((await messages()).length, beforeChart + 2);
    const nextChart = { ...chart, id: 'CHART_SETUP:INTRADAY:next', tradeKey: 'CHART_SETUP:INTRADAY:next' };
    await send([nextChart]);
    const firstNumber = Number(firstChartText.match(/TRADE #(\d+)/)![1]);
    assert.match((await messages()).at(-1)!, new RegExp(`TRADE #${firstNumber + 1}`));
    // Abhi leg outcomes share the setup number but have independent delivery keys.
    const enableAbhi = await dashboardFetch(`${base}/api/mt5/config`, { method: 'PUT',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scalpOneToOneEnabled: true }) });
    assert.equal(enableAbhi.status, 200);
    const abhi = { ...chart, id: 'CHART_SETUP:SCALP_1_1:abhi', tradeKey: 'CHART_SETUP:SCALP_1_1:abhi',
      tradeStyle: 'SCALP_1_1', zoneName: 'Abhi Scalp Logic', entry: 99, stopLoss: 90, takeProfit: 110.25,
      riskPips: 90, rewardRisk: 1.25,
      pullback: { abhi: true, firstEntry: 99, secondEntry: 97.5, firstRiskPips: 90, secondRiskPips: 75,
        firstTarget: 110.25, secondTarget: 106.875, secondOnly: false, firstStatus: 'open', secondStatus: 'open' } };
    const beforeAbhi = (await messages()).length;
    await send([abhi]);
    const firstResult = { ...abhi, kind: 'leg-result', legResult: { leg: 10, outcome: 'sl' },
      closedAt: beforeMidnight + 62, exitPrice: 90, returnR: -1,
      pullback: { ...abhi.pullback, firstStatus: 'sl' } };
    await writeFile(failOnceFile, 'fail');
    await send([firstResult], 502); await send([firstResult]); await send([firstResult], 200, 'secondary');
    const firstResultText = (await messages()).at(-1)!;
    assert.match(firstResultText, /1st Entry:.*SL HIT/); assert.match(firstResultText, /2nd Entry:.*Still open/);
    assert.doesNotMatch(firstResultText, /Setup contribution|Result:/);
    assert.doesNotMatch(firstResultText, /Entry: [0-9]|TP: [0-9]|SL: [0-9]/);
    const partialState = JSON.parse(await readFile(reportFile, 'utf8'))[abhi.id];
    assert.equal(partialState.legResults['10'], 'sl'); assert.equal(partialState.result, undefined);
    assert.equal(partialState.returnR, undefined, 'a leg result cannot close or double-count the setup');
    await stop(); await start();
    await send([firstResult]); assert.equal((await messages()).length, beforeAbhi + 2);
    const secondResult = { ...abhi, kind: 'leg-result', legResult: { leg: 25, outcome: 'tp' },
      closedAt: beforeMidnight + 62, exitPrice: 106.875, returnR: 1.25,
      pullback: { ...abhi.pullback, firstStatus: 'sl', secondStatus: 'tp' } };
    await send([secondResult]); await send([secondResult], 200, 'secondary');
    assert.equal((await messages()).length, beforeAbhi + 2, 'terminal leg events wait for the single combined result');
    await send([{ ...secondResult, kind: 'tp', legResult: undefined, returnR: .35,
      pullback: { ...secondResult.pullback, netReturnR: .35 } }]);
    await send([firstResult, secondResult]);
    assert.equal((await messages()).length, beforeAbhi + 3);
    assert.match((await messages()).at(-1)!, /Trade result: \+0.35R before costs/);
    assert.match((await messages()).at(-1)!, /Today's net result:/);
    const closedState = JSON.parse(await readFile(reportFile, 'utf8'))[abhi.id];
    assert.equal(closedState.result, 'tp'); assert.equal(closedState.returnR, .35);
    assert.ok((await messages()).slice(beforeAbhi).every(text => text.startsWith(`TRADE #${partialState.tradeNumber}`)));
    const nextAbhi = { ...abhi, id: `${abhi.id}-next`, tradeKey: `${abhi.id}-next` };
    await send([{ ...nextAbhi, pullback: { ...nextAbhi.pullback, secondStatus: 'waiting' } }]);
    await send([{ ...nextAbhi, kind: 'entry2' }]);
    assert.match((await messages()).at(-1)!, /Entry 2 filled at 97.500/);
    assert.doesNotMatch((await messages()).at(-1)!, /SL:|TP:|Risk:/);
    await stop(); await start();
    const bothSl = { ...nextAbhi, closedAt: beforeMidnight + 62, exitPrice: 90, returnR: -1,
      pullback: { ...nextAbhi.pullback, firstStatus: 'sl', secondStatus: 'sl', netReturnR: -1 } };
    const terminalBatch = [
      { ...bothSl, kind: 'entry2' },
      { ...bothSl, kind: 'leg-result', legResult: { leg: 10, outcome: 'sl' } },
      { ...bothSl, kind: 'leg-result', legResult: { leg: 25, outcome: 'sl' } },
      { ...bothSl, kind: 'sl' },
    ];
    const beforeTerminal = (await messages()).length;
    await send(terminalBatch); await send(terminalBatch, 200, 'secondary');
    assert.equal((await messages()).length, beforeTerminal + 1, 'both SL legs produce exactly one final message, including after restart');
    assert.match((await messages()).at(-1)!, /Trade result: -1.00R before costs/);
    assert.match((await messages()).at(-1)!, /Today's net result:/);
    await send([{ ...firstResult, legResult: { leg: 25, outcome: 'sl' } }], 400);
    const allocationBody = JSON.stringify({ id: 'absent', bridgeId: 'absent', account: 'account-C', server: 'Broker' });
    const browserAllocation = await dashboardFetch(`${base}/api/mt5/pullback-allocation`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: allocationBody });
    assert.equal(browserAllocation.status, 403, 'browser login cannot authorize risk reallocation');
    const machineAllocation = await globalThis.fetch(`${base}/api/mt5/pullback-allocation`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', authorization: 'Bearer fake-bridge-test' }, body: allocationBody });
    assert.equal(machineAllocation.status, 409, 'bridge authentication passes but a nonexistent claim cannot reallocate risk');
    const routeConfig = await dashboardFetch(`${base}/api/mt5/config?terminal=secondary`, { method: 'PUT',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ intradayEnabled: false,
        scalpingEngulfingTimeframes: ['M1'], scalpingMtfTimeframes: ['M5'] }) });
    assert.equal(routeConfig.status, 200);
    await stop(); await start();
    for (const terminal of ['primary', 'secondary']) {
      const status = await (await dashboardFetch(`${base}/api/mt5/status?terminal=${terminal}`)).json();
      assert.deepEqual(status.config.scalpingEngulfingTimeframes, ['M1']);
      assert.deepEqual(status.config.scalpingMtfTimeframes, ['M5']);
    }
    const beforeRoutes = (await messages()).length;
    await send([
      entry('route-engulfing-m1', { source: 'ENGULFING', tradeStyle: 'SCALPING', signalTimeframe: 'M1', riskFree: 101 }),
      entry('route-engulfing-m5', { source: 'ENGULFING', tradeStyle: 'SCALPING', signalTimeframe: 'M5', riskFree: 101 }),
      entry('route-mtf-m1', { source: 'MTF', tradeStyle: 'SCALPING', signalTimeframe: 'M1', riskFree: 101 }),
      entry('route-mtf-m5', { source: 'MTF', tradeStyle: 'INTRADAY', zoneTimeframe: 'H1', signalTimeframe: 'M5' }),
    ]);
    const routeMessages = (await messages()).slice(beforeRoutes);
    assert.equal(routeMessages.length, 2, 'M1 engulfing and M5 MTF send; M1 MTF and M5 engulfing stay muted');
    assert.ok(routeMessages.every(text => text.includes('SCALPING')));
    const shortPending = entry('short-pending', { kind: 'pending', tradeKey: 'short-setup',
      source: 'ENGULFING', tradeStyle: 'SCALPING', signalTimeframe: 'M1', riskFree: 101 });
    const beforeShort = (await messages()).length;
    await send([shortPending]);
    const pendingNumber = (await messages()).at(-1)!.match(/Trade #(\d+)/)![1];
    await stop(); await start();
    const shortFill = { ...shortPending, id: 'short-filled', kind: 'entry', entry: 100.125 };
    await writeFile(failOnceFile, 'fail');
    await send([shortFill], 502); await send([shortFill]); await send([shortFill], 200, 'secondary');
    assert.equal((await messages()).length, beforeShort + 2, 'pending and one fill survive retries and both accounts');
    assert.equal((await messages()).at(-1), `Trade #${pendingNumber} — ✅ ORDER FILLED\nXAUUSD BUY · SCALPING\nEntry: 100.125`);

    // Broker-confirmed Fib closes must send even for split entries whose normal
    // broker alerts are suppressed in favour of chart setup messages.
    const fibConfig = await dashboardFetch(`${base}/api/mt5/config`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabledTimeframes, scalpOneToOneEnabled: true, intradayEnabled: true }),
    });
    assert.equal(fibConfig.status, 200, await fibConfig.text());
    const fibSignals = ['INTRADAY', 'SCALP_1_1'].flatMap((tradeStyle, index) => [10, 25].map(leg => ({
      ...entry(`fib-${tradeStyle}-${leg}`), status: 'ACTIVE', tradeStyle,
      source: 'MTF', zoneId: 'fib-zone', signalAt: beforeMidnight - index * 900,
      openedAt: beforeMidnight, updatedAt: beforeMidnight,
      [tradeStyle === 'INTRADAY' ? 'intradayEntry' : 'scalpEntry']: {
        version: tradeStyle === 'INTRADAY' ? 1 : 4, leg, riskShare: leg === 10 ? .4 : .6,
        referenceEntry: 100, nextOpen: 100, confirmationBody: 1, setupKey: `fib-setup-${tradeStyle}`,
      },
    })));
    const cancelledSibling = { ...fibSignals.at(-1)!, id: 'cancelled-fib-sibling',
      status: 'CANCELLED', brokerTicket: 888, brokerPosition: 0 };
    const unrelatedCancellation = { ...cancelledSibling, id: 'unrelated-cancelled-order',
      signalAt: beforeMidnight - 1800 };
    const retainedScalp = { ...entry('old-regular-scalp', {
      tradeStyle: 'SCALPING', source: 'ENGULFING', signalTimeframe: 'M5',
    }), status: 'SL', signalAt: beforeMidnight - 86400, calculatedAt: beforeMidnight - 86100,
      openedAt: beforeMidnight - 86099, closedAt: beforeMidnight - 85000,
      createdAt: beforeMidnight - 86100, updatedAt: beforeMidnight - 85000, expiresAt: beforeMidnight - 82000,
      brokerTicket: 4242, brokerPosition: 4242, executionPrice: 100.1, closePrice: 98.9,
      account: 'test-account', server: 'test-broker', brokerSymbol: 'XAUUSD' };
    const historyPadding = Array.from({ length: 26 }, (_, index) => ({
      ...fibSignals[0], id: `non-executed-history-${index}`, status: 'SIMULATED',
    }));
    await writeFile(path.join(workspace, 'data', 'mt5-signals.json'), JSON.stringify({
      signals: [retainedScalp, ...fibSignals, cancelledSibling, unrelatedCancellation, ...historyPadding],
    }));
    const fibChartKey = `CHART_SETUP:SCALP_1_1:${beforeMidnight - 900}:original`;
    const fibChart = { ...abhi, id: fibChartKey, tradeKey: fibChartKey };
    await send([fibChart]);
    const staleFibResults = (id = fibChartKey) => ['tp', 'sl'].map(kind => ({
      ...fibChart, id, tradeKey: id, kind, closedAt: beforeMidnight + 62, exitPrice: 90,
      returnR: kind === 'tp' ? 1.25 : -1,
      pullback: { ...fibChart.pullback, netReturnR: kind === 'tp' ? 1.25 : -1,
        firstStatus: kind, secondStatus: kind },
    }));
    const closeFib = async (id: string, leg: number) => {
      const response = await dashboardFetch(`${base}/api/mt5/signals/${id}/status`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', authorization: 'Bearer fake-bridge-test' },
        body: JSON.stringify({ status: 'CLOSED', closedAt: beforeMidnight + 62,
          closePrice: leg === 10 ? 101 : 99.5, realizedReturnR: leg === 10 ? 1 : -.5,
          exitReason: leg === 10 ? 'FIB_TOUCH' : 'FIB_ENGULFING',
          exitZone: { id: 'fib-exit-zone', name: 'QML', timeframe: 'M15',
            fibQualifications: [{ source: 'structure', band: 'deep' }] } }),
      });
      assert.equal(response.status, 200, await response.text());
    };
    const beforeFib = (await messages()).length;
    for (const signal of fibSignals) {
      const leg = signal.id.endsWith('-10') ? 10 : 25;
      if (signal.tradeStyle === 'SCALP_1_1' && leg === 10) {
        await writeFile(failOnceFile, 'fail');
        await closeFib(signal.id, leg);
        const afterFailedDelivery = (await messages()).length;
        await send(staleFibResults());
        assert.equal((await messages()).length, afterFailedDelivery, 'confirmed broker closure suppresses chart totals even when the Fib message failed');
      }
      await closeFib(signal.id, leg);
      if (signal.tradeStyle === 'SCALP_1_1' && leg === 10) {
        const afterPartialFib = (await messages()).length;
        await send(staleFibResults());
        await send([{ ...firstResult, id: fibChartKey, tradeKey: fibChartKey }]);
        assert.equal((await messages()).length, afterPartialFib, 'a Fib-closed leg cannot later report SL or a simulated setup total');
        await send([{ ...secondResult, id: fibChartKey, tradeKey: fibChartKey,
          pullback: { ...secondResult.pullback, firstStatus: 'open' } }]);
        assert.equal((await messages()).length, afterPartialFib + 1, 'the other entry still reports while it remains active');
      }
      await closeFib(signal.id, leg);
    }
    const fibMessages = (await messages()).slice(beforeFib);
    const fibStatus = await (await dashboardFetch(`${base}/api/mt5/status`)).json();
    assert.ok(!fibStatus.recentSignals.some((signal: { id: string }) => signal.id === retainedScalp.id));
    const historicalScalp = fibStatus.scalpingHistorySignals.find((signal: { id: string }) => signal.id === retainedScalp.id);
    assert.equal(historicalScalp.status, 'SL', 'old regular scalping results survive the recent-25 cutoff');
    assert.equal(historicalScalp.executionPrice, 100.1);
    assert.equal(historicalScalp.closePrice, 98.9);
    assert.equal(historicalScalp.signalTimeframe, 'M5');
    assert.equal(historicalScalp.zoneTimeframe, 'M15');
    const retainedFib = fibStatus.fibExitDisplaySignals.find((signal: { id: string }) => signal.id === 'fib-SCALP_1_1-10');
    assert.equal(retainedFib.closePrice, 101, 'historical Fib display snapshot retains actual closing price');
    assert.equal(retainedFib.realizedReturnR, 1);
    assert.equal(retainedFib.exitReason, 'FIB_TOUCH');
    assert.equal(retainedFib.entry, 100);
    assert.equal(retainedFib.scalpEntry.version, 4, 'missing chart history can recover the original strategy metadata');
    assert.equal(retainedFib.scalpEntry.riskShare, .4);
    assert.equal(retainedFib.zoneTimeframe, 'M15');
    assert.ok(fibStatus.fibExitDisplaySignals.some((signal: { id: string }) => signal.id === cancelledSibling.id),
      'cancelled sibling remains available after it leaves recent signals');
    assert.ok(!fibStatus.fibExitDisplaySignals.some((signal: { id: string }) => signal.id === unrelatedCancellation.id),
      'unrelated cancelled chart studies stay separate');
    assert.equal(fibMessages.length, 5, 'each split entry sends its confirmed close exactly once, plus the active sibling result');
    assert.equal(fibMessages.filter(text => text.includes('CLOSED — FIB EXIT')).length, 4);
    assert.equal(fibMessages.filter(text => text.includes('Net result: +1.00R')).length, 2);
    assert.equal(fibMessages.filter(text => text.includes('Net result: -0.50R')).length, 2);
    assert.ok(fibMessages.filter(text => text.includes('CLOSED — FIB EXIT')).every(text => text.includes('Reason: M15 QML zone · structure Fib deep')));
    await send(staleFibResults());
    await send([{ ...firstResult, id: fibChartKey, tradeKey: fibChartKey },
      { ...secondResult, id: fibChartKey, tradeKey: fibChartKey }]);
    assert.equal((await messages()).length, beforeFib + 5, 'Fib exit suppresses chart TP/SL and leg messages');
    const fibLedger = JSON.parse(await readFile(path.join(workspace, 'data', 'telegram-alerts.json'), 'utf8'));
    assert.equal(fibLedger[fibChartKey].result, undefined, 'simulated result cannot enter daily totals after Fib exit');
    assert.equal(fibLedger[fibChartKey].returnR, undefined);
    await stop(); await start();
    await closeFib(fibSignals[0].id, 10);
    assert.equal((await messages()).length, beforeFib + 5, 'Fib close delivery survives restart');
    await send(staleFibResults());
    await send(staleFibResults(`CHART_SETUP:SCALP_1_1:${beforeMidnight - 900}:recalculated`), 200, 'secondary');
    assert.equal((await messages()).length, beforeFib + 5, 'Fib suppression survives restart, chart hash changes and another terminal');
    const unrelatedKey = `CHART_SETUP:SCALP_1_1:${beforeMidnight - 1800}:unrelated`;
    await send([{ ...fibChart, id: unrelatedKey, tradeKey: unrelatedKey }]);
    await send([staleFibResults(unrelatedKey)[1]]);
    assert.equal((await messages()).length, beforeFib + 7, 'another signal still sends its entry and actual SL summary');
    assert.match((await messages()).at(-1)!, /Trade result: -1.00R before costs/);
  } finally {
    await stop();
    assert.ok(path.resolve(workspace).startsWith(path.join(path.resolve(tmpdir()), 'telegram-numbering-test-')));
    await rm(workspace, { recursive: true, force: true });
  }
});
