"""Price-only MT5 export for offline research. No account, order, or config operations."""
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
        raise RuntimeError('No XAUUSD tick available for clock normalization')
    delta = tick.time - time.time()
    offset = round(delta / 3600) * 3600
    if abs(delta - offset) > 120 or abs(offset) > 12 * 3600:
        raise RuntimeError('Cannot establish a fresh broker-to-UTC offset')
    candles = {}
    for name, count, seconds in [('M1', 99000, 60), ('M5', 35000, 300),
                                 ('M15', 20000, 900), ('M30', 12000, 1800),
                                 ('H1', 15000, 3600), ('H4', 6000, 14400), ('D', 3000, 86400)]:
        rates = mt5.copy_rates_from_pos('XAUUSD', getattr(mt5, 'TIMEFRAME_' + ('D1' if name == 'D' else name)), 0, count)
        if rates is None or len(rates) < 1500:
            raise RuntimeError(f'Insufficient {name} history: {mt5.last_error()[0]}')
        candles[name] = [dict(time=int(b['time']) - offset, open=float(b['open']),
                             high=float(b['high']), low=float(b['low']), close=float(b['close']),
                             volume=int(b['tick_volume']), complete=int(b['time']) + seconds <= tick.time)
                         for b in rates]
    target = Path(__file__).with_name('gold-zone-market-data-2026-12-23.json')
    target.write_text(json.dumps(dict(source='Read-only native XAUUSD bid OHLC from existing primary MT5 terminal.',
        fetchedUTC=datetime.now(timezone.utc).isoformat(), brokerClockOffsetSeconds=offset,
        timestampMethod='Fresh tick nearest-hour offset; historical DST is not independently verified.',
        candles=candles), separators=(',', ':')), encoding='utf-8')
    print(json.dumps(dict(file=str(target), offset=offset, coverage={k:dict(bars=len(v),
        firstUTC=datetime.fromtimestamp(v[0]['time'], timezone.utc).isoformat(),
        lastUTC=datetime.fromtimestamp(v[-1]['time'], timezone.utc).isoformat()) for k,v in candles.items()}), indent=2))
finally:
    mt5.shutdown()
