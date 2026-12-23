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
| Previous saved run: direct only, half at 3R | 20 | 3 | 13 | 35.00% | $545.72 | $125.00 |
| Current direct + CHOCH, old exits, HL | 20 | 3 | 13 | 35.00% | $545.72 | $125.00 |
| Current direct + CHOCH, staged exits, HL | 20 | 3 | 6 | 70.00% | $525.79 | $100.00 |
| Current direct + CHOCH, staged exits, LH | 20 | 3 | 6 | 70.00% | $525.79 | $100.00 |

The current old-exit and staged-exit portfolios start from identical eligible candidates and are independently rescheduled. Earlier BE exits can admit additional trades. The previous saved run did not include the new CHOCH fallback, so it is a separate reference.

No additional CHOCH fallback candidate met every eligibility filter in this sample. The observed admissions are all direct confirmations; this comparison measures the exit change and does not establish historical performance of the CHOCH fallback.

## Outcomes

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| Observed HL | 20 | 3 | 6 | 7 | 4 | 70.00% | $525.79 |
| Observed LH | 20 | 3 | 6 | 7 | 4 | 70.00% | $525.79 |
| Strict gaps HL | 2 | 0 | 1 | 0 | 0 | 0.00% | $-25.00 |
| Strict gaps LH | 2 | 0 | 1 | 0 | 0 | 0.00% | $-25.00 |

Full SL before 1R normally returns −1R; 1R then entry-stop normally +0.5R; 3R then entry-stop normally +1.4R; final-zone payoff is 1.4R + 20% of the zone distance in R. Stop gaps can change those proceeds. “BE” describes the remaining SL, not zero total trade profit.

HL assumes open-high-low-close; LH assumes open-low-high-close on each M1 bar. Differences are reported instead of guessing actual ticks. Strict-gap scenarios stop at the first missing interval and reserve the portfolio; they are not complete final P/L.

## Engulfing type

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| T1 | 15 | 2 | 6 | 5 | 2 | 60.00% | $259.04 |
| T2 | 2 | 1 | 0 | 1 | 0 | 100.00% | $149.25 |
| T3 | 3 | 0 | 0 | 1 | 2 | 100.00% | $117.50 |

## Timeframe route

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| H1/M5 | 8 | 1 | 2 | 3 | 2 | 75.00% | $208.18 |
| M15/M1 | 12 | 2 | 4 | 4 | 2 | 66.67% | $317.61 |

## Direct and CHOCH

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| DIRECT | 20 | 3 | 6 | 7 | 4 | 70.00% | $525.79 |

## Route and engulfing

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| H1/M5 T1 | 6 | 1 | 2 | 2 | 1 | 66.67% | $160.68 |
| H1/M5 T2 | 0 | 0 | 0 | 0 | 0 | 0.00% | $0.00 |
| H1/M5 T3 | 2 | 0 | 0 | 1 | 1 | 100.00% | $47.50 |
| M15/M1 T1 | 9 | 1 | 4 | 3 | 1 | 55.56% | $98.36 |
| M15/M1 T2 | 2 | 1 | 0 | 1 | 0 | 100.00% | $149.25 |
| M15/M1 T3 | 1 | 0 | 0 | 0 | 1 | 100.00% | $70.00 |

## BUY and SELL

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| BUY | 8 | 0 | 1 | 3 | 4 | 87.50% | $197.50 |
| SELL | 12 | 3 | 5 | 4 | 0 | 58.33% | $328.29 |

## Market and limit

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| LIMIT | 11 | 2 | 3 | 3 | 3 | 72.73% | $394.04 |
| MARKET | 9 | 1 | 3 | 4 | 1 | 66.67% | $131.75 |

## Month

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| 2026-09 | 1 | 0 | 1 | 0 | 0 | 0.00% | $-25.00 |
| 2026-10 | 2 | 1 | 0 | 1 | 0 | 100.00% | $200.68 |
| 2026-11 | 11 | 2 | 4 | 3 | 2 | 63.64% | $257.61 |
| 2026-12 | 6 | 0 | 1 | 3 | 2 | 83.33% | $92.50 |

## Zone type

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| DEMAND | 1 | 0 | 0 | 1 | 0 | 100.00% | $12.50 |
| ISS L3 | 1 | 0 | 0 | 1 | 0 | 100.00% | $12.50 |
| Internal DT | 1 | 0 | 0 | 1 | 0 | 100.00% | $12.50 |
| Internal QML | 1 | 1 | 0 | 0 | 0 | 100.00% | $175.68 |
| Internal RBS | 2 | 0 | 1 | 0 | 1 | 50.00% | $-15.00 |
| Internal SBR | 1 | 0 | 1 | 0 | 0 | 0.00% | $-50.00 |
| Internal TJL1 | 2 | 0 | 2 | 0 | 0 | 0.00% | $-75.00 |
| QML | 1 | 1 | 0 | 0 | 0 | 100.00% | $136.75 |
| QML A+ | 1 | 0 | 0 | 0 | 1 | 100.00% | $70.00 |
| SBR | 2 | 0 | 1 | 1 | 0 | 50.00% | $-25.00 |
| TJL1 | 4 | 0 | 0 | 2 | 2 | 100.00% | $130.00 |
| TJL2 | 3 | 1 | 1 | 1 | 0 | 66.67% | $140.86 |

## Risk allocation

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| 25 USD | 8 | 0 | 1 | 5 | 2 | 87.50% | $107.50 |
| 50 USD | 12 | 3 | 5 | 2 | 2 | 58.33% | $418.29 |

## Nepal sessions

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| 11:45 AM–2:45 PM | 6 | 1 | 2 | 2 | 1 | 66.67% | $183.18 |
| 5:45 AM–8:15 AM | 8 | 0 | 4 | 3 | 1 | 50.00% | $-102.50 |
| 5:45 PM–8:45 PM | 6 | 2 | 0 | 2 | 2 | 100.00% | $445.11 |

## Target distance

| Group | Filled | Final TP | SL | 1R → BE | 3R → BE | Win % | Gross P/L |
|---|---|---|---|---|---|---|---|
| 3R to <4R | 1 | 0 | 0 | 1 | 0 | 100.00% | $12.50 |
| 4R to <6R | 1 | 0 | 0 | 1 | 0 | 100.00% | $12.50 |
| 6R or more | 18 | 3 | 6 | 5 | 4 | 66.67% | $500.79 |

## Costs and gaps

| Metric | Observed HL | Observed LH |
|---|---|---|
| Gross P/L | $525.79 | $525.79 |
| P/L at assumed 0.20 price-unit round-trip cost | $484.22 | $484.22 |
| P/L at assumed 0.50 price-unit round-trip cost | $421.86 | $421.86 |
| Gap-exposed closed trades | 1 | 1 |
| Gross P/L excluding gap-exposed rows | $350.11 | $350.11 |
| Maximum losing streak | 2 | 2 |

Removing gap rows is a sensitivity subtotal, not a rescheduled portfolio. Costs are assumptions, not measured broker spread/fees. Win rate counts positive closed cash returns, including partial-plus-BE exits; it is not the final-target hit rate.

## Audit

| Check | Value |
|---|---|
| passed | true |
| candidatesChecked | 30 |
| scenarioRowsIndependentlyReplayed | 112 |
| sourceAndCodeHashesVerified | true |
| nearestTargetEvidenceChecked | true |
| patternStopAndRiskChecked | true |
| schedulingAndGroupedTotalsReconciled | true |
| limitation | Qualification uses production market-structure logic; this is not an independent reimplementation of the structure detector. |

## Trade ledger

| Nepal entry | Route | Confirmation | Zone | Type | Side | Result | Gross P/L |
|---|---|---|---|---|---|---|---|
| 2026-09-24 07:51:00 | H1/M5 | DIRECT | Internal TJL1 | T1 | SELL | SL | $-25.00 |
| 2026-10-01 14:00:00 | H1/M5 | DIRECT | Internal SBR | T1 | SELL | CANCELLED_TARGET | Unfilled / unresolved |
| 2026-10-08 08:00:00 | H1/M5 | DIRECT | Internal TJL1 | T3 | SELL | CANCELLED_SESSION | Unfilled / unresolved |
| 2026-10-13 12:10:00 | H1/M5 | DIRECT | Internal QML | T1 | SELL | TP2 | $175.68 |
| 2026-10-28 19:24:00 | M15/M1 | DIRECT | SBR | T1 | SELL | ONE_R_THEN_BE | $25.00 |
| 2026-11-03 07:03:00 | M15/M1 | DIRECT | SBR | T1 | SELL | SL | $-50.00 |
| 2026-11-03 19:42:00 | M15/M1 | DIRECT | QML | T2 | SELL | TP2 | $136.75 |
| 2026-11-04 14:27:00 | M15/M1 | DIRECT | TJL2 | T1 | SELL | ONE_R_THEN_BE | $25.00 |
| 2026-11-10 06:32:00 | H1/M5 | DIRECT | Internal RBS | T3 | BUY | THREE_R_THEN_BE | $35.00 |
| 2026-11-10 13:16:00 | M15/M1 | DIRECT | Internal RBS | T1 | BUY | SL | $-50.00 |
| 2026-11-11 18:32:00 | M15/M1 | DIRECT | ISS L3 | T2 | BUY | ONE_R_THEN_BE | $12.50 |
| 2026-11-12 06:05:00 | H1/M5 | DIRECT | QML | T2 | BUY | CANCELLED_SESSION | Unfilled / unresolved |
| 2026-11-23 20:16:00 | M15/M1 | DIRECT | TJL2 | T1 | SELL | TP2 | $165.86 |
| 2026-11-25 08:15:00 | M15/M1 | DIRECT | TJL2 | T1 | SELL | SL | $-50.00 |
| 2026-11-27 08:10:00 | H1/M5 | DIRECT | Internal SBR | T1 | SELL | SL | $-50.00 |
| 2026-11-30 06:44:00 | H1/M5 | DIRECT | Internal DT | T1 | SELL | ONE_R_THEN_BE | $12.50 |
| 2026-11-30 12:26:00 | M15/M1 | DIRECT | QML A+ | T1 | BUY | THREE_R_THEN_BE | $70.00 |
| 2026-12-01 07:55:00 | H1/M5 | DIRECT | Internal TJL1 | T3 | BUY | CANCELLED_SESSION | Unfilled / unresolved |
| 2026-12-03 19:57:00 | M15/M1 | DIRECT | TJL1 | T3 | BUY | THREE_R_THEN_BE | $70.00 |
| 2026-12-07 20:17:00 | H1/M5 | DIRECT | TJL1 | T1 | BUY | THREE_R_THEN_BE | $35.00 |
| 2026-12-10 06:15:00 | H1/M5 | DIRECT | TJL1 | T1 | BUY | ONE_R_THEN_BE | $12.50 |
| 2026-12-10 07:19:00 | H1/M5 | DIRECT | DEMAND | T3 | BUY | ONE_R_THEN_BE | $12.50 |
| 2026-12-11 11:54:00 | M15/M1 | DIRECT | TJL1 | T1 | SELL | ONE_R_THEN_BE | $12.50 |
| 2026-12-14 12:05:00 | M15/M1 | DIRECT | Internal TJL1 | T1 | SELL | SL | $-50.00 |

## Limits

- Previously inspected historical sample, not untouched forward validation. No parameter optimization was performed.
- Actual tick ordering, spread, commissions, slippage and broker lot steps are not reconstructed. Simulated fractional positions may not support exact live 50/30/20 lot splits; the bridge rejects unsupported splits.
- Missing bars are never reconstructed. Observed scenarios carry through gaps at the next observed quote; strict scenarios reserve unresolved trades.
- Native 1500-bar structure uses completed bars only. Historical broker DST is unverified. Production structure qualification is reused; the payoff/scheduling audit is independent, not a second structure detector.
- Historical live-only news, daily-loss, freshness, spread, volatility and repeat-area guards are not reconstructed.
- Unresolved trades and cancelled unfilled orders are excluded from closed P/L. The workbook includes all scenarios, exclusions and the method.
