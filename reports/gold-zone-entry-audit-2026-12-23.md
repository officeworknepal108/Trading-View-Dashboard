# Gold staged-exit backtest

XAUUSD; September 23–December 22, 2026, Nepal dates. M15/M1 and H1/M5. Fixed $50 selected risk; $25 on half-risk zones. No compounding. Offline historical bid-OHLC simulation.

## Exit rules

| Stage | Action |
|---|---|
| 1R | Close 50% of original volume; move remaining SL to entry. |
| 3R | Close another 30% of original volume: 80% cumulatively closed. |
| First valid opposing same-timeframe zone | Close the last 20%. |
| Target clearance | Nearest opposing zone must still offer at least 3R. A closer zone skips the setup. |
| Entry confirmation | Direct T1/T2/T3, or on zones wider than 100 pips: existing MTF CHOCH → valid derived-zone midpoint retest → T1/T2/T3, without Fib entry gating. |

## Comparison

| Run | Closed | Final TP | Full SL | Win % | Gross P/L | Closed drawdown |
|---|---|---|---|---|---|---|
| Previous staged exits: Internal entries enabled | 20 | 3 | 6 | 70.00% | $525.79 | $100.00 |
| Fresh non-Internal candidates, old exits, HL | 14 | 2 | 9 | 35.71% | $331.52 | $100.00 |
| Fresh non-Internal candidates, staged exits, HL | 14 | 2 | 2 | 85.71% | $502.61 | $50.00 |
| Fresh non-Internal candidates, staged exits, LH | 14 | 2 | 2 | 85.71% | $502.61 | $50.00 |

The fresh portfolios disable all Internal entry zones but retain valid Internal targets. They reconstruct higher-timeframe context for lower-timeframe CHOCH, matching the server. Candidate eligibility and portfolio scheduling are rerun from the saved bars; these are not filtered earlier fills. The two exit methods start from the same fresh candidates and are independently scheduled.

CHOCH fallback planned candidates: 0; candidates missed when the earlier raw lower-timeframe structure was used: 0.

## Outcomes

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| Observed HL | 14 | 2 | 2 | 7 | 3 | 85.71% | $502.61 |
| Observed LH | 14 | 2 | 2 | 7 | 3 | 85.71% | $502.61 |
| Strict gaps HL | 14 | 2 | 2 | 7 | 3 | 85.71% | $502.61 |
| Strict gaps LH | 14 | 2 | 2 | 7 | 3 | 85.71% | $502.61 |

Full SL before 1R normally returns −1R; 1R then entry-stop normally +0.5R; 3R then entry-stop normally +1.4R; final-zone payoff is 1.4R + 20% of the zone distance in R. Stop gaps can change those proceeds. “BE” describes the remaining SL, not zero total trade profit.

HL assumes open-high-low-close; LH assumes open-low-high-close on each M1 bar. Differences are reported instead of guessing actual ticks. Strict-gap scenarios stop at the first missing interval and reserve the portfolio; they are not complete final P/L.

## Zone and touch inventory

| Metric | Count |
|---|---|
| allZoneRecords | 1063 |
| everActiveValid | 559 |
| nonInternalEverActiveValid | 408 |
| nonInternalEverEntryEligible | 357 |
| nonInternalTouched | 260 |
| nonInternalTouchedInSession | 212 |
| nonInternalTouchedInSessionWithH1Agreement | 139 |
| nonInternalTouchedAtRequiredDepthInSession | 205 |
| validTouchEpisodes | 3462 |
| nonInternalTouchEpisodes | 2463 |
| confirmedSignals | 51 |
| plannedCandidates | 19 |
| newChochCandidates | 0 |
| previousRawLowerMisses | 0 |

A zone identity is counted once per timeframe. Name changes retain the same identity. Validity and taps use only structure available at that historical time. A zone record is not a trade. Touch reason counts are bar observations, not independent trades.

## H1 overlap rule awaiting choice

Any active valid H1 overlap takes priority, including Internal H1 zones. Retained pending user choice.

| Nepal confirmation time | Zone | Direction |
|---|---|---|
| 2026-10-05 12:09:00 | SBR | SELL |
| 2026-10-12 19:58:00 | SBR | SELL |
| 2026-10-15 20:29:00 | DT | SELL |

These are confirmation-stage rejections, not approved trades. Target-space and portfolio checks under an alternative priority rule have not been simulated.

## Reasons on non-Internal valid zone touches

| Reason | Touched bars |
|---|---|
| OUTSIDE_ENTRY_SESSION | 10891 |
| H1_STRUCTURE_DISAGREES | 3110 |
| NO_ENGULFING_GEOMETRY | 1938 |
| ZONE_NOT_ENTRY_ELIGIBLE | 1551 |
| H1_OVERLAP_PRIORITY | 834 |
| CONFIRMATION_BODY_BELOW_60_PERCENT | 225 |
| FIRST_ZONE_ATTEMPT_ALREADY_RETIRED | 179 |
| EXTREME_TJL2_BLOCKED | 120 |
| REFERENCE_OR_PATTERN_RULE | 79 |
| ENGULFING_OPPOSITE_DIRECTION | 78 |
| CURRENT_PATTERN_PASSES_DIRECT_CHECKS | 36 |
| PATTERN_MIDPOINT_NOT_REACHED | 25 |
| T4_NOT_ENTRY_TYPE | 23 |

## Engulfing type

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| T1 | 10 | 1 | 2 | 5 | 2 | 80.00% | $270.86 |
| T2 | 2 | 1 | 0 | 1 | 0 | 100.00% | $149.25 |
| T3 | 2 | 0 | 0 | 1 | 1 | 100.00% | $82.50 |

## Timeframe route

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| H1/M5 | 4 | 0 | 0 | 3 | 1 | 100.00% | $85.00 |
| M15/M1 | 10 | 2 | 2 | 4 | 2 | 80.00% | $417.61 |

## Direct and CHOCH

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| DIRECT | 14 | 2 | 2 | 7 | 3 | 85.71% | $502.61 |

## Route and engulfing

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| H1/M5 T1 | 3 | 0 | 0 | 2 | 1 | 100.00% | $72.50 |
| H1/M5 T2 | 0 | 0 | 0 | 0 | 0 | 0.00% | $0.00 |
| H1/M5 T3 | 1 | 0 | 0 | 1 | 0 | 100.00% | $12.50 |
| M15/M1 T1 | 7 | 1 | 2 | 3 | 1 | 71.43% | $198.36 |
| M15/M1 T2 | 2 | 1 | 0 | 1 | 0 | 100.00% | $149.25 |
| M15/M1 T3 | 1 | 0 | 0 | 0 | 1 | 100.00% | $70.00 |

## BUY and SELL

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| BUY | 6 | 0 | 0 | 3 | 3 | 100.00% | $212.50 |
| SELL | 8 | 2 | 2 | 4 | 0 | 75.00% | $290.11 |

## Market and limit

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| LIMIT | 7 | 1 | 1 | 3 | 2 | 85.71% | $270.86 |
| MARKET | 7 | 1 | 1 | 4 | 1 | 85.71% | $231.75 |

## Month

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| 2026-10 | 1 | 0 | 0 | 1 | 0 | 100.00% | $25.00 |
| 2026-11 | 8 | 2 | 2 | 3 | 1 | 75.00% | $335.11 |
| 2026-12 | 5 | 0 | 0 | 3 | 2 | 100.00% | $142.50 |

## Zone type

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| DEMAND | 1 | 0 | 0 | 1 | 0 | 100.00% | $12.50 |
| ISS L3 | 1 | 0 | 0 | 1 | 0 | 100.00% | $12.50 |
| QML | 1 | 1 | 0 | 0 | 0 | 100.00% | $136.75 |
| QML A+ | 1 | 0 | 0 | 0 | 1 | 100.00% | $70.00 |
| SBR | 2 | 0 | 1 | 1 | 0 | 50.00% | $-25.00 |
| SUPPLY | 0 | 0 | 0 | 0 | 0 | 0.00% | $0.00 |
| TJL1 | 4 | 0 | 0 | 2 | 2 | 100.00% | $130.00 |
| TJL2 | 4 | 1 | 1 | 2 | 0 | 75.00% | $165.86 |

## Risk allocation

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| 25 USD | 5 | 0 | 0 | 4 | 1 | 100.00% | $85.00 |
| 50 USD | 9 | 2 | 2 | 3 | 2 | 77.78% | $417.61 |

## Nepal sessions

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| 11:45 AM–2:45 PM | 3 | 0 | 0 | 2 | 1 | 100.00% | $107.50 |
| 5:45 AM–8:15 AM | 5 | 0 | 2 | 3 | 0 | 60.00% | $-50.00 |
| 5:45 PM–8:45 PM | 6 | 2 | 0 | 2 | 2 | 100.00% | $445.11 |

## Target distance

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| 3R to <4R | 1 | 0 | 0 | 1 | 0 | 100.00% | $12.50 |
| 4R to <6R | 1 | 0 | 0 | 1 | 0 | 100.00% | $12.50 |
| 6R or more | 12 | 2 | 2 | 5 | 3 | 83.33% | $477.61 |

## Costs and gaps

| Metric | Observed HL | Observed LH |
|---|---|---|
| Gross P/L | $502.61 | $502.61 |
| P/L at assumed 0.20 price-unit round-trip cost | $473.93 | $473.93 |
| P/L at assumed 0.50 price-unit round-trip cost | $430.90 | $430.90 |
| Gap-exposed closed trades | 0 | 0 |
| Gross P/L excluding gap-exposed rows | $502.61 | $502.61 |
| Maximum losing streak | 1 | 1 |

Removing gap rows is a sensitivity subtotal, not a rescheduled portfolio. Costs are assumptions, not measured broker spread/fees. Win rate counts positive closed cash returns, including partial-plus-BE exits; it is not the final-target hit rate.

## Audit

| Check | Value |
|---|---|
| passed | true |
| candidatesChecked | 19 |
| scenarioRowsIndependentlyReplayed | 136 |
| zoneRecordsChecked | 1063 |
| validTouchEpisodesChecked | 3462 |
| allRecordedTouchBarsChecked | 26184 |
| internalEntriesExcluded | true |
| sourceAndCodeHashesVerified | true |
| nearestTargetEvidenceChecked | true |
| patternStopAndRiskChecked | true |
| schedulingAndGroupedTotalsReconciled | true |
| limitation | Qualification uses production market-structure logic; this is not an independent reimplementation of the structure detector. |

## Trade ledger

| Nepal entry | Route | Confirmation | Zone | Type | Side | Result | Gross P/L |
|---|---|---|---|---|---|---|---|
| 2026-10-08 08:00:00 | H1/M5 | DIRECT | SUPPLY | T3 | SELL | CANCELLED_SESSION | Unfilled / unresolved |
| 2026-10-28 19:24:00 | M15/M1 | DIRECT | SBR | T1 | SELL | ONE_R_THEN_BE | $25.00 |
| 2026-11-03 07:03:00 | M15/M1 | DIRECT | SBR | T1 | SELL | SL | $-50.00 |
| 2026-11-03 19:42:00 | M15/M1 | DIRECT | QML | T2 | SELL | TP2 | $136.75 |
| 2026-11-04 14:27:00 | M15/M1 | DIRECT | TJL2 | T1 | SELL | ONE_R_THEN_BE | $25.00 |
| 2026-11-11 18:32:00 | M15/M1 | DIRECT | ISS L3 | T2 | BUY | ONE_R_THEN_BE | $12.50 |
| 2026-11-12 06:05:00 | H1/M5 | DIRECT | QML | T2 | BUY | CANCELLED_SESSION | Unfilled / unresolved |
| 2026-11-23 20:16:00 | M15/M1 | DIRECT | TJL2 | T1 | SELL | TP2 | $165.86 |
| 2026-11-25 08:15:00 | M15/M1 | DIRECT | TJL2 | T1 | SELL | SL | $-50.00 |
| 2026-11-30 06:44:00 | H1/M5 | DIRECT | TJL2 | T1 | SELL | ONE_R_THEN_BE | $25.00 |
| 2026-11-30 12:26:00 | M15/M1 | DIRECT | QML A+ | T1 | BUY | THREE_R_THEN_BE | $70.00 |
| 2026-12-01 07:55:00 | H1/M5 | DIRECT | ISS L3 | T3 | BUY | CANCELLED_SESSION | Unfilled / unresolved |
| 2026-12-03 19:57:00 | M15/M1 | DIRECT | TJL1 | T3 | BUY | THREE_R_THEN_BE | $70.00 |
| 2026-12-07 20:17:00 | H1/M5 | DIRECT | TJL1 | T1 | BUY | THREE_R_THEN_BE | $35.00 |
| 2026-12-10 06:15:00 | H1/M5 | DIRECT | TJL1 | T1 | BUY | ONE_R_THEN_BE | $12.50 |
| 2026-12-10 07:19:00 | H1/M5 | DIRECT | DEMAND | T3 | BUY | ONE_R_THEN_BE | $12.50 |
| 2026-12-11 11:54:00 | M15/M1 | DIRECT | TJL1 | T1 | SELL | ONE_R_THEN_BE | $12.50 |

## Limits

- Previously inspected historical sample, not untouched forward validation. No parameter optimization was performed.
- Actual tick ordering, spread, commissions, slippage and broker lot steps are not reconstructed. Simulated fractional positions may not support exact live 50/30/20 lot splits; the bridge rejects unsupported splits.
- Missing bars are never reconstructed. Observed scenarios carry through gaps at the next observed quote; strict scenarios reserve unresolved trades.
- Native 1500-bar structure uses completed bars only. Historical broker DST is unverified. Production structure qualification is reused; the payoff/scheduling audit is independent, not a second structure detector.
- Historical live-only news, daily-loss, freshness, spread, volatility and repeat-area guards are not reconstructed.
- Unresolved trades and cancelled unfilled orders are excluded from closed P/L. The workbook includes all scenarios, exclusions and the method.
