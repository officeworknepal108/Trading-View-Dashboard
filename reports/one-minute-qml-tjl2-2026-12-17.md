# 1M Entry: QML / TJL2 entries only

All-three alignment, body>=60%, Nepal sessions, original SL and next opposing M5 target >=1R retained. Fixed $50 initial risk. Entry-zone filter applied before choosing each signal.

| Cohort | Entry scope | Path | Closed | Wins/losses/RF | Win rate | Gross USD | USD at 0.20 cost | USD at 0.50 cost | Gross drawdown USD | Unresolved |
|---|---|---|---:|---|---:|---:|---:|---:|---:|---:|
| original | baseline | hl | 16 | 8/5/3 | 50.0% | 356.55 | 321.93 | 270.01 | 50.00 | 0 |
| original | baseline | lh | 16 | 8/5/3 | 50.0% | 356.55 | 321.93 | 270.01 | 50.00 | 0 |
| original | exact | hl | 7 | 4/1/2 | 57.1% | 319.52 | 305.03 | 283.29 | 50.00 | 0 |
| original | exact | lh | 7 | 4/1/2 | 57.1% | 319.52 | 305.03 | 283.29 | 50.00 | 0 |
| original | external_family | hl | 7 | 4/1/2 | 57.1% | 319.52 | 305.03 | 283.29 | 50.00 | 0 |
| original | external_family | lh | 7 | 4/1/2 | 57.1% | 319.52 | 305.03 | 283.29 | 50.00 | 0 |
| original | family_internal | hl | 8 | 4/1/3 | 50.0% | 319.52 | 303.14 | 278.56 | 50.00 | 0 |
| original | family_internal | lh | 8 | 4/1/3 | 50.0% | 319.52 | 303.14 | 278.56 | 50.00 | 0 |
| newer | baseline | hl | 12 | 5/6/1 | 41.7% | 58.21 | 32.64 | -5.72 | 200.00 | 0 |
| newer | baseline | lh | 12 | 5/6/1 | 41.7% | 58.21 | 32.64 | -5.72 | 200.00 | 0 |
| newer | exact | hl | 4 | 2/1/1 | 50.0% | 97.08 | 88.64 | 75.98 | 50.00 | 0 |
| newer | exact | lh | 4 | 2/1/1 | 50.0% | 97.08 | 88.64 | 75.98 | 50.00 | 0 |
| newer | external_family | hl | 5 | 3/1/1 | 60.0% | 152.79 | 142.46 | 126.96 | 50.00 | 0 |
| newer | external_family | lh | 5 | 3/1/1 | 60.0% | 152.79 | 142.46 | 126.96 | 50.00 | 0 |
| newer | family_internal | hl | 7 | 4/2/1 | 57.1% | 182.79 | 167.70 | 145.06 | 100.00 | 0 |
| newer | family_internal | lh | 7 | 4/2/1 | 57.1% | 182.79 | 167.70 | 145.06 | 100.00 | 0 |

- **createdUTC:** 2026-12-17T18:02:21.807Z
- **riskPerTradeUSD:** 50
- **definitions:** {"baseline":"All currently qualified entry-zone types; reproduce current aligned strategy.","exact":"External QML and external TJL2 only. Excludes QML A+/A++ and all internal zones.","external_family":"External QML, QML A+, QML A++ and TJL2 only.","family_internal":"QML/QML A+/QML A++/TJL2 and their corresponding internal equivalents."}
- **preserved:** M1/M5/M15 alignment; native M1 fib50 touch and active-zone overlap; proper body>=60% candle; Nepal entry sessions; next-open entry; existing FVG/OB/wick SL and 3-pip buffer; half at 1R, 80% of remaining at 3R; next opposing M5 target >=1R.
- **entryOnly:** Restrict entry-zone types only. Final M5 target can still be any supported opposing zone type.
- **reconstruction:** Recompute every potentially eligible closed M1 prefix using existing analyzer and shared qualifyOneMinuteEntry. Restrict candidate entry zones BEFORE selecting a qualifying zone. This allows a valid QML/TJL2 on a candle where the unrestricted strategy had chosen another zone.
- **portfolio:** Independent one-position/one-fib-source replay for each mode and OHLC path. Results cannot be obtained by deleting rows from the existing 28-trade ledger.
- **cutoff:** Last 1500 closed bars per timeframe, existing M1->M5 / M5->M15 / M15->H1 confirmation mappings; no later candles for signal or target selection.
- **limits:** Small, previously inspected original and newer cohorts, initialized separately. Inherits approximate OB/SL, bid-OHLC paths, fractional sizing and history-gap censoring. Cost sensitivities are not actual broker fees. Dashboard not changed.