# Abhi 15/1: source midpoint and internal-zone entry backtest

2026-09-23 inclusive through 2026-12-23 exclusive; last full Nepal day December 22. Fixed $50 full / $25 half setup risk; no compounding. Production code and live settings unchanged.

## M15/M1

| Path | Variant | Candidates | Closed | TP2 | SL | RF neutral | Gross USD | Assumed 0.20 cost USD | Closed DD USD |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| HL | BASELINE | 11 | 10 | 3 | 2 | 5 | 520.45 | 498.99 | 50.00 |
| HL | NO_MIDPOINT | 12 | 11 | 3 | 3 | 5 | 435.45 | 413.65 | 100.00 |
| HL | INTERNAL | 13 | 12 | 3 | 3 | 6 | 495.45 | 468.47 | 50.00 |
| HL | BOTH | 14 | 13 | 3 | 4 | 6 | 410.45 | 383.13 | 100.00 |
| LH | BASELINE | 11 | 10 | 3 | 2 | 5 | 520.45 | 498.99 | 50.00 |
| LH | NO_MIDPOINT | 12 | 11 | 3 | 3 | 5 | 412.95 | 391.15 | 100.00 |
| LH | INTERNAL | 13 | 12 | 3 | 3 | 6 | 495.45 | 468.47 | 50.00 |
| LH | BOTH | 14 | 13 | 3 | 4 | 6 | 387.95 | 360.63 | 100.00 |

## H1/M5

| Path | Variant | Candidates | Closed | TP2 | SL | RF neutral | Gross USD | Assumed 0.20 cost USD | Closed DD USD |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| HL | BASELINE | 8 | 4 | 0 | 0 | 4 | 85.00 | 80.00 | 0.00 |
| HL | NO_MIDPOINT | 11 | 6 | 0 | 2 | 4 | 0.00 | -9.00 | 50.00 |
| HL | INTERNAL | 17 | 8 | 1 | 2 | 5 | 208.18 | 198.18 | 50.00 |
| HL | BOTH | 21 | 11 | 1 | 4 | 6 | 123.18 | 105.90 | 100.00 |
| LH | BASELINE | 8 | 4 | 0 | 0 | 4 | 85.00 | 80.00 | 0.00 |
| LH | NO_MIDPOINT | 11 | 6 | 0 | 2 | 4 | 0.00 | -9.00 | 50.00 |
| LH | INTERNAL | 17 | 8 | 1 | 2 | 5 | 208.18 | 198.18 | 50.00 |
| LH | BOTH | 21 | 11 | 1 | 4 | 6 | 123.18 | 105.90 | 100.00 |

## COMBINED

| Path | Variant | Candidates | Closed | TP2 | SL | RF neutral | Gross USD | Assumed 0.20 cost USD | Closed DD USD |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| HL | BASELINE | 19 | 14 | 3 | 2 | 9 | 605.45 | 578.99 | 50.00 |
| HL | NO_MIDPOINT | 23 | 17 | 3 | 5 | 9 | 435.45 | 404.65 | 125.00 |
| HL | INTERNAL | 30 | 20 | 4 | 5 | 11 | 703.63 | 666.65 | 100.00 |
| HL | BOTH | 35 | 24 | 4 | 8 | 12 | 533.63 | 489.03 | 200.00 |
| LH | BASELINE | 19 | 14 | 3 | 2 | 9 | 605.45 | 578.99 | 50.00 |
| LH | NO_MIDPOINT | 23 | 17 | 3 | 5 | 9 | 412.95 | 382.15 | 125.00 |
| LH | INTERNAL | 30 | 20 | 4 | 5 | 11 | 703.63 | 666.65 | 100.00 |
| LH | BOTH | 35 | 24 | 4 | 8 | 12 | 511.13 | 466.53 | 200.00 |

## Definition and limits

- BASELINE keeps the source-zone midpoint restriction for widths >=60 pips and excludes Internal entry zones.
- NO_MIDPOINT removes source-zone depth only; the engulfing must still overlap the source zone.
- INTERNAL also admits otherwise eligible Internal source and CHoCH-retest zones. H1 main bias, H1 overlap priority and the original risk-allocation function are unchanged.
- BOTH applies both changes. The distinct derived-CHoCH-zone midpoint retest remains required in every scenario.
- Confirmation qualification and chronological one-slot scheduling are rerun independently. Earlier shallow entries can replace later baseline trades.
- M15/M1 retains current-visit wick stop plus 5 pips; H1/M5 retains pattern stop plus 8 pips. The total 50-pip cap, sessions, original opposing-zone >=3R qualification and staged 50/30/20 exits remain.
- Current target code prefers an eligible opposing M15 zone beyond 3R, then a confirmed turning level. This differs from the older Dec 28 report, so old target hit counts should not be treated as this run baseline.
- HL and LH are OHLC scenarios, not observed tick paths. Both strict-gap and observed-bars scenarios are in the JSON and CSV.
- RF is a neutral final result; gross proceeds include partial profits before an entry-price stop.
- Gross P/L excludes actual spread, commission, slippage and broker lot constraints. Cost 0.20 is an assumed round-trip price-unit sensitivity.
- Closed drawdown excludes intratrade equity fluctuations and unresolved positions. The reused three-month sample is small and has no independent holdout.

Independent numeric audit passed: 107 candidate plans and 594 portfolio rows. All production source hashes and Git diff were checked unchanged.

## Why midpoint removal changed M15/M1

The loss of profit is not simply the cost of one additional trade. Earlier confirmation also consumes that zone attempt.

| Zone | Original plan Nepal | Original gross USD | No-midpoint plan Nepal | No-midpoint gross USD, HL / LH |
|---|---|---:|---|---:|
| QML A+ | 2026-11-30 12:26:00 | 70.00 | 2026-11-30 07:49:00 | -50.00 / -50.00 |
| SBR | No admitted trade | - | 2026-12-15 06:42:00 | 35.00 / 12.50 |

## Missing-history sensitivity for internal entries

The higher observed-bars gross from enabling internal entries is not confirmed by continuous data. One internal-enabled combined-portfolio trade crosses a missing M1 interval. Under STRICT_GAP_STOP, that trade stays unresolved and reserves the slot to study end; the internal-enabled full-period result is therefore incomplete. Do not treat the observed-bars uplift as a validated improvement.

## TP1 and partial-profit breakdown

Gross P/L already includes all partial profits. RF/BE describes the final exit of the remaining position, not a zero-profit trade. TP1 means 3R; total TP1 hits include trades that subsequently hit TP2.

| Path | Variant | Closed | Total TP1 hits (includes TP2) | TP2 exits | TP1 then BE | 1R then BE | Full SL | Positive cash trades | Gross USD |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| HL | BASELINE | 14 | 6 | 3 | 3 | 6 | 2 | 12 (85.71%) | 605.45 |
| HL | NO_MIDPOINT | 17 | 5 | 3 | 2 | 7 | 5 | 12 (70.59%) | 435.45 |
| HL | INTERNAL | 20 | 8 | 4 | 4 | 7 | 5 | 15 (75.00%) | 703.63 |
| HL | BOTH | 24 | 7 | 4 | 3 | 9 | 8 | 16 (66.67%) | 533.63 |
| LH | BASELINE | 14 | 6 | 3 | 3 | 6 | 2 | 12 (85.71%) | 605.45 |
| LH | NO_MIDPOINT | 17 | 4 | 3 | 1 | 8 | 5 | 12 (70.59%) | 412.95 |
| LH | INTERNAL | 20 | 8 | 4 | 4 | 7 | 5 | 15 (75.00%) | 703.63 |
| LH | BOTH | 24 | 6 | 4 | 2 | 10 | 8 | 16 (66.67%) | 511.13 |

A normal 1R-then-BE exit earns +0.5R; a normal TP1-then-BE exit earns +1.4R before costs. TP1/TP2 hit counts overlap, so do not add total TP1 hits to TP2 hits.
Internal-enabled observed-bars portfolios retain the previously documented missing-history limitation.

## Existing versus internal-enabled result by entry-zone name

Both versions retain midpoint. Both routes share one trade slot. Gross P/L includes TP1 and 1R partial profits. HL and LH results agree for these two versions.

| Zone | Existing trades | Existing gross USD | Internal-enabled trades | Internal-enabled gross USD | Change USD |
|---|---:|---:|---:|---:|---:|
| DEMAND | 1 | 12.50 | 1 | 12.50 | +0.00 |
| ISS L3 | 1 | 12.50 | 1 | 12.50 | +0.00 |
| QML | 1 | 136.75 | 1 | 136.75 | +0.00 |
| QML A+ | 1 | 70.00 | 1 | 70.00 | +0.00 |
| SBR | 2 | 77.84 | 2 | 77.84 | +0.00 |
| TJL1 | 4 | 130.00 | 4 | 130.00 | +0.00 |
| TJL2 | 4 | 165.86 | 3 | 140.86 | -25.00 |
| Internal DT | 0 | 0.00 | 1 | 12.50 | +12.50 |
| Internal QML* | 0 | 0.00 | 1 | 175.68 | +175.68 |
| Internal RBS | 0 | 0.00 | 2 | -15.00 | -15.00 |
| Internal SBR | 0 | 0.00 | 1 | -50.00 | -50.00 |
| Internal TJL1 | 0 | 0.00 | 2 | 0.00 | +0.00 |
| TOTAL | 14 | 605.45 | 20 | 703.63 | +98.18 |

Internal entry details:

| Nepal plan | Route | Zone | Final outcome | Gross USD |
|---|---|---|---|---:|
| 2026-09-24 07:50:00 | H1/M5 | Internal TJL1 | SL | -25.00 |
| 2026-10-13 12:10:00 | H1/M5 | Internal QML* | TP2 | +175.68 |
| 2026-11-10 06:30:00 | H1/M5 | Internal RBS | THREE_R_THEN_BE | +35.00 |
| 2026-11-10 13:16:00 | M15/M1 | Internal RBS | SL | -50.00 |
| 2026-11-27 08:10:00 | H1/M5 | Internal SBR | SL | -50.00 |
| 2026-11-30 05:50:00 | H1/M5 | Internal DT | ONE_R_THEN_BE | +12.50 |
| 2026-12-14 12:05:00 | M15/M1 | Internal TJL1 | ONE_R_THEN_BE | +25.00 |

The seven closed internal-zone entries contributed +123.18 USD. One existing TJL2 trade worth +25 USD was displaced by the one-slot selection; therefore total portfolio change is +98.18 USD, rather than +123.18 USD.
*Internal QML profit +175.68 USD crosses a missing M1 interval. Strict-gap results cannot confirm that final outcome or the full-period internal-enabled uplift.
