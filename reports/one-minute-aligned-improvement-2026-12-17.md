# Improving aligned 1M Entry

The October-selected filter did not establish an improvement in the November check. Keep the result exploratory.

Selected using October: **Confirmation body at least 60% of range**.

| Version | Period | Closed | Gross wins / losses / flat | Gross R | R at 0.20 cost | R at 0.50 cost | 0.20-cost drawdown R | Unresolved |
|---|---|---|---|---|---|---|---|---|
| Original aligned entries | October selection | 27 | 13 / 11 / 3 | -0.75 | -1.92 | -3.66 | 3.22 | 0 |
| Original aligned entries | November later check | 26 | 13 / 10 / 3 | +6.19 | +5.10 | +3.45 | 4.24 | 2 |
| Original aligned entries | Whole sample | 53 | 26 / 21 / 6 | +5.44 | +3.18 | -0.21 | 4.24 | 2 |
| Confirmation body at least 60% of range | October selection | 14 | 7 / 4 / 3 | +2.68 | +2.08 | +1.17 | 2.16 | 0 |
| Confirmation body at least 60% of range | November later check | 19 | 10 / 8 / 1 | +5.53 | +4.75 | +3.58 | 4.19 | 1 |
| Confirmation body at least 60% of range | Whole sample | 33 | 17 / 12 / 4 | +8.20 | +6.82 | +4.75 | 4.19 | 1 |

October comparison:
[
  [
    "Original aligned entries",
    27,
    "-1.92",
    "-3.66",
    "Yes",
    ""
  ],
  [
    "5M target at least 0.5R away",
    22,
    "-0.76",
    "-2.23",
    "Yes",
    ""
  ],
  [
    "5M target at least 1R away",
    17,
    "-2.32",
    "-3.45",
    "Yes",
    ""
  ],
  [
    "5M target at least 1.5R away",
    12,
    "-0.13",
    "-0.92",
    "Too few trades",
    ""
  ],
  [
    "5M target at least 2R away",
    7,
    "+2.61",
    "+2.17",
    "Too few trades",
    ""
  ],
  [
    "5M target at least 3R away",
    3,
    "+1.48",
    "+1.30",
    "Too few trades",
    ""
  ],
  [
    "Require current/prior candle sweep",
    27,
    "-3.52",
    "-5.26",
    "Yes",
    ""
  ],
  [
    "Confirmation body at least 50% of range",
    18,
    "+0.43",
    "-0.72",
    "Yes",
    ""
  ],
  [
    "Confirmation body at least 60% of range",
    14,
    "+2.08",
    "+1.17",
    "Yes",
    "SELECTED"
  ],
  [
    "Confirmation close in directional outer 25%",
    23,
    "+1.20",
    "-0.31",
    "Yes",
    ""
  ],
  [
    "Require equal-high/low SL reference",
    12,
    "-3.34",
    "-4.09",
    "Too few trades",
    ""
  ],
  [
    "Require FVG or order-block-proxy SL reference",
    18,
    "-4.46",
    "-5.65",
    "Yes",
    ""
  ],
  [
    "Engulfing confirmation only (comparison)",
    19,
    "-1.25",
    "-2.47",
    "Yes",
    ""
  ],
  [
    "At least 1R room + sweep",
    17,
    "-3.92",
    "-5.05",
    "Yes",
    ""
  ],
  [
    "At least 1R room + body at least 50%",
    11,
    "-0.56",
    "-1.27",
    "Too few trades",
    ""
  ],
  [
    "At least 1R room + equal-high/low SL reference",
    8,
    "-3.82",
    "-4.33",
    "Too few trades",
    ""
  ],
  [
    "At least 1R room + FVG/order-block-proxy SL",
    12,
    "-5.90",
    "-6.70",
    "Too few trades",
    ""
  ]
]

A later-period check on previously inspected historical data; results do not establish a repeatable edge. Entry filters are conditional on the original approximate SL/OB and target model. Not live enabled.