# Abhi 15/1 confirmed-turn TP2 comparison

2026-09-23 inclusive through 2026-12-23 exclusive; last full Nepal day December 22. Fixed risk $50 full / $25 half, USD, no compounding.

## Independently scheduled portfolios

| Path / gaps | Rule | Candidates | Closed | TP2 | SL | RF neutral | Unfilled | Unresolved | Gross USD | USD with assumed 0.20 cost | Closed drawdown USD |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| HL / OBSERVED_BARS | OLD_ZONE_ONLY | 11 | 10 | 3 | 2 | 5 | 0 | 0 | 520.45 | 498.99 | 50.00 |
| HL / OBSERVED_BARS | NEW_LEVEL_OR_ZONE | 11 | 10 | 5 | 2 | 3 | 0 | 0 | 495.14 | 473.68 | 50.00 |
| LH / OBSERVED_BARS | OLD_ZONE_ONLY | 11 | 10 | 3 | 2 | 5 | 0 | 0 | 520.45 | 498.99 | 50.00 |
| LH / OBSERVED_BARS | NEW_LEVEL_OR_ZONE | 11 | 10 | 5 | 2 | 3 | 0 | 0 | 495.14 | 473.68 | 50.00 |
| HL / STRICT_GAP_STOP | OLD_ZONE_ONLY | 11 | 10 | 3 | 2 | 5 | 0 | 0 | 520.45 | 498.99 | 50.00 |
| HL / STRICT_GAP_STOP | NEW_LEVEL_OR_ZONE | 11 | 10 | 5 | 2 | 3 | 0 | 0 | 495.14 | 473.68 | 50.00 |
| LH / STRICT_GAP_STOP | OLD_ZONE_ONLY | 11 | 10 | 3 | 2 | 5 | 0 | 0 | 520.45 | 498.99 | 50.00 |
| LH / STRICT_GAP_STOP | NEW_LEVEL_OR_ZONE | 11 | 10 | 5 | 2 | 3 | 0 | 0 | 495.14 | 473.68 | 50.00 |

RF exits remain neutral labels even when partial closes generate positive cash. Gross cash includes those partial proceeds. Costs are assumptions, not measured executions. Unresolved/open positions are excluded from closed P/L; their partial realized cash is separate in JSON.

## Same-entry TP2-only comparison (HL, observed bars)

| Nepal entry plan | Side | Zone | Old TP2 | New TP2 | Old result | New result | Old USD | New USD | Change USD |
|---|---|---|---:|---:|---|---|---:|---:|---:|
| 2026-10-28 19:24:00 | SELL | SBR | 4026.810 | 4034.280 | TP2 | TP2 | 127.84 | 112.90 | -14.94 |
| 2026-11-03 07:03:00 | SELL | SBR | 3923.800 | 3937.420 | SL | SL | -50.00 | -50.00 | 0.00 |
| 2026-11-03 19:42:00 | SELL | QML | 3929.850 | 3937.420 | TP2 | TP2 | 136.75 | 121.08 | -15.67 |
| 2026-11-04 14:27:00 | SELL | TJL2 | 3971.390 | 4024.650 | ONE_R_THEN_BE | ONE_R_THEN_BE | 25.00 | 25.00 | 0.00 |
| 2026-11-11 18:32:00 | BUY | ISS L3 | 4068.540 | 4051.280 | ONE_R_THEN_BE | ONE_R_THEN_BE | 12.50 | 12.50 | 0.00 |
| 2026-11-23 20:16:00 | SELL | TJL2 | 3637.280 | 3669.630 | TP2 | TP2 | 165.86 | 101.16 | -64.70 |
| 2026-11-25 08:14:00 | SELL | TJL2 | 3523.386 | 3546.190 | SL | SL | -50.00 | -50.00 | 0.00 |
| 2026-11-30 12:26:00 | BUY | QML A+ | 3687.758 | 3666.740 | THREE_R_THEN_BE | TP2 | 70.00 | 102.56 | 32.56 |
| 2026-12-03 19:57:00 | BUY | TJL1 | 3782.289 | 3758.500 | THREE_R_THEN_BE | TP2 | 70.00 | 107.44 | 37.44 |
| 2026-12-11 11:54:00 | SELL | TJL1 | 3633.110 | 3641.130 | ONE_R_THEN_BE | ONE_R_THEN_BE | 12.50 | 12.50 | 0.00 |

## Method and limits

- **sizing:** Fixed USD setup risk, no compounding. Continuous fractional lots; broker volume-step constraints not simulated.
- **targetHistory:** Last 5000 completed native M15 candles at planning, matching current live M15 request size. Frozen target and source evidence; no future M15 extremes or turn confirmations.
- **qualification:** Fresh complete chronological scan, M15/M1 only. Both modes share first eligible confirmation, closed H1 direction, source/derived-zone rules, H1 overlap, Extreme A+, sessions, current-visit SL plus 5-pip buffer, total 50-pip cap, risk allocation, and new countertrend guard.
- **structure:** Same rolling 1500 completed bars and VIP/Fib mappings as the archived audited study, to isolate TP2. This research window is not a full live-feed/broker replication.
- **exits:** Original risk fractions: 50% at 1R then break-even stop, another 30% at 3R, final 20% at frozen TP2. RF/BE final exits are neutral classifications but partial cash profits remain included.
- **portfolio:** Each mode independently reserves one position/pending order at a time and one attempt per zone. Same-time zone ID tie-break. Paired-exit comparison separately fixes the old admitted entries.
- **execution:** Native observed M1 bid OHLC, separate O-H-L-C and O-L-H-C scenario paths. LIMIT entries cannot fill after expiry/session. Adverse opening-stop gaps use observed opening price.
- **gaps:** OBSERVED_BARS carries through missing periods and flags exposure. STRICT_GAP_STOP keeps first-gap outcomes unresolved and reserves portfolio to study end. Neither invents missing ticks.
- **costs:** Gross USD before actual spread/commission/slippage. Separate assumed 0.20 and 0.50 price-unit round-trip cost scenarios, charged on filled notional. These are sensitivities, not measured broker costs.
- **limits:** Reused three-month sample, no independent holdout. Archive broker-to-UTC conversion not independently checked for historical DST. Historical news, daily loss limits, spread/freshness, broker fills/volume steps and all live guards are not replicated.
- **Baseline check:** old candidate IDs, entries, stops, targets, fills, exit times, outcomes and R reproduce the archived audited current-visit study across both OHLC paths and both gap policies.
- This is historical model output, not actual account P/L or proof of future profitability. Neither OHLC path is a reconstruction of the unknown tick order.

## TP1 and TP2 hit counts and R multiples

TP1 is 3R. TP2 hits also count as TP1 hits. RF is a final break-even stop after partial profit. Cash wins include profitable partial exits.

| Metric | Original | Corrected |
|---|---:|---:|
| filled | 10 | 10 |
| tp1Hits | 5 | 5 |
| TP2 | 3 | 5 |
| SL | 2 | 2 |
| oneRThenBE | 3 | 3 |
| tp1ThenBE | 2 | 0 |
| tp2WinRate | 30.00 | 50.00 |
| cashWinRate | 80.00 | 80.00 |
| slRate | 20.00 | 20.00 |
| grossUSD | 520.45 | 495.14 |
| cost020USD | 498.99 | 473.68 |
| cost050USD | 466.80 | 441.49 |
| netR | 10.91 | 10.40 |

| Nepal plan | Side | Risk USD | Original TP2 R | Corrected TP2 R | Original result | Corrected result | Original USD | Corrected USD |
|---|---|---:|---:|---:|---|---|---:|---:|
| 2026-10-28 19:24:00 | SELL | 50.00 | 5.784 | 4.290 | TP2 | TP2 | 127.84 | 112.90 |
| 2026-11-03 07:03:00 | SELL | 50.00 | 6.751 | 3.697 | SL | SL | -50.00 | -50.00 |
| 2026-11-03 19:42:00 | SELL | 50.00 | 6.675 | 5.108 | TP2 | TP2 | 136.75 | 121.08 |
| 2026-11-04 14:27:00 | SELL | 50.00 | 18.770 | 3.288 | ONE_R_THEN_BE | ONE_R_THEN_BE | 25.00 | 25.00 |
| 2026-11-11 18:32:00 | BUY | 25.00 | 9.626 | 3.113 | ONE_R_THEN_BE | ONE_R_THEN_BE | 12.50 | 12.50 |
| 2026-11-23 20:16:00 | SELL | 50.00 | 9.586 | 3.116 | TP2 | TP2 | 165.86 | 101.16 |
| 2026-11-25 08:14:00 | SELL | 50.00 | 8.479 | 3.918 | SL | SL | -50.00 | -50.00 |
| 2026-11-30 12:26:00 | BUY | 50.00 | 9.438 | 3.256 | THREE_R_THEN_BE | TP2 | 70.00 | 102.56 |
| 2026-12-03 19:57:00 | BUY | 50.00 | 8.502 | 3.744 | THREE_R_THEN_BE | TP2 | 70.00 | 107.44 |
| 2026-12-11 11:54:00 | SELL | 25.00 | 5.929 | 3.664 | ONE_R_THEN_BE | ONE_R_THEN_BE | 12.50 | 12.50 |
