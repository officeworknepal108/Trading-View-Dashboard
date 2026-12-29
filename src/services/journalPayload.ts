interface JournalMedia {
  id: string;
  screenshotDataUrl?: unknown;
  entryScreenshotDataUrl?: unknown;
  exitScreenshotDataUrl?: unknown;
  snapshotCandles?: unknown;
  entrySnapshotCandles?: unknown;
  exitSnapshotCandles?: unknown;
  mt5Managed?: unknown;
  mt5SignalId?: unknown;
  lifecycleStatus?: unknown;
}

/** Poll responses are JSON. Preserve state identity only when every serialized
 * trade fact and its ordering are unchanged, including nested and new fields.
 */
export function reuseUnchangedJournalTrades<T>(current: T[], incoming: T[]): T[] {
  return current === incoming || (current.length === incoming.length
    && JSON.stringify(current) === JSON.stringify(incoming)) ? current : incoming;
}

/** Chart calculations need trade facts, not the journal's image archive. */
export function journalDashboardTrades<T extends JournalMedia>(trades: T[]) {
  return trades.map(({
    screenshotDataUrl, entryScreenshotDataUrl, exitScreenshotDataUrl,
    snapshotCandles, entrySnapshotCandles, exitSnapshotCandles, ...facts
  }) => facts);
}

export function journalPendingImageTrades<T extends JournalMedia>(trades: T[]): T[] {
  return trades.filter((trade) => trade.mt5Managed && trade.mt5SignalId
    && (!trade.entryScreenshotDataUrl
      || (trade.lifecycleStatus === 'closed' && !trade.exitScreenshotDataUrl)));
}
