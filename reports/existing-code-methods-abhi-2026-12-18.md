# Existing repository methods with true2R/3R exits

{"selected":null,"laterPass":false,"decision":"No tested existing-code family met all declared training/later criteria. No live change justified."}

September18–December17,2026. $50 initial risk. Existing entry/SL components; modified targets, not native live performance. HL scenario below, both paths in JSON.

| Method | Closed | TP | SL | Win % | Gross HL | Gross LH | Net .20 HL | Net .50 HL | Drawdown HL | Unresolved | Unfilled | Stress net original SL |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| m1_volume-2R | 251 | 82 | 169 | 32.67% | $-250.00 | $-250.00 | $-990.28 | $-2100.70 | $1850.00 | 3 | 4 | $-400.00 |
| m1_volume-3R | 237 | 57 | 180 | 24.05% | $-450.00 | $-450.00 | $-1147.19 | $-2192.97 | $2150.00 | 5 | 3 | $-700.00 |
| m1_volume_qml_tjl2-2R | 61 | 22 | 39 | 36.07% | $250.00 | $250.00 | $76.59 | $-183.52 | $550.00 | 2 | 0 | $150.00 |
| m1_volume_qml_tjl2-3R | 61 | 17 | 44 | 27.87% | $350.00 | $350.00 | $176.59 | $-83.52 | $500.00 | 2 | 0 | $250.00 |
| m15_volume_h4_ema-2R | 107 | 40 | 67 | 37.38% | $650.00 | $650.00 | $562.70 | $431.76 | $550.00 | 22 | 6 | $-450.00 |
| m15_volume_h4_ema-3R | 94 | 28 | 66 | 29.79% | $900.00 | $900.00 | $821.68 | $704.19 | $600.00 | 24 | 6 | $-300.00 |
| m15_volume_h4_ema_far-2R | 93 | 36 | 57 | 38.71% | $750.00 | $750.00 | $670.82 | $552.04 | $550.00 | 22 | 4 | $-350.00 |
| m15_volume_h4_ema_far-3R | 81 | 24 | 57 | 29.63% | $750.00 | $750.00 | $679.05 | $572.63 | $600.00 | 24 | 4 | $-450.00 |
| bollinger_m5-2R | 21 | 8 | 13 | 38.10% | $150.00 | $150.00 | $102.63 | $31.56 | $300.00 | 0 | 0 | $150.00 |
| bollinger_m5-3R | 19 | 4 | 15 | 21.05% | $-150.00 | $-150.00 | $-192.57 | $-256.43 | $350.00 | 2 | 0 | $-250.00 |
| abhi10-2R | 79 | 32 | 47 | 40.51% | $850.00 | $850.00 | $779.76 | $674.40 | $350.00 | 22 | 6 | $-250.00 |
| abhi10-3R | 70 | 22 | 48 | 31.43% | $900.00 | $900.00 | $836.93 | $742.32 | $450.00 | 24 | 6 | $-300.00 |
| abhi25-2R | 79 | 32 | 47 | 40.51% | $850.00 | $850.00 | $772.99 | $657.48 | $350.00 | 20 | 13 | $-150.00 |
| abhi25-3R | 68 | 21 | 47 | 30.88% | $800.00 | $800.00 | $734.47 | $636.18 | $450.00 | 23 | 13 | $-350.00 |
| combined-2R | 300 | 109 | 191 | 36.33% | $1350.00 | $1350.00 | $675.80 | $-335.51 | $1250.00 | 25 | 8 | $100.00 |
| combined-3R | 279 | 74 | 205 | 26.52% | $850.00 | $850.00 | $184.77 | $-813.09 | $1500.00 | 30 | 7 | $-650.00 |

## Native entry-method definitions

- **m1_volume:** Existing M1 T1/T2/T3 detector candidates at M15 zones + volumeStudyGroup and volumeStudyLevels; retains prior M15 depth/60% body/60-pip move eligibility. Native M1 pattern-wick buffer10pips/max50pips; source next-open/capped-limit entry.
- **m1_volume_qml_tjl2:** Same M1 volume entry, restricted to external QML/QML A+/QML A++/TJL2 M15 zones using repository zone-family research definition. Other entry rules unchanged.
- **m15_volume_h4_ema:** runVolumeStudy M15 with native H4 structure bias + closed H4 EMA20/50. Native M15 pattern-wick30pip buffer and maximum200pip capped-entry calculation. This is an M15 confirmation strategy, not M1 entry.
- **m15_volume_h4_ema_far:** Same native M15 volume entry, with existing H1 continuation/Far support filter enabled.
- **bollinger_m5:** Existing native M5 BB20/2 re-entry geometry, EMA200, SuperTrend ATR10/3, ADX14>=15, and confirmed H4 swing(3) break bias. Two-bar stop+.2ATR14, minimum1ATR14, maximum80pips. Next-open entry. Native target1.5R replaced ONLY in later replay.
- **abhi10:** Actual scalpOneToOnePullbackSignals 10% body pullback leg, generated ONLY from native M15 H4-bias/EMA/H1-Far records. Includes minimum250-volume decrease, body>=30%, original pattern SL,60minute expiry and confirmation-time Fib-history availability. Studied ALONE at$50 risk with modified2R/3R exit; NOT native40/60 dual-leg sizing/exits.
- **abhi25:** Actual scalpOneToOnePullbackSignals 25% body pullback leg, generated ONLY from native M15 H4-bias/EMA/H1-Far records. Includes minimum250-volume decrease, body>=30%, original pattern SL,60minute expiry and confirmation-time Fib-history availability. Studied ALONE at$50 risk with modified2R/3R exit; NOT native40/60 dual-leg sizing/exits.

## Frozen study plan

- **createdUTC:** 2026-12-18T07:15:15.959Z
- **trials:** [{"id":"m1_volume-2R","method":"m1_volume","targetR":2},{"id":"m1_volume-3R","method":"m1_volume","targetR":3},{"id":"m1_volume_qml_tjl2-2R","method":"m1_volume_qml_tjl2","targetR":2},{"id":"m1_volume_qml_tjl2-3R","method":"m1_volume_qml_tjl2","targetR":3},{"id":"m15_volume_h4_ema-2R","method":"m15_volume_h4_ema","targetR":2},{"id":"m15_volume_h4_ema-3R","method":"m15_volume_h4_ema","targetR":3},{"id":"m15_volume_h4_ema_far-2R","method":"m15_volume_h4_ema_far","targetR":2},{"id":"m15_volume_h4_ema_far-3R","method":"m15_volume_h4_ema_far","targetR":3},{"id":"bollinger_m5-2R","method":"bollinger_m5","targetR":2},{"id":"bollinger_m5-3R","method":"bollinger_m5","targetR":3},{"id":"abhi10-2R","method":"abhi10","targetR":2},{"id":"abhi10-3R","method":"abhi10","targetR":3},{"id":"abhi25-2R","method":"abhi25","targetR":2},{"id":"abhi25-3R","method":"abhi25","targetR":3},{"id":"combined-2R","method":"combined","targetR":2},{"id":"combined-3R","method":"combined","targetR":3}]
- **riskUSD:** 50
- **pipSize:** 0.1
- **origin:** Use native functions identified by generation-plan.json: T1/T2/T3 volume entries/SLs and M5 Bollinger/SuperTrend/EMA200/ADX/H4 bias entries/SLs. Source engines may natively exit1R/1.5R; these studies explicitly change final TP to literal2R/3R.
- **scope:** M1 profiles retain M15-zone eligibility from saved candidates. M15-volume and M5-Bollinger profiles are ALTERNATIVE confirmation timeframes, not M15-zone/M1-sweep strategy. Optional Abhi10/25 use actual native entry adapter but each leg is studied ALONE at$50 risk with changed exits, not native40/60 sizing or broker exits. No complete live-strategy parity claimed.
- **exits:** No partial close, no breakeven move, no opposing-zone early exit. Actual entry-to-source-SL defines ORIGINAL R. Every filled position risks$50 and targets$100/$150 before costs.
- **entries:** Native next-open or capped-limit entry. Native volume pending orders expire60minutes here; cancel if2R/3R target reaches before fill, opening gaps beyond SL, missing minute or expiry. Only post-fill path suffix counts; actual favorable opening fill reprices R/TP. Missed entries disclosed.
- **scheduling:** Each trial independently reschedules ALL eligible signals: one pending or open position globally. Reuse of same M1 zone needs5minutes after exit and new pattern start after exit. Non-zone signals have unique source signal key.
- **combined:** Mix m1_volume, m15_volume_h4_ema_far and bollinger_m5 under ONE position/pending cap. Simultaneous priority: M15-volume/Far, then M5-Bollinger, then M1-volume. Not a sum of independent ledgers and not increased concurrent risk.
- **selection:** Use Sep18-Oct31 only: at least12 closed trades BOTH paths, unresolved<=20% of entries, positive cost020 net, final TP count >full SL count. Rank worst-path cost020 net, tie lower drawdown then id. Freeze before Nov1-Dec17 later check. If none qualifies, no candidate selected.
- **later:** Reset flat Nov1; same count/uncertainty/positive-net/TP>SL criteria. All months previously viewed; adaptive historical research, not untouched validation.
- **gaps:** Strict missing-minute censor inherited from previous studies; includes daily/weekend closures. Unresolved excluded from closed P/L. Disclose separate stress net assuming each unresolved remaining position exits at original SL (not an observed result or bound on gap losses).
- **costs:** Fixed$50 initial risk, fractional lots, bid-OHLC paths HL/LH, assumed0.20/0.50 price-unit round-trip sensitivity. No measured spread/commission/tick fills/volume-step execution. Past broker DST not independently verified.
- **preservation:** Research files only. No broker orders, production edits or live deployment.

## Frozen selection

{
  "frozenUTC": "2026-12-18T07:15:16.758Z",
  "selected": null,
  "eligible": [],
  "trainingOnly": true
}

## Monthly gross HL P/L

| Method | Sep18–30 | October | November | Dec1–17 |
|---|---:|---:|---:|---:|
| m1_volume-2R | $-100.00 | $-1350.00 | $1250.00 | $-50.00 |
| m1_volume-3R | $-200.00 | $-1500.00 | $1150.00 | $100.00 |
| m1_volume_qml_tjl2-2R | $50.00 | $-200.00 | $150.00 | $250.00 |
| m1_volume_qml_tjl2-3R | $150.00 | $-250.00 | $100.00 | $350.00 |
| m15_volume_h4_ema-2R | $50.00 | $500.00 | $150.00 | $-50.00 |
| m15_volume_h4_ema-3R | $0.00 | $600.00 | $250.00 | $50.00 |
| m15_volume_h4_ema_far-2R | $50.00 | $500.00 | $300.00 | $-100.00 |
| m15_volume_h4_ema_far-3R | $0.00 | $600.00 | $350.00 | $-200.00 |
| bollinger_m5-2R | $-100.00 | $0.00 | $200.00 | $50.00 |
| bollinger_m5-3R | $-100.00 | $-50.00 | $50.00 | $-50.00 |
| abhi10-2R | $100.00 | $650.00 | $200.00 | $-100.00 |
| abhi10-3R | $-100.00 | $600.00 | $550.00 | $-150.00 |
| abhi25-2R | $100.00 | $450.00 | $350.00 | $-50.00 |
| abhi25-3R | $100.00 | $250.00 | $550.00 | $-100.00 |
| combined-2R | $250.00 | $-250.00 | $1450.00 | $-100.00 |
| combined-3R | $50.00 | $-700.00 | $1400.00 | $100.00 |

No production changes. Repeated/adaptive history search, not untouched validation. Read unresolved counts with closed-only profits.
