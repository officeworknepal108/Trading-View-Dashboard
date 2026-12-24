# Abhi 15/1 Stratgy: complete zone-visit wick SL

XAUUSD, September 23–December 22, 2026 (Nepal dates). H1 MAIN direction, M15 zones and M1 confirmation retained. Compare original pattern-only wick SL with extreme wick across the current M15-zone visit. Five-pip buffer included within the 50-pip total cap.

**Result:** Current-visit wick stop: 3 TP2 wins, 2 SL losses and 5 RF/neutral exits, versus 2/2/6 before. Gross cash proceeds $417.61 to $520.45 (+$102.84). RF is not counted as a win. Cash proceeds retain the unchanged partial-exit model and exclude actual trading costs. This uses a fresh range for each visit; the first-touch-without-reset sensitivity is separate and loses observations to history gaps.

| Stop rule | Candidates | Closed | TP2 wins | SL losses | RF neutral | Unfilled | Gross cash proceeds | Closed drawdown |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| PATTERN_CONTROL | 11 | 10 | 2 | 2 | 6 | 0 | $417.61 | $50.00 |
| CURRENT_VISIT_WICKS | 11 | 10 | 3 | 2 | 5 | 0 | $520.45 | $50.00 |
| FIRST_TOUCH_WICKS | 7 | 6 | 1 | 2 | 3 | 1 | $160.34 | $75.00 |

RF is neither win nor loss. Cash proceeds are separate and retain the original partial-profit assumptions (50% at 1R, 30% at 3R, 20% at final zone). Initial setup risk $50/$25, no compounding, before actual costs.

## Range definition

- Current visit begins at a touch after activation. Before the engulfing formation, a full candle below a sell zone or above a buy zone ends that visit; a new touch starts a fresh range. Excursions above sell zones / below buy zones remain included.
- End at the completed M1 confirmation. All engulfing-pattern candles are retained even if the first one precedes the touch. Any candle can supply the SL wick.
- First-touch-without-reset is a separate sensitivity, not a selected improvement. Missing earlier history is not reconstructed.

## Current-visit SL trade comparison

| Confirmation Nepal | Side | Zone | Old stop | New stop | Old entry | New entry | Old outcome | New outcome |
|---|---|---|---:|---:|---:|---:|---|---|
| 2026-10-28 19:24:00 | SELL | SBR | 4057.6 | 4060.73 | 4055.02 | 4055.73 | ONE_R_THEN_BE | TP2 |
| 2026-11-03 07:03:00 | SELL | SBR | 3958.37 | 3958.37 | 3953.91 | 3953.91 | SL | SL |
| 2026-11-03 19:42:00 | SELL | QML | 3966.92 | 3966.92 | 3962.09 | 3962.09 | TP2 | TP2 |
| 2026-11-04 14:27:00 | SELL | TJL2 | 4039.4 | 4039.4 | 4035.96 | 4035.96 | ONE_R_THEN_BE | ONE_R_THEN_BE |
| 2026-11-11 18:32:00 | BUY | ISS L3 | 4040.38 | 4040.38 | 4043.03 | 4043.03 | ONE_R_THEN_BE | ONE_R_THEN_BE |
| 2026-11-23 20:16:00 | SELL | TJL2 | 3690.21 | 3690.21 | 3685.21 | 3685.21 | TP2 | TP2 |
| 2026-11-25 08:14:00 | SELL | TJL2 | 3570.78 | 3570.78 | 3565.78 | 3565.78 | SL | SL |
| 2026-11-30 12:26:00 | BUY | QML A+ | 3652.63 | 3652.27 | 3655.67 | 3655.67 | THREE_R_THEN_BE | THREE_R_THEN_BE |
| 2026-12-03 19:57:00 | BUY | TJL1 | 3734.78 | 3734.78 | 3739.78 | 3739.78 | THREE_R_THEN_BE | THREE_R_THEN_BE |
| 2026-12-11 11:54:00 | SELL | TJL1 | 3657.64 | 3657.64 | 3654.1 | 3654.1 | ONE_R_THEN_BE | ONE_R_THEN_BE |

## Audit and limits

- Original control reproduces the fresh audited main-H1 baseline on both OHLC paths and both gap policies. Each stop rule has independent qualification and chronological scheduling.
- New SL stays outside all pattern wicks; every entry/SL distance is at most 50 pips including the buffer. Limit entries, targets, risk sizing and minimum target clearance are recalculated.
- Range gaps and left-censoring are rejected as unknown rather than treated as complete observations. Full evidence and rejected counts are in JSON.
- Small sample, no independent holdout, actual spreads/commissions/slippage/volume steps and all live guards not reconstructed. No protected source or live settings changed.
