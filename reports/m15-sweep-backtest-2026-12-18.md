# 15 Min Sweep Entry: three-month offline backtest

Period: 2026-09-18T00:00:00.000Z to 2026-12-18T00:00:00.000Z (exclusive). XAUUSD. Initial risk $50/trade.

| Candle path | Closed | TP | Full SL | Partial then SL | Win % | Gross profit | Gross loss | Net | Max closed drawdown | Unresolved |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| HL | 130 | 45 | 43 | 42 | 34.62% | $1966.32 | $-2194.42 | $-228.10 | $489.71 | 1 |
| LH | 130 | 45 | 43 | 42 | 34.62% | $1966.32 | $-2194.42 | $-228.10 | $489.71 | 1 |

Shared entries with differing outcomes: 0/131. Path-dependent admissions: HL 0, LH 0.

## Frozen study rules

- **name:** 15 Min Sweep Entry
- **createdUTC:** 2026-12-18T05:41:54.208Z
- **fromUTC:** 2026-09-18T00:00:00.000Z
- **untilExclusiveUTC:** 2026-12-18T00:00:00.000Z
- **riskUSD:** 50
- **pipSize:** 0.1
- **maximumMovePips:** 60
- **source:** reports/m15-sweep-market-data-2026-12-18.json
- **sourceSHA256:** a1d4b100f0b338c52dee93f0e8ff7c419b14d5cd3634f11049677bd06818a79c
- **priceSource:** Read-only XAUUSD bid OHLC from primary MT5 terminal; no account or order data.
- **brokerClockOffsetSeconds:** 7200
- **confirmation:** Closed M1 direction-matching candle, body >=60% of range and existing directional-wick strength rule. Next contiguous M1 open entry.
- **zone:** All active valid tradeable M15 structure types, including supply/demand and internal types. No M1/M5/M15 trend-alignment or M1 Fibonacci gate.
- **zoneDepth:** Under 60 pips: any zone overlap. At least 60 pips: overlap at or deeper than zone midpoint. Hidden midpoint; no fib-level gate.
- **sweep:** Strictly take a prior still-unswept opposite-to-trade candle extreme. Different-color directional sweep closes back inside the reference level and confirms itself. Same-color adverse sweep waits for a strong directional close beyond its full opposite wick; discard after a newer adverse extreme.
- **referenceScope:** Only the last 1500 contiguous M1 bars may supply sweep references/pending confirmations. The swept reference and sweep must both be after zone activation/confirmation.
- **engulfing:** Existing T1/T2/T3 geometry, with T4 disabled for this study. T1 sweep optional; T2/T3 use their middle sweep wick. Without sweep, use FIRST pattern candle wick, per user.
- **move:** Latest confirmed M1 swing low for BUY / high for SELL. Strict higher lows/lower highs on both sides. Maximum favorable wick excursion from that swing through confirmation <=60 pips. No future swing information.
- **initialSL:** 50 pips beyond confirmation low for BUY / high for SELL; not 50 pips from entry.
- **partial:** Close 50% at favorable movement equal to entry-to-reference-wick distance, WITHOUT buffer in trigger.
- **changedSL:** After partial, tighten to reference wick plus 3 adverse pips; never widen initial SL. This is not necessarily exact breakeven.
- **final:** Nearest active valid opposing M5 zone known at entry, or 3R of original risk, whichever is reached first. No zone at entry means skip. No minimum target R.
- **sessionsNepal:** [{"startMinute":345,"endMinute":495,"label":"5:45 AM–8:15 AM"},{"startMinute":705,"endMinute":885,"label":"11:45 AM–2:45 PM"},{"startMinute":1065,"endMinute":1245,"label":"5:45 PM–8:45 PM"}]
- **sessionPolicy:** Entries only during existing Nepal sessions; no forced end-of-session close.
- **structure:** Rolling last 1500 fully closed bars per timeframe. M15->H1 confirmation mapping; M5->M15. No forming higher-timeframe candles.
- **portfolio:** One position at a time; one admitted entry per M15 zone (direction/name/start/bounds). Overlapping setups choose most recently activated zone, then nearest zone, then sweep before engulfing. Separate HL/LH schedules.
- **replay:** Two hypothetical monotone OHLC paths O-H-L-C and O-L-H-C. Missing M1 minute stops simulation as HISTORY GAP, including session/weekend boundaries. Unresolved excluded from closed statistics.
- **costs:** Gross bid-OHLC, fractional sizing, $50 initial risk (not fixed lots). Separate 0.20/0.50 price-unit round-trip cost sensitivities, not measured broker fees. Gaps can exceed initial $50 loss.
- **limitations:** Exploratory first formalization of examples, not untouched validation. No spread/tick order/commission/volume-step model. Swing proxy and sweep-reference scope are mechanical approximations of discretionary drawings. Current broker UTC offset applied across history; historical broker DST changes are not independently verified and could change session filtering.

## Monthly results (Nepal entry month)

| Path | Month | Closed | TP | Full SL | Partial then SL | Win % | Net USD | Unresolved |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| HL | 2026-09 | 18 | 6 | 8 | 4 | 33.33% | $-125.70 | 0 |
| HL | 2026-10 | 44 | 14 | 15 | 15 | 31.82% | $-348.97 | 1 |
| HL | 2026-11 | 33 | 11 | 9 | 13 | 33.33% | $150.33 | 0 |
| HL | 2026-12 | 35 | 14 | 11 | 10 | 40.00% | $96.24 | 0 |
| LH | 2026-09 | 18 | 6 | 8 | 4 | 33.33% | $-125.70 | 0 |
| LH | 2026-10 | 44 | 14 | 15 | 15 | 31.82% | $-348.97 | 1 |
| LH | 2026-11 | 33 | 11 | 9 | 13 | 33.33% | $150.33 | 0 |
| LH | 2026-12 | 35 | 14 | 11 | 10 | 40.00% | $96.24 | 0 |

Unresolved positions are excluded from closed P/L and win percentage. Flat trades remain in denominator. Partial then SL may lose a small amount because the changed SL includes a 3-pip buffer. No production code changed.
