# 1M Entry: exploratory backtest

Generated 2026-12-17T16:17:23.569Z. Saved XAUUSD data 2026-10-06T18:30:00.000Z to 2026-11-26T01:28:00.000Z.

| Variant | OHLC path | Closed | Unresolved | Gross win rate | Gross R | R at 0.20 cost | R at 0.50 cost | Gross drawdown R |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| m1_exit_at_near_5m | HL | 4 | 1 | 25.0% | -1.40 | -1.57 | -1.83 | 3.00 |
| m1_exit_at_near_5m | LH | 4 | 1 | 25.0% | -1.40 | -1.57 | -1.83 | 3.00 |
| m1_skip_5m_before_3r | HL | 0 | 1 | 0.0% | 0.00 | 0.00 | 0.00 | 0.00 |
| m1_skip_5m_before_3r | LH | 0 | 1 | 0.0% | 0.00 | 0.00 | 0.00 | 0.00 |
| aligned_exit_at_near_5m | HL | 0 | 0 | 0.0% | 0.00 | 0.00 | 0.00 | 0.00 |
| aligned_exit_at_near_5m | LH | 0 | 0 | 0.0% | 0.00 | 0.00 | 0.00 | 0.00 |
| aligned_skip_5m_before_3r | HL | 0 | 0 | 0.0% | 0.00 | 0.00 | 0.00 | 0.00 |
| aligned_skip_5m_before_3r | LH | 0 | 0 | 0.0% | 0.00 | 0.00 | 0.00 | 0.00 |

- **status:** Exploratory research; discretionary rules approximated, no untouched holdout, no live strategy enabled.
- **instrument:** XAUUSD
- **pipSize:** 0.1
- **source:** reports/scalp-obstacle-research-2026-11-26-market-data.json
- **sourceSHA256:** 6ea58b3a9ecc261be13624cb175c63f8e61f007f1445095c40eee460fdfa2df1
- **sourceNote:** Current primary MT5 broker bid candles, read-only export
- **timestampNote:** Saved normalized timestamps; historical export reported brokerClockOffsetSeconds=7200. No second offset applied.
- **dataStart:** 2026-10-06T18:30:00.000Z
- **dataEnd:** 2026-11-26T01:28:00.000Z
- **m1Bars:** 49999
- **firstEligible:** 2026-10-07T20:30:00.000Z
- **lastScanned:** 2026-10-08T05:49:00.000Z
- **window:** 1500
- **structure:** Existing analyzeMarketStructure, last 1500 closed bars per timeframe; M1->M5, M5->M15, M15->H1 confirmation mapping. Rolling-window genesis can change with loaded history.
- **fib:** Active valid A+ native M1 structure zone, own M1 fib50 touched by the two-candle reversal or engulfing sequence; zone active and fib extreme formed before the touch. Confirmation sequence overlaps zone. Engulfing preferred label, not mandatory.
- **confirmation:** Shared existing directional body/wick rule; ordinary route follows previous opposite-color candle. Engulfing T1-T4 uses existing detector. Next contiguous M1 open entry.
- **stop:** Last 60 closed M1 bars; search protective far boundary 30-50 pips from entry. Unfilled three-bar FVG or intact opposite candle displaced beyond its range (OB proxy). Deepest qualifying boundary chosen; nearby deeper wick within 3 pips overrides it. Else deepest wick in range. Fixed 3-pip buffer in this first study. Equal extrema within 1 pip are tagged, not required. Buffer can take total SL beyond 50 pips.
- **target:** Nearest active valid opposing M5 zone of any type, including internal and ISS. Static target selected at entry; not hindsight or future newly formed zones. No known target => no entry.
- **management:** 50% original volume closed at +1R, original SL retained. At +3R close 80% of remaining (=40% original); last 10% original exits at M5 zone. Near M5 zone variant closes remaining there even before 1R/3R; skip variant requires initial M5 target >=3R.
- **alignment:** M1-only study and separate all-three-direction-aligned study; direction agreement was not finalized in conversation.
- **execution:** Two OHLC paths O-H-L-C and O-L-H-C, sequential event levels; gaps past stops fill at open. Neither path is tick-level proof or a strict bound for every possible intrabar path. Missing minute censors open trade. Open/end and gap-censored trades excluded from closed metrics and shown separately.
- **portfolio:** One running position at a time per variant/path. One entry per direction+fib source pivot. Initial risk fixed at 1R per trade, no compounding.
- **costs:** Gross plus 0.20 / 0.50 price-unit round-trip sensitivity per original volume; not measured historical ask/bid spread, commissions or swap. Fractional sizes, no broker lot rounding.

Candidates: 5; differing OHLC-path outcomes: 0.
CSV contains all qualified candidates, including candidates skipped by the single-position portfolio. Use tradeIndices in JSON to identify each portfolio.