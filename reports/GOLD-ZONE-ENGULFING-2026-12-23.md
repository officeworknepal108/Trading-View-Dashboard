# Gold zone engulfing strategy — December 23, 2026

Implemented in the existing Gold SCALPING / ENGULFING routes:

| Zone | Confirmation | Initial SL buffer |
|---|---|---|
| M15 | M1 T1, T2 or T3 | 5 pips |
| H1 | M5 T1, T2 or T3 | 8 pips |

Direction must agree with fully closed H1 market structure at entry. Neutral
direction is excluded. No separate sweep is required. The existing engulfing
pattern definitions remain, including the geometry intrinsic to T2/T3.

Valid zones under 60 pips require contact. Zones at least 60 pips wide require
midpoint or deeper within the qualifying pattern. The final confirmation body
must be at least 60% of its range and pass the directional-wick check. Enter
at the next contiguous confirmation-timeframe candle's open; do not substitute
a capped limit entry. SL is beyond the complete pattern's lowest wick for BUY
or highest wick for SELL. One Gold pip is 0.10 in this codebase.

TJL2, QML, QML A+ and QML A++ use 100% of selected scalping risk. Other eligible
zones use 100% only with valid numerical Fibonacci confluence on that zone;
otherwise they use 50%. An inherent DB/DT or major-liquidity label alone does
not establish Fibonacci confluence. Other/internal names follow the other-zone
rule. Broker lot size uses the allocated cash risk and actual stop distance.

Only the first qualifying type may enter each zone. A used zone cannot enter
again after closure. Both routes share one position slot for the connected
account/symbol; the broker also checks existing positions/orders. Existing
Nepal entry sessions apply: 05:45–08:15, 11:45–14:45, 17:45–20:45.

## Exit selection

The user has not yet specified the replacement for the former sweep-based
partial exit. No exit option is selected by default. In Scalping routes,
"Zone engulfing exits" offers:

- Full position at original 3R with original SL.
- Close 50% at 1R, move remaining SL to actual entry, and hold the remainder
  to original 3R. Broker volume must allow an exact half close. Failed SL
  modification is retried without closing another half or widening the SL.

New route entries wait until an exit option is selected. This setting is shared
across dashboard terminal profiles. Signals freeze their selected exit mode
and risk multiplier; the server scanner owns qualification. These trades do
not use the older opposing-Fibonacci exit manager.

Chart outcomes compare high-first and low-first OHLC paths. Conflicting order
is marked uncertain, and missing bars or unfinished candles do not establish
completed profits. Full-3R TP is +3R; half-at-1R plus remainder-at-3R is +2R;
half-at-1R followed by an entry-price stop is +0.5R before costs.

This revision has functional/regression tests, not a new profitability
backtest. December 18 sweep-study results describe the old strategy and do
not apply to this revised engulfing strategy. Existing CHoCH route buffers
remain 5 pips; other strategy exit behavior is retained.
