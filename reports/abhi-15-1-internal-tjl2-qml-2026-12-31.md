# Abhi 15/1: Internal TJL2 and QML family only

2026-09-23 inclusive through 2026-12-23 exclusive; last full Nepal day December 22. Fixed $50 full / $25 half setup risk; no compounding. Production code and live settings unchanged.

## M15/M1

| Path | Variant | Candidates | Closed | TP2 | SL | RF neutral | Gross USD | Assumed 0.20 cost USD | Closed DD USD |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| HL | BASELINE | 11 | 10 | 3 | 2 | 5 | 520.45 | 498.99 | 50.00 |
| HL | INTERNAL | 11 | 10 | 3 | 2 | 5 | 520.45 | 498.99 | 50.00 |
| LH | BASELINE | 11 | 10 | 3 | 2 | 5 | 520.45 | 498.99 | 50.00 |
| LH | INTERNAL | 11 | 10 | 3 | 2 | 5 | 520.45 | 498.99 | 50.00 |

## H1/M5

| Path | Variant | Candidates | Closed | TP2 | SL | RF neutral | Gross USD | Assumed 0.20 cost USD | Closed DD USD |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| HL | BASELINE | 8 | 4 | 0 | 0 | 4 | 85.00 | 80.00 | 0.00 |
| HL | INTERNAL | 9 | 5 | 1 | 0 | 4 | 260.68 | 253.68 | 0.00 |
| LH | BASELINE | 8 | 4 | 0 | 0 | 4 | 85.00 | 80.00 | 0.00 |
| LH | INTERNAL | 9 | 5 | 1 | 0 | 4 | 260.68 | 253.68 | 0.00 |

## COMBINED

| Path | Variant | Candidates | Closed | TP2 | SL | RF neutral | Gross USD | Assumed 0.20 cost USD | Closed DD USD |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| HL | BASELINE | 19 | 14 | 3 | 2 | 9 | 605.45 | 578.99 | 50.00 |
| HL | INTERNAL | 20 | 15 | 4 | 2 | 9 | 781.13 | 752.67 | 50.00 |
| LH | BASELINE | 19 | 14 | 3 | 2 | 9 | 605.45 | 578.99 | 50.00 |
| LH | INTERNAL | 20 | 15 | 4 | 2 | 9 | 781.13 | 752.67 | 50.00 |

## Definition and limits

- BASELINE keeps the source-zone midpoint restriction for widths >=60 pips and excludes Internal entry zones.
- Source-zone midpoint and derived CHoCH-zone midpoint rules are retained in both versions.
- INTERNAL admits only Internal TJL2 and Internal QML/QML A+/QML A++ as additional entry zones. All external eligible types, H1 main bias/overlap and numerical-Fib risk allocation remain unchanged.
- Other Internal entry/retest types remain disabled. This is an offline-only whitelist; production code and settings are unchanged.
- Confirmation qualification and chronological one-slot scheduling are rerun independently. Earlier shallow entries can replace later baseline trades.
- M15/M1 retains current-visit wick stop plus 5 pips; H1/M5 retains pattern stop plus 8 pips. The total 50-pip cap, sessions, original opposing-zone >=3R qualification and staged 50/30/20 exits remain.
- Current target code prefers an eligible opposing M15 zone beyond 3R, then a confirmed turning level. This differs from the older Dec 28 report, so old target hit counts should not be treated as this run baseline.
- HL and LH are OHLC scenarios, not observed tick paths. Both strict-gap and observed-bars scenarios are in the JSON and CSV.
- RF is a neutral final result; gross proceeds include partial profits before an entry-price stop.
- Gross P/L excludes actual spread, commission, slippage and broker lot constraints. Cost 0.20 is an assumed round-trip price-unit sensitivity.
- Closed drawdown excludes intratrade equity fluctuations and unresolved positions. The reused three-month sample is small and has no independent holdout.

Independent numeric audit passed: 39 candidate plans and 236 portfolio rows. All production source hashes and Git diff were checked unchanged.

## TP1-inclusive comparison with earlier internal-enabled test

Both routes combined, midpoint retained. Gross figures include all partial profits. HL and LH agree for these versions.

| Version | Closed | TP2 | TP1 then BE | 1R then BE | Full SL | Profitable trades | Gross USD | Closed DD USD |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Existing rules | 14 | 3 | 3 | 6 | 2 | 12 (85.71%) | 605.45 | 50.00 |
| All otherwise eligible internal types | 20 | 4 | 4 | 7 | 5 | 15 (75.00%) | 703.63 | 100.00 |
| Only Internal TJL2 and QML family | 15 | 4 | 3 | 6 | 2 | 13 (86.67%) | 781.13 | 50.00 |

## Additional internal trades

| Nepal plan | Route | Zone | Result | Gross USD | Missing-bar crossings |
|---|---|---|---|---:|---:|
| 2026-10-13 12:10:00 | H1/M5 | Internal QML | TP2 | 175.68 | 1 |

No Internal TJL2 completed trade was admitted in this sample. The QML family includes Internal QML A+ and A++, but the added completed trade is plain Internal QML.
All 14 original completed trades remain in the observed-bars portfolio; the only added closed trade is the Internal QML above. M15/M1 results remain unchanged at 520.45 USD. H1/M5 changes from 85.00 to 260.68 USD.
The reported increase of 175.68 USD over existing rules comes entirely from the missing-history-exposed QML trade. The strict-gap run leaves that trade unresolved and reserves the slot for the rest of the study; it does not validate the full-period uplift.
The subset reports 77.50 USD more than enabling all internal types under observed-bars assumptions, without asserting that removing types will improve future performance. Production source, risk settings and orders were not changed.
