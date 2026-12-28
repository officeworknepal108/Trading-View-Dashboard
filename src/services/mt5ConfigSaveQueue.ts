export const MT5_RISK_PREVIEW_FIELDS = ['scalpingRiskPercent', 'abhi15OneRiskPercent',
  'intradayRiskPercent', 'bollingerM5RiskPercent', 'scalpOneToOneRiskPercent'] as const;
export type Mt5RiskPreview = Partial<Record<typeof MT5_RISK_PREVIEW_FIELDS[number], number>>;
export interface Mt5ConfigSaveSnapshot {
  pendingCount: number;
  riskPreview: Mt5RiskPreview;
}

/** UI-only previews. Execution continues to use the last server-confirmed config. */
export class Mt5ConfigSaveQueue<T extends object> {
  private tail: Promise<void> = Promise.resolve();
  private pending = new Map<number, Record<string, unknown>>();
  private listeners = new Set<(snapshot: Mt5ConfigSaveSnapshot) => void>();
  revision = 0;

  constructor(private send: (changes: Record<string, unknown>) => Promise<T>) {}

  snapshot(): Mt5ConfigSaveSnapshot {
    const riskPreview: Mt5RiskPreview = {};
    for (const changes of this.pending.values()) for (const field of MT5_RISK_PREVIEW_FIELDS) {
      const value = changes[field];
      if (typeof value === 'number' && Number.isFinite(value)) riskPreview[field] = value;
    }
    return { pendingCount: this.pending.size, riskPreview };
  }

  subscribe(listener: (snapshot: Mt5ConfigSaveSnapshot) => void): () => void {
    this.listeners.add(listener); listener(this.snapshot());
    return () => { this.listeners.delete(listener); };
  }

  private notify() { for (const listener of this.listeners) listener(this.snapshot()); }

  acceptsPoll(startRevision: number): boolean {
    return this.pending.size === 0 && this.revision === startRevision;
  }

  save(changes: Record<string, unknown>, onConfirmed?: (config: T) => void): Promise<T> {
    const patch = { ...changes }, id = ++this.revision;
    this.pending.set(id, patch); this.notify();
    const request = this.tail.then(() => this.send(patch));
    this.tail = request.then(() => undefined, () => undefined);
    const finish = () => { this.pending.delete(id); this.revision++; this.notify(); };
    return request.then(config => { onConfirmed?.(config); finish(); return config; }, error => { finish(); throw error; });
  }
}
