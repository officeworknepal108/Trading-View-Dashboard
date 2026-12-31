import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DashboardErrorBoundary } from '../src/components/DashboardErrorBoundary';
import { DASHBOARD_ERROR_KEY, installDashboardErrorCapture, recordDashboardError, startResumableRefresh } from '../src/services/dashboardRecovery';

function refreshHarness() {
  let now = 0, nextTimer = 0;
  const timers = new Map<number, { callback: () => void; delay: number }>();
  const browser = new EventTarget();
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  return { browser, page, timers, advance: (time: number) => { now += time; }, runtime: {
    now: () => now, windowTarget: browser, documentTarget: page,
    setTimer: (callback: () => void, delay: number) => { const id = ++nextTimer; timers.set(id, { callback, delay }); return id; },
    clearTimer: (id: number) => { timers.delete(id); },
  } };
}

const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

test('waking replaces a stalled live request once and ignores its late completion', async () => {
  const harness = refreshHarness();
  const requests: Array<{ signal: AbortSignal; resolve: () => void }> = [];
  const stop = startResumableRefresh({ isLive: () => true,
    load: signal => new Promise<void>(resolve => requests.push({ signal, resolve })) }, harness.runtime);
  assert.equal(requests.length, 1);
  harness.page.visibilityState = 'hidden';
  harness.advance(180_000);
  harness.page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(requests.length, 1, 'a hidden tab does not restart the request');
  harness.page.visibilityState = 'visible';
  harness.page.dispatchEvent(new Event('visibilitychange'));
  harness.browser.dispatchEvent(new Event('focus'));
  harness.browser.dispatchEvent(new Event('pageshow'));
  assert.equal(requests.length, 2, 'resume events share one restart');
  assert.equal(requests[0].signal.aborted, true);
  requests[0].resolve(); await flush();
  assert.equal(harness.timers.size, 0, 'the abandoned request cannot schedule more polling');
  requests[1].resolve(); await flush();
  assert.equal(harness.timers.size, 1);
  assert.equal([...harness.timers.values()][0].delay, 15_000);
  stop();
  assert.equal(harness.timers.size, 0);
  harness.advance(180_000); harness.browser.dispatchEvent(new Event('focus'));
  assert.equal(requests.length, 2, 'unmounted charts have no wake listeners');
});

test('polling waits for completion, respects replay, and aborts on disposal', async () => {
  const harness = refreshHarness();
  let live = false;
  const requests: Array<{ signal: AbortSignal; resolve: () => void }> = [];
  const stop = startResumableRefresh({ isLive: () => live,
    load: signal => new Promise<void>(resolve => requests.push({ signal, resolve })) }, harness.runtime);
  harness.advance(60_000); harness.browser.dispatchEvent(new Event('focus'));
  assert.equal(requests.length, 1, 'returning to a replay does not fetch live candles');
  requests[0].resolve(); await flush();
  assert.equal(harness.timers.size, 0, 'replay does not poll');
  live = true; harness.browser.dispatchEvent(new Event('focus'));
  assert.equal(requests.length, 2);
  assert.equal(harness.timers.size, 0, 'a pending refresh cannot accumulate polling timers');
  stop();
  assert.equal(requests[1].signal.aborted, true);
  requests[1].resolve(); await flush();
  assert.equal(harness.timers.size, 0);
});

test('normal live polling does not repeatedly restart on brief tab switches', async () => {
  const harness = refreshHarness();
  let loads = 0;
  const stop = startResumableRefresh({ isLive: () => true, load: async () => { loads++; } }, harness.runtime);
  await flush();
  harness.advance(1000); harness.browser.dispatchEvent(new Event('focus'));
  assert.equal(loads, 1);
  const [id, timer] = [...harness.timers][0];
  harness.timers.delete(id); harness.advance(timer.delay); timer.callback(); await flush();
  assert.equal(loads, 2);
  assert.equal(harness.timers.size, 1);
  stop();
});

test('error capture remains bounded, survives unavailable storage, and cleans up listeners', t => {
  const values = new Map<string, string>();
  const browser = Object.assign(new EventTarget(), { sessionStorage: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  } });
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: browser });
  t.after(() => { if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow); else Reflect.deleteProperty(globalThis, 'window'); });
  t.mock.method(console, 'error', () => {});
  const remove = installDashboardErrorCapture();
  for (let i = 0; i < 8; i++) recordDashboardError(new Error(`failure-${i}`), 'Chart');
  const reports = JSON.parse(values.get(DASHBOARD_ERROR_KEY)!);
  assert.equal(reports.length, 5);
  assert.equal(reports[0].message, 'failure-3');
  const event = Object.assign(new Event('unhandledrejection'), { reason: new Error('resume failure') });
  browser.dispatchEvent(event);
  assert.equal(JSON.parse(values.get(DASHBOARD_ERROR_KEY)!).at(-1).message, 'resume failure');
  remove();
  const saved = values.get(DASHBOARD_ERROR_KEY);
  browser.dispatchEvent(event);
  assert.equal(values.get(DASHBOARD_ERROR_KEY), saved);
  browser.sessionStorage.setItem = () => { throw new Error('Storage denied'); };
  assert.doesNotThrow(() => recordDashboardError(new Error('still recoverable')));
});

test('render failure automatically restores once and retains a usable fallback for persistent errors', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 100_000 });
  t.mock.method(console, 'error', () => {});
  const boundary = new DashboardErrorBoundary({ children: React.createElement('div', null, 'Live chart'), resetKey: 'primary' });
  boundary.setState = ((update: Partial<typeof boundary.state>) => {
    boundary.state = { ...boundary.state, ...update };
  }) as typeof boundary.setState;
  const fail = () => {
    boundary.state = DashboardErrorBoundary.getDerivedStateFromError();
    boundary.componentDidCatch(new Error('Chart rendering failed'), { componentStack: 'Chart' });
  };
  fail();
  assert.match(renderToStaticMarkup(boundary.render()), /Restoring the dashboard/);
  t.mock.timers.tick(1000);
  assert.match(renderToStaticMarkup(boundary.render()), /Live chart/);
  fail();
  t.mock.timers.tick(5000);
  const fallback = renderToStaticMarkup(boundary.render());
  assert.match(fallback, /Dashboard interrupted/);
  assert.match(fallback, /Restore dashboard/);
  assert.match(fallback, /Reload page/);
  assert.doesNotMatch(fallback, /Restoring the dashboard/);
  boundary.props = { ...boundary.props, resetKey: 'secondary' };
  boundary.componentDidUpdate({ children: null, resetKey: 'primary' });
  assert.match(renderToStaticMarkup(boundary.render()), /Live chart/);
  boundary.componentWillUnmount();
});
