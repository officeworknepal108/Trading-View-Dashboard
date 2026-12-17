"""Read-only historical price export from the already-running primary terminal."""
import json
import time
from datetime import datetime,timezone
from pathlib import Path
import MetaTrader5 as mt5

if not mt5.initialize(path=r'C:\Program Files\MetaTrader 5\terminal64.exe',timeout=5000):
    raise RuntimeError(f'MT5 connection failed: {mt5.last_error()[0]}')
try:
    tick=mt5.symbol_info_tick('XAUUSD')
    if not tick:
        raise RuntimeError('No fresh gold tick for timestamp normalization')
    offset=round((tick.time-time.time())/3600)*3600
    if abs(tick.time-time.time()-offset)>120 or abs(offset)>12*3600:
        raise RuntimeError('Tick too stale to infer broker clock offset')
    candles={}
    for name,tf,count,seconds in [('M1',mt5.TIMEFRAME_M1,50000,60),('M5',mt5.TIMEFRAME_M5,10000,300),('M15',mt5.TIMEFRAME_M15,8000,900)]:
        rates=mt5.copy_rates_from_pos('XAUUSD',tf,0,count)
        if rates is None or len(rates)<1500:
            raise RuntimeError(f'Insufficient {name} history')
        candles[name]=[dict(time=int(b['time'])-offset,open=float(b['open']),high=float(b['high']),
                            low=float(b['low']),close=float(b['close']),volume=int(b['tick_volume']),
                            complete=int(b['time'])+seconds<=tick.time) for b in rates]
    output={'source':'Read-only XAUUSD bid history from already-running primary MT5 terminal; no orders or account data.',
            'fetchedUTC':datetime.now(timezone.utc).isoformat(),'brokerClockOffsetSeconds':offset,
            'timestampMethod':'Subtract nearest-hour fresh tick-minus-UTC clock offset; fail if residual >120 seconds.',
            'candles':candles}
    path=Path(__file__).resolve().parent/'one-minute-entry-newer-market-data-2026-12-17.json'
    path.write_text(json.dumps(output,separators=(',',':')),encoding='utf-8')
    print(json.dumps({'file':str(path),'offset':offset,'coverage':{k:{'bars':len(v),'first':v[0]['time'],'last':v[-1]['time']} for k,v in candles.items()}},indent=2))
finally:
    mt5.shutdown()
