"""Independent numeric/ledger replay. Qualification uses the frozen production-rule evidence."""
import bisect
import hashlib
import json
from datetime import datetime
from pathlib import Path

root = Path(__file__).resolve().parent.parent
stem = root / 'reports/abhi-15-1-current-qualification-2026-12-24'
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
    wick = min(b['low'] for b in pattern) if r['sign'] == 1 else max(b['high'] for b in pattern)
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

for r in a['candidates'] if 'candidates' in a else json.loads(Path(str(stem)+'-candidates.json').read_text())['candidates']:
    check_candidate(r)
candidates=json.loads(Path(str(stem)+'-candidates.json').read_text())['candidates']
checked=0
for section,staged in [('baselineResults',False),('results',True)]:
    for policy,scenarios in a[section].items():
        for path in ['HL','LH']:
            bundle=scenarios[path]
            expected=[]
            busy=float('-inf')
            used=set()
            for candidate in candidates:
                if candidate['plannedAt']<busy or candidate['zoneKey'] in used:
                    continue
                out=replay(candidate,path,policy,staged)
                expected.append((candidate,out))
                busy=out['endTime']
                used.add(candidate['zoneKey'])
            assert [c['id'] for c,o in expected]==[r['id'] for r in bundle['rows']]
            for (c,out),r in zip(expected,bundle['rows']):
                for key in ['status','filled','filledAt','partial','tp1Hit','oneRHit','threeRHit','endTime','gapCrossings']:
                    assert out[key]==r.get(key),(r['id'],key,out[key],r.get(key))
                near(out['netR'],r['netR']);near(out['remaining'],r['remaining'])
                if r['filled']:
                    assert session(r['filledAt'])
                if r['filled'] and r['remaining']<1e-8:
                    near(r['grossUSD'],out['netR']*r['cashRisk'])
                    near(r['cost020USD'],r['grossUSD']-.2/r['risk']*r['cashRisk'])
                    near(r['cost050USD'],r['grossUSD']-.5/r['risk']*r['cashRisk'])
                checked+=1
            rows=bundle['rows']
            closed=[r for r in rows if r['filled'] and r['remaining']<1e-8]
            summary=bundle['summary']
            assert summary['closed']==len(closed)
            assert summary['TP2']+summary['SL']+summary['TP1ThenSL']+summary['oneRThenBE']+summary['threeRThenBE']==len(closed)
            near(summary['grossUSD'],sum(r['grossUSD'] for r in closed))
            equity=peak=drawdown=streak=max_streak=0
            for r in sorted(closed,key=lambda r:r['endTime']):
                equity+=r['grossUSD'];peak=max(peak,equity);drawdown=max(drawdown,peak-equity)
                streak=streak+1 if r['grossUSD'] < -1e-7 else 0;max_streak=max(max_streak,streak)
            near(summary['maxDrawdownUSD'],drawdown)
            assert summary['maxLossStreak']==max_streak

            near(summary['winPercent'],100*sum(r['grossUSD']>1e-7 for r in closed)/len(closed) if closed else 0)
            for name,groups in bundle.items():
                if not name.startswith('by'): continue
                assert sum(s['closed'] for s in groups.values())==len(closed)
                assert sum(s['admitted'] for s in groups.values())==len(rows)
                near(sum(s['grossUSD'] for s in groups.values()),summary['grossUSD'])
touch_audit=json.loads(Path(str(stem)+'-zone-touch-audit.json').read_text())
zone_index={z['key']:z for z in touch_audit['zones']}
touch_counts={}
reason_counts={}
for tap in touch_audit['touches']:
    assert tap['zoneKey'] in zone_index
    step=60 if tap['confirmationTimeframe']=='M1' else 300
    assert tap['firstTime']==tap['barTimes'][0] and tap['lastTime']==tap['barTimes'][-1]
    assert all(tap['barTimes'][i]==tap['barTimes'][i-1]+step for i in range(1,len(tap['barTimes'])))
    assert sum(tap['reasons'].values())==len(tap['barTimes'])
    assert tap['knownAt']<=tap['firstTime'] and tap['firstTime']>tap['originTime']
    expected_sessions=0
    for t in tap['barTimes']:
        b=native[tap['confirmationTimeframe']][t]
        assert b.get('complete') is not False and b['low']<=tap['top'] and b['high']>=tap['bottom']
        expected_sessions+=int(session(t+step))
    assert tap['sessionBars']==expected_sessions
    key=tap['zoneKey']
    touch_counts[key]=touch_counts.get(key,0)+len(tap['barTimes'])
    reason_counts.setdefault(key,{})
    for reason,count in tap['reasons'].items():
        reason_counts[key][reason]=reason_counts[key].get(reason,0)+count
for key,z in zone_index.items():
    assert touch_counts.get(key,0)==z['touchBars']
    assert reason_counts.get(key,{})==z['touchReasons']
assert touch_audit['summary']==a['zoneAuditSummary']
assert sum(z['touchEpisodes'] for z in touch_audit['zones'])==len(touch_audit['touches'])
result=dict(passed=True,candidatesChecked=len(candidates),scenarioRowsIndependentlyReplayed=checked,
            zoneRecordsChecked=len(zone_index),validTouchEpisodesChecked=len(touch_audit['touches']),allRecordedTouchBarsChecked=sum(touch_counts.values()),internalEntriesExcluded=True,sourceAndCodeHashesVerified=True,nearestTargetEvidenceChecked=True,patternStopAndRiskChecked=True,
            schedulingAndGroupedTotalsReconciled=True,
            limitation='Qualification uses production market-structure logic; this is not an independent reimplementation of the structure detector.')
Path(str(stem)+'-audit.json').write_text(json.dumps(result,indent=2))
print(json.dumps(result,indent=2))
