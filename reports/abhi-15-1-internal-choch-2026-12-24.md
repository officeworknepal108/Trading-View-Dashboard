# Abhi 15/1 Stratgy — internal CHoCH comparison

Fresh qualification and replay on saved bars, September 23–December 22, 2026 (Nepal dates). This is a small, exploratory study, not a live execution result.

Decision: last confirmed internal CHoCH since the latest external CHoCH, using only fully closed candles known at confirmation. No event is unknown. M15 and M1 are tested separately.

**Finding:** 10 completed M15/M1 trades; baseline gross $417.61. Blocking an opposing M1 internal CHoCH leaves 7 trades and $214.25 gross. The removed trades contributed $203.36. This sample does not support making M1 internal agreement compulsory.

The exact M15 internal-CHoCH question has insufficient observations: no current post-reset M15 internal CHoCH was identified at these admitted entries. The broader M15 internal-structure disagreement check is separate, and includes internal BOS and completed ISS seeds. Absence of an event is not evidence that M15 internal CHoCH has no effect.

## M15/M1-only portfolios, independently rescheduled

| Rule | Candidates | Closed | TP2 | SL | 1R → BE | 3R → BE | Positive return | Gross | 0.20 cost | Drawdown |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Baseline | 11 | 10 | 2 | 2 | 4 | 2 | 80.0% | $417.61 | $393.93 | $50.00 |
| Block M15 internal against entry; keep unknown | 11 | 10 | 2 | 2 | 4 | 2 | 80.0% | $417.61 | $393.93 | $50.00 |
| Require M15 internal with entry; exclude unknown | 0 | 0 | 0 | 0 | 0 | 0 | n/a | $0.00 | $0.00 | $0.00 |
| Block M1 internal against entry; keep unknown | 8 | 7 | 1 | 2 | 2 | 2 | 71.4% | $214.25 | $197.36 | $50.00 |
| Require M1 internal with entry; exclude unknown | 1 | 1 | 0 | 1 | 0 | 0 | 0.0% | $-50.00 | $-52.24 | $50.00 |
| Block M15 main/internal conflict; keep unknown | 11 | 10 | 2 | 2 | 4 | 2 | 80.0% | $417.61 | $393.93 | $50.00 |
| Block M15 internal structure against entry; keep unknown | 11 | 10 | 2 | 2 | 4 | 2 | 80.0% | $417.61 | $393.93 | $50.00 |
| Block M15 main/internal structure conflict; keep unknown | 10 | 9 | 2 | 2 | 3 | 2 | 77.8% | $405.11 | $383.31 | $50.00 |

Positive-return percentage includes partial-profit trades that later stop at entry; it is not TP2 accuracy. Gross results use $50/$25 initial risk and exclude actual costs. Drawdown uses known closed cash flows only.

## Main M15 versus internal M15 structure

| Main/internal structure | Closed | Positive return | Gross |
|---|---:|---:|---:|
| bearish/bullish | 1 | 100.0% | $12.50 |
| bullish/bearish | 0 | n/a | $0.00 |
| bearish/bearish | 0 | n/a | $0.00 |
| bullish/bullish | 0 | n/a | $0.00 |
| unknown | 9 | 77.8% | $405.11 |

This broader internal-state check includes completed ISS seeds and internal BOS. It is reported separately from a confirmed internal CHoCH.

## Existing combined-route ledger: M15/M1 trade cohorts

| Internal timeframe | State versus entry | Closed | Positive return | Gross | Net R |
|---|---|---:|---:|---:|---:|
| m15 | with_entry | 0 | n/a | $0.00 | 0.000 |
| m15 | against_entry | 0 | n/a | $0.00 | 0.000 |
| m15 | no_current_internal_choch | 10 | 80.0% | $417.61 | 8.852 |
| m15 | ambiguous | 0 | n/a | $0.00 | 0.000 |
| m1 | with_entry | 1 | 0.0% | $-50.00 | -1.000 |
| m1 | against_entry | 3 | 100.0% | $203.36 | 4.317 |
| m1 | no_current_internal_choch | 6 | 83.3% | $264.25 | 5.535 |
| m1 | ambiguous | 0 | n/a | $0.00 | 0.000 |

## Every existing M15/M1 trade

| Confirmation Nepal | Side | Zone | Main M15 | M15 internal CHoCH | M1 internal CHoCH | M15 internal structure | Outcome | Gross |
|---|---|---|---|---|---|---|---|---:|
| 2026-10-28 19:24:00 | SELL | SBR | bearish | unknown | unknown | unknown | ONE_R_THEN_BE | $25.00 |
| 2026-11-03 07:03:00 | SELL | SBR | bearish | unknown | bearish | unknown | SL | $-50.00 |
| 2026-11-03 19:42:00 | SELL | QML | bullish | unknown | unknown | unknown | TP2 | $136.75 |
| 2026-11-04 14:27:00 | SELL | TJL2 | bullish | unknown | bullish | unknown | ONE_R_THEN_BE | $25.00 |
| 2026-11-11 18:32:00 | BUY | ISS L3 | bearish | unknown | bearish | bullish | ONE_R_THEN_BE | $12.50 |
| 2026-11-23 20:16:00 | SELL | TJL2 | bullish | unknown | bullish | unknown | TP2 | $165.86 |
| 2026-11-25 08:14:00 | SELL | TJL2 | bearish | unknown | unknown | unknown | SL | $-50.00 |
| 2026-11-30 12:26:00 | BUY | QML A+ | bullish | unknown | unknown | unknown | THREE_R_THEN_BE | $70.00 |
| 2026-12-03 19:57:00 | BUY | TJL1 | bullish | unknown | unknown | unknown | THREE_R_THEN_BE | $70.00 |
| 2026-12-11 11:54:00 | SELL | TJL1 | bearish | unknown | unknown | unknown | ONE_R_THEN_BE | $12.50 |

## Audit and limits

- The independent M1 replay exactly reproduces all saved candidate admissions, fills, exit times, outcomes and net R for both OHLC paths and both gap policies.
- Fresh candidate qualification uses current production code. All recorded source checksums still match; source-data checksum also matches the archived bars.
- Internal entries being disabled is different from an internal-direction entry filter. Existing opposing internal zones remain target context.
- Unknown/ambiguous internal state is explicitly retained or excluded as each comparison states. Fill-time snapshots are in JSON for diagnosis and are not used as look-ahead entry filters.
- Internal structure sensitivity includes the latest completed ISS seed or internal BOS as well as CHoCH. An ISS-seeded bullish/bearish state is not evidence that a CHoCH occurred.
- Market-data gaps are not filled. Strict-gap outcomes and the alternate intrabar path are included in JSON. No independent holdout or significance claim.
- Repository lock check is blocked by the already modified, locked OandaProChart.tsx from prior dashboard work. This study changes only separate research reports and leaves protected strategy source and live settings untouched.
