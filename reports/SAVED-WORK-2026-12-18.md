# Saved trading-dashboard work — December 18, 2026

All work listed here is saved locally. This index does not mean that the changes have been committed or deployed.

## Dashboard change already implemented

The existing **1M ENTRY chart simulation** closes 50% at 1R and all remaining volume at 3R or an earlier M5 target. The original SL remains. Chart labels and tests were updated. This feature does not execute broker orders.

Changed files:

- `src/services/oneMinuteEntry.ts`
- `src/components/OneMinuteEntryOverlay.tsx`
- `tests/oneMinuteEntry.test.ts`
- `tests/oneMinuteEntryStudy.test.ts`

The initial implementation passed 19 relevant tests, the production build and the authorization check while unlocked. The sections were then relocked. Their existing uncommitted differences are now flagged by the lock check because the sections are locked.

## 15 Min Sweep Entry — research only

The latest user contract is preserved in `h1-m15-m1-contract-2026-12-18-plan.json`:

1. M15 valid structure zone; for zones at least 60 pips wide, require the midpoint or deeper, calculated internally.
2. M1 candle sweep and a closed confirmation body of at least 60%. Same-color and different-color sweep cases have separate confirmation rules.
3. Close 50% at the entry-to-sweep-wick profit distance; changed SL uses a 3-pip buffer beyond the sweep wick. This can leave a small loss rather than exact risk-free performance.
4. Existing Nepal trading sessions: 05:45–08:15, 11:45–14:45, 17:45–20:45.
5. Direction must agree with fully closed H1 market structure, not a substituted EMA definition.
6. Remaining position targets 3R of the original initial entry-to-SL risk. Initial SL remains 50 pips beyond confirmation wick in this fixed-contract study.
7. Extra filters were researched without enabling a live strategy. Five-minute re-entry cooldown requires a new reference formed after the previous exit; only one position at a time.

Latest fixed-contract comparison (September 18–December 17, $50 initial risk, before costs):

| Filter | Closed | Final TP | Full SL | Partial then SL | Gross P/L |
|---|---:|---:|---:|---:|---:|
| Both sweep types, H1 agreement | 84 | 18 | 29 | 37 | +$81.86 |
| Different-color only | 38 | 10 | 9 | 19 | +$365.71 |
| Different-color +10% rejection wick | 34 | 10 | 7 | 17 | +$467.72 |

The most profitable full-period filtered result above reduces trade frequency. No added filter passed every predeclared chronological improvement criterion. Do not treat exploratory historical results as reliable future performance.

## Research entry points

- `h1-m15-m1-contract-2026-12-18.md`: latest fixed user contract and filter comparisons.
- `true-r-targets-2026-12-18.md`: actual 2R/3R/4R target comparisons; partial profits and unresolved trades disclosed.
- `true-tp-hybrid-check-2026-12-18.md`: earlier full-exit filter study. Its sweep-distance targets are often below 1R of initial SL risk and do not meet the latest minimum-target requirement.
- `structural-r-entry-study-2026-12-18.md`: tighter structural stops and pullback entries; failed the later-period check.
- `existing-code-methods-abhi-2026-12-18.md`: modified-target tests of existing volume, Bollinger and standalone Abhi entry components. These are not unchanged live-strategy results.

Earlier comparisons, source price archives, scripts, trade CSVs, frozen trial plans, frozen selections and independent audits are retained alongside these files. HL/LH are hypothetical intrabar path scenarios, not tick-level execution. Costs are sensitivity assumptions; history gaps and past broker DST limitations remain documented.

## Saving and locks

A ZIP snapshot and SHA-256 manifest for this session's four changed code/test files and untracked research artifacts are created under `backups/` when saving this work. Local runtime/account files and unrelated pre-existing backups are not part of this session snapshot.

All three authorization sections are locked. A Git commit containing the protected code differences requires the user to unlock gold, forex and shared privately using the local masked prompts. Never put a password in chat. No commit hook or lock protection has been bypassed.
