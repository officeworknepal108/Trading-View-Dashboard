"""Independent numeric/ledger replay. Qualification uses the frozen production-rule evidence."""
import bisect
import hashlib
import json
from datetime import datetime
from pathlib import Path

root = Path(__file__).resolve().parent.parent
stem = root / 'reports/abhi-15-1-zone-visit-sl-2026-12-24'
a = json.loads(stem.with_suffix('.json').read_text(encoding='utf-8'))
method = a['method']
source = root / method['source']
assert hashlib.sha256(source.read_bytes()).hexdigest() == method['sourceSHA256']
for file, digest in method['sourceFiles'].items():
    assert hashlib.sha256((root / file).read_bytes()).hexdigest() == digest, file
archive = json.loads(source.read_text(encoding='utf-8'))
until = int(datetime.fromisoformat(method['untilExclusiveUTC'].replace('Z', '+00:00')).timestamp())
start = int(datetime.fromisoformat(method['fromUTC'].replace('Z', '+00:00')).timestamp())
bars = sorted({b['time']: b for b in archive['candles']['M1'] if b.get('complete') is not False
               and b['time'] + 60 <= until}.values(), key=lambda b: b['time'])
times = [b['time'] for b in bars]
native = {tf: {b['time']: b for b in items} for tf, items in archive['candles'].items()}

def near(x, y):
    assert abs(x - y) <= 1e-6 * max(1, abs(x), abs(y)), (x, y)

def minute(t):
    return ((int(t) + 20700) // 60) % 1440

def session(t):
    return any(lo <= minute(t) <= hi for lo, hi in [(345,495),(705,885),(1065,1245)])

def session_end(t):
    for lo, hi in [(345,495),(705,885),(1065,1245)]:
        if lo <= minute(t) <= hi:
            return (int(t) // 60) * 60 + (hi-minute(t)+1)*60
    raise AssertionError('Outside session')

def check_candidate(r):
    assert start <= r['plannedAt'] < until and session(r['plannedAt'])
    assert r['zoneCategory'] != 'internal' and not r['zoneName'].startswith('Internal ')
    assert not (r.get('choch') or {}).get('zoneName','').startswith('Internal ')
    step = 60 if r['confirmationTimeframe'] == 'M1' else 300
    assert (r['zoneTimeframe'],r['confirmationTimeframe']) in [('M15','M1'),('H1','M5')]
    assert r['signalAt'] + step == r['plannedAt']
    assert r['h1LastClosed'] + 3600 <= r['plannedAt']
    assert r['h1Structure'] == ('bullish' if r['sign'] == 1 else 'bearish')
    assert r['direction'] == ('BUY' if r['sign'] == 1 else 'SELL')
    if r['zoneTimeframe'] == 'M15':
        assert r['h1OverlapCount'] == 0
    pattern = r['pattern']
    assert len(pattern) == (2 if r['engulfingType'] == 'T1' else 3)
    assert r['engulfingType'] in ['T1','T2','T3']
    assert all(b['time'] == pattern[0]['time'] + i*step for i,b in enumerate(pattern))
    for b in pattern:
        assert b.get('complete') is not False
        raw = native[r['confirmationTimeframe']][b['time']]
        for key in ['open','high','low','close']:
            near(b[key], raw[key])
    first, final = pattern[0], pattern[-1]
    body = abs(final['close'] - final['open'])
    assert body / (final['high'] - final['low']) + 1e-9 >= .6
    if r['sign'] == 1:
        assert final['close'] > final['open'] and final['low']<final['open'] and body > final['high']-final['close']
        if r['engulfingType'] == 'T1':
            assert first['close'] < first['open'] and final['close'] > first['high']
        else:
            mid = pattern[1]
            assert first['close'] < first['open'] and mid['close'] > mid['open'] and mid['low'] < first['low']
            assert final['close'] > (first['high'] if r['engulfingType'] == 'T2' else mid['high'])
            if r['engulfingType']=='T2': assert mid['close']>=final['low'] and mid['high']<=final['high']
            else: assert final['close']<=first['high']
    else:
        assert final['close'] < final['open'] and final['high']>final['open'] and body > final['close']-final['low']
        if r['engulfingType'] == 'T1':
            assert first['close'] > first['open'] and final['close'] < first['low']
        else:
            mid = pattern[1]
            assert first['close'] > first['open'] and mid['close'] < mid['open'] and mid['high'] > first['high']
            assert final['close'] < (first['low'] if r['engulfingType'] == 'T2' else mid['low'])
            if r['engulfingType']=='T2': assert mid['low']>=final['low'] and mid['close']<=final['high']
            else: assert final['close']>=first['low']
    wick = setup_wick(r)
    near(r['stop'], wick-r['sign']*(.5 if step == 60 else .8))
    near(r['risk'], r['sign']*(r['entry']-r['stop']))
    assert 0 < r['risk'] <= 5+1e-8
    open_risk = r['sign'] * (r['nextOpen']-r['stop'])
    assert r['orderType'] == ('MARKET' if open_risk <= 5+1e-9 else 'LIMIT')
    near(r['entry'], r['nextOpen'] if r['orderType'] == 'MARKET' else r['stop']+r['sign']*5)
    near(r['oneR'], r['entry']+r['sign']*r['risk'])
    near(r['threeR'], r['entry']+r['sign']*3*r['risk'])
    assert r['targetR'] >= 3-1e-8
    near(r['targetR'], r['sign']*(r['target']-r['entry'])/r['risk'])
    target = r['zoneTarget']
    assert target['timeframe'] == r['zoneTimeframe'] and target['knownAt'] == r['plannedAt']
    near(r['target'], target['bottom'] if r['sign'] == 1 else target['top'])
    possible = []
    for z in r['opposingEvidence']:
        assert max(z['startTime'],z.get('activeFromTime',0),z.get('confirmationTime',0)) <= r['plannedAt']
        if (z['top'] >= r['entry'] if r['sign'] == 1 else z['bottom'] <= r['entry']):
            price = max(r['entry'],z['bottom']) if r['sign'] == 1 else min(r['entry'],z['top'])
            possible.append((abs(price-r['entry']),z['id'],price))
    assert possible
    nearest = min(possible)
    assert nearest[1] == target['id']
    near(nearest[2],r['target'])
    preferred = r['zoneName'] in ['TJL2','QML','QML A+','QML A++','ISS L4']
    near(r['cashRisk'],50 if preferred or r['fibConfluence'] else 25)
    near(r['cashRisk'],50*r['multiplier'])
    assert r['expiresAt'] == min(r['plannedAt']+240*60,session_end(r['plannedAt']))
    if r.get('choch'):
        proof=r['choch']
        assert r['zoneTop']-r['zoneBottom'] > 10
        assert proof['time'] < pattern[0]['time'] and proof['time'] in native[r['confirmationTimeframe']]
        assert any(b['low']<=proof['top'] and b['high']>=proof['bottom'] for b in pattern)
        midpoint=(proof['bottom']+proof['top'])/2
        since=[b for b in native[r['confirmationTimeframe']].values() if proof['time']<b['time']<=r['signalAt']]
        assert any(b['low']<=midpoint<=b['high'] for b in since)
        touched=[b for b in native[r['confirmationTimeframe']].values() if r['zoneActivated']<=b['time']<=proof['time']
                 and b['time']>r['zoneStart'] and b['low']<=r['zoneTop'] and b['high']>=r['zoneBottom']]
    else:
        touched=[b for b in pattern if b['time']>=r['zoneActivated'] and b['time']>r['zoneStart']
                 and b['low']<=r['zoneTop'] and b['high']>=r['zoneBottom']]
    assert touched
    if r['zoneTop']-r['zoneBottom'] >= 6-1e-8:
        midpoint=(r['zoneTop']+r['zoneBottom'])/2
        assert any(b['low']<=midpoint if r['sign']==1 else b['high']>=midpoint for b in touched)


def replay(row,path,policy,staged):
    filled = row['orderType'] == 'MARKET'
    filled_at = row['plannedAt'] if filled else None
    partial = False
    tp1_hit = False
    one_r_hit = False
    three_r_hit = False
    remaining = 1.0
    net = 0.0
    status = 'OPEN_AT_END'
    end = until
    gaps = 0
    done = False
    index = bisect.bisect_left(times,row['plannedAt'])
    assert times[index] == row['plannedAt']
    def visit(value,t,opening=False):
        nonlocal filled,filled_at,partial,tp1_hit,one_r_hit,three_r_hit,remaining,net,status,end,done
        if not filled:
            if t >= row['expiresAt'] or not session(t):
                status,end,done='CANCELLED_SESSION',min(t,row['expiresAt']),True
                return
            if value >= row['targetR']-1e-9:
                status,end,done='CANCELLED_TARGET',t+60,True
                return
            if value > 1e-9:
                return
            filled,filled_at=True,t
        stop=0 if staged and partial else -1
        if value <= stop+1e-9:
            net += remaining*(value if opening else stop)
            remaining=0.0
            status,end,done=(('THREE_R_THEN_BE' if three_r_hit else 'ONE_R_THEN_BE') if staged and partial else 'TP1_THEN_SL' if partial else 'SL'),t+60,True
            return
        if staged and not partial and value>=1-1e-9:
            net+=.5
            remaining-=.5
            partial,tp1_hit,one_r_hit=True,True,True
        if staged and not three_r_hit and value>=3-1e-9:
            net+=.9
            remaining-=.3
            three_r_hit=True
        if not staged and not partial and row['targetR'] > 3+1e-8 and value >= 3-1e-9:
            net += 1.5
            remaining -= .5
            partial,tp1_hit,three_r_hit=True,True,True
        if value >= row['targetR']-1e-9:
            net += remaining*row['targetR']
            remaining=0.0
            tp1_hit,three_r_hit,status,end,done=True,True,'TP2',t+60,True
    for i in range(index,len(bars)):
        b=bars[i]
        if i>index and b['time'] != bars[i-1]['time']+60:
            gaps+=1
            if policy == 'STRICT_GAP_STOP':
                status='HISTORY_GAP'
                break
        keys=['open','high','low','close'] if path=='HL' else ['open','low','high','close']
        points=[row['sign']*(b[k]-row['entry'])/row['risk'] for k in keys]
        visit(points[0],b['time'],True)
        for x,z in zip(points,points[1:]):
            if done: break
            levels=sorted([v for v in ([-1.0,0.0,1.0,3.0,row['targetR']] if staged else [-1.0,0.0,3.0,row['targetR']]) if min(x,z)<=v<=max(x,z)],reverse=z<x)
            for v in levels+[z]:
                visit(v,b['time'])
                if done: break
        if done: break
    return dict(status=status,filled=filled,filledAt=filled_at,partial=partial,tp1Hit=tp1_hit,oneRHit=one_r_hit,threeRHit=three_r_hit,
                remaining=remaining,netR=net,endTime=end,gapCrossings=gaps)



def setup_wick(r):
    pattern=r['pattern']
    if r['slMode']=='PATTERN_CONTROL':
        selected=pattern
        assert r['slRange']['startTime']==pattern[0]['time']
        assert r['slRange']['count']==len(pattern)
    else:
        start_at=max(r['zoneStart']+60,r['zoneActivated'])
        begin=bisect.bisect_left(times,start_at)
        end=bisect.bisect_left(times,r['signalAt'])
        pattern_start=bisect.bisect_left(times,pattern[0]['time'])
        assert times[end]==r['signalAt'] and times[pattern_start]==pattern[0]['time']
        def away(b):
            return b['low']>r['zoneTop'] if r['sign']==1 else b['high']<r['zoneBottom']
        boundaries=[] if r['slMode']=='FIRST_TOUCH_WICKS' else [i for i in range(begin,end+1) if times[i]<pattern[0]['time'] and away(bars[i])]
        preceding=boundaries[-1] if boundaries else begin
        first=preceding+1 if boundaries else begin
        if not boundaries:assert times[begin]==start_at,'left-censored range cannot be an admitted candidate'
        assert all(times[i]==times[i-1]+60 for i in range(preceding+1,end+1)),'range crosses a missing bar'
        touch=next(i for i in range(first,end+1) if bars[i]['low']<=r['zoneTop'] and bars[i]['high']>=r['zoneBottom'])
        earliest=min(touch,pattern_start)
        assert r['slRange']['startTime']==times[earliest]
        assert r['slRange']['visitStart']==times[touch]
        assert r['slRange']['endTime']==r['signalAt']
        assert r['slRange']['count']==end-earliest+1
        selected=bars[earliest:end+1]
    key='low' if r['sign']==1 else 'high'
    extreme=min(selected,key=lambda b:b['low']) if r['sign']==1 else max(selected,key=lambda b:b['high'])
    near(r['slRange']['wick'],extreme[key])
    assert r['slRange']['extremeTime']==extreme['time']
    assert extreme['time']<=r['signalAt']
    return extreme[key]


checked=0
candidate_count=0
for mode,candidates in a['candidatesByMode'].items():
 for r in candidates:
  check_candidate(r)
  assert r['riskPips']<=50+1e-8
  assert r['slMode']==mode
  candidate_count+=1
for policy,paths in a['runs'].items():
 for path,variants in paths.items():
  for mode,bundle in variants.items():
   expected=[];busy=float('-inf');used=set()
   for c in a['candidatesByMode'][mode]:
    if c['plannedAt']<busy or c['zoneKey'] in used:continue
    out=replay(c,path,policy,True)
    expected.append((c,out));busy=out['endTime'];used.add(c['zoneKey'])
   assert [c['id'] for c,o in expected]==[r['id'] for r in bundle['rows']]
   for (c,out),r in zip(expected,bundle['rows']):
    for key in ['status','filled','filledAt','partial','tp1Hit','oneRHit','threeRHit','endTime','gapCrossings']:assert out[key]==r.get(key),(mode,r['id'],key,out[key],r.get(key))
    near(out['netR'],r['netR']);near(out['remaining'],r['remaining'])
    if r['filled'] and r['remaining']<1e-8:
     near(r['grossUSD'],out['netR']*r['cashRisk'])
     near(r['cost020USD'],r['grossUSD']-.2/r['risk']*r['cashRisk'])
    checked+=1
   closed=[r for r in bundle['rows'] if r['filled'] and r['remaining']<1e-8]
   summary=bundle['summary']
   assert summary['closed']==len(closed)
   assert summary['wins']==sum(r['status']=='TP2' for r in closed)
   assert summary['losses']==sum(r['status']=='SL' for r in closed)
   assert summary['RF']==sum(r['status'] in ['ONE_R_THEN_BE','THREE_R_THEN_BE'] for r in closed)
   assert summary['wins']+summary['losses']+summary['RF']==len(closed)
   near(summary['grossUSD'],sum(r['grossUSD'] for r in closed))
   equity=peak=drawdown=0
   for r in sorted(closed,key=lambda r:r['endTime']):
    equity+=r['grossUSD'];peak=max(peak,equity);drawdown=max(drawdown,peak-equity)
   near(summary['maxDrawdownUSD'],drawdown)
result=dict(passed=True,candidatesChecked=candidate_count,scenarioRowsIndependentlyReplayed=checked,
            stopRangeBoundaryAndArbitraryWickIndependentlyChecked=True,stopBufferAnd50PipTotalCapChecked=True,
            RFSeparatedFromWinsAndLosses=True,entryPatternStopsAndNearestTargetsChecked=True,
            independentPortfolioSchedulingChecked=True,sourceAndCodeHashesVerified=True,
            limitation='Numerical range/replay is independent; qualification uses production structure and signal detectors. Range boundary remains a research definition.')
Path(str(stem)+'-audit.json').write_text(json.dumps(result,indent=2))
print(json.dumps(result,indent=2))
