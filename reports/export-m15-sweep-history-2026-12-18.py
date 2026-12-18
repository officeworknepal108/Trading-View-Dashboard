"""Read-only price export for the offline 15 Min Sweep Entry study."""
import json
import time
from datetime import datetime, timezone
from pathlib import Path
import MetaTrader5 as mt5

if not mt5.initialize(path=r'C:\Program Files\MetaTrader 5\terminal64.exe', timeout=5000):
    raise RuntimeError(f'MT5 unavailable: {mt5.last_error()[0]}')
try:
    tick = mt5.symbol_info_tick('XAUUSD')
    if tick is None:
        raise RuntimeError('No tick for timestamp normalization')
    delta = tick.time - time.time()
    offset = round(delta / 3600) * 3600
    if abs(delta - offset) > 120 or abs(offset) > 12 * 3600:
        raise RuntimeError('Tick is too stale to normalize broker timestamps')
    candles = {}
    for name, tf, count, seconds in [
        ('M1', mt5.TIMEFRAME_M1, 99000, 60),
        ('M5', mt5.TIMEFRAME_M5, 30000, 300),
        ('M15', mt5.TIMEFRAME_M15, 16000, 900),
    ]:
        rates = mt5.copy_rates_from_pos('XAUUSD', tf, 0, count)
        if rates is None or len(rates) < count:
            raise RuntimeError(f'Insufficient {name} history: {mt5.last_error()[0]}')
        candles[name] = [dict(time=int(b['time'])-offset, open=float(b['open']),
                              high=float(b['high']), low=float(b['low']), close=float(b['close']),
                              volume=int(b['tick_volume']), complete=int(b['time'])+seconds <= tick.time)
                         for b in rates]
    output = dict(source='Read-only XAUUSD bid OHLC from primary MT5 terminal; no account or order data.',
                  fetchedUTC=datetime.now(timezone.utc).isoformat(), brokerClockOffsetSeconds=offset,
                  timestampMethod='Nearest-hour fresh broker tick minus UTC; subtract once.', candles=candles)
    target = Path(__file__).with_name('m15-sweep-market-data-2026-12-18.json')
    target.write_text(json.dumps(output, separators=(',', ':')), encoding='utf-8')
    print(json.dumps(dict(file=str(target), offset=offset, coverage={
        k:dict(bars=len(v), firstUTC=datetime.fromtimestamp(v[0]['time'], timezone.utc).isoformat(),
               lastUTC=datetime.fromtimestamp(v[-1]['time'], timezone.utc).isoformat())
        for k,v in candles.items()}), indent=2))
finally:
    mt5.shutdown()
