import { chartOnlyTradeRecords } from '../services/chartEntryData';
import { deduplicateTradeRecords } from '../services/tradeRecordDeduplication';

/** Share chart facts across terminals without sharing broker executions. */
export function sharedTerminalChartTrades<T extends Parameters<typeof deduplicateTradeRecords>[0][number]>(
  primary: T[], secondary: T[],
): T[] {
  return deduplicateTradeRecords([...chartOnlyTradeRecords(primary), ...chartOnlyTradeRecords(secondary)]);
}

export function clientVisibleTrades<T extends { id: string; mt5Managed?: unknown; mt5SignalId?: unknown;
  brokerTicket?: unknown; realizedProfit?: unknown }>(trades: T[]): T[] {
  return chartOnlyTradeRecords(trades);
}
