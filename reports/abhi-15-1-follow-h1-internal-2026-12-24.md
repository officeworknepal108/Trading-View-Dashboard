# Abhi 15/1 Stratgy: following H1 internal direction

September 23–December 22, 2026, Nepal dates. Fresh qualification for every variant. H1 internal bullish allows BUY even with bearish main H1; bearish internal allows SELL even with bullish main H1. M15 structural locations, M1 confirmation and staged exits remain the same.

| H1 direction rule | Candidates | Closed | Profitable | TP2 | Full SL | Gross | After assumed 0.20 cost | Closed drawdown |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| MAIN | 11 | 10 | 8 | 2 | 2 | $417.61 | $393.93 | $50.00 |
| INTERNAL_ONLY | 8 | 7 | 3 | 1 | 4 | $46.75 | $32.58 | $100.00 |
| INTERNAL_WITH_MAIN_FALLBACK | 12 | 11 | 7 | 2 | 4 | $365.11 | $342.24 | $100.00 |

MAIN: follow main H1. INTERNAL_ONLY: use known H1 internal direction and wait if none exists. INTERNAL_WITH_MAIN_FALLBACK: internal direction overrides main whenever known, otherwise main direction applies.

Fixed full/half setup risk $50/$25, no compounding, before actual costs. Profitable includes partial-profit exits with remaining size stopped at entry, not only TP2. Cost sensitivity uses assumed 0.20 Gold-price-unit round trip, not measured actual costs.

## Every observed-bars HL trade

| Mode | Entry Nepal | Side | Zone | H1 main | H1 internal | Outcome | Gross |
|---|---|---|---|---|---|---|---:|
| MAIN | 2026-10-28 19:24:00 | SELL | SBR | bearish | bullish | ONE_R_THEN_BE | $25.00 |
| MAIN | 2026-11-03 07:03:00 | SELL | SBR | bearish | bearish | SL | $-50.00 |
| MAIN | 2026-11-03 19:42:00 | SELL | QML | bearish | bearish | TP2 | $136.75 |
| MAIN | 2026-11-04 14:27:00 | SELL | TJL2 | bearish | bearish | ONE_R_THEN_BE | $25.00 |
| MAIN | 2026-11-11 18:32:00 | BUY | ISS L3 | bullish | bearish | ONE_R_THEN_BE | $12.50 |
| MAIN | 2026-11-23 20:16:00 | SELL | TJL2 | bearish | neutral | TP2 | $165.86 |
| MAIN | 2026-11-25 08:14:00 | SELL | TJL2 | bearish | bearish | SL | $-50.00 |
| MAIN | 2026-11-30 12:26:00 | BUY | QML A+ | bullish | neutral | THREE_R_THEN_BE | $70.00 |
| MAIN | 2026-12-03 19:57:00 | BUY | TJL1 | bullish | neutral | THREE_R_THEN_BE | $70.00 |
| MAIN | 2026-12-11 11:54:00 | SELL | TJL1 | bearish | neutral | ONE_R_THEN_BE | $12.50 |
| INTERNAL_ONLY | 2026-09-30 12:04:00 | BUY | RBS | bearish | bullish | THREE_R_THEN_BE | $35.00 |
| INTERNAL_ONLY | 2026-10-02 20:10:00 | BUY | TJL1 | bearish | bullish | SL | $-25.00 |
| INTERNAL_ONLY | 2026-10-28 12:27:00 | BUY | RBS | bearish | bullish | SL | $-25.00 |
| INTERNAL_ONLY | 2026-11-03 07:03:00 | SELL | SBR | bearish | bearish | SL | $-50.00 |
| INTERNAL_ONLY | 2026-11-03 19:42:00 | SELL | QML | bearish | bearish | TP2 | $136.75 |
| INTERNAL_ONLY | 2026-11-04 14:27:00 | SELL | TJL2 | bearish | bearish | ONE_R_THEN_BE | $25.00 |
| INTERNAL_ONLY | 2026-11-25 08:14:00 | SELL | TJL2 | bearish | bearish | SL | $-50.00 |
| INTERNAL_WITH_MAIN_FALLBACK | 2026-09-30 12:04:00 | BUY | RBS | bearish | bullish | THREE_R_THEN_BE | $35.00 |
| INTERNAL_WITH_MAIN_FALLBACK | 2026-10-02 20:10:00 | BUY | TJL1 | bearish | bullish | SL | $-25.00 |
| INTERNAL_WITH_MAIN_FALLBACK | 2026-10-28 12:27:00 | BUY | RBS | bearish | bullish | SL | $-25.00 |
| INTERNAL_WITH_MAIN_FALLBACK | 2026-11-03 07:03:00 | SELL | SBR | bearish | bearish | SL | $-50.00 |
| INTERNAL_WITH_MAIN_FALLBACK | 2026-11-03 19:42:00 | SELL | QML | bearish | bearish | TP2 | $136.75 |
| INTERNAL_WITH_MAIN_FALLBACK | 2026-11-04 14:27:00 | SELL | TJL2 | bearish | bearish | ONE_R_THEN_BE | $25.00 |
| INTERNAL_WITH_MAIN_FALLBACK | 2026-11-23 20:16:00 | SELL | TJL2 | bearish | neutral | TP2 | $165.86 |
| INTERNAL_WITH_MAIN_FALLBACK | 2026-11-25 08:14:00 | SELL | TJL2 | bearish | bearish | SL | $-50.00 |
| INTERNAL_WITH_MAIN_FALLBACK | 2026-11-30 12:26:00 | BUY | QML A+ | bullish | neutral | THREE_R_THEN_BE | $70.00 |
| INTERNAL_WITH_MAIN_FALLBACK | 2026-12-03 19:57:00 | BUY | TJL1 | bullish | neutral | THREE_R_THEN_BE | $70.00 |
| INTERNAL_WITH_MAIN_FALLBACK | 2026-12-11 11:54:00 | SELL | TJL1 | bearish | neutral | ONE_R_THEN_BE | $12.50 |

## Audit and limits

- Freshly qualifies all three variants, rather than deleting previously admitted main-H1 trades. Main-H1 control exactly reproduces the independently audited reference.
- Only fully closed H1 bars available at the historical confirmation time select direction; no later fill-time or outcome information is used.
- Separate first-confirmation state, one-position/pending reservation scheduling and one attempt per zone for each variant.
- HL and LH M1 paths plus observed-bars and strict-gap policies are in JSON; missing bars are never reconstructed.
- Internal direction means latest completed ISS/internal BOS/internal CHoCH after the external H1 reset. Neutral is missing/ambiguous state, not proof of agreement.
- Small sample, no independent holdout; actual spreads, commissions, slippage, lot-step constraints and all live guards are not replicated. No protected strategy code, live settings or orders changed.
