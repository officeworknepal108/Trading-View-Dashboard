# Dashboard performance changes

Measured in an isolated production browser with captured XAUUSD candles: 5,054 M15, 1,514 H1 and 1,196 H4. All API requests were mocked; no running trading session was changed by the browser test.

| Measurement | Before | After |
| --- | ---: | ---: |
| Forward Replay step, median of six | 940 ms | 487 ms |
| Backward Replay step, median of six | 814 ms | 202 ms |
| Indicator panel, median of four | 43 ms | 28 ms |
| Longest browser main-thread task during Replay | 939 ms | 185 ms |
| Initial fixture load | 2,301 ms | 2,059 ms |

Replay preparation and trendline detection now run in the existing worker before a candle is published. Playback waits for preparation rather than queuing stale steps. Bounded caches reuse unchanged structures and historical confirmations, checking every candle field and relevant analysis input. Corrected history, rewind and unordered feeds retain full recalculation. Ordinary advances update the candle/volume series incrementally; corrections and larger jumps replace it.

A hidden Bollinger panel could repeatedly replace empty state and rerender. Empty records and unchanged drawing positions now retain their identity. Hidden historical-scan progress also no longer rerenders the main dashboard; signals, fills, results and errors still publish immediately. Zone ages use a time index, repeated tap counts are reused, and Day Fib reuses its date formatter.

Trading thresholds, entry/exit definitions, position management, risk settings and server scan intervals were preserved. Cached and uncached pattern/structure/trendline results were compared, including historical corrections, completion flags, replay, dependency changes and input ordering. All six measured Replay table snapshots exactly match the earlier baseline.

Browser checks passed for eight structure/trend indicator toggles, creation and saving with all six drawing tools, the journal, accuracy table, three study panels and MT5 settings. No browser exceptions were recorded. Study panels were opened and closed; full strategy calculations remain covered by the regression suite.

Type checking and production build passed. The full suite passed 842 of 845 tests. The same three previously observed failures remain: two Abhi Telegram text expectations in `tests/abhiScalpLogic.test.ts` and an MT5 account-reset journal expectation in `tests/mt5Connection.test.ts`. The final focused run passed all 160 relevant tests.

These timings measure the captured fixture, not live broker/network latency or every market/data combination. The fixture contains M15/H1/H4 feeds; missing M1/M5/D/M30/W feeds return empty responses, so the screenshot's data-coverage notices are expected. Large Replay histories still require background analysis, so high-speed playback remains limited by calculation time. The current running server was left running; hard-refresh the dashboard with Ctrl+F5 to load the updated browser code.

Reproduce with `node reports/profile-dashboard-performance.mjs after --sections` after a source-mapped Vite build. Raw measurements and CPU profiles are saved beside this report as `dashboard-performance-before.*` and `dashboard-performance-after.*`.
