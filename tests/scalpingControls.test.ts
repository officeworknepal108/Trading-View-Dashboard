import assert from 'node:assert/strict';
import test from 'node:test';
import { controlledTradeStyle, normalizeScalpingTimeframes } from '../src/services/scalpingControls';
import { isTradeStyleEnabled, mt5SignalDisabledReason } from '../src/services/mt5Automation';
import { formatTelegramTradeMessage } from '../src/services/telegramMessages';

const m5 = { symbol: 'XAUUSD', source: 'MTF', tradeStyle: 'INTRADAY', zoneTimeframe: 'H1', signalTimeframe: 'M5' } as const;
const base = { scalpingEnabled: true, intradayEnabled: false, enabledTimeframes: ['M1', 'M5', 'M15', 'H1'] as const };

test('M1 MTF can be disabled independently of M1 engulfing and M5 MTF', () => {
  const config = { ...base, scalpingMtfTimeframes: ['M5'] as const, scalpingEngulfingTimeframes: ['M1'] as const };
  const m1 = { ...m5, tradeStyle: 'SCALPING' as const, signalTimeframe: 'M1' as const };
  assert.equal(isTradeStyleEnabled(config, m1), false);
  assert.match(mt5SignalDisabledReason(config, m1)!, /Scalping/);
  assert.equal(isTradeStyleEnabled(config, { ...m1, source: 'ENGULFING' }), true);
  assert.equal(isTradeStyleEnabled(config, { ...m1, source: 'ENGULFING', signalTimeframe: 'M5' }), false);
  assert.equal(isTradeStyleEnabled(config, m5), true);
  assert.equal(mt5SignalDisabledReason(config, m5), undefined);
  assert.match(mt5SignalDisabledReason({ ...config, enabledTimeframes: ['M1', 'H1'] }, m5)!, /M5/);
  assert.equal(isTradeStyleEnabled({ ...config, scalpingEnabled: false, intradayEnabled: true }, m5), false);
  assert.equal(isTradeStyleEnabled(config, { ...m5, zoneTimeframe: 'H4', signalTimeframe: 'M15' }), false);
});

test('every combination of route timeframes is independent and empty selections survive normalization', () => {
  for (let mask = 0; mask < 16; mask++) {
    const engulfing = (['M1', 'M5'] as const).filter((_, i) => mask & (1 << i));
    const mtf = (['M1', 'M5'] as const).filter((_, i) => mask & (1 << (i + 2)));
    for (const source of ['MTF', 'ENGULFING'] as const) for (const signalTimeframe of ['M1', 'M5'] as const) {
      const signal = { ...m5, tradeStyle: 'SCALPING' as const, source, signalTimeframe };
      assert.equal(isTradeStyleEnabled({ ...base, scalpingEngulfingTimeframes: engulfing, scalpingMtfTimeframes: mtf }, signal),
        (source === 'MTF' ? mtf : engulfing).includes(signalTimeframe));
    }
  }
  assert.deepEqual(normalizeScalpingTimeframes([]), []);
  assert.deepEqual(normalizeScalpingTimeframes(['M5', 'M5', 'H1']), ['M5']);
  assert.deepEqual(normalizeScalpingTimeframes(undefined), ['M1', 'M5']);
});

test('M5 MTF moves category without changing its execution model or Forex routes', () => {
  const saved = JSON.stringify(m5);
  assert.equal(controlledTradeStyle(m5), 'SCALPING');
  assert.equal(controlledTradeStyle({ ...m5, symbol: 'EURUSD' }), 'INTRADAY');
  assert.equal(controlledTradeStyle({ ...m5, source: 'ENGULFING' }), 'INTRADAY');
  assert.equal(JSON.stringify(m5), saved);
  const text = formatTelegramTradeMessage({ ...m5, id: 'm5', kind: 'tp', direction: 'BUY', zoneName: 'RBS', engulfingType: 'T1',
    entry: 100, stopLoss: 99, takeProfit: 103, riskPips: 10, rewardRisk: 3, openedAt: 1000 },
  { tradeNumber: 1, tradeDate: '2026-12-01' });
  assert.match(text, /SCALPING/);
  assert.doesNotMatch(text, /INTRADAY/);
});
