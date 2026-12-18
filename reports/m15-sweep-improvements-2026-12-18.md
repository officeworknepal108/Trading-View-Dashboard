# 15 Min Sweep Entry: independent improvement tests

September 18–December 17, 2026. XAUUSD. $50 initial risk per trade. Same-sample exploratory comparison.

| Rule | Path | Closed | TP | Full SL | Partial then SL | Win % | Gross profit | Gross loss | Net | Net at 0.20 cost | Net at 0.50 cost | Max drawdown | Unresolved |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Original rules | HL | 130 | 45 | 43 | 42 | 34.62% | $1966.32 | $-2194.42 | $-228.10 | $-403.55 | $-666.72 | $489.71 | 1 |
| Original rules | LH | 130 | 45 | 43 | 42 | 34.62% | $1966.32 | $-2194.42 | $-228.10 | $-403.55 | $-666.72 | $489.71 | 1 |
| Require nearest M5 target >=1R | HL | 104 | 25 | 34 | 45 | 24.04% | $1728.29 | $-1747.09 | $-18.80 | $-162.78 | $-378.75 | $591.52 | 1 |
| Require nearest M5 target >=1R | LH | 104 | 25 | 34 | 45 | 24.04% | $1728.29 | $-1747.09 | $-18.80 | $-162.78 | $-378.75 | $591.52 | 1 |
| Require nearest M5 target >=1.5R | HL | 88 | 20 | 28 | 40 | 22.73% | $1502.42 | $-1442.26 | $60.16 | $-61.80 | $-244.75 | $482.82 | 1 |
| Require nearest M5 target >=1.5R | LH | 88 | 20 | 28 | 40 | 22.73% | $1502.42 | $-1442.26 | $60.16 | $-61.80 | $-244.75 | $482.82 | 1 |
| Initial SL: reference wick +3 pips | HL | 136 | 43 | 65 | 28 | 31.62% | $2710.32 | $-3319.86 | $-609.54 | $-1025.65 | $-1649.81 | $731.87 | 0 |
| Initial SL: reference wick +3 pips | LH | 136 | 43 | 65 | 28 | 31.62% | $2710.32 | $-3319.86 | $-609.54 | $-1025.65 | $-1649.81 | $731.87 | 0 |
| Require M15 trend agreement | HL | 83 | 30 | 26 | 27 | 36.14% | $1192.33 | $-1328.81 | $-136.48 | $-249.07 | $-417.97 | $422.67 | 1 |
| Require M15 trend agreement | LH | 83 | 30 | 26 | 27 | 36.14% | $1192.33 | $-1328.81 | $-136.48 | $-249.07 | $-417.97 | $422.67 | 1 |
| Same-color sweep only | HL | 98 | 40 | 28 | 30 | 40.82% | $1669.00 | $-1431.98 | $237.02 | $101.68 | $-101.32 | $237.16 | 1 |
| Same-color sweep only | LH | 98 | 40 | 28 | 30 | 40.82% | $1669.00 | $-1431.98 | $237.02 | $101.68 | $-101.32 | $237.16 | 1 |
| Different-color sweep only | HL | 61 | 27 | 9 | 25 | 44.26% | $989.83 | $-476.11 | $513.73 | $430.97 | $306.83 | $131.46 | 0 |
| Different-color sweep only | LH | 61 | 28 | 9 | 24 | 45.90% | $999.26 | $-474.80 | $524.46 | $441.70 | $317.56 | $131.46 | 0 |
| Engulfing Type 1 only | HL | 91 | 36 | 25 | 30 | 39.56% | $1424.10 | $-1281.18 | $142.92 | $22.40 | $-158.38 | $321.85 | 1 |
| Engulfing Type 1 only | LH | 91 | 36 | 25 | 30 | 39.56% | $1424.10 | $-1281.18 | $142.92 | $22.40 | $-158.38 | $321.85 | 1 |
| Engulfing Type 2 only | HL | 34 | 14 | 9 | 11 | 41.18% | $633.48 | $-461.70 | $171.78 | $125.96 | $57.22 | $158.99 | 1 |
| Engulfing Type 2 only | LH | 34 | 14 | 9 | 11 | 41.18% | $633.48 | $-461.70 | $171.78 | $125.96 | $57.22 | $158.99 | 1 |
| Engulfing Type 3 only | HL | 12 | 6 | 1 | 5 | 50.00% | $163.68 | $-55.61 | $108.07 | $89.56 | $61.80 | $51.14 | 1 |
| Engulfing Type 3 only | LH | 12 | 6 | 1 | 5 | 50.00% | $163.68 | $-55.61 | $108.07 | $89.56 | $61.80 | $51.14 | 1 |

## Method

- **createdUTC:** 2026-12-18T05:43:34.113Z
- **variants:** [{"id":"baseline","name":"Original rules"},{"id":"target1","name":"Require nearest M5 target >=1R","minimumR":1},{"id":"target15","name":"Require nearest M5 target >=1.5R","minimumR":1.5},{"id":"wickSL","name":"Initial SL: reference wick +3 pips","tightStop":true},{"id":"aligned","name":"Require M15 trend agreement","aligned":true},{"id":"same","name":"Same-color sweep only","route":"SAME-COLOR SWEEP"},{"id":"different","name":"Different-color sweep only","route":"DIFFERENT-COLOR SWEEP"},{"id":"t1","name":"Engulfing Type 1 only","route":"T1"},{"id":"t2","name":"Engulfing Type 2 only","route":"T2"},{"id":"t3","name":"Engulfing Type 3 only","route":"T3"}]
- **period:** 2026-09-18 00:00 UTC through 2026-12-18 00:00 UTC (exclusive)
- **riskUSD:** 50
- **goal:** Test each previously suggested change independently; no threshold search or combined optimized strategy.
- **scheduling:** Each variant starts flat and independently reschedules all eligible candidates; one position at a time and one entry per M15 zone. Filters apply BEFORE deduplication and scheduling, never to the old admitted-trade ledger.
- **targetFilters:** Skip trades whose original nearest entry-time M5 target offers less than 1R/1.5R. Do not substitute a farther zone.
- **tightStop:** Only initial SL changes to reference wick +3 adverse pips; $50 sizing and 3R target recalculated from that initial risk. Partial trigger stays at raw entry-to-reference distance, changed SL and M5 zone unchanged. Reference=sweep wick, or FIRST engulfing candle without sweep.
- **trend:** M15 trend from the last 1500 fully closed M15 bars available at that entry; match bullish BUY/bearish SELL. No later trend or forming-bar information.
- **routes:** Each route separately rescheduled from all candidates, including signals that were shadowed by another route in the mixed baseline. Route-only results overlap and must NOT be added together.
- **unchanged:** 60-pip move maximum, 60% body/directional-wick rule, M15 zone midpoint gate for zones >=60 pips, Nepal sessions, 50% partial, 3-pip changed SL buffer, M5/3R first exit, and both OHLC paths.
- **uncertainty:** Unresolved history-gap/open trades excluded from closed metrics and separately counted. Two OHLC-path simulations are scenarios, not tick order.
- **costs:** Gross $50 initial risk, fractional sizing; 0.20 and 0.50 price-unit round-trip sensitivities are assumed, not measured fees. Tight SL increases position size and cost sensitivity.
- **validation:** All three months already inspected. Exploratory same-sample comparison, no untouched holdout and no proof of future improvement. Current broker offset used throughout; historical DST not independently verified.

## Monthly net (HL path, Nepal entry month)

| Rule | September (from 18th) | October | November | December (through 17th) |
|---|---:|---:|---:|---:|
| Original rules | $-125.70 | $-348.97 | $150.33 | $96.24 |
| Require nearest M5 target >=1R | $-39.07 | $-424.88 | $96.01 | $349.14 |
| Require nearest M5 target >=1.5R | $-77.47 | $-316.18 | $94.48 | $359.34 |
| Initial SL: reference wick +3 pips | $-197.26 | $-468.51 | $196.90 | $-140.67 |
| Require M15 trend agreement | $51.83 | $-205.31 | $-7.15 | $24.16 |
| Same-color sweep only | $44.20 | $-167.73 | $233.03 | $127.51 |
| Different-color sweep only | $243.82 | $91.63 | $176.59 | $1.68 |
| Engulfing Type 1 only | $-46.36 | $-88.30 | $75.38 | $202.20 |
| Engulfing Type 2 only | $-80.02 | $47.42 | $246.56 | $-42.18 |
| Engulfing Type 3 only | $47.62 | $36.61 | $-3.36 | $27.21 |

Route-only studies overlap and are not additive. Path disagreements and all ledger rows are preserved in JSON. Gross win rate counts positive closed P/L divided by all closed trades; unresolved excluded. No live rule changes.
