# 1M Entry alignment comparison

Fixed initial risk $50 per trade. Body >=60%, Nepal trading windows and next opposing 5M zone >=1R retained. Dashboard unchanged.

| Cohort | Alignment mode | Path | Closed | Wins/losses/RF | Win rate | Gross USD | USD at 0.20 cost | USD at 0.50 cost | Gross drawdown USD | Unresolved |
|---|---|---|---:|---|---:|---:|---:|---:|---:|---:|
| original | aligned | hl | 16 | 8/5/3 | 50.0% | 356.55 | 321.93 | 270.01 | 50.00 | 0 |
| original | aligned | lh | 16 | 8/5/3 | 50.0% | 356.55 | 321.93 | 270.01 | 50.00 | 0 |
| original | m1_only | hl | 42 | 18/19/5 | 42.9% | 393.17 | 302.22 | 165.81 | 200.00 | 0 |
| original | m1_only | lh | 42 | 18/20/4 | 42.9% | 343.17 | 252.22 | 115.81 | 200.00 | 0 |
| original | unrestricted | hl | 52 | 21/24/7 | 40.4% | 373.60 | 259.16 | 87.49 | 250.00 | 0 |
| original | unrestricted | lh | 52 | 21/25/6 | 40.4% | 323.60 | 209.16 | 37.49 | 250.00 | 0 |
| original | conflicting_only | hl | 38 | 13/20/5 | 34.2% | -32.94 | -117.34 | -243.93 | 317.30 | 0 |
| original | conflicting_only | lh | 38 | 13/21/4 | 34.2% | -82.94 | -167.34 | -293.93 | 367.30 | 0 |
| newer | aligned | hl | 12 | 5/6/1 | 41.7% | 58.21 | 32.64 | -5.72 | 200.00 | 0 |
| newer | aligned | lh | 12 | 5/6/1 | 41.7% | 58.21 | 32.64 | -5.72 | 200.00 | 0 |
| newer | m1_only | hl | 24 | 8/13/3 | 33.3% | -84.93 | -138.05 | -217.73 | 267.54 | 0 |
| newer | m1_only | lh | 24 | 8/13/3 | 33.3% | -84.93 | -138.05 | -217.73 | 267.54 | 0 |
| newer | unrestricted | hl | 34 | 13/17/4 | 38.2% | 129.30 | 52.96 | -61.54 | 250.00 | 0 |
| newer | unrestricted | lh | 34 | 13/17/4 | 38.2% | 129.30 | 52.96 | -61.54 | 250.00 | 0 |
| newer | conflicting_only | hl | 22 | 8/11/3 | 36.4% | 71.09 | 20.32 | -55.82 | 183.40 | 0 |
| newer | conflicting_only | lh | 22 | 8/11/3 | 36.4% | 71.09 | 20.32 | -55.82 | 183.40 | 0 |

- **createdUTC:** 2026-12-17T17:55:36.594Z
- **riskPerTradeUSD:** 50
- **modes:** {"aligned":"M1, M5 and M15 structure trend all match trade direction.","m1_only":"M1 trend matches trade; M5 and M15 are free to agree or disagree.","unrestricted":"No requirement for the three overall structure trends to agree; retain the direction-matching M1 fib-zone setup.","conflicting_only":"Only setups failing the original all-three alignment condition; includes M1 or higher-timeframe conflicts."}
- **preserved:** Existing M1 native fib50 touch/zone overlap, proper candle body >=60%, Nepal entry hours, next-open entry, original SL and stop reference, half at 1R, 80% of remaining at 3R, final opposing M5 zone at least 1R away.
- **target:** If nearest entry-time opposing M5 zone is below 1R, use nearest valid opposing zone at least 1R away. Skip if none. Reconstruct last 1500 M5 closed bars at entry with existing analyzer.
- **selection:** Independent one-position/one-fib-source portfolio per mode and OHLC path. Removing entries changes later opportunities; do not subtract aggregate results.
- **interpretation:** m1_only isolates removing higher-timeframe agreement while retaining M1 trend. unrestricted also allows a zone entry against current overall M1 trend. conflicting_only is a separate portfolio, not the incremental return of adding those trades.
- **limitations:** Exploratory on already inspected original and newer cohorts, initialized separately. Same OHLC replay, approximate FVG/OB SL, 3-pip buffer, gap censoring and fractional sizing assumptions. Costs are sensitivity assumptions, not measured execution. No trading code or live configuration changed.