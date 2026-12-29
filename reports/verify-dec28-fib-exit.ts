import fs from 'node:fs';
import { runVolumeStudy } from '../src/services/volumeEngulfingStudy';
import { scalpOneToOneChartHistory } from '../src/services/scalpOneToOne';
import { createOpposingFibSnapshot } from '../src/services/opposingFibSnapshot';
const { candles } = JSON.parse(fs.readFileSync('reports/dec28-fib-exit-candles.json', 'utf8'));
const signalAt = Date.parse('2026-12-28T16:15:00Z') / 1000;
const cutoff = signalAt + 13 * 900;
const study = runVolumeStudy({ symbol: 'XAUUSD', timeframe: 'M15', biasTimeframe: 'H4',
  h4EmaFilter: true, h1TrendlineFilter: true, cutoff, lookback: 24, candles });
const record = study.records.find(r => r.signal.time === signalAt);
if (!record) throw Error('Pictured signal not found in captured candles');
const snapshot = createOpposingFibSnapshot(candles);
console.time('history');
const history = scalpOneToOneChartHistory(record, candles, cutoff, snapshot);
console.timeEnd('history');
console.log(JSON.stringify({ signal: record.signal, fills: history.fills.map(f => ({ leg: f.leg, outcome: f.outcome,
  entry: f.trade.entry, stopLoss: f.trade.stopLoss, takeProfit: f.trade.takeProfit, resolvedAt: f.trade.resolvedAt,
  exitZone: f.trade.exitZone, closePrice: f.trade.closePrice, realizedReturnR: f.trade.realizedReturnR })) }, null, 2));
