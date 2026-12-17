# 1M Entry: exploratory backtest

Generated 2026-12-17T16:39:56.925Z. Saved XAUUSD data 2026-10-28T05:59:00.000Z to 2026-12-17T16:36:00.000Z.

| Variant | OHLC path | Closed | Unresolved | Gross win rate | Gross R | R at 0.20 cost | R at 0.50 cost | Gross drawdown R |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| m1_exit_at_near_5m | HL | 87 | 1 | 40.2% | -0.76 | -4.63 | -10.44 | 8.77 |
| m1_exit_at_near_5m | LH | 87 | 1 | 41.4% | 0.72 | -3.16 | -8.97 | 7.43 |
| m1_skip_5m_before_3r | HL | 28 | 0 | 25.0% | 0.45 | -0.85 | -2.80 | 3.30 |
| m1_skip_5m_before_3r | LH | 28 | 0 | 25.0% | 0.45 | -0.85 | -2.80 | 3.30 |
| aligned_exit_at_near_5m | HL | 24 | 0 | 25.0% | -5.56 | -6.62 | -8.21 | 7.58 |
| aligned_exit_at_near_5m | LH | 24 | 0 | 25.0% | -5.56 | -6.62 | -8.21 | 7.58 |
| aligned_skip_5m_before_3r | HL | 8 | 0 | 12.5% | -2.40 | -2.78 | -3.36 | 2.40 |
| aligned_skip_5m_before_3r | LH | 8 | 0 | 12.5% | -2.40 | -2.78 | -3.36 | 2.40 |

- **status:** Exploratory research; discretionary rules approximated, no untouched holdout, no live strategy enabled.
- **instrument:** XAUUSD
- **pipSize:** 0.1
- **source:** reports/one-minute-entry-newer-market-data-2026-12-17.json
- **sourceSHA256:** c69fded924f3573199b9ad38025489ff973091a5d67a10ee0520b3c9c861363e
- **sourceNote:** Read-only XAUUSD bid history from already-running primary MT5 terminal; no orders or account data.
- **timestampNote:** Saved normalized timestamps; historical export reported brokerClockOffsetSeconds=7200. No second offset applied.
- **dataStart:** 2026-10-28T05:59:00.000Z
- **dataEnd:** 2026-12-17T16:36:00.000Z
- **m1Bars:** 49999
- **firstEligible:** 2026-11-26T01:28:00.000Z
- **lastScanned:** 2026-12-17T16:34:00.000Z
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

Candidates: 185; differing OHLC-path outcomes: 1.
CSV contains all qualified candidates, including candidates skipped by the single-position portfolio. Use tradeIndices in JSON to identify each portfolio.