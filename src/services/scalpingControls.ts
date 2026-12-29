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

/** Abhi 15/1 uses the paired M15/M1 and H1/M5 Gold engulfing routes. */
export function isAbhi15OneRoute(zoneTimeframe?: TradeTimeframe, signalTimeframe?: TradeTimeframe): boolean {
  return zoneTimeframe === 'M15' && signalTimeframe === 'M1'
    || zoneTimeframe === 'H1' && signalTimeframe === 'M5';
}

export function isAbhi15OneTrade(trade: ControlledTrade): boolean {
  return trade.symbol === 'XAUUSD' && trade.tradeStyle === 'SCALPING'
    && trade.source === 'ENGULFING' && isAbhi15OneRoute(trade.zoneTimeframe, trade.signalTimeframe);
}

/** H1/M5 MTF rows remain Scalping; only direct ENGULFING H1/M5 uses Abhi 15/1. */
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
