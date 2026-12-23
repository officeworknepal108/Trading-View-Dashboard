# Gold M15/M1 and H1/M5 entry/exit revision - validation

Implemented the agreed maximum 50-pip entry-to-SL distance on both routes, larger-pattern limits, cancellation at the opposing-zone target before a fill, session-bound expiry, minimum 3R room to the nearest same-timeframe opposing zone, half at 3R and the remainder at that zone without moving SL, and H1 priority over overlapping M15 zones. Structural Extreme A+ BUY/SELL selection and ISS L4 full selected risk remain in place.

The target is frozen at planning from the nearest active valid opposing zone's facing edge. No closer-than-3R target can be bypassed for a farther zone. Chart simulation compares both OHLC paths and excludes unfilled cancellations from completed trade results. New orders retain their limit identity even when candles later show an apparent fill. Existing open trades retain their recorded exit modes.

Validation:
- Final focused strategy/automation/journal/session/MTF/levels tests: 151 passed.
- Broker Python regression tests: 165 passed.
- Dashboard full regression run: 775 passed, 3 failed. The failures match the previously recorded two Abhi message-format assertions and MT5 account-handshake assertion. Logs are in zone-entry-revision-tests-2026-12-23.log.
- TypeScript check and production build passed.
- npm run lock:check passed for 15 protected files while the owning sections were unlocked.
- No live service was restarted or order submitted as part of this update. Running services must reload the code to use the revision.

This is functional/regression validation, not a new profitability backtest. Prior backtests use the former rules.
