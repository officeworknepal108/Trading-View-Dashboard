# Abhi 15/1 Stratgy: H1 main versus H1 internal structure

Fresh current-rule candidate qualification on saved XAUUSD bars, September 23–December 22, 2026 (Nepal dates). Only H1 context is varied. M15 zones and M1 entries are unchanged.

**Your exact situation:** one SELL had bearish H1 main structure and bullish H1 internal structure. It earned $25 gross (partial at 1R, remainder stopped at entry). Skipping that SELL changed the result from 10 trades / $417.61 gross to 9 trades / $392.61 gross. Neither full-SL loser was removed. Only one observed case: insufficient to establish a general effect. The bullish state came from internal BOS/ISS continuation, not a newly confirmed bullish internal CHoCH.

| H1 filter | Closed | Profitable | TP2 | Full SL | Gross | After assumed 0.20 cost | Closed drawdown |
|---|---:|---:|---:|---:|---:|---:|---:|
| Current rules | 10 | 8 | 2 | 2 | $417.61 | $393.93 | $50.00 |
| Skip H1 bearish main / bullish internal structure | 9 | 7 | 2 | 2 | $392.61 | $372.80 | $50.00 |
| Skip either H1 main/internal structure conflict | 8 | 6 | 2 | 2 | $380.11 | $362.19 | $50.00 |
| Require known H1 internal structure agreement | 4 | 2 | 1 | 2 | $61.75 | $52.53 | $50.00 |
| Skip opposing confirmed H1 internal CHoCH | 9 | 7 | 2 | 2 | $405.11 | $383.31 | $50.00 |
| Require confirmed H1 internal CHoCH agreement | 5 | 3 | 1 | 2 | $86.75 | $73.65 | $50.00 |

Skip filters retain setups with no current internal direction. Require filters exclude them. Profit uses $50 full / $25 half initial risk; actual trading costs are not measured. Profitable includes partial profit followed by the remaining position stopping at entry, not only TP2.

## H1 internal structure (ISS/BOS/CHoCH)

| H1 main / H1 internal | Closed | Profitable | Gross |
|---|---:|---:|---:|
| bearish/bullish | 1 | 1 | $25.00 |
| bullish/bearish | 1 | 1 | $12.50 |
| bearish/bearish | 4 | 2 | $61.75 |
| bullish/bullish | 0 | 0 | $0.00 |
| unknown | 4 | 4 | $318.36 |
| ambiguous | 0 | 0 | $0.00 |

## Confirmed H1 internal CHoCH only

| H1 main / H1 internal | Closed | Profitable | Gross |
|---|---:|---:|---:|
| bearish/bullish | 0 | 0 | $0.00 |
| bullish/bearish | 1 | 1 | $12.50 |
| bearish/bearish | 5 | 3 | $86.75 |
| bullish/bullish | 0 | 0 | $0.00 |
| unknown | 4 | 4 | $318.36 |
| ambiguous | 0 | 0 | $0.00 |

## Every M15/M1 trade

| Entry confirmation Nepal | Direction | Zone | H1 main | H1 internal structure | H1 internal CHoCH | Outcome | Gross |
|---|---|---|---|---|---|---|---:|
| 2026-10-28 19:24:00 | SELL | SBR | bearish | bullish | bearish | ONE_R_THEN_BE | $25.00 |
| 2026-11-03 07:03:00 | SELL | SBR | bearish | bearish | bearish | SL | $-50.00 |
| 2026-11-03 19:42:00 | SELL | QML | bearish | bearish | bearish | TP2 | $136.75 |
| 2026-11-04 14:27:00 | SELL | TJL2 | bearish | bearish | bearish | ONE_R_THEN_BE | $25.00 |
| 2026-11-11 18:32:00 | BUY | ISS L3 | bullish | bearish | bearish | ONE_R_THEN_BE | $12.50 |
| 2026-11-23 20:16:00 | SELL | TJL2 | bearish | unknown | unknown | TP2 | $165.86 |
| 2026-11-25 08:14:00 | SELL | TJL2 | bearish | bearish | bearish | SL | $-50.00 |
| 2026-11-30 12:26:00 | BUY | QML A+ | bullish | unknown | unknown | THREE_R_THEN_BE | $70.00 |
| 2026-12-03 19:57:00 | BUY | TJL1 | bullish | unknown | unknown | THREE_R_THEN_BE | $70.00 |
| 2026-12-11 11:54:00 | SELL | TJL1 | bearish | unknown | unknown | ONE_R_THEN_BE | $12.50 |

## Method and limitations

- createdUTC: 2026-12-24T10:45:08.893Z
- strategy: Abhi 15/1 Stratgy
- question: H1 main bearish but H1 internal bullish: effect of withholding the existing M15/M1 entry.
- periodNepal: 2026-09-23 00:00 inclusive through 2026-12-23 00:00 exclusive (last full Nepal day: December 22)
- source: reports/gold-zone-market-data-2026-12-23.json
- sourceSHA256: 5804c21b194fe105c3f7e7a81184117184bbf260470356a489ad0571e1a7a35a
- qualificationLedger: reports/abhi-15-1-current-qualification-2026-12-24.json
- sourceHashesVerified: true
- decisionTime: Original M1 entry confirmation/planning time; last 1500 fully closed native H1 bars only. H1 main trend exactly matches the fresh production qualification for every candidate.
- internalStructure: Latest completed ISS seed, internal BOS or internal CHoCH since the latest external H1 CHoCH. No active post-reset event is unknown; conflicting directions at the latest timestamp are ambiguous.
- internalChoch: Separate narrower check of latest confirmed internal CHoCH since the latest external H1 CHoCH. Old historical labels before an external reset are not current signals.
- rules: M15 source zones, M1 triggers, entry and initial stop, frozen opposing-zone target and risk unchanged. Skip gates retain unknown state; require gates exclude unknown state. Limits are decided at planning, not with future fill-time information.
- scope: Entry admission filters on the fresh current-rule candidate universe; does not replace the H1 main bias with internal bias or introduce new opposite-direction trades.
- scheduling: Each filter independently reschedules M15/M1-only candidates. Also replayed with existing H1/M5 competitors unchanged.
- exits: Maximum 50-pip initial entry/SL distance on both routes, otherwise limit. Nearest active valid opposing same-timeframe zone facing edge must offer at least 3R. Close 50% of original at 1R and move the remainder SL to entry; close another 30% of original at 3R (80% cumulatively); final 20% at the opposing zone. Exactly 3R final zone closes all remaining volume there. Minimum 3R clearance retained to make these stages possible. Legacy exits are replayed on the same candidates and independently rescheduled as a comparison. Frozen planned targets. Cancel unfilled limits at final opposing target or current session expiry.
- risk: $50 full / $25 half initial risk, fixed dollars, fractional lots, no compounding.
- costs: Gross before actual costs; assumed 0.20 and 0.50 price-unit cost sensitivity included. No measured historical spread, commission or slippage distribution.
- audit: Independent replay exactly reproduces all original admissions, fill/exit times, outcomes and R for HL/LH and observed/strict-gap policies. No missing bars reconstructed.
- limitations: Small sample; no independent holdout or statistical significance claim. Unknown state is not agreement. Positive-return trades include partial-profit exits followed by entry-stop.
