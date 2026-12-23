# Current Gold zone strategy: detailed backtest

Period: September 23-December 22, 2026 (Nepal dates). XAUUSD. M15/M1 and H1/M5 together. $50 selected initial risk; eligible half-risk zones use $25. Fixed dollars, fractional sizing, no compounding.

This run uses the revised 50-pip market/limit entry cap, H1 overlap priority, both-direction structural Extreme A+, ISS L4 full risk, minimum 3R space to the nearest same-timeframe opposing zone, half at 3R and remaining half at that zone, with the original SL retained.

## Outcome definitions

| Outcome | Meaning |
|---|---|
| TP2 | Final opposing-zone target reached; includes TP1 where TP2 is beyond 3R. |
| Full SL | Original stop reached before taking the 3R partial. |
| TP1 then SL | Half taken at 3R, remainder exits at original stop. Normally +1R before costs; gaps can change the realized amount. |
| Cancelled | Limit did not fill before the final target or session/pending expiry. Not a completed trade. |
| Open/unknown | Unfinished at study end or stopped by missing history. Excluded from closed P/L and win rate. |

## Scenario comparison

| Group | Filled | Closed | TP2 | Full SL | TP1 then SL | Cancelled | Open/unknown | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|---|---|
| OBSERVED_BARS HL | 20 | 20 | 3 | 13 | 4 | 4 | 0 | 35.00% | $545.72 |
| OBSERVED_BARS LH | 20 | 20 | 3 | 13 | 4 | 4 | 0 | 35.00% | $545.72 |
| STRICT_GAP_STOP HL | 2 | 1 | 0 | 1 | 0 | 2 | 1 | 0.00% | $-25.00 |
| STRICT_GAP_STOP LH | 2 | 1 | 0 | 1 | 0 | 2 | 1 | 0.00% | $-25.00 |

HL assumes each M1 candle moves open-high-low-close; LH assumes open-low-high-close. Neither identifies actual ticks. OBSERVED_BARS continues across observed-price gaps and flags the affected rows. STRICT_GAP_STOP leaves the first gap unresolved and reserves the portfolio, so later candidates can be suppressed.

All detailed tables below use OBSERVED_BARS / HL. The workbook preserves all four scenarios and every admitted ledger row.

## Performance and costs

| Metric | Observed HL | Observed LH |
|---|---|---|
| Gross profit | $1045.72 | $1045.72 |
| Gross loss | $500.00 | $500.00 |
| Gross P/L | $545.72 | $545.72 |
| P/L with assumed 0.20 price-unit round-trip cost | $504.15 | $504.15 |
| P/L with assumed 0.50 price-unit round-trip cost | $441.79 | $441.79 |
| Profit factor | 2.09 | 2.09 |
| Maximum closed-equity drawdown | $125.00 | $125.00 |
| Longest losing streak | 4 | 4 |
| Best closed trade | $339.20 | $339.20 |
| Worst closed trade | $-50.00 | $-50.00 |
| Average initial stop distance, pips | 42.33 | 42.33 |
| Average planned TP2, R | 9.56 | 9.56 |
| Average holding time, minutes | 146.35 | 146.35 |

Cost scenarios are assumptions, not measured spread/commission. Win rate counts positive closed cash P/L, including profitable TP1-then-SL outcomes; it is not the final TP2 hit rate. Initial risk is selected dollars, not a fixed lot size or account-return percentage.

## Engulfing type

| Group | Filled | Closed | TP2 | Full SL | TP1 then SL | Cancelled | Open/unknown | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|---|---|
| T1 | 15 | 15 | 2 | 11 | 2 | 1 | 0 | 26.67% | $278.85 |
| T2 | 2 | 2 | 1 | 1 | 0 | 1 | 0 | 50.00% | $216.87 |
| T3 | 3 | 3 | 0 | 1 | 2 | 2 | 0 | 66.67% | $50.00 |

## Entry route

| Group | Filled | Closed | TP2 | Full SL | TP1 then SL | Cancelled | Open/unknown | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|---|---|
| H1/M5 | 8 | 8 | 1 | 5 | 2 | 4 | 0 | 37.50% | $239.20 |
| M15/M1 | 12 | 12 | 2 | 8 | 2 | 0 | 0 | 33.33% | $306.52 |

## Route and engulfing

| Group | Filled | Closed | TP2 | Full SL | TP1 then SL | Cancelled | Open/unknown | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|---|---|
| H1/M5 T1 | 6 | 6 | 1 | 4 | 1 | 1 | 0 | 33.33% | $239.20 |
| H1/M5 T2 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0.00% | $0.00 |
| H1/M5 T3 | 2 | 2 | 0 | 1 | 1 | 2 | 0 | 50.00% | $0.00 |
| M15/M1 T1 | 9 | 9 | 1 | 7 | 1 | 0 | 0 | 22.22% | $39.65 |
| M15/M1 T2 | 2 | 2 | 1 | 1 | 0 | 0 | 0 | 50.00% | $216.87 |
| M15/M1 T3 | 1 | 1 | 0 | 0 | 1 | 0 | 0 | 100.00% | $50.00 |

## BUY and SELL

| Group | Filled | Closed | TP2 | Full SL | TP1 then SL | Cancelled | Open/unknown | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|---|---|
| BUY | 8 | 8 | 0 | 4 | 4 | 2 | 0 | 50.00% | $25.00 |
| SELL | 12 | 12 | 3 | 9 | 0 | 2 | 0 | 25.00% | $520.72 |

## Market and limit

| Group | Filled | Closed | TP2 | Full SL | TP1 then SL | Cancelled | Open/unknown | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|---|---|
| LIMIT | 11 | 11 | 2 | 6 | 3 | 4 | 0 | 45.45% | $553.85 |
| MARKET | 9 | 9 | 1 | 7 | 1 | 0 | 0 | 22.22% | $-8.13 |

## Monthly

| Group | Filled | Closed | TP2 | Full SL | TP1 then SL | Cancelled | Open/unknown | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|---|---|
| 2026-09 | 1 | 1 | 0 | 1 | 0 | 0 | 0 | 0.00% | $-25.00 |
| 2026-10 | 2 | 2 | 1 | 1 | 0 | 2 | 0 | 50.00% | $289.20 |
| 2026-11 | 11 | 11 | 2 | 7 | 2 | 1 | 0 | 36.36% | $331.52 |
| 2026-12 | 6 | 6 | 0 | 4 | 2 | 1 | 0 | 33.33% | $-50.00 |

## Zone type

| Group | Filled | Closed | TP2 | Full SL | TP1 then SL | Cancelled | Open/unknown | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|---|---|
| DEMAND | 1 | 1 | 0 | 1 | 0 | 0 | 0 | 0.00% | $-25.00 |
| ISS L3 | 1 | 1 | 0 | 1 | 0 | 0 | 0 | 0.00% | $-25.00 |
| Internal DT | 1 | 1 | 0 | 1 | 0 | 0 | 0 | 0.00% | $-25.00 |
| Internal QML | 1 | 1 | 1 | 0 | 0 | 0 | 0 | 100.00% | $339.20 |
| Internal RBS | 2 | 2 | 0 | 1 | 1 | 0 | 0 | 50.00% | $-25.00 |
| Internal SBR | 1 | 1 | 0 | 1 | 0 | 1 | 0 | 0.00% | $-50.00 |
| Internal TJL1 | 2 | 2 | 0 | 2 | 0 | 2 | 0 | 0.00% | $-75.00 |
| QML | 1 | 1 | 1 | 0 | 0 | 1 | 0 | 100.00% | $241.87 |
| QML A+ | 1 | 1 | 0 | 0 | 1 | 0 | 0 | 100.00% | $50.00 |
| SBR | 2 | 2 | 0 | 2 | 0 | 0 | 0 | 0.00% | $-100.00 |
| TJL1 | 4 | 4 | 0 | 2 | 2 | 0 | 0 | 50.00% | $25.00 |
| TJL2 | 3 | 3 | 1 | 2 | 0 | 0 | 0 | 33.33% | $214.65 |

## Risk allocation

| Group | Filled | Closed | TP2 | Full SL | TP1 then SL | Cancelled | Open/unknown | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|---|---|
| 25 USD | 8 | 8 | 0 | 6 | 2 | 0 | 0 | 25.00% | $-100.00 |
| 50 USD | 12 | 12 | 3 | 7 | 2 | 4 | 0 | 41.67% | $645.72 |

## Nepal session

| Group | Filled | Closed | TP2 | Full SL | TP1 then SL | Cancelled | Open/unknown | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|---|---|
| 11:45-14:45 | 6 | 6 | 1 | 4 | 1 | 1 | 0 | 33.33% | $214.20 |
| 05:45-08:15 | 8 | 8 | 0 | 7 | 1 | 3 | 0 | 12.50% | $-225.00 |
| 17:45-20:45 | 6 | 6 | 2 | 2 | 2 | 0 | 0 | 66.67% | $556.52 |

## Target distance

| Group | Filled | Closed | TP2 | Full SL | TP1 then SL | Cancelled | Open/unknown | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|---|---|
| 3R to <4R | 1 | 1 | 0 | 1 | 0 | 1 | 0 | 0.00% | $-25.00 |
| 4R to <6R | 1 | 1 | 0 | 1 | 0 | 0 | 0 | 0.00% | $-25.00 |
| 6R or more | 18 | 18 | 3 | 11 | 4 | 3 | 0 | 38.89% | $595.72 |

## Qualification exclusions

| Reason | Zone attempts |
|---|---|
| OPPOSING_ZONE_UNDER_3R | 14 |
| H1_OVERLAP_PRIORITY | 13 |
| ZONE_OPPORTUNITY_GUARD | 12 |
| NO_OPPOSING_TARGET | 10 |
| EARLIER_FIRST_CONFIRMATION | 5 |

These are first-zone qualification attempts, not completed trades. H1-disagreement and Extreme-block scan counters in the JSON have different units and include warmup; they are not added to this table. Portfolio exclusions are separate in the workbook.

## Missing-history sensitivity

| Metric | Observed HL |
|---|---|
| Closed trades that cross an observed-price gap | 1 |
| Their gross subtotal | $339.20 |
| Gross P/L excluding those rows | $206.52 |
| Realized partials on still-open positions, excluded from closed P/L | $0.00 |

Removing gap-exposed rows is a sensitivity subtotal, not a rescheduled backtest. See STRICT_GAP_STOP for a separately scheduled conservative scenario. No prices inside gaps were reconstructed.

## Path comparison

| Gap policy | Shared admissions | Different outcomes | HL-only | LH-only |
|---|---|---|---|---|
| OBSERVED_BARS | 24 | 0 | 0 | 0 |
| STRICT_GAP_STOP | 4 | 0 | 0 | 0 |

## Independent audit

| Check | Result |
|---|---|
| passed | true |
| candidatesChecked | 30 |
| scenarioRowsIndependentlyReplayed | 56 |
| sourceAndCodeHashesVerified | true |
| nearestTargetEvidenceChecked | true |
| patternStopAndRiskChecked | true |
| schedulingAndGroupedTotalsReconciled | true |
| limitation | Qualification uses production market-structure logic; this is not an independent reimplementation of the structure detector. |

## Limits

- Historical data already inspected in earlier studies; no untouched holdout or forward validation.
- Bid OHLC simulation. Actual spread, tick sequence, slippage, broker volume steps, exact half-close lot eligibility, live-only news/risk/spread/freshness filters and current-position checks are not reconstructed.
- Native higher-timeframe snapshots use only completed bars, with rolling 1500-bar structure and the saved archive. The current broker UTC offset is applied historically; historical broker DST was not independently verified.
- Qualification imports production rules. The separate audit independently checks numeric stop/risk/target evidence, M1 payoff replay and scheduling, not a second market-structure detector.
- Unresolved outcomes and unfilled cancellations are excluded from closed P/L. Observed-bar paths and gap policies are scenarios, not a guarantee of broker outcomes.
- No production code was changed and no live orders were submitted by this research run.

## Files

- Excel workbook: gold-zone-current-rules-backtest-2026-12-23.xlsx
- Complete results: gold-zone-current-rules-backtest-2026-12-23.json
- Separate CSV ledgers for each gap policy and candle path.
- Frozen plan, candidate/rejection evidence and independent audit JSON accompany the report.

## Validation notes

The Excel workbook was reopened after writing: all 22 sheets were present, its observed-HL trade count and cash subtotal matched the JSON, and all four CSV ledger row counts matched their scenario outputs.

The single observed-gap winner spans a 60-minute missing interval between 2026-10-13 21:59 UTC and 23:00 UTC. Its +$339.20 subtotal is separated from the other trades. No unseen tick sequence was assumed inside the interval. A market closure was not independently verified.

No ISS L4 trade was admitted in the revised combined portfolio. The configured full-risk allocation was retained, but this sample cannot assess that rule's effect.

All production sections remained locked. The global repository lock check flags the previous session's uncommitted protected edits while locked; no protected source was edited by this backtest. The separate research audit passed.
