import { controlledTradeStyle, isAbhi15OneTrade, type ControlledTrade } from './scalpingControls';
import type { TradeTimeframe } from './tradeLevels';

export type TradeStrategy = 'SCALPING' | 'ABHI_15_1' | 'SCALP_1_1' | 'INTRADAY' | 'BOLLINGER_M5';
export const TRADE_STRATEGIES: TradeStrategy[] = ['SCALPING', 'ABHI_15_1', 'SCALP_1_1', 'INTRADAY', 'BOLLINGER_M5'];
export interface TradeHistoryIdentity {
  id?: string; symbol?: string; source?: string; tradeStyle?: string;
  zoneTimeframe?: TradeTimeframe; signalTimeframe?: TradeTimeframe;
}

/** Presentation category only: keep saved execution styles and trade results intact. */
export function tradeHistoryStrategy(trade: TradeHistoryIdentity | string | undefined): TradeStrategy {
  if (typeof trade !== 'object' || !trade) return (trade === 'ALL' ? 'INTRADAY' : trade ?? 'INTRADAY') as TradeStrategy;
  if (trade.tradeStyle === 'ABHI_15_1') return 'ABHI_15_1';
  const goldId = trade.id?.startsWith('GOLD_SCALP:M15:');
  const identity = { ...trade, symbol: trade.symbol ?? 'XAUUSD',
    tradeStyle: trade.tradeStyle ?? (goldId ? 'SCALPING' : undefined),
    source: trade.source ?? (goldId ? 'ENGULFING' : undefined),
    zoneTimeframe: trade.zoneTimeframe ?? (goldId ? 'M15' : undefined) } as ControlledTrade;
  if (isAbhi15OneTrade(identity)) return 'ABHI_15_1';
  return tradeHistoryStrategy(controlledTradeStyle(identity));
}

export function matchesTradeStrategies(trade: TradeHistoryIdentity | string | undefined, selected: readonly TradeStrategy[]): boolean {
  return selected.includes(tradeHistoryStrategy(trade));
}

export function tradeHistoryStrategyLabel(trade: TradeHistoryIdentity | string | undefined): string {
  const strategy = tradeHistoryStrategy(trade);
  return strategy === 'ABHI_15_1' ? 'Abhi 15/1 Strategy' : strategy === 'SCALP_1_1' ? 'Abhi Scalp Logic'
    : strategy === 'BOLLINGER_M5' ? 'Bollinger M5' : strategy === 'SCALPING' ? 'Scalping' : 'Intraday';
}
