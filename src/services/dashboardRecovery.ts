export const DASHBOARD_ERROR_KEY = 'dashboard:recent-errors';

/** Keep a small, tab-local diagnostic trail; never include request bodies or account state. */
export function recordDashboardError(error: unknown, componentStack?: string) {
  const detail = error instanceof Error ? error : new Error(String(error));
  const report = { at: new Date().toISOString(), name: detail.name,
    message: detail.message.slice(0, 2000), stack: detail.stack?.slice(0, 6000),
    componentStack: componentStack?.slice(0, 6000) };
  try {
    const previous = JSON.parse(window.sessionStorage.getItem(DASHBOARD_ERROR_KEY) ?? '[]');
    window.sessionStorage.setItem(DASHBOARD_ERROR_KEY,
      JSON.stringify([...(Array.isArray(previous) ? previous.slice(-4) : []), report]));
  } catch { /* Storage can be disabled or full; recovery must still work. */ }
  console.error('Dashboard error:', error, componentStack ?? '');
}

export function installDashboardErrorCapture() {
  const onError = (event: ErrorEvent) => recordDashboardError(event.error ?? event.message);
  const onRejection = (event: PromiseRejectionEvent) => recordDashboardError(event.reason);
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
  };
}

interface RefreshRuntime {
  now: () => number;
  setTimer: (callback: () => void, delay: number) => number;
  clearTimer: (timer: number) => void;
  windowTarget: EventTarget;
  documentTarget: EventTarget & { readonly visibilityState: string };
}

/** Resume a stalled live request without overlapping polling or moving a replay. */
export function startResumableRefresh(options: {
  load: (signal: AbortSignal) => Promise<void>;
  isLive: () => boolean;
  intervalMs?: number;
  resumeAfterMs?: number;
}, runtime: RefreshRuntime = {
  now: Date.now, setTimer: (callback, delay) => window.setTimeout(callback, delay),
  clearTimer: timer => window.clearTimeout(timer), windowTarget: window, documentTarget: document,
}) {
  let stopped = false;
  let controller: AbortController | undefined;
  let timer: number | undefined;
  let startedAt = -Infinity;
  const clearTimer = () => {
    if (timer !== undefined) runtime.clearTimer(timer);
    timer = undefined;
  };
  const refresh = async () => {
    if (stopped) return;
    clearTimer();
    controller?.abort();
    const request = new AbortController();
    controller = request;
    startedAt = runtime.now();
    try { await options.load(request.signal); }
    catch (error) { if (!request.signal.aborted) recordDashboardError(error); }
    finally {
      if (!stopped && controller === request && !request.signal.aborted && options.isLive()) {
        timer = runtime.setTimer(() => { if (options.isLive()) void refresh(); }, options.intervalMs ?? 15_000);
      }
    }
  };
  const resume = () => {
    if (!stopped && runtime.documentTarget.visibilityState === 'visible' && options.isLive()
      && runtime.now() - startedAt >= (options.resumeAfterMs ?? 30_000)) void refresh();
  };
  runtime.windowTarget.addEventListener('focus', resume);
  runtime.windowTarget.addEventListener('pageshow', resume);
  runtime.documentTarget.addEventListener('visibilitychange', resume);
  void refresh();
  return () => {
    stopped = true;
    clearTimer();
    controller?.abort();
    runtime.windowTarget.removeEventListener('focus', resume);
    runtime.windowTarget.removeEventListener('pageshow', resume);
    runtime.documentTarget.removeEventListener('visibilitychange', resume);
  };
}
