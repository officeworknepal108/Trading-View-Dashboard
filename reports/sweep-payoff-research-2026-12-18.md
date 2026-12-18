# Sweep payoff research: larger partials and pullback entries

{"selected":"hold69","laterPass":false,"fullPeriodGoals":[],"decision":"Keep existing benchmarks; no new rule met all chronological criteria."}

Sep18–Dec17,2026; fixed $50 initial risk. Win rate counts positive total P/L, including profitable partial-then-SL. Gross HL scenario shown; all other paths in JSON.

| Rule | Closed | TP | Profitable partial then SL | Full SL | Losing partial then SL | Win % | Gross HL | Gross LH | Net at .20 HL | Net at .50 HL | Drawdown HL | Unfilled orders HL |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| hold69 | 69 | 31 | 0 | 10 | 28 | 44.93% | $597.31 | $608.05 | $505.14 | $366.89 | $182.36 | 0 |
| early76 | 76 | 65 | 0 | 11 | 0 | 85.53% | $422.51 | $422.51 | $321.06 | $168.87 | $128.51 | 0 |
| middle80 | 80 | 59 | 0 | 13 | 8 | 73.75% | $516.77 | $516.77 | $382.57 | $181.27 | $203.04 | 0 |
| market-P0.75-B3.5-C5 | 75 | 31 | 31 | 13 | 0 | 82.67% | $543.28 | $550.55 | $416.73 | $226.90 | $182.33 | 0 |
| market-P0.75-B3.5-C15 | 70 | 29 | 28 | 13 | 0 | 81.43% | $489.59 | $496.86 | $371.77 | $195.03 | $182.33 | 0 |
| market-P0.75-B5-C5 | 72 | 31 | 31 | 10 | 0 | 86.11% | $506.40 | $511.77 | $409.64 | $264.50 | $153.41 | 0 |
| market-P0.75-B5-C15 | 69 | 31 | 28 | 10 | 0 | 85.51% | $490.54 | $495.90 | $398.37 | $260.11 | $153.41 | 0 |
| market-P0.8-B3.5-C5 | 75 | 31 | 31 | 13 | 0 | 82.67% | $531.75 | $537.56 | $405.19 | $215.37 | $178.20 | 0 |
| market-P0.8-B3.5-C15 | 70 | 29 | 28 | 13 | 0 | 81.43% | $473.24 | $479.06 | $355.41 | $178.67 | $178.20 | 0 |
| market-P0.8-B5-C5 | 72 | 31 | 31 | 10 | 0 | 86.11% | $488.91 | $493.20 | $392.15 | $247.01 | $148.43 | 0 |
| market-P0.8-B5-C15 | 69 | 31 | 28 | 10 | 0 | 85.51% | $469.18 | $473.47 | $377.01 | $238.76 | $148.43 | 0 |
| market-D2-P0.75-C5 | 76 | 49 | 16 | 11 | 0 | 85.53% | $400.73 | $395.50 | $299.00 | $146.42 | $154.29 | 0 |
| market-D2-P0.75-C15 | 74 | 48 | 15 | 11 | 0 | 85.14% | $375.89 | $370.66 | $276.91 | $128.44 | $154.29 | 0 |
| market-D2-P0.8-C5 | 76 | 49 | 16 | 11 | 0 | 85.53% | $403.74 | $399.55 | $302.01 | $149.42 | $149.13 | 0 |
| market-D2-P0.8-C15 | 74 | 48 | 15 | 11 | 0 | 85.14% | $377.59 | $373.41 | $278.61 | $130.14 | $149.13 | 0 |
| limit-R0.25-P0.5-B3.5 | 63 | 23 | 0 | 12 | 28 | 36.51% | $404.02 | $483.52 | $287.21 | $112.00 | $209.45 | 16 |
| limit-R0.25-P0.5-B5 | 62 | 25 | 0 | 7 | 30 | 40.32% | $572.26 | $655.77 | $482.53 | $347.94 | $131.46 | 14 |
| limit-R0.25-P0.75-B3.5 | 63 | 23 | 28 | 12 | 0 | 80.95% | $345.82 | $444.12 | $229.01 | $53.79 | $200.00 | 16 |
| limit-R0.25-P0.75-B5 | 62 | 25 | 30 | 7 | 0 | 88.71% | $486.73 | $584.92 | $397.00 | $262.41 | $130.61 | 14 |
| limit-R0.5-P0.5-B3.5 | 48 | 12 | 0 | 8 | 28 | 25.00% | $101.63 | $-9.57 | $3.17 | $-144.53 | $160.87 | 34 |
| limit-R0.5-P0.5-B5 | 47 | 14 | 0 | 4 | 29 | 29.79% | $280.02 | $217.60 | $206.39 | $95.96 | $100.00 | 32 |
| limit-R0.5-P0.75-B3.5 | 48 | 12 | 28 | 8 | 0 | 83.33% | $130.05 | $100.03 | $31.59 | $-116.11 | $150.00 | 34 |
| limit-R0.5-P0.75-B5 | 47 | 14 | 29 | 4 | 0 | 91.49% | $270.68 | $270.95 | $197.06 | $86.62 | $100.00 | 32 |

## Frozen plan

- **createdUTC:** 2026-12-18T06:32:01.588Z
- **rules:** [{"id":"hold69","partial":0.5,"buffer":5,"cooldown":900,"benchmark":"hold-benchmark"},{"id":"early76","partial":0,"buffer":5,"cooldown":900,"distance":1,"benchmark":"early-benchmark"},{"id":"middle80","partial":0.5,"buffer":3.5,"cooldown":300,"distance":1.25,"benchmark":"B3.5-D1.25-P0.5-C5"},{"id":"market-P0.75-B3.5-C5","partial":0.75,"buffer":3.5,"cooldown":300},{"id":"market-P0.75-B3.5-C15","partial":0.75,"buffer":3.5,"cooldown":900},{"id":"market-P0.75-B5-C5","partial":0.75,"buffer":5,"cooldown":300},{"id":"market-P0.75-B5-C15","partial":0.75,"buffer":5,"cooldown":900},{"id":"market-P0.8-B3.5-C5","partial":0.8,"buffer":3.5,"cooldown":300},{"id":"market-P0.8-B3.5-C15","partial":0.8,"buffer":3.5,"cooldown":900},{"id":"market-P0.8-B5-C5","partial":0.8,"buffer":5,"cooldown":300},{"id":"market-P0.8-B5-C15","partial":0.8,"buffer":5,"cooldown":900},{"id":"market-D2-P0.75-C5","partial":0.75,"buffer":5,"cooldown":300,"distance":2},{"id":"market-D2-P0.75-C15","partial":0.75,"buffer":5,"cooldown":900,"distance":2},{"id":"market-D2-P0.8-C5","partial":0.8,"buffer":5,"cooldown":300,"distance":2},{"id":"market-D2-P0.8-C15","partial":0.8,"buffer":5,"cooldown":900,"distance":2},{"id":"limit-R0.25-P0.5-B3.5","retrace":0.25,"partial":0.5,"buffer":3.5,"cooldown":300},{"id":"limit-R0.25-P0.5-B5","retrace":0.25,"partial":0.5,"buffer":5,"cooldown":300},{"id":"limit-R0.25-P0.75-B3.5","retrace":0.25,"partial":0.75,"buffer":3.5,"cooldown":300},{"id":"limit-R0.25-P0.75-B5","retrace":0.25,"partial":0.75,"buffer":5,"cooldown":300},{"id":"limit-R0.5-P0.5-B3.5","retrace":0.5,"partial":0.5,"buffer":3.5,"cooldown":300},{"id":"limit-R0.5-P0.5-B5","retrace":0.5,"partial":0.5,"buffer":5,"cooldown":300},{"id":"limit-R0.5-P0.75-B3.5","retrace":0.5,"partial":0.75,"buffer":3.5,"cooldown":300},{"id":"limit-R0.5-P0.75-B5","retrace":0.5,"partial":0.75,"buffer":5,"cooldown":300}]
- **riskUSD:** 50
- **pipSize:** 0.1
- **focus:** Higher positive-P/L win rate, higher dollar profit, fewer full losses and enough trades. Win rate includes profitable partial-then-SL; TP count is separately disclosed.
- **largerPartial:** Close 75%/80% at original raw entry-to-sweep distance; retain changed SL 3 pips beyond sweep wick and final M5/3R target. This changes the original half-close rule. It may raise win rate while reducing large winners.
- **limits:** After confirmation closes, place a limit 25%/50% of its BODY behind the next-open price. Good for three consecutive M1 candles. Cancel if planned target hits before fill, history gaps, opening price is beyond initial SL, or fill is outside sessions. One pending order or position globally.
- **fills:** Intrabar fill on each hypothetical OHLC path; opening marketable limits fill at better open. No high/low before fill can affect P/L: replay only remaining path suffix. M15 zone must still be valid in fully closed M15 structure at fill. Original signal-time M5 target remains static. No spread/queue/tick execution model; touches do not guarantee real fills.
- **preservation:** Keep all three existing benchmarks. Candidate patterns, 60% body, 60-pip move, midpoint gate, Nepal sessions and fixed $50 initial risk remain; trial stops 35/50 pips beyond confirmation wick. Fresh reference after prior zone exit and cooldown required; no stacking.
- **targets:** Original known opposing M5 zone or3R of actual initial risk, whichever closer. D2 caps at2x actual entry-to-sweep distance. Initial dollar risk stays50 for every filled order.
- **selection:** Sep18-Oct31 only, both paths: at least holding benchmark closed count and 65% gross positive-P/L win rate, full SL no greater than holding benchmark, cost020 net above holding benchmark, and cost020 drawdown <=1.25x holding benchmark. Rank worst-path cost020 net, then drawdown. Freeze before later/full comparison. If no rule qualifies, retain hold69.
- **later:** Nov1-Dec17 reset flat. Apply same criteria. All months already inspected, so neither selection nor this check is untouched validation. Adaptive repeated search; full-period best must not be portrayed as validated.
- **costs:** Gross bid OHLC, fractional position size, $50 initial risk. .20/.50 price-unit round-trip cost sensitivities are not measured fees. Missing minute censors, unresolved excluded. Historical broker DST unverified.
- **sources:** [{"title":"Investor.gov: order types and fill limitations","url":"https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins/investor-bulletins-14"}]

## Frozen selection

{
  "frozenUTC": "2026-12-18T06:32:03.352Z",
  "selected": {
    "id": "hold69",
    "partial": 0.5,
    "buffer": 5,
    "cooldown": 900,
    "benchmark": "hold-benchmark"
  },
  "eligible": [],
  "trainingOnly": true
}

## Monthly gross P/L (HL)

| Rule | Sep18–30 | October | November | Dec1–17 |
|---|---:|---:|---:|---:|
| hold69 | $243.82 | $123.38 | $155.37 | $74.74 |
| early76 | $86.61 | $100.66 | $117.29 | $117.95 |
| middle80 | $73.26 | $198.21 | $173.92 | $71.38 |
| market-P0.75-B3.5-C5 | $148.02 | $107.06 | $200.55 | $87.65 |
| market-P0.75-B3.5-C15 | $114.74 | $107.06 | $195.56 | $72.23 |
| market-P0.75-B5-C5 | $155.15 | $112.02 | $154.81 | $84.42 |
| market-P0.75-B5-C15 | $155.15 | $112.02 | $151.06 | $72.31 |
| market-P0.8-B3.5-C5 | $129.88 | $106.64 | $206.31 | $88.92 |
| market-P0.8-B3.5-C15 | $96.77 | $106.64 | $199.99 | $69.84 |
| market-P0.8-B5-C5 | $137.42 | $109.75 | $154.94 | $86.80 |
| market-P0.8-B5-C15 | $137.42 | $109.75 | $150.19 | $71.82 |
| market-D2-P0.75-C5 | $106.46 | $103.94 | $100.63 | $89.70 |
| market-D2-P0.75-C15 | $98.74 | $97.76 | $89.69 | $89.70 |
| market-D2-P0.8-C5 | $105.78 | $104.52 | $101.60 | $91.84 |
| market-D2-P0.8-C15 | $96.31 | $98.34 | $91.10 | $91.84 |
| limit-R0.25-P0.5-B3.5 | $191.14 | $93.87 | $136.14 | $-17.13 |
| limit-R0.25-P0.5-B5 | $220.87 | $154.27 | $118.69 | $78.43 |
| limit-R0.25-P0.75-B3.5 | $131.72 | $77.75 | $188.04 | $-51.69 |
| limit-R0.25-P0.75-B5 | $157.78 | $137.63 | $145.18 | $46.14 |
| limit-R0.5-P0.5-B3.5 | $60.72 | $22.49 | $49.84 | $-31.42 |
| limit-R0.5-P0.5-B5 | $101.92 | $51.00 | $98.86 | $28.24 |
| limit-R0.5-P0.75-B3.5 | $34.36 | $43.68 | $73.07 | $-21.07 |
| limit-R0.5-P0.75-B5 | $73.24 | $63.32 | $105.54 | $28.58 |

Adaptive repeated same-history research, not evidence of reliable future returns. No live changes.
