# 1M trading-hours study: target fallback below 1R

Fixed initial risk $50 per trade. Only sub-1R nearest targets are replaced; all other targets and management stay unchanged. These are exploratory results on previously inspected data.

| Cohort | Policy | OHLC path | Closed | Wins/losses/flat | Win rate | Gross USD | USD at 0.20 cost | Gross drawdown USD | Unresolved |
|---|---|---|---:|---|---:|---:|---:|---:|---:|
| original | baseline | hl | 16 | 9/5/2 | 56.3% | 325.29 | 290.67 | 50.00 | 0 |
| original | baseline | lh | 16 | 9/5/2 | 56.3% | 325.29 | 290.67 | 50.00 | 0 |
| original | fixed3R | hl | 16 | 7/5/4 | 43.8% | 351.85 | 317.24 | 50.00 | 0 |
| original | fixed3R | lh | 16 | 7/5/4 | 43.8% | 351.85 | 317.24 | 50.00 | 0 |
| original | nextZone | hl | 16 | 8/5/3 | 50.0% | 356.55 | 321.93 | 50.00 | 0 |
| original | nextZone | lh | 16 | 8/5/3 | 50.0% | 356.55 | 321.93 | 50.00 | 0 |
| newer | baseline | hl | 12 | 5/6/1 | 41.7% | -38.56 | -64.13 | 200.00 | 0 |
| newer | baseline | lh | 12 | 5/6/1 | 41.7% | -38.56 | -64.13 | 200.00 | 0 |
| newer | fixed3R | hl | 11 | 4/6/1 | 36.4% | 37.42 | 13.80 | 200.00 | 0 |
| newer | fixed3R | lh | 11 | 4/6/1 | 36.4% | 37.42 | 13.80 | 200.00 | 0 |
| newer | nextZone | hl | 12 | 5/6/1 | 41.7% | 58.21 | 32.64 | 200.00 | 0 |
| newer | nextZone | lh | 12 | 5/6/1 | 41.7% | 58.21 | 32.64 | 200.00 | 0 |

| Cohort | Month (Nepal) | Policy | Closed | TP | Partial profit then SL | Full SL | RF | Win rate | Profit USD | Loss USD | Net USD | USD at 0.20 cost | Unresolved |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| original | 2026-10 | baseline | 7 | 3 | 1 | 2 | 1 | 57.1% | 187.92 | -100.00 | 87.92 | 72.63 | 0 |
| original | 2026-11 | baseline | 9 | 4 | 1 | 3 | 1 | 55.6% | 387.36 | -150.00 | 237.36 | 218.04 | 0 |
| original | 2026-10 | fixed3R | 7 | 2 | 1 | 2 | 2 | 42.9% | 256.47 | -100.00 | 156.47 | 141.18 | 0 |
| original | 2026-11 | fixed3R | 9 | 3 | 1 | 3 | 2 | 44.4% | 345.38 | -150.00 | 195.38 | 176.05 | 0 |
| original | 2026-10 | nextZone | 7 | 3 | 1 | 2 | 1 | 57.1% | 261.17 | -100.00 | 161.17 | 145.88 | 0 |
| original | 2026-11 | nextZone | 9 | 3 | 1 | 3 | 2 | 44.4% | 345.38 | -150.00 | 195.38 | 176.05 | 0 |
| newer | 2026-11 | baseline | 2 | 0 | 0 | 2 | 0 | 0.0% | 0.00 | -100.00 | -100.00 | -103.83 | 0 |
| newer | 2026-12 | baseline | 10 | 4 | 1 | 4 | 1 | 50.0% | 261.44 | -200.00 | 61.44 | 39.70 | 0 |
| newer | 2026-11 | fixed3R | 2 | 0 | 0 | 2 | 0 | 0.0% | 0.00 | -100.00 | -100.00 | -103.83 | 0 |
| newer | 2026-12 | fixed3R | 9 | 3 | 1 | 4 | 1 | 44.4% | 337.42 | -200.00 | 137.42 | 117.63 | 0 |
| newer | 2026-11 | nextZone | 2 | 0 | 0 | 2 | 0 | 0.0% | 0.00 | -100.00 | -100.00 | -103.83 | 0 |
| newer | 2026-12 | nextZone | 10 | 4 | 1 | 4 | 1 | 50.0% | 358.21 | -200.00 | 158.21 | 136.47 | 0 |

- **createdUTC:** 2026-12-17T17:03:54.732Z
- **initialRiskUSD:** 50
- **policies:** {"baseline":"Nearest opposing M5 zone, unchanged.","fixed3R":"Only when nearest opposing M5 target is below 1R, replace final target with 3R. Otherwise keep original target.","nextZone":"Only when nearest opposing M5 target is below 1R, select the nearest entry-time opposing M5 zone at least 1R away. Skip if none exists."}
- **preserved:** All-three alignment, body>=60%, existing Nepal entry hours, next-open entry, original SL, half closed at 1R and 80% of remaining at 3R. Fixed 3R final exit therefore pays 2R total with these partials, not 3R.
- **cutoff:** Reconstruct M5 from last 1500 bars fully closed at entry time. Use all active valid opposing types; retain original confirmation mapping M5->M15. Never use later zones.
- **portfolio:** Reschedule all eligible saved candidates per policy/path, one position and one fib-source entry. Longer holding can block later entries. No entry outside trading hours; no forced session-end exit.
- **evaluation:** Report all policies on original and newer cohorts. Both periods already inspected; exploratory comparison, no untouched holdout or policy selection from this run.
- **limits:** Same bid-OHLC two-path replay, approximate SL/OB, fractional volume, gap censoring, static target and assumed costs as original. Ignoring a nearby zone as TP does not remove its price-rejection risk.

Validation: baseline portfolio IDs, target levels and exact returns reproduced; alternative M5 zones reconstructed using entry-time closed history only; 3R partial-exit payout verified. JSON includes both paths, every candidate alternative and all unresolved outcomes.