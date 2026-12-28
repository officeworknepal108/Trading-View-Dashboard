import type { TradeTimeframe } from './tradeLevels';

export type ScalpingEntryTimeframe = 'M1' | 'M5';
export interface ScalpingControls {
  abhi15OneEnabled?: boolean;
  scalpingEngulfingTimeframes?: readonly ScalpingEntryTimeframe[];
  scalpingMtfTimeframes?: readonly ScalpingEntryTimeframe[];
}
export interface ControlledTrade {
  symbol?: string;
  source?: string;
  tradeStyle?: 'SCALPING' | 'INTRADAY' | 'SCALP_1_1' | 'BOLLINGER_M5';
  zoneTimeframe?: TradeTimeframe;
  signalTimeframe?: TradeTimeframe;
}

/** Dedicated Abhi 15/1 controls apply only to the Gold M15/M1 engulfing route. */
export function isAbhi15OneTrade(trade: ControlledTrade): boolean {
  return trade.symbol === 'XAUUSD' && trade.tradeStyle === 'SCALPING'
    && trade.source === 'ENGULFING' && trade.zoneTimeframe === 'M15' && trade.signalTimeframe === 'M1';
}

/** H1/M5 retains its original execution model; category and risk belong to Scalping. */
export function controlledTradeStyle(trade: ControlledTrade): ControlledTrade['tradeStyle'] {
  if (trade.symbol === 'XAUUSD' && trade.source === 'MTF'
    && trade.zoneTimeframe === 'H1' && trade.signalTimeframe === 'M5'
    && trade.tradeStyle === 'INTRADAY') return 'SCALPING';
  return trade.tradeStyle;
}

export function normalizeScalpingTimeframes(value: unknown,
  fallback: readonly ScalpingEntryTimeframe[] = ['M1', 'M5']): ScalpingEntryTimeframe[] {
  return Array.isArray(value) ? (['M1', 'M5'] as const).filter(tf => value.includes(tf)) : [...fallback];
}

export function scalpingRouteEnabled(config: ScalpingControls, trade: ControlledTrade): boolean {
  if (trade.symbol && trade.symbol !== 'XAUUSD') return true;
  if (controlledTradeStyle(trade) !== 'SCALPING') return true;
  const selected = trade.source === 'MTF' ? config.scalpingMtfTimeframes
    : trade.source === 'ENGULFING' ? config.scalpingEngulfingTimeframes : undefined;
  return selected === undefined || trade.signalTimeframe === undefined
    || selected.includes(trade.signalTimeframe as ScalpingEntryTimeframe);
}
