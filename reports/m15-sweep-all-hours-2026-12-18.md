# 15 Min Sweep Entry: three-month offline backtest

Period: 2026-09-18T00:00:00.000Z to 2026-12-18T00:00:00.000Z (exclusive). XAUUSD. Initial risk $50/trade.

| Candle path | Closed | TP | Full SL | Partial then SL | Win % | Gross profit | Gross loss | Net | Max closed drawdown | Unresolved |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| HL | 230 | 89 | 80 | 61 | 38.70% | $3259.18 | $-4063.46 | $-804.28 | $985.56 | 12 |
| LH | 229 | 90 | 80 | 59 | 39.30% | $3339.92 | $-4061.26 | $-721.34 | $985.56 | 12 |

Shared entries with differing outcomes: 1/241. Path-dependent admissions: HL 1, LH 0.

## Frozen study rules

- **name:** 15 Min Sweep Entry
- **createdUTC:** 2026-12-18T06:10:47.397Z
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
- **sessionsNepal:** []
- **sessionPolicy:** All available market hours; no session filter or forced session-end close.
- **structure:** Rolling last 1500 fully closed bars per timeframe. M15->H1 confirmation mapping; M5->M15. No forming higher-timeframe candles.
- **portfolio:** One position at a time; one admitted entry per M15 zone (direction/name/start/bounds). Overlapping setups choose most recently activated zone, then nearest zone, then sweep before engulfing. Separate HL/LH schedules.
- **replay:** Two hypothetical monotone OHLC paths O-H-L-C and O-L-H-C. Missing M1 minute stops simulation as HISTORY GAP, including session/weekend boundaries. Unresolved excluded from closed statistics.
- **costs:** Gross bid-OHLC, fractional sizing, $50 initial risk (not fixed lots). Separate 0.20/0.50 price-unit round-trip cost sensitivities, not measured broker fees. Gaps can exceed initial $50 loss.
- **limitations:** Exploratory first formalization of examples, not untouched validation. No spread/tick order/commission/volume-step model. Swing proxy and sweep-reference scope are mechanical approximations of discretionary drawings. Current broker UTC offset applied across history; historical broker DST changes are not independently verified and could change session filtering.

## Monthly results (Nepal entry month)

| Path | Month | Closed | TP | Full SL | Partial then SL | Win % | Net USD | Unresolved |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| HL | 2026-09 | 28 | 12 | 10 | 6 | 42.86% | $-36.58 | 1 |
| HL | 2026-10 | 80 | 30 | 28 | 22 | 37.50% | $-560.25 | 4 |
| HL | 2026-11 | 55 | 21 | 19 | 15 | 38.18% | $9.29 | 1 |
| HL | 2026-12 | 67 | 26 | 23 | 18 | 38.81% | $-216.74 | 6 |
| LH | 2026-09 | 28 | 12 | 10 | 6 | 42.86% | $-36.58 | 1 |
| LH | 2026-10 | 80 | 30 | 28 | 22 | 37.50% | $-560.25 | 4 |
| LH | 2026-11 | 55 | 21 | 19 | 15 | 38.18% | $9.29 | 1 |
| LH | 2026-12 | 66 | 27 | 23 | 16 | 40.91% | $-133.81 | 6 |

Unresolved positions are excluded from closed P/L and win percentage. Flat trades remain in denominator. Partial then SL may lose a small amount because the changed SL includes a 3-pip buffer. No production code changed.
