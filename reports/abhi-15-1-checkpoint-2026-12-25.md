# Abhi 15/1 Stratgy — saved checkpoint

Final user decision: keep the **50-pip maximum total entry-to-SL distance**, including the **5-pip buffer**. RF is **neutral**, neither a win nor a loss.

## Implemented behavior

- M15 structure supplies the zone; M1 supplies the engulfing entry confirmation. The current H1 main-direction filter is retained.
- For SELL, SL is the highest wick in the current setup range plus 5 pips. For BUY, use the lowest wick minus 5 pips. Any candle can supply that wick; no HH/HL/LH/LL or engulfing label is required.
- The current zone visit starts at a touch after activation. Before the engulfing formation, a full M1 candle below a sell zone or above a buy zone ends that visit. The next touch starts a fresh range. Stop-side excursions and all candles of the engulfing formation remain included.
- Stop calculation ends at completed confirmation. Missing or truncated range history cannot establish the wick extreme.
- The SL stays beyond the wick. If next-open entry would exceed 50 pips total risk distance, the limit entry moves to the 50-pip distance. Risk sizing and the opposing-zone target use the resulting entry and SL.
- H1/M5 keeps its existing stop calculation.
- Active Abhi 15/1 trade drawings and table rows remain visible. Final SL/TP2 touches remove drawings; completed table rows expire after five completed bars on the chart being viewed. Final position closures also retire drawings. RF checkpoints with remaining volume are still active.

## Validation

The final checkpoint regression suite passed **153 tests**, covering arbitrary-wick, BUY/SELL, visit-reset, incomplete-history, drawing, table and MT5 checks. The production planner matches all eleven approved corrected-stop candidate plans. The final cap-study independent audit passed 103 candidate records and 380 replayed scenario rows. Final checkpoint validation logs are saved locally alongside this file.

The corrected-stop study had 10 completed trades: **3 TP2 wins, 2 SL losses, 5 neutral RF exits**. Simulated cash proceeds were **$520.45 before actual costs**, versus $417.61 for the former pattern-only stop. Cash figures retain the existing staged partial-exit model and use fixed $50 full / $25 half setup risk; they do not classify RF as a win.

## SL-cap study and final choice

[Full cap comparison](abhi-15-1-sl-cap-study-2026-12-25.html), [summary CSV](abhi-15-1-sl-cap-study-2026-12-25-summary.csv), and [independent audit](abhi-15-1-sl-cap-study-2026-12-25-audit.json).

Tested caps: 20, 30, 40, 50, 60, 80, 100 pips and natural wick stop without a cap. Each variant independently qualifies entries and schedules its portfolio.

- 40 pips returned $539.10 under open-high-low-close, but $371.77 under open-low-high-close.
- 50 pips returned $520.45 under both tested orders, with 3 wins / 2 losses / 5 RF.
- The user explicitly chose to retain 50 pips.

These are historical bid-OHLC simulations on September 23–December 22, 2026 Nepal dates. The reused, small sample is not an independent holdout or proof of an optimal future cap. The two price paths are scenario tests, not tick reconstruction or guaranteed outcome bounds. Historical report checksums capture the code/data state at each experiment; earlier studies predate the production SL implementation.

No live risk, account connection, broker orders or SL-cap setting was changed by the comparison studies. This checkpoint saves the code and research; it does not restart the running server or publish/push the repository.
