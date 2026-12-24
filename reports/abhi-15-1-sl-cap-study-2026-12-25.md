# Abhi 15/1 Stratgy: which maximum SL distance performed best?

**Finding: keep the current 50-pip cap as the more consistent candidate in this sample.** Forty pips had the highest favorable-path cash result, but that advantage disappears when the other possible M1 high/low order is tested. This is not proof of the best future/live setting.

XAUUSD, September 23?December 22, 2026 (Nepal dates). The current setup-range extreme wick + 5-pip buffer is fixed. Only the maximum entry-to-SL distance changes; a tighter cap moves the limit entry rather than pulling SL inside the wick. H1 MAIN direction and existing M15/M1 entry and exit rules are otherwise unchanged.

## Both tested intrabar price orders

A = open ? high ? low ? close. B = open ? low ? high ? close. M1 OHLC alone does not establish which occurred in an ambiguous minute. These are two simulated paths, not tick reconstruction or guaranteed true-outcome bounds.

| Maximum SL | Closed trades A/B | TP2 wins A/B | SL losses A/B | RF neutral A/B | Cash A | Cash B | Closed cash drawdown A/B |
|---|---:|---:|---:|---:|---:|---:|---:|
| 20 pips | 11/11 | 1/0 | 4/5 | 6/6 | $195.35 | $-17.50 | $75.00/$75.00 |
| 30 pips | 12/12 | 2/1 | 4/5 | 6/6 | $326.63 | $130.57 | $100.00/$100.00 |
| 40 pips | 12/12 | 4/3 | 3/3 | 5/6 | $539.10 | $371.77 | $50.00/$50.00 |
| 50 pips | 10/10 | 3/3 | 2/2 | 5/5 | $520.45 | $520.45 | $50.00/$50.00 |
| 60 pips | 10/10 | 3/3 | 2/2 | 5/5 | $494.37 | $494.37 | $50.00/$50.00 |
| 80 pips | 10/10 | 3/3 | 2/2 | 5/5 | $490.71 | $490.71 | $50.00/$50.00 |
| 100 pips | 10/10 | 3/3 | 2/2 | 5/5 | $490.71 | $490.71 | $50.00/$50.00 |
| Natural / no cap | 10/10 | 3/3 | 2/2 | 5/5 | $490.71 | $490.71 | $50.00/$50.00 |

The 50-pip cap returns **$520.45 in both tested orders**, with **3 TP2 wins, 2 full SL losses and 5 RF/neutral exits**. Forty pips returns **$371.77?$539.10** across those two orders: $18.65 better than 50 in the favorable case, but $148.68 worse in the other.

RF is neither win nor loss. Cash figures retain actual modeled partial proceeds from the existing staged-exit rules. Fixed $50 full / $25 half setup risk, no compounding, before actual spreads, commissions, slippage and lot-step constraints.

## Cost and concentration checks

| Cap | After assumed 0.20 price-unit round-trip cost A/B | Cash excluding largest winning trade A/B |
|---|---:|---:|
| 20 pips | $147.85/$-65.00 | $-50.00/$-87.50 |
| 30 pips | $289.75/$93.68 | $143.07/$-42.50 |
| 40 pips | $511.20/$343.88 | $346.77/$219.10 |
| 50 pips | $498.99/$498.99 | $354.59/$354.59 |
| 60 pips | $474.13/$474.13 | $346.15/$346.15 |
| 80 pips | $470.54/$470.54 | $346.15/$346.15 |
| 100 pips | $470.54/$470.54 | $346.15/$346.15 |
| Natural / no cap | $470.54/$470.54 | $346.15/$346.15 |

The assumed cost is a sensitivity, not a measured broker cost. Excluding the largest winner is a ledger concentration diagnostic, not a rescheduled strategy.

## Audit and practical interpretation

- The 50-pip control exactly reproduces all 11 approved candidates and 10 completed trades from the implemented rule.
- Independent numerical audit checks 103 qualified candidate records and 380 replayed scenario rows, including targets, range wicks, entry caps, cash sizing, fill/exit ordering and RF classification. These repeated scenario rows are not independent trades.
- Observed-bars and strict-gap scenarios agree for each tested price order; no filled outcomes remain unresolved.
- Only 10?12 completed trades per variant, eight tested choices, and previously examined historical data. No independent holdout.
- No live settings or protected strategy source changed; code remains at 50 pips.

## Detailed O-H-L-C scenario only

The following original scan summary is favorable-path A only. Use the two-path comparison above when judging the caps.

XAUUSD, September 23–December 22, 2026 (Nepal dates). Current-visit extreme wick + 5-pip buffer stays fixed. Vary maximum total entry-to-SL distance, not the wick buffer. Actual SL may be less than the cap. H1 MAIN direction and all other strategy rules are unchanged.

| Maximum SL | Closed | TP2 wins | SL losses | RF neutral | Unfilled | Gross cash | Assumed 0.20 cost | Closed drawdown | Without largest winner |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 20 pips | 11 | 1 | 4 | 6 | 5 | $195.35 | $147.85 | $75.00 | $-50.00 |
| 30 pips | 12 | 2 | 4 | 6 | 3 | $326.63 | $289.75 | $100.00 | $143.07 |
| 40 pips | 12 | 4 | 3 | 5 | 2 | $539.10 | $511.20 | $50.00 | $346.77 |
| 50 pips | 10 | 3 | 2 | 5 | 0 | $520.45 | $498.99 | $50.00 | $354.59 |
| 60 pips | 10 | 3 | 2 | 5 | 0 | $494.37 | $474.13 | $50.00 | $346.15 |
| 80 pips | 10 | 3 | 2 | 5 | 0 | $490.71 | $470.54 | $50.00 | $346.15 |
| 100 pips | 10 | 3 | 2 | 5 | 0 | $490.71 | $470.54 | $50.00 | $346.15 |
| Natural / no cap | 10 | 3 | 2 | 5 | 0 | $490.71 | $470.54 | $50.00 | $346.15 |

Highest observed gross: CAP_40, $539.10. This is an exploratory historical ranking, not proof of an optimal future/live setting.

RF is neutral in win/loss counts. Cash proceeds retain the existing partial-exit management. Fixed $50 full / $25 half initial risk, fractional lot sizing, no compounding, before actual trading costs. The cost column uses an assumed round-trip 0.20 Gold-price-unit charge, not measured costs. Drawdown is closed cash flow only.

## Entry-cohort consistency

| Cap | Sep 23–Nov 22 trades | Early cash | Nov 23–Dec 22 trades | Late cash |
|---|---:|---:|---:|---:|
| CAP_20 | 5 | $207.85 | 6 | $-12.50 |
| CAP_30 | 5 | $344.13 | 7 | $-17.50 |
| CAP_40 | 5 | $284.98 | 7 | $254.12 |
| CAP_50 | 5 | $252.09 | 5 | $268.36 |
| CAP_60 | 5 | $243.65 | 5 | $250.72 |
| CAP_80 | 5 | $243.65 | 5 | $247.05 |
| CAP_100 | 5 | $243.65 | 5 | $247.05 |
| NO_CAP | 5 | $243.65 | 5 | $247.05 |

Both periods were already examined in earlier research. This split is a stability check, not an independent holdout. New entries, targets, fills, outcome timing and portfolio reservations are recalculated for each cap.

## Audit and limits

- The 50-pip control exactly reproduces the approved implemented wick-stop backtest.
- All variants use the production wick-range function with only confirmation-time prices. No future extreme and no missing candle reconstruction.
- Both M1 OHLC paths and both observed/strict-gap policies are retained in JSON. Unknown outcomes and missed fills are not silently counted as wins.
- Comparing eight variants on a small, reused historical sample creates selection risk. No live setting is changed.
