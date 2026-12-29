import assert from 'node:assert/strict';
import test from 'node:test';
import { createGoldCountertrendGuard, GoldCountertrendHistoryCache, enforceGoldCountertrendQueue, goldCountertrendDecision, goldCountertrendSignalVisible,
  GOLD_COUNTERTREND_WAIT, GOLD_COUNTERTREND_DATA_WAIT, type GoldCountertrendSignal } from '../src/services/goldCountertrend';
import type { StructureCandle, StructureLine } from '../src/services/marketStructure';
import type { MarketTrend, TradeTimeframe } from '../src/services/tradeLevels';
import { StructureAnalysisCache } from '../src/services/structureAnalysis';

const signal: GoldCountertrendSignal = { symbol: 'XAUUSD', source: 'ENGULFING', tradeStyle: 'INTRADAY',
  direction: 'BUY', signalAt: 3_000_000, signalTimeframe: 'M15' };
const line = (direction: 'bullish' | 'bearish', toTime = signal.signalAt - 1800,
  type: StructureLine['type'] = 'choch'): StructureLine => ({ id: `${type}:${toTime}`, type, direction,
  fromTime: toTime - 900, fromPrice: 100, toTime, toPrice: 100 });

for (const direction of ['BUY', 'SELL'] as const) test(`${direction}: opposing D1/H4/H1 requires external M15 CHoCH before the engulfing`, () => {
  const same = direction === 'BUY' ? 'bullish' : 'bearish';
  const opposite = direction === 'BUY' ? 'bearish' : 'bullish';
  const s = { ...signal, direction };
  const bias: Partial<Record<TradeTimeframe, MarketTrend>> = { D: opposite, H4: opposite, H1: opposite, M15: opposite };
  const check = (m15: MarketTrend, lines: StructureLine[]) => goldCountertrendDecision(s, { ...bias, M15: m15 }, lines);
  assert.deepEqual(check(opposite, []), { blocked: true, reason: GOLD_COUNTERTREND_WAIT });
  assert.equal(check(same, []).blocked, true, 'trend alone cannot substitute for the CHoCH');
  assert.equal(check(same, [line(same, undefined, 'internal-choch')]).blocked, true);
  assert.equal(check(same, [line(same, undefined, 'bos')]).blocked, true);
  assert.equal(check(same, [line(opposite)]).blocked, true);
  assert.equal(check('neutral', [line(same)]).blocked, true);
  assert.equal(check(opposite, [line(same)]).blocked, true);
  assert.equal(check(same, [line(same)]).blocked, false);
  assert.equal(check(same, [line(same, s.signalAt - 900)]).blocked, false, 'previous M15 candle closed');
  assert.equal(check(same, [line(same, s.signalAt - 899)]).blocked, true);
  assert.equal(check(same, [line(same, s.signalAt)]).blocked, true, 'the engulfing cannot be its own CHoCH permission');
  assert.equal(check(same, [line(same, s.signalAt + 900)]).blocked, true);
  assert.equal(check(same, [line(same), line(opposite, s.signalAt - 900)]).blocked, true);
  assert.equal(check(same, [line(same), line(opposite, s.signalAt - 900, 'bos')]).blocked, true);
  assert.equal(check(same, [line(same), line(same, s.signalAt - 900, 'bos')]).blocked, false);
  for (const tf of ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D'] as const)
    assert.equal(goldCountertrendDecision({ ...s, signalTimeframe: tf }, bias, []).blocked, true);
  for (const source of ['ENGULFING', 'MTF']) for (const tradeStyle of ['INTRADAY', 'SCALPING', 'SCALP_1_1'])
    assert.equal(goldCountertrendDecision({ ...s, source, tradeStyle }, bias, []).blocked, true);
});

test('mixed higher directions keep their existing policy; missing data waits; other instruments and Bollinger retain their rules', () => {
  const bias = { D: 'bearish', H4: 'bearish', H1: 'bearish', M15: 'bearish' } as const;
  for (const tf of ['D', 'H4', 'H1'] as const) {
    assert.equal(goldCountertrendDecision(signal, { ...bias, [tf]: 'bullish' }, []).blocked, false);
    assert.equal(goldCountertrendDecision(signal, { ...bias, [tf]: 'neutral' }, []).blocked, false);
  }
  for (const tf of ['D', 'H4', 'H1', 'M15'] as const)
    assert.deepEqual(goldCountertrendDecision(signal, { ...bias, [tf]: undefined }, []),
      { blocked: true, reason: GOLD_COUNTERTREND_DATA_WAIT });
  assert.equal(goldCountertrendDecision({ ...signal, symbol: 'EURUSD' }, {}, []).blocked, false);
  assert.equal(goldCountertrendDecision({ ...signal, tradeStyle: 'BOLLINGER_M5' }, {}, []).blocked, false);
  assert.equal(goldCountertrendDecision({ ...signal, source: 'BOLLINGER' }, {}, []).blocked, false);
});

const upward = [100, 102, 104, 103, 102, 105, 107, 106, 105, 108, 110, 109, 108, 111, 113, 112, 111, 114];
const downward = [...upward, 113, 112, 109, 107, 110, 108, 105, 103, 106, 104, 101];
const seconds = { M15: 900, H1: 3600, H4: 14400, D: 86400 };

test('persistent replay countertrend cache agrees with fresh calculations after every historical update', () => {
  const caches = [new StructureAnalysisCache(), new GoldCountertrendHistoryCache()];
  const feeds = Object.fromEntries(Object.keys(seconds).map(tf => [tf, bars(downward, tf as keyof typeof seconds)]));
  const compare = () => {
    const fresh = createGoldCountertrendGuard(feeds);
    const cached = caches.map(cache => createGoldCountertrendGuard(feeds, cache));
    for (const signalAt of [9000, 20000, 80000, 2_000_000,
      signal.signalAt - 18000, signal.signalAt - 9000, signal.signalAt, signal.signalAt + 9000]) {
      for (const direction of ['BUY', 'SELL'] as const) {
        const entry = { ...signal, signalAt, direction };
        for (const guard of cached) assert.deepEqual(guard(entry), fresh(entry));
      }
    }
  };
  compare(); compare();
  feeds.M15[10].high += 8;
  compare();
  feeds.H1[8].complete = false;
  compare();
  feeds.M15 = feeds.M15.slice(0, 15);
  compare();
  feeds.D = [];
  compare();
});
function bars(prices: number[], tf: keyof typeof seconds): StructureCandle[] {
  return prices.map((close, i) => {
    const open = prices[Math.max(0, i - 1)];
    return { time: signal.signalAt - (prices.length - i) * seconds[tf], open, close,
      high: Math.max(open, close) + .2, low: Math.min(open, close) - .2, complete: true };
  });
}
function history(higher = downward, lower = downward): Partial<Record<TradeTimeframe, StructureCandle[]>> {
  return { D: bars(higher, 'D'), H4: bars(higher, 'H4'), H1: bars(higher, 'H1'), M15: bars(lower, 'M15') };
}

test('real completed structure blocks the pictured direction and admits a later confirmed M15 reversal', () => {
  assert.deepEqual(createGoldCountertrendGuard(history())(signal), { blocked: true, reason: GOLD_COUNTERTREND_WAIT });
  const sell = { ...signal, direction: 'SELL' as const };
  assert.equal(createGoldCountertrendGuard(history(upward, upward))(sell).blocked, true);
  assert.equal(createGoldCountertrendGuard(history(upward, downward))(sell).blocked, false);
  assert.equal(createGoldCountertrendGuard({})(signal).reason, GOLD_COUNTERTREND_DATA_WAIT);
});

test('future candles and forming higher-timeframe reversals cannot change an earlier decision', () => {
  const original = history();
  const decision = createGoldCountertrendGuard(original)(signal);
  const changed = Object.fromEntries(Object.entries(original).map(([tf, candles]) => [tf, [...candles!,
    { time: signal.signalAt + 86400, open: 110, high: 220, low: 100, close: 210, complete: true },
    { time: signal.signalAt, open: 110, high: 220, low: 100, close: 210, complete: false },
  ]]));
  assert.deepEqual(createGoldCountertrendGuard(changed)(signal), decision);
  assert.deepEqual(createGoldCountertrendGuard(history(upward, downward))({ ...signal,
    direction: 'SELL', signalAt: signal.signalAt - 10 * 900 }).blocked, true,
  'a later M15 CHoCH cannot authorize the older engulfing');
});

test('queue enforcement rejects unqualified entries and leaves accepted positions and manual closures intact', () => {
  const rows = ['QUEUED', 'CLAIMED', 'PLACED', 'ACTIVE', 'RISK_FREE', 'CLOSED', 'TP', 'SL'].map((status, i) =>
    ({ ...signal, id: String(i), status, updatedAt: 1 }));
  const original = structuredClone(rows);
  assert.equal(enforceGoldCountertrendQueue(rows, createGoldCountertrendGuard(history()), 10).size, 0);
  assert.equal(rows[0].status, 'REJECTED');
  assert.deepEqual(rows.slice(1), original.slice(1));
  const waiting = [{ ...signal, id: 'missing', status: 'QUEUED', updatedAt: 1 }];
  assert.deepEqual([...enforceGoldCountertrendQueue(waiting, createGoldCountertrendGuard({}), 10)], ['missing']);
  assert.equal(waiting[0].status, 'QUEUED');
  const valid = [{ ...signal, direction: 'SELL' as const, id: 'valid', status: 'QUEUED', updatedAt: 1 }];
  assert.equal(enforceGoldCountertrendQueue(valid, createGoldCountertrendGuard(history(upward, downward)), 10).size, 0);
  assert.equal(valid[0].status, 'QUEUED');
});

test('rejected submissions cannot recreate blocked chart rows, while real broker orders and positions remain visible', () => {
  const guard = createGoldCountertrendGuard(history());
  for (const status of ['QUEUED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'SIMULATED'])
    assert.equal(goldCountertrendSignalVisible({ ...signal, status }, guard), false);
  for (const status of ['CLAIMED', 'PLACED', 'ACTIVE', 'RISK_FREE', 'CLOSED', 'TP', 'SL', 'RF']) {
    assert.equal(goldCountertrendSignalVisible({ ...signal, status }, guard), true);
    assert.equal(goldCountertrendSignalVisible({ ...signal, status, preview: true }, guard), false,
      'a simulation cannot masquerade as a real broker position');
  }
});
