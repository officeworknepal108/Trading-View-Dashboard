# Saved dashboard work — December 23, 2026

This session's saved work includes:

- Removal of the dedicated 1M ENTRY chart simulation, engine, worker, tests,
  and its executable research scripts. Historical reports remain.
- Revised Gold SCALPING / ENGULFING routes: M15 zone / M1 confirmation and
  H1 zone / M5 confirmation; first T1/T2/T3, closed H1 direction, 60% body,
  zone-depth requirement, 5/8-pip whole-pattern stops, one entry per zone and
  one position across routes.
- Full selected risk for TJL2 and QML grades or numerical Fib confluence;
  half selected risk for other eligible zones without Fib confluence.
- Explicit exit selector, initially unselected. Choices: full exit at 3R,
  or half at 1R, remaining SL to entry and remaining target at original 3R.
- Broker risk sizing/validation, journal metadata, protected regression tests,
  and unchanged 5-pip CHoCH buffers.
- Native price archive, frozen research plan, offline runner, independent
  audit, JSON results, trade CSVs and report for September 23–December 22.

Backtest, $50 selected risk ($50 full / $25 half), before actual costs:

| Exit | Trades | TP | SL | Partial then entry-stop | Gross USD |
|---|---:|---:|---:|---:|---:|
| Full 3R | 59 | 15 | 44 | 0 | +200.00 |
| Half at 1R, entry-stop, remainder 3R | 60 | 11 | 30 | 19 | +112.50 |

Both hypothetical intrabar paths agreed. The independent audit checked 238
scenario trades. These are core-strategy candle simulations, not broker fills.
Actual costs, broker-only execution filters and historical DST are not fully
reconstructed. One +$150 full-3R result spans an observed-price gap. See the
full backtest report for cost sensitivities and limitations.

Validation: production build and TypeScript check passed. All 162 broker
tests passed. Dashboard tests: 769 passed; the same three pre-existing failures
remain (two Abhi message-format assertions and an MT5 handshake assertion).

The backup created by save-current-trading-work-2026-12-23.py records every
current tracked change, deletion, new report and the new strategy test. It
contains a binary Git patch, current file contents, removed HEAD versions and
a SHA-256 manifest; ZIP contents are verified after writing.

Private runtime/account files, environment files, credentials and older
unrelated backup directories are outside this session backup. They remain
in their existing local locations.

All three authorization sections were relocked after implementation. The
backup was prepared while locked; the user subsequently unlocked gold, forex
and shared privately to authorize the Git checkpoint. The checkpoint uses
the normal authorization hook, and a successful commit automatically relocks
all sections. Git history records its final commit identity. No exit mode was
selected and no live strategy was activated by this save operation.
