"""Independent source-entry evidence, native stop, true-R fill and ledger audit."""
import hashlib
import json
from datetime import datetime,timezone
from pathlib import Path
root=Path(__file__).resolve().parent
raw=(root/'m15-sweep-market-data-2026-12-18.json').read_bytes();archive=json.loads(raw)
higher_raw=(root/'native-higher-history-2026-12-18.json').read_bytes()
bars={k:v for k,v in archive['candles'].items()};pos={k:{b['time']:i for i,b in enumerate(v)} for k,v in bars.items()}
split=int(datetime(2026,11,1,tzinfo=timezone.utc).timestamp());until=int(datetime(2026,12,18,tzinfo=timezone.utc).timestamp())
def near(a,b):assert abs(a-b)<1e-6,(a,b)
candidate_checks=0;row_checks=0;fill_checks=0
reports=[]
for stem in ['existing-code-methods-2026-12-18','existing-code-methods-abhi-2026-12-18']:
    cp=root/(stem+'-candidates.json');rp=root/(stem+'.json')
    if not rp.exists():continue
    c=json.loads(cp.read_text());d=json.loads(rp.read_text())
    assert hashlib.sha256(raw).hexdigest()==c['sourceSHA256']==d['sourceSHA256']
    assert hashlib.sha256(higher_raw).hexdigest()==c['higherSHA256']==d['higherSHA256']
    by_id={r['id']:r for r in c['candidates']}
    assert len(by_id)==len(c['candidates'])
    for r in c['candidates']:
        assert not any(k in r for k in ['outcome','resolvedAt','returnR','filledAt'])
        assert r['signalTime']<r['confirmedAt']==r['entryTime']
        e=r['evidence'];assert e.get('levelsCalculatedAt',r['entryTime'])==r['entryTime']
        if r['method']=='bollinger_m5':
            assert e['m5Time']+300==r['entryTime'] and e['h4Time']+14400<=r['entryTime'] and r['entryTime']-(e['h4Time']+14400)<=14400
            assert e['adx']>=15 and e['superTrend']==r['sign'] and e['h4Bias']==r['sign']
            assert r['sign']*(e['confirmationClose']-e['ema200'])>0
            if r['sign']==1:assert e['previousClose']<e['previousLower'] and e['confirmationClose']>e['lower'] and e['confirmationClose']<e['upper'] and e['confirmationClose']>e['confirmationOpen']
            else:assert e['previousClose']>e['previousUpper'] and e['confirmationClose']<e['upper'] and e['confirmationClose']>e['lower'] and e['confirmationClose']<e['confirmationOpen']
            extreme=min(e['previousLow'],e['confirmationLow'])-.2*e['atr'] if r['sign']==1 else max(e['previousHigh'],e['confirmationHigh'])+.2*e['atr']
            distance=max(r['sign']*(r['entry']-extreme),e['atr']);assert distance*10<=80+1e-7
            near(r['stop'],r['entry']-r['sign']*distance)
        else:
            signal=r['signal'];tf=signal['timeframe'];seconds=60 if tf=='M1' else 900
            assert signal['time']+seconds==r['entryTime']
            source=bars[tf];end=pos[tf][signal['time']];pattern=source[end-signal['candleCount']+1:end+1]
            assert len(pattern)==signal['candleCount']
            liquidity=min(b['low'] for b in pattern) if r['sign']==1 else max(b['high'] for b in pattern)
            near(r['stop'],liquidity-r['sign']*(1 if tf=='M1' else 3))
            volumes=r['volume'];v1=volumes.get('v1');v2=volumes.get('v2');v3=volumes.get('v3')
            if signal['type']=='T1':assert v2<v1
            else:assert v3<v2
            if r['method'].startswith('m15_') or r['method'].startswith('abhi'):
                assert e['bias']==('bullish' if r['sign']==1 else 'bearish')
                assert e['h4Ema']['time']+14400<=r['confirmedAt']
                assert r['sign']*(e['h4Ema']['ema20']-e['h4Ema']['ema50'])>0
            if r['method'].endswith('_far') or r['method'].startswith('abhi'):
                line=e['h1Trendline'];assert line['confirmedAt']<=r['confirmedAt'] and line['timeframe']=='H1' and line['kind']=='continuation'
                assert line['distance']['atrRatio']>.5 and line['distance']['band']=='Far'
            if r['method'].startswith('abhi'):
                ref=v1 if signal['type']=='T1' else v2;confirming=v2 if signal['type']=='T1' else v3;assert ref-confirming>=250
                b=pattern[-1];body=abs(b['close']-b['open']);assert body/(b['high']-b['low'])>=.3-1e-7
                leg=10 if r['method']=='abhi10' else 25
                near(r['entry'],b['close']-r['sign']*body*leg/100);assert r['pending'] and r['expirySeconds']==3600
                assert 0<r['sign']*(r['entry']-r['stop'])<=30.000001
                assert e['scalpEntry']['version']==4 and e['scalpEntry']['leg']==leg
            else:
                maximum=5 if tf=='M1' else 20;open_risk=r['sign']*(e['entryOpen']-r['stop'])
                if r['pending']:near(r['entry'],r['stop']+r['sign']*maximum)
                else:assert 0<open_risk<=maximum+1e-6;near(r['entry'],e['entryOpen'])
            if r['method']=='m1_volume_qml_tjl2':assert r['zoneName'] in ['QML','QML A+','QML A++','TJL2']
        candidate_checks+=1
    for section,end_time in [('training',split),('later',until),('full',until)]:
        for trial,paths in d[section].items():
            for path,bundle in paths.items():
                busy=float('-inf');used={};closed=[];unknown=[]
                for r in bundle['rows']:
                    src=by_id[r['sourceId']]
                    assert r['signalEntryTime']>=busy and r['entryTime']>busy and r['endTime']+60<=end_time
                    old=used.get(r['key']);assert old==r['previousZoneExit']
                    if old is not None:assert r['signalEntryTime']>=old+300 and src['evidence'].get('patternStart',src['signalTime'])>old
                    busy=r['endTime'];used[r['key']]=busy
                    near(r['initialStop'],src['stop']);near(r['risk'],r['sign']*(r['entry']-src['stop']))
                    near(r['target'],r['entry']+r['sign']*r['targetR']*r['risk']);assert r['targetR'] in [2,3]
                    assert not r['partial'];near(r['currentStop'],r['initialStop'])
                    if r['pending']:
                        fill_checks+=1;fill=r['fill'];assert r['entryTime']>=src['entryTime'] and r['entryTime']<src['entryTime']+src['expirySeconds']
                        near(fill['points'][0],r['entry']);b=bars['M1'][r['entryIndex']]
                        original=[b['open'],b['high'],b['low'],b['close']] if path=='HL' else [b['open'],b['low'],b['high'],b['close']]
                        if fill['status']=='FILLED OPEN':assert fill['points']==original
                        else:
                            near(r['entry'],src['entry']);suffix=fill['points'][1:]
                            assert any(suffix==original[j:] and min(original[j-1],original[j])-1e-7<=r['entry']<=max(original[j-1],original[j])+1e-7 for j in range(1,4))
                    else:near(r['entry'],bars['M1'][r['entryIndex']]['open'])
                    if r['remaining']<1e-8:
                        closed.append(r);expected=r['sign']*(r['exitPrice']-r['entry'])/r['risk'];near(expected,r['netR']);near(expected*50,r['grossUSD'])
                        if r['status']=='TP':assert expected>=r['targetR']-1e-7
                    else:unknown.append(r)
                    for cost,key in [(.2,'cost020USD'),(.5,'cost050USD')]:near(r[key],r['grossUSD']-cost/r['risk']*(1-r['remaining'])*50)
                    row_checks+=1
                s=bundle['summary'];assert len(closed)==s['closed'] and len(unknown)==s['unresolved']
                assert s['TP']+s['SL']==s['closed'];near(sum(r['grossUSD'] for r in closed),s['gross']['netUSD'])
                near(s['stressNetOriginalSL'],s['gross']['netUSD']+sum((r['netR']-r['remaining'])*50 for r in unknown))
                assert s['entries']+s['unfilled']==s['orders']
    def eligible(v):return all(v[p]['summary']['closed']>=12 and v[p]['summary']['unresolved']<=.2*v[p]['summary']['entries'] and v[p]['summary']['cost020']['netUSD']>0 and v[p]['summary']['TP']>v[p]['summary']['SL'] for p in ['HL','LH'])
    ids=[t['id'] for t in d['method']['trials'] if eligible(d['training'][t['id']])]
    ids.sort(key=lambda n:(-min(d['training'][n][p]['summary']['cost020']['netUSD'] for p in ['HL','LH']),max(d['training'][n][p]['summary']['cost020']['maxDrawdownUSD'] for p in ['HL','LH']),n))
    assert ids==d['selection']['eligible'];assert d['selection']==json.loads((root/(stem+'-frozen-selection.json')).read_text())
    reports.append(dict(report=stem,trials=len(d['method']['trials']),selection=d['selection']['selected'],laterPass=d['conclusion']['laterPass']))
out=dict(passed=True,candidateRowsChecked=candidate_checks,tradeRowsChecked=row_checks,pendingFillRowsChecked=fill_checks,reports=reports,
         checks='Price hashes; native volume/pattern-wick stop, Abhi250-gap/body/entry and H4/H1 availability evidence; native Bollinger entry/SL predicates; no native future outcomes in candidates; true2R/3R actual-fill targets; post-fill path suffix; one-position scheduling; independent costs/P&L/unresolved stress; frozen selection.')
(root/'existing-code-methods-2026-12-18-audit.json').write_text(json.dumps(out,indent=2));print(json.dumps(out,indent=2))
