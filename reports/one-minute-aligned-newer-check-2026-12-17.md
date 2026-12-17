# Aligned 1M Entry: fixed newer-data check

The fixed 60% body filter did not meet all improvement criteria in the newer check; improvement remains unconfirmed.

| Period | Rule | Closed | Gross win rate | Gross wins/losses/flat | Gross R | R at 0.20 cost | R at 0.50 cost | 0.20-cost drawdown R | Unresolved |
|---|---|---|---|---|---|---|---|---|---|
| Original Oct–Nov sample | Original aligned entries | 53 | 49.1% | 26 / 21 / 6 | +5.44 | +3.18 | -0.21 | 4.24 | 2 |
| Original Oct–Nov sample | Aligned + confirmation body >=60% | 33 | 51.5% | 17 / 12 / 4 | +8.20 | +6.82 | +4.75 | 4.19 | 1 |
| Newer Nov 26–Dec 17 check | Original aligned entries | 24 | 25.0% | 6 / 12 / 6 | -5.56 | -6.62 | -8.21 | 8.48 | 0 |
| Newer Nov 26–Dec 17 check | Aligned + confirmation body >=60% | 18 | 27.8% | 5 / 11 / 2 | -6.41 | -7.20 | -8.38 | 8.66 | 0 |

October-only winner was frozen before reading newer history. No threshold changes or newer-period reselection.

Small sample; single instrument and one fixed historical extension. Positive results do not prove repeatability.
Same original approximate FVG/OB-proxy, SL lookback, 3-pip buffer, fixed nearest all-type M5 target, partial-close and OHLC-path assumptions.
Rolling 1500-bar structure windows depend on loaded history; the newer archive begins later, so it is a new-cohort replay, not an exact continuation of the old account.
No pre-existing position at start. Open/history-gap positions excluded and disclosed. Cost sensitivities are not measured execution fees.
The earlier November check did not improve total 0.20-cost R versus its baseline; report both periods rather than replacing that result.