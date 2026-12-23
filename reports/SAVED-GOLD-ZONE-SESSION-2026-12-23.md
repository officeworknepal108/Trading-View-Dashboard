# Saved Gold zone strategy session - December 23, 2026

This save preserves all current tracked modifications and all new source, test and research files from the session.

Implemented changes:
- Extreme A+ supports lower BUY / higher SELL structural TJL2 within 50 pips; internal zones remain independent.
- ISS L4 uses 100% of selected scalping risk.
- M15/M1 and H1/M5 both cap planned stop distance at 50 pips, using limits for larger patterns with target/session cancellation.
- H1 overlapping zones take priority. Nearest opposing same-timeframe zone must offer at least 3R.
- Half exits at 3R, remainder at the opposing zone, with original SL retained.
- Green arrows with yellow borders, frozen source-zone and entry/SL/TP1/TP2 drawings on both relevant chart timeframes, live/replay masking, details below the zone table and Fit drawing.
- Saved audited backtests, Excel/HTML/Markdown reports, CSV ledgers, frozen display data and browser screenshots.

Validation already completed: 145 final display/strategy/automation/history/journal tests passed, TypeScript/build/lock checks passed, isolated browser verification passed on M15/M1/H1/M5 and replay with zero browser errors. Earlier broker run: 165 passed. The earlier full dashboard run retained its three recorded pre-existing failures (two Abhi message-format assertions and one handshake assertion).

Current-rule observed-price backtest: 20 closed trades, 3 TP2, 13 full SL, 4 TP1 then SL, gross +$545.72. One +$339.20 winner spans missing recorded prices. Excluding that row without rescheduling gives +$206.52. These are core-rule simulations, not broker fills.

Backup includes exact file bytes, the binary Git patch against base HEAD, the compiled dist files, selected session verification logs and a SHA-256 manifest. All archive entries are verified after writing. A commit path list is prepared separately so private runtime files and older backups are not accidentally staged.

Git checkpoint is pending the local unlock of gold, forex and shared. No hook or lock settings are bypassed. Private runtime/account files, passwords, environment files, .code-lock and unrelated older backups remain in their existing locations outside this code backup. Running services were not restarted.
