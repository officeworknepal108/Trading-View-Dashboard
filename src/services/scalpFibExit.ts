import type { StructureCandle } from './marketStructure';
import type { Mt5SignalInput, OpposingFibProfitZone } from './mt5Automation';
import type { TradeExitMetadata } from './tradeLevels';

export interface ScalpFibPath extends TradeExitMetadata {
  mask: number;
  exit: number;
  filledAt?: number;
  resolvedAt?: number;
}
const seconds = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D: 86400 };
const confirmed = (zone: OpposingFibProfitZone, at: number) => zone.engulfingConfirmedAt !== undefined
  && zone.engulfingConfirmedAt <= at && (zone.timeframe !== 'H4' || zone.confirmationRoute === 'MTF_CHOCH');

/** Enumerate OHLC-consistent paths: a touch cannot precede its fill or zone qualification. */
export function scalpFibBarPaths(bar: StructureCandle, signal: Mt5SignalInput, initial: ScalpFibPath,
  openingZones: readonly OpposingFibProfitZone[], closingZones: readonly OpposingFibProfitZone[]): ScalpFibPath[] {
  if (initial.exit) return [initial];
  const sign = signal.direction === 'BUY' ? 1 : -1;
  const risk = Math.abs(signal.entry - signal.stopLoss);
  const x = (price: number) => sign * (price - signal.stopLoss);
  const low = Math.min(x(bar.low), x(bar.high)), high = Math.max(x(bar.low), x(bar.high));
  const eligible = (zones: readonly OpposingFibProfitZone[]) => zones.filter(z => z.isBuy !== (sign === 1)
    && seconds[z.timeframe] >= seconds[signal.zoneTimeframe]
    && (sign === 1 ? z.top >= signal.entry && z.bottom <= signal.takeProfit
      : z.bottom <= signal.entry && z.top >= signal.takeProfit));
  const zones = eligible(openingZones);
  const prices = [...new Set([bar.open, bar.close, bar.low, bar.high, signal.entry, signal.stopLoss, signal.takeProfit,
    ...zones.flatMap(z => [z.bottom, z.top])].map(x).filter(p => p >= low && p <= high))].sort((a, b) => a - b);
  type State = ScalpFibPath & { position: number; seen: number };
  const finish = (state: ScalpFibPath, price: number, exit: number, reason: TradeExitMetadata['exitReason']) => {
    const partial = state.chartFibPartial;
    const fraction = partial ? .2 : 1;
    const realizedReturnR = (partial ? .8 * sign * (partial.price - signal.entry) / risk : 0)
      + fraction * sign * (price - signal.entry) / risk;
    const metadata = { exitReason: reason, closePrice: price,
      exitAveragePrice: partial ? .8 * partial.price + .2 * price : price, realizedReturnR,
      exitOutcome: realizedReturnR > 1e-8 ? 'profit' as const : realizedReturnR < -1e-8 ? 'loss' as const : 'breakeven' as const };
    return { ...state, exit, resolvedAt: bar.time,
      ...(partial || reason === 'FIB_ENGULFING' ? metadata : {}) };
  };
  const fib = (state: ScalpFibPath, price: number, available: readonly OpposingFibProfitZone[], at: number): ScalpFibPath => {
    if (!state.mask || state.exit) return state;
    if (state.chartFibPartial) {
      const zone = available.find(z => z.id === state.chartFibPartial!.zoneId && z.timeframe === state.exitZone?.timeframe);
      return zone && confirmed(zone, at) ? finish(state, price, 3, 'FIB_ENGULFING') : state;
    }
    const zone = available.filter(z => price >= z.bottom - 1e-8 && price <= z.top + 1e-8)
      .sort((a, b) => sign === 1 ? a.bottom - b.bottom : b.top - a.top)[0];
    if (!zone) return state;
    const touched: ScalpFibPath = { ...state, exitZone: { id: zone.id, name: zone.name, timeframe: zone.timeframe,
      bottom: zone.bottom, top: zone.top, fibQualifications: zone.fibQualifications } };
    if (confirmed(zone, at)) return finish(touched, price, 3, 'FIB_ENGULFING');
    return { ...touched, chartFibPartial: { at: bar.time, observedAt: bar.time + 900, price, fraction: .8, zoneId: zone.id } };
  };
  const arrive = (position: number, previous: State): State => {
    const value = prices[position], price = signal.stopLoss + sign * value;
    let state: ScalpFibPath = previous;
    if (!state.exit) {
      if (!state.mask && bar.time < signal.expiresAt && value <= x(signal.entry) + 1e-8)
        state = { ...state, mask: 1, filledAt: bar.time };
      if (value <= 0) state = finish(state, signal.stopLoss, -1, 'SL');
      else if (value >= x(signal.takeProfit)) state = finish(state, signal.takeProfit, 1, 'TP');
      else state = fib(state, price, zones, bar.time);
    }
    return { ...state, position, seen: previous.seen | (value === low ? 1 : 0) | (value === high ? 2 : 0) };
  };
  const open = x(bar.open);
  // A gap beyond the original exits cancels unfilled limits before entry.
  const gap = open <= 0 || open >= x(signal.takeProfit);
  const start = arrive(prices.indexOf(open), { ...initial,
    ...(gap && !initial.mask ? { exit: open <= 0 ? -1 : 1, resolvedAt: bar.time } : {}), position: 0, seen: 0 });
  const key = (s: State) => JSON.stringify([s.position, s.seen, s.mask, s.exit, s.chartFibPartial, s.exitZone?.id,
    s.closePrice, s.realizedReturnR, s.filledAt, s.resolvedAt]);
  const queue = [start], visited = new Set([key(start)]), results = new Map<string, ScalpFibPath>();
  for (let head = 0; head < queue.length; head++) {
    const state = queue[head];
    if (prices[state.position] === x(bar.close) && state.seen === 3) {
      // New qualifications/engulfing confirmations become usable only at this close.
      const final = fib(state, bar.close, eligible(closingZones), bar.time + 900);
      const { position: _position, seen: _seen, ...path } = final as State;
      results.set(JSON.stringify(path), path);
    }
    for (const position of [state.position - 1, state.position + 1]) {
      if (position < 0 || position >= prices.length) continue;
      const next = arrive(position, state), id = key(next);
      if (!visited.has(id)) { visited.add(id); queue.push(next); }
    }
  }
  return [...results.values()];
}
