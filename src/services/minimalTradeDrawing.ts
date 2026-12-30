import { isAbhi15OneRoute } from './scalpingControls';
import type { TradeLevels, TradeTimeframe } from './tradeLevels';

export interface MinimalTradeDrawingInput {
  entry: number;
  stopLoss: number;
  direction: 'bullish' | 'bearish';
  tp2: number;
}

export interface MinimalTradeDrawingLevel {
  name: 'ENTRY' | 'SL' | '1R' | 'TP1' | 'TP2';
  price: number;
  label: string;
  color: string;
}

export function abhi15OneDrawingLevels(overlay: {
  symbol?: string; style?: string; zoneEngulfing?: boolean; zoneTimeframe?: TradeTimeframe; trade: TradeLevels;
}): MinimalTradeDrawingLevel[] | undefined {
  if (overlay.symbol !== 'XAUUSD' || overlay.style !== 'SCALPING' || !overlay.zoneEngulfing
    || !isAbhi15OneRoute(overlay.zoneTimeframe ?? overlay.trade.zoneEntry?.timeframe,
      overlay.trade.signal.timeframe)) return;
  const levels = minimalTradeDrawingLevels({ entry: overlay.trade.entry, stopLoss: overlay.trade.stopLoss,
    direction: overlay.trade.signal.direction, tp2: overlay.trade.takeProfit });
  return levels.length ? levels : undefined;
}

/** Presentation only: values supplied here never change an order or trade record. */
export function minimalTradeDrawingLevels(input: MinimalTradeDrawingInput): MinimalTradeDrawingLevel[] {
  const { entry, stopLoss, tp2, direction } = input;
  const sign = direction === 'bullish' ? 1 : -1;
  const risk = Math.abs(entry - stopLoss);
  if (![entry, stopLoss, tp2].every(value => Number.isFinite(value) && value > 0)
    || sign * (entry - stopLoss) <= 0 || sign * (tp2 - entry) <= 0) return [];
  const price = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const rr = (sign * (tp2 - entry) / risk).toFixed(2);
  return [
    { name: 'ENTRY', price: entry, label: `ENTRY ${price(entry)} · RR 1:${rr}`, color: '#1e40af' },
    { name: 'SL', price: stopLoss, label: `SL ${price(stopLoss)}`, color: '#be123c' },
    { name: '1R', price: entry + sign * risk, label: `1R ${price(entry + sign * risk)}`, color: '#a16207' },
    { name: 'TP1', price: entry + sign * 3 * risk, label: `TP1 ${price(entry + sign * 3 * risk)}`, color: '#a16207' },
    { name: 'TP2', price: tp2, label: `TP2 ${price(tp2)}`, color: '#047857' },
  ];
}
