"""Independent price/stop/payoff/portfolio audit of the offline Gold-zone study."""
import bisect
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

root = Path(__file__).resolve().parent.parent
stem = root / 'reports/m15-zone-engulfing-updated-backtest-2026-12-23'
result = json.loads(stem.with_suffix('.json').read_text(encoding='utf-8'))
method = result['method']
source = root / method['source']
assert hashlib.sha256(source.read_bytes()).hexdigest() == method['sourceSHA256']
for name, digest in method['sourceFiles'].items():
    assert hashlib.sha256((root / name).read_bytes()).hexdigest() == digest, name
archive = json.loads(source.read_text(encoding='utf-8'))
until = int(datetime.fromisoformat(method['untilExclusiveUTC'].replace('Z', '+00:00')).timestamp())
from_time = int(datetime.fromisoformat(method['fromUTC'].replace('Z', '+00:00')).timestamp())
bars = sorted({b['time']: b for b in archive['candles']['M1'] if b.get('complete') is not False
               and b['time'] + 60 <= until}.values(), key=lambda b: b['time'])
times = [b['time'] for b in bars]

def near(a, b):
    assert abs(a-b) <= 1e-6 * max(1, abs(a), abs(b)), (a, b)

def session(t):
    minute = ((t + 20700) // 60) % 1440
    return any(a <= minute <= z for a, z in [(345,495), (705,885), (1065,1245)])

def independently_replay(row, mode, path):
    # Work in signed R coordinates. Ordered boundary crossings are independent
    # of the TypeScript price-level traversal used by the research runner.
    partial = False
    remaining = 1.0
    realized = 0.0
    status = 'OPEN AT END'
    end = until
    gap_crossings = 0
    index = bisect.bisect_left(times, row['entryAt'])
    assert bars[index]['time'] == row['entryAt']
    sign = row['sign']
    def r(price):
        return sign * (price - row['entry']) / row['risk']
    def visit(value, opening=False):
        nonlocal partial, remaining, realized, status
        stop = 0.0 if partial else -1.0
        if value <= stop + 1e-9:
            realized += remaining * (value if opening else stop)
            remaining = 0
            status = 'PARTIAL THEN BE' if partial else 'SL'
            return
        if mode == 'HALF_1R_BE' and not partial and value >= 1 - 1e-9:
            realized += .5
            remaining -= .5
            partial = True
        if value >= 3 - 1e-9:
            realized += remaining * 3
            remaining = 0
            status = 'TP'
    for i in range(index, len(bars)):
        b = bars[i]
        if i > index and b['time'] != bars[i-1]['time'] + 60:
            gap_crossings += 1
        points = [r(b[k]) for k in (['open','high','low','close'] if path == 'HL' else ['open','low','high','close'])]
        visit(points[0], True)
        for a, z in zip(points, points[1:]):
            if remaining <= 1e-8:
                break
            levels = sorted([v for v in [-1.0,0.0,1.0,3.0] if min(a,z) <= v <= max(a,z)], reverse=z<a)
            for value in levels + [z]:
                visit(value)
                if remaining <= 1e-8:
                    break
        if remaining <= 1e-8:
            end = b['time'] + 60
            break
    return status, end, realized, remaining, gap_crossings

checked = 0
for mode, scenarios in result['results'].items():
    for path in ['HL','LH']:
        bundle = scenarios[path]
        rows = bundle['rows']
        used = set()
        occupied_until = float('-inf')
        for row in rows:
            assert from_time <= row['entryAt'] < until and session(row['entryAt'])
            assert row['entryAt'] >= occupied_until
            assert row['zoneKey'] not in used
            used.add(row['zoneKey'])
            step = 60 if row['confirmationTimeframe'] == 'M1' else 300
            assert (row['zoneTimeframe'],row['confirmationTimeframe']) in [('M15','M1')]
            assert row['signalAt'] + step == row['entryAt']
            assert row['h1LastClosed'] + 3600 <= row['entryAt']
            pattern = row['pattern']
            assert len(pattern) == (2 if row['engulfingType'] == 'T1' else 3)
            assert row['engulfingType'] in ['T1','T2','T3']
            assert all(b.get('complete') is not False for b in pattern)
            assert all(b['time'] == pattern[0]['time'] + i*step for i,b in enumerate(pattern))
            last = pattern[-1]
            assert abs(last['close']-last['open']) / (last['high']-last['low']) + 1e-9 >= .6
            wick = min(b['low'] for b in pattern) if row['sign'] == 1 else max(b['high'] for b in pattern)
            near(row['stop'], wick - row['sign']*(.5 if step == 60 else .8))
            near(row['risk'], row['sign']*(row['entry']-row['stop']))
            near(row['target'], row['entry']+row['sign']*3*row['risk'])
            preferred = row['zoneName'] in ['TJL2','QML','QML A+','QML A++','ISS L4']
            near(row['cashRisk'], 50 if preferred or row['fibConfluence'] else 25)
            near(row['cashRisk'], 50*row['multiplier'])
            touched = [b for b in pattern if b['time'] >= row['zoneActivated'] and b['time'] > row['zoneStart']
                       and b['low'] <= row['zoneTop'] and b['high'] >= row['zoneBottom']]
            assert touched
            if row['zoneTop']-row['zoneBottom'] >= 6-1e-8:
                midpoint = (row['zoneTop']+row['zoneBottom'])/2
                assert any(b['low'] <= midpoint if row['sign'] == 1 else b['high'] >= midpoint for b in touched)
            status, end, net_r, remaining, gaps = independently_replay(row,mode,path)
            assert status == row['status'] and end == row['endTime'], (row['id'], status, row['status'])
            near(net_r, row['netR']); near(remaining,row['remaining'])
            assert gaps == row['gapCrossings']
            if remaining < 1e-8:
                near(row['grossUSD'], net_r*row['cashRisk'])
                near(row['cost020USD'], row['grossUSD']-.2/row['risk']*row['cashRisk'])
                near(row['cost050USD'], row['grossUSD']-.5/row['risk']*row['cashRisk'])
            occupied_until = end
            checked += 1
        summary = bundle['summary']
        closed = [r for r in rows if r['remaining'] < 1e-8]
        assert summary['closed'] == len(closed)
        assert summary['TP'] + summary['SL'] + summary['partialThenBE'] == len(closed)
        near(summary['grossUSD'],sum(r['grossUSD'] for r in closed))
        wins = sum(r['grossUSD'] > 1e-7 for r in closed)
        near(summary['winPercent'],wins/len(closed)*100 if closed else 0)
        for group in ['byType','byRoute','byRouteType','byMonth','byZone','byRisk']:
            assert sum(s['closed'] for s in bundle[group].values()) == len(closed)
            near(sum(s['grossUSD'] for s in bundle[group].values()),summary['grossUSD'])
audit = dict(passed=True, checkedScenarioTrades=checked, sourceAndCodeHashesVerified=True,
             independentlyReplayed=True, riskAndDepthChecked=True, portfoliosAndSummaryReconciled=True)
(root/'reports/m15-zone-engulfing-updated-backtest-2026-12-23-audit.json').write_text(json.dumps(audit,indent=2))
print(json.dumps(audit,indent=2))
