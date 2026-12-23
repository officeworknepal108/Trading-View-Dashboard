# Gold zone engulfing strategy - current agreed rules, December 23, 2026

- H1 market structure supplies BUY/bullish or SELL/bearish direction; candle color is not the direction rule. Structure is calculated without unfinished H1 information.
- M15 zones use M1 T1/T2/T3 confirmation, with a 5-pip whole-pattern SL buffer. H1 zones use M5 confirmation and an 8-pip buffer. A Gold pip is 0.10 price units.
- Active valid H1 zones take priority over overlapping M15 zones, even while waiting for M5 confirmation. There is no M1 fallback in that area.
- Under 60-pip zones need pattern overlap; zones at least 60 pips wide need midpoint-or-deeper contact. Confirmation body must be at least 60% with the directional-wick check. No separate sweep is mandatory for T1; T2/T3 retain their intrinsic sweep geometry.
- Same-direction structural TJL2 pairs within 50 pips select the lower BUY or higher SELL. Only structural TJL2 IDs are blocked; internal DB/DT eligibility is independent.
- Both entry routes cap planned entry-to-SL distance at 50 pips. Enter at next consecutive confirmation-timeframe opening if within the cap; otherwise place a limit 50 pips from the unchanged pattern stop.
- Freeze the nearest active valid opposing zone from the traded zone timeframe at planning. Its facing edge is TP2. No target or less than 3R space means skip; never substitute a farther zone.
- Close 50% at actual-entry 3R and the remainder at TP2. Keep the original SL throughout. An opposing target exactly at 3R closes the whole position. New signals use HALF_3R_ZONE; the former choices remain only to manage old recorded trades correctly.
- Pending orders cancel if TP2 is reached before a fill, outside Nepal entry sessions, or under the existing pending-expiry controls. Ambiguous candle ordering is not treated as an executable or profitable chart result.
- Nepal entry sessions: 05:45-08:15, 11:45-14:45, 17:45-20:45. Existing positions continue after session end.
- TJL2, QML/QML A+/QML A++, and ISS L4 use 100% of selected scalping risk. Other eligible zones, including internal names and ISS L3, use 100% with numerical Fib confluence, otherwise 50%. Lot sizing uses allocated cash risk and actual stop distance.
- One used zone cannot enter again. M15/M1 and H1/M5 share one connected-account/symbol position/order slot. Existing broker risk, spread and execution checks remain.

This revision changes strategy behavior. Earlier saved backtests predate this entry/exit/overlap revision and do not measure its profitability. No live-order activation or account-setting changes are part of this code update.

## Paired-timeframe trade display

This strategy displays the same frozen source zone, entry, SL, TP1 and TP2 on M15/M1 or H1/M5, in live charts and replay. Filled entries use green SVG arrows with a yellow outline. Unfilled plans show pending levels without a filled-entry arrow. Completed trades keep their level drawings for review. Details below the zone table identify direction, route, T1/T2/T3, prices, state and whether the source is a backtest simulation, chart simulation or MT5 trade.

The saved December 23 observed-bars HL backtest is included as display-only history. Its records cannot create execution signals. Actual broker data takes priority for matching trades. New trade metadata freezes the original zone for later display after structure changes. Replay hides future setups, fills, results and gap labels. Fit drawing reveals all trade levels when a target is outside the current price view.
