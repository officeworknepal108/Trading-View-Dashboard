# Different-color sweep: further research

{"selected":"adxrange","laterNetImproves":false,"laterDrawdownNoWorse":true,"meetsBoth":false,"retainedBaseline":true,"decision":"Keep preserved different-color baseline. No validated improvement established."}

| Single change | Closed HL | TP | Full SL | Partial then SL | Win % | Full gross HL | Full gross LH | Full net at 0.20 HL | Full net at 0.50 HL | Training net 0.20 HL | Later net 0.20 HL |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Preserved different-color sweep | 61 | 27 | 9 | 25 | 44.26% | $513.73 | $524.46 | $430.97 | $306.83 | $292.47 | $138.50 |
| Nearest M5 target at least 0.5R | 51 | 17 | 10 | 24 | 33.33% | $391.51 | $391.51 | $322.70 | $219.48 | $189.55 | $133.15 |
| Nearest M5 target at least 1R | 41 | 12 | 7 | 22 | 29.27% | $418.10 | $418.10 | $362.18 | $278.29 | $159.70 | $202.48 |
| Nearest M5 target at least 1.5R | 31 | 9 | 4 | 18 | 29.03% | $445.59 | $445.59 | $402.14 | $336.96 | $184.63 | $217.51 |
| M5 close on trade side of EMA200 | 21 | 12 | 1 | 8 | 57.14% | $436.33 | $436.33 | $407.58 | $364.47 | $336.34 | $71.24 |
| M5 EMA20/50 agree with trade | 14 | 8 | 1 | 5 | 57.14% | $264.43 | $264.43 | $245.75 | $217.74 | $165.87 | $79.88 |
| M15 close on trade side of EMA50 | 18 | 10 | 1 | 7 | 55.56% | $284.06 | $284.06 | $259.80 | $223.42 | $186.09 | $73.71 |
| M5 ADX14 >=25 and DI direction agrees | 5 | 4 | 0 | 1 | 80.00% | $111.73 | $111.73 | $105.09 | $95.12 | $21.05 | $84.04 |
| M5 ADX14 <25 (reversal regime) | 34 | 16 | 1 | 17 | 47.06% | $645.73 | $656.46 | $598.28 | $527.11 | $465.82 | $132.47 |
| Confirmation range <=2 previous M1 ATR14 | 55 | 22 | 7 | 26 | 40.00% | $331.51 | $342.24 | $255.34 | $141.08 | $98.10 | $157.24 |
| Sweep closes beyond swept candle opposite wick | 33 | 16 | 5 | 12 | 48.48% | $274.04 | $284.77 | $232.03 | $169.02 | $172.06 | $59.97 |
| Include 3-pip buffer in 50% partial trigger | 61 | 28 | 11 | 22 | 45.90% | $468.89 | $468.89 | $386.13 | $261.99 | $324.26 | $61.87 |

## Frozen selection

{
  "frozenUTC": "2026-12-18T05:51:30.970Z",
  "selected": {
    "id": "adxrange",
    "name": "M5 ADX14 <25 (reversal regime)"
  },
  "eligible": [
    "adxrange",
    "buffer"
  ],
  "trainingBaselineNet020": 292.4730884183603,
  "trainingSelectedNet020": 465.8158253851504,
  "trainingOnly": true,
  "warning": "Previously inspected cohort; chronological check is not untouched validation."
}

## Method

- **createdUTC:** 2026-12-18T05:51:30.183Z
- **rules:** [{"id":"baseline","name":"Preserved different-color sweep"},{"id":"target05","name":"Nearest M5 target at least 0.5R","minR":0.5},{"id":"target1","name":"Nearest M5 target at least 1R","minR":1},{"id":"target15","name":"Nearest M5 target at least 1.5R","minR":1.5},{"id":"ema200","name":"M5 close on trade side of EMA200"},{"id":"ema2050","name":"M5 EMA20/50 agree with trade"},{"id":"ema15","name":"M15 close on trade side of EMA50"},{"id":"adxtrend","name":"M5 ADX14 >=25 and DI direction agrees"},{"id":"adxrange","name":"M5 ADX14 <25 (reversal regime)"},{"id":"atr","name":"Confirmation range <=2 previous M1 ATR14"},{"id":"strongClose","name":"Sweep closes beyond swept candle opposite wick"},{"id":"buffer","name":"Include 3-pip buffer in 50% partial trigger","buffer":0.3}]
- **riskUSD:** 50
- **pipSize:** 0.1
- **training:** 2026-09-18 through 2026-10-31 UTC
- **laterCheck:** 2026-11-01 through 2026-12-17 UTC
- **selection:** Training only: at least 12 closed trades; worse-path net at 0.20 price-unit round-trip cost must beat baseline; worst closed drawdown cannot exceed baseline. Rank by worse-path 0.20-cost net, then lower drawdown, then rule id. No rule combinations or parameter retuning. If none qualifies, retain baseline.
- **leakage:** Indicators use only fully closed bars available at entry; prior M1 ATR excludes confirmation candle. Each period starts flat, and history ends at its cutoff. Full-period results computed only AFTER writing frozen selection. This is not untouched validation: all periods were previously viewed when developing the base strategy.
- **preservation:** The accepted different-color sweep remains the baseline. No source/dashboard/MT5 execution changes. All existing depth, body, SL, M5/3R target, sessions and sizing rules preserved except stated single trial.
- **scheduling:** All eligible saved candidates, filtered before portfolio scheduling. One position, one zone entry. Independently reschedule every variant and period for both OHLC paths. Unresolved excluded and disclosed.
- **buffer:** Only buffer trial adds 0.30 price units (3 pips) to raw entry-to-sweep distance for the half-close trigger. Changed stop remains 3 pips beyond sweep wick. Initial SL unchanged.
- **indicators:** Reuse repository bollingerIndicators for Wilder ATR14/ADX14 and SMA-seeded EMA200. SMA-seeded EMA20/50 and Wilder +/-DM direction are calculated on full closed history with no future values.
- **sources:** [{"title":"Fidelity: EMA","url":"https://www.fidelity.com/learning-center/trading-investing/technical-analysis/technical-indicator-guide/ema"},{"title":"Fidelity: ATR","url":"https://www.fidelity.com/learning-center/trading-investing/technical-analysis/technical-indicator-guide/atr"},{"title":"Fidelity: DMI / ADX","url":"https://www.fidelity.com/learning-center/trading-investing/technical-analysis/technical-indicator-guide/dmi"}]
- **limits:** Exploratory small-sample bid-OHLC; fractional position sizing; no measured broker spread, commissions or slippage. 0.20/0.50 price-unit costs are sensitivity assumptions. Current broker UTC offset used historically; past broker DST unverified. Multiple trials inflate chance of apparent improvement; literature explains indicators, not profitability of this strategy.

## Full-period monthly P/L before costs (HL path)

| Rule | September from 18th | October | November | December through 17th |
|---|---:|---:|---:|---:|
| Preserved different-color sweep | $243.82 | $91.63 | $176.59 | $1.68 |
| Nearest M5 target at least 0.5R | $233.26 | $-10.76 | $167.89 | $1.13 |
| Nearest M5 target at least 1R | $212.01 | $-24.98 | $191.63 | $39.44 |
| Nearest M5 target at least 1.5R | $225.72 | $-22.32 | $192.55 | $49.63 |
| M5 close on trade side of EMA200 | $203.90 | $144.49 | $87.87 | $0.06 |
| M5 EMA20/50 agree with trade | $123.49 | $50.16 | $91.15 | $-0.37 |
| M15 close on trade side of EMA50 | $144.91 | $50.16 | $88.93 | $0.06 |
| M5 ADX14 >=25 and DI direction agrees | $22.34 | $0.00 | $8.70 | $80.69 |
| M5 ADX14 <25 (reversal regime) | $271.48 | $221.89 | $160.28 | $-7.92 |
| Confirmation range <=2 previous M1 ATR14 | $179.88 | $-42.25 | $192.20 | $1.68 |
| Sweep closes beyond swept candle opposite wick | $139.81 | $52.61 | $55.21 | $26.41 |
| Include 3-pip buffer in 50% partial trigger | $252.33 | $114.91 | $191.87 | $-90.22 |

Full history is exploratory, not untouched validation. Baseline unchanged; no live deployment.
