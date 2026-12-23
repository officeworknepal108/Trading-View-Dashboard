# Updated M15 zone / M1 engulfing backtest — September 23–December 22, 2026

$50 selected risk: full-risk zones $50, other non-Fib zones $25. Fixed dollars, no compounding. Gross bid-OHLC simulation; not live fills.

| Group | Closed | TP | SL | Partial + BE | Win % | Loss % | Gross USD | Open |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| FULL_3R HL | 43 | 11 | 32 | 0 | 25.58 | 74.42 | 125.00 | 0 |
| FULL_3R LH | 43 | 11 | 32 | 0 | 25.58 | 74.42 | 125.00 | 0 |
| HALF_1R_BE HL | 44 | 8 | 22 | 14 | 50.00 | 50.00 | 0.00 | 0 |
| HALF_1R_BE LH | 44 | 8 | 22 | 14 | 50.00 | 50.00 | 0.00 | 0 |

M15/M1 only. Includes Extreme A+ TJL2 filtering and ISS L4 at full selected risk. H1/M5 entries are excluded.

Win % counts every positive closed P/L, including partial + BE. Final TP hit rate is a separate metric. Open trades are excluded.

## FULL_3R HL

| Group | Closed | TP | SL | Partial + BE | Win % | Loss % | Gross USD | Open |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| M15/M1 T1 | 31 | 7 | 24 | 0 | 22.58 | 77.42 | -125.00 | 0 |
| M15/M1 T2 | 8 | 3 | 5 | 0 | 37.50 | 62.50 | 200.00 | 0 |
| M15/M1 T3 | 4 | 1 | 3 | 0 | 25.00 | 75.00 | 50.00 | 0 |

| Group | Closed | TP | SL | Partial + BE | Win % | Loss % | Gross USD | Open |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 2026-10 | 10 | 2 | 8 | 0 | 20.00 | 80.00 | -75.00 | 0 |
| 2026-11 | 19 | 6 | 13 | 0 | 31.58 | 68.42 | 250.00 | 0 |
| 2026-12 | 14 | 3 | 11 | 0 | 21.43 | 78.57 | -50.00 | 0 |

Gross $125.00; assumed 0.20 cost sensitivity $43.27; 0.50 sensitivity $-79.34.
Final TP rate 25.58%; maximum closed-equity drawdown $325.00.
1 closed trades crossed missing observed price intervals; their gross subtotal is $150.00.

## FULL_3R LH

| Group | Closed | TP | SL | Partial + BE | Win % | Loss % | Gross USD | Open |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| M15/M1 T1 | 31 | 7 | 24 | 0 | 22.58 | 77.42 | -125.00 | 0 |
| M15/M1 T2 | 8 | 3 | 5 | 0 | 37.50 | 62.50 | 200.00 | 0 |
| M15/M1 T3 | 4 | 1 | 3 | 0 | 25.00 | 75.00 | 50.00 | 0 |

| Group | Closed | TP | SL | Partial + BE | Win % | Loss % | Gross USD | Open |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 2026-10 | 10 | 2 | 8 | 0 | 20.00 | 80.00 | -75.00 | 0 |
| 2026-11 | 19 | 6 | 13 | 0 | 31.58 | 68.42 | 250.00 | 0 |
| 2026-12 | 14 | 3 | 11 | 0 | 21.43 | 78.57 | -50.00 | 0 |

Gross $125.00; assumed 0.20 cost sensitivity $43.27; 0.50 sensitivity $-79.34.
Final TP rate 25.58%; maximum closed-equity drawdown $325.00.
1 closed trades crossed missing observed price intervals; their gross subtotal is $150.00.

## HALF_1R_BE HL

| Group | Closed | TP | SL | Partial + BE | Win % | Loss % | Gross USD | Open |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| M15/M1 T1 | 32 | 6 | 17 | 9 | 46.88 | 53.13 | -112.50 | 0 |
| M15/M1 T2 | 8 | 1 | 2 | 5 | 75.00 | 25.00 | 112.50 | 0 |
| M15/M1 T3 | 4 | 1 | 3 | 0 | 25.00 | 75.00 | 0.00 | 0 |

| Group | Closed | TP | SL | Partial + BE | Win % | Loss % | Gross USD | Open |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 2026-10 | 10 | 2 | 4 | 4 | 60.00 | 40.00 | 62.50 | 0 |
| 2026-11 | 20 | 4 | 9 | 7 | 55.00 | 45.00 | 112.50 | 0 |
| 2026-12 | 14 | 2 | 9 | 3 | 35.71 | 64.29 | -175.00 | 0 |

Gross $0.00; assumed 0.20 cost sensitivity $-83.32; 0.50 sensitivity $-208.30.
Final TP rate 18.18%; maximum closed-equity drawdown $312.50.
0 closed trades crossed missing observed price intervals; their gross subtotal is $0.00.

## HALF_1R_BE LH

| Group | Closed | TP | SL | Partial + BE | Win % | Loss % | Gross USD | Open |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| M15/M1 T1 | 32 | 6 | 17 | 9 | 46.88 | 53.13 | -112.50 | 0 |
| M15/M1 T2 | 8 | 1 | 2 | 5 | 75.00 | 25.00 | 112.50 | 0 |
| M15/M1 T3 | 4 | 1 | 3 | 0 | 25.00 | 75.00 | 0.00 | 0 |

| Group | Closed | TP | SL | Partial + BE | Win % | Loss % | Gross USD | Open |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 2026-10 | 10 | 2 | 4 | 4 | 60.00 | 40.00 | 62.50 | 0 |
| 2026-11 | 20 | 4 | 9 | 7 | 55.00 | 45.00 | 112.50 | 0 |
| 2026-12 | 14 | 2 | 9 | 3 | 35.71 | 64.29 | -175.00 | 0 |

Gross $0.00; assumed 0.20 cost sensitivity $-83.32; 0.50 sensitivity $-208.30.
Final TP rate 18.18%; maximum closed-equity drawdown $312.50.
0 closed trades crossed missing observed price intervals; their gross subtotal is $0.00.

## Method and limits

- **createdUTC:** 2026-12-23T04:23:07.396Z
- **source:** reports/gold-zone-market-data-2026-12-23.json
- **sourceSHA256:** 5804c21b194fe105c3f7e7a81184117184bbf260470356a489ad0571e1a7a35a
- **sourceFiles:** {"src/services/goldScalping.ts":"62158732deb3a224ba0e2b7d9050220a7ee4582ed497bb9cfeb05efbad64f1dd","src/services/marketStructure.ts":"02cf000c1f4b2a862aebe7c31472a7589e099ec34a9e49fa8ba49ac654d5cf45","src/services/tradeLevels.ts":"35b882529fafe52b3cb58d0eb788af5b994ea7e602a6736503595432f15752ef","src/services/swingFib.ts":"9f4885cadefc94781b206a93ef78ca22d0b060710bc8bd306566233108da436b","src/services/swingFibConfluence.ts":"236be92a5580a0376db2a0c4f557426899045bf89d00a4b63f5c48f793bac9f6","src/services/dayFib.ts":"011cc2c80f8dfc2b1e795a5ff43f6652ff9298de22124bfd1bb0ea4a60fd358b","src/services/dayFibConfluence.ts":"207cf6200fb570951e5e139b7a470104d803cb9f0f9985f529859e9c8f64c1f4","src/services/zoneConfluence.ts":"c4db741e180666189737e5ea73217b0bdb477912787482a143311824004acecf","src/services/tradingTime.ts":"2062be15f68f3a15ce015fdccd0d4803c973872cf40194baa45c1070c1fde0af"}
- **periodNepal:** 2026-09-23 00:00 inclusive through 2026-12-23 00:00 exclusive (last full Nepal day: December 22)
- **fromUTC:** 2026-09-22T18:15:00.000Z
- **untilExclusiveUTC:** 2026-12-22T18:15:00.000Z
- **selectedRiskUSD:** 50
- **fullRiskUSD:** 50
- **otherZoneRiskUSD:** 25
- **modes:** ["FULL_3R","HALF_1R_BE"]
- **routes:** ["M15/M1"]
- **paths:** ["HL","LH"]
- **riskAllocation:** TJL2, QML grades and ISS L4 use full selected risk; other eligible zones use full risk with numerical Fib confluence, otherwise half. Extreme A+ blocks the higher structural BUY TJL2 and grouped Internal DB when within 50 pips.
- **qualification:** Current production engulfing finder and entry/SL/risk-allocation functions. Closed H1 bias, 60% body, valid zone depth and existing zone opportunity guards. No separate sweep.
- **structure:** Rolling 1500 FULLY CLOSED native bars. Same source/confirmation mappings, higher-timeframe VIP support, structure/Swing/Day/H1-swing Fib as server; no future bars or current completed HTF extrema.
- **firstSignal:** First qualifying signal per zone. Earlier qualifying signals returned by production finder retire later entries. Seven calendar days before study initialize used/first-signal state; portfolios reset flat at study start.
- **portfolio:** M15/M1 route only; one position at a time and one entry per zone. Same-time candidates choose stable zone ID. No outcome-based zone or type selection.
- **replay:** All executions resolved on observed M1 bid OHLC, including H1/M5 entries. Separate monotone O-H-L-C and O-L-H-C scenarios and independent portfolio schedules. Carry across observed price gaps; adverse opening gaps fill stop at opening price. No assumed ticks inside gaps. Gap-exposed outcomes disclosed separately.
- **costs:** Gross USD before measured costs. Separate assumed 0.20 and 0.50 price-unit round-trip cost sensitivities. Fractional lot sizing, fixed dollars, no compounding. No actual spread, commissions, slippage distribution or broker volume-step enforcement.
- **limits:** Core strategy research, not broker-execution replication: historical news calendar, daily-loss cap, live spread/freshness/volatility/repeat-area broker guards are not reconstructed. Current broker UTC offset applied across history; historical DST not independently verified. No profitability filter optimization.
- **sessionsNepal:** [{"startMinute":345,"endMinute":495,"label":"5:45 AM–8:15 AM"},{"startMinute":705,"endMinute":885,"label":"11:45 AM–2:45 PM"},{"startMinute":1065,"endMinute":1245,"label":"5:45 PM–8:45 PM"}]
- **coverage:** {"M1":{"bars":98886,"firstUTC":"2026-09-11T20:10:00.000Z","lastUTC":"2026-12-22T18:14:00.000Z"},"M5":{"bars":34977,"firstUTC":"2026-06-26T11:05:00.000Z","lastUTC":"2026-12-22T18:10:00.000Z"},"M15":{"bars":19992,"firstUTC":"2026-02-18T16:30:00.000Z","lastUTC":"2026-12-22T18:00:00.000Z"},"M30":{"bars":11995,"firstUTC":"2025-12-16T21:00:00.000Z","lastUTC":"2026-12-22T17:30:00.000Z"},"H1":{"bars":14997,"firstUTC":"2024-06-11T11:00:00.000Z","lastUTC":"2026-12-22T17:00:00.000Z"},"H4":{"bars":5999,"firstUTC":"2023-02-07T10:00:00.000Z","lastUTC":"2026-12-22T14:00:00.000Z"},"D":{"bars":1806,"firstUTC":"2019-12-22T22:00:00.000Z","lastUTC":"2026-12-20T22:00:00.000Z"}}

No mode was enabled on the dashboard and no protected source file was edited. The strategy and reports remain separate from actual broker execution.

## Audit and current-rule breakdown

Independent audit passed for 174 scenario trades (both exit choices and both hypothetical candle paths). Source/code hashes, stop/risk/depth calculations, price replays, portfolio exclusivity and summaries reconciled. Neither candle path disagreed on admissions or outcomes. This is an in-sample historical replay, not an untouched forward validation.

One full-3R +$150 trade spans missing observed prices. Removing that trade gives -$25 gross; this omission is a sensitivity check, not a rescheduled portfolio backtest.

### Monthly gross USD (Nepal entry month)

| Month | Full 3R | Half at 1R, remainder 3R |
|---|---:|---:|
| September 23-30 | $0.00 | $0.00 |
| October | $-75.00 | $62.50 |
| November | $250.00 | $112.50 |
| December 1-22 | $-50.00 | $-175.00 |

### ISS Level 4

All three admitted ISS L4 trades used $50 initial risk, including the November 27 trade without Fibonacci confluence. Full 3R: one TP and two SL, +$50 gross; half-at-1R: one partial then entry stop and two SL, -$75 gross. The full-3R winner is the gap-exposed trade disclosed above. Three trades are too few to establish a reliable benefit from the risk change.

Protected production files were read only during this run. The global repository lock check still flags earlier uncommitted protected edits while those sections are locked; this is separate from the successful research audit.
