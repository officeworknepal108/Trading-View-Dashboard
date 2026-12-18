"""Independent indicator, filter, full-exit and frozen-selection audit."""
import hashlib
import json
from datetime import datetime,timezone
from pathlib import Path
root=Path(__file__).resolve().parent
raw=(root/'m15-sweep-market-data-2026-12-18.json').read_bytes();archive=json.loads(raw)
split=int(datetime(2026,11,1,tzinfo=timezone.utc).timestamp());until=int(datetime(2026,12,18,tzinfo=timezone.utc).timestamp())
bars={k:[b for b in archive['candles'][k] if b.get('complete') is not False and b['time']+s<=until] for k,s in [('M1',60),('M5',300),('M15',900)]}
positions={k:{b['time']:i for i,b in enumerate(v)} for k,v in bars.items()}
def ema(v,n):
    value=float('nan');total=0;out=[]
    for i,b in enumerate(v):
        if i<n:total+=b['close']
        if i==n-1:value=total/n
        elif i>=n:value+=2/(n+1)*(b['close']-value)
        out.append(value)
    return out
def rsi(v):
    gain=loss=0;out=[float('nan')]
    for i in range(1,len(v)):
        change=v[i]['close']-v[i-1]['close'];g=max(0,change);l=max(0,-change)
        if i<=14:
            gain+=g;loss+=l
            if i==14:gain/=14;loss/=14
        else:gain=(gain*13+g)/14;loss=(loss*13+l)/14
        out.append(float('nan') if i<14 else 50 if gain+loss==0 else 100 if loss==0 else 100-100/(1+gain/loss))
    return out
def atr(v):
    value=float('nan');total=0;out=[]
    for i,b in enumerate(v):
        tr=max(b['high']-b['low'],abs(b['high']-v[i-1]['close']) if i else 0,abs(b['low']-v[i-1]['close']) if i else 0)
        if i<14:total+=tr
        if i==13:value=total/14
        elif i>=14:value=(value*13+tr)/14
        out.append(value)
    return out
e200=ema(bars['M5'],200);r5=rsi(bars['M5']);a1=atr(bars['M1'])
groups={}
for b in bars['M15']:groups.setdefault(b['time']//3600*3600,[]).append(b)
h1=[dict(time=t,close=g[3]['close']) for t,g in groups.items() if len(g)==4 and all(b['time']==t+i*900 for i,b in enumerate(g))]
hpos={b['time']:i for i,b in enumerate(h1)};h20=ema(h1,20);h50=ema(h1,50)
def near(a,b):assert abs(a-b)<1e-7,(a,b)
def session(t):return any(a<=((t+20700)//60)%1440<=b for a,b in [(345,495),(705,885),(1065,1245)])
def allowed(r,test):
    f=r['features']
    if test.startswith('hybrid-'):
        if session(r['entryTime']):return allowed(r,'wick')
        return allowed(r,'wick') and allowed(r,'ema200') and allowed(r,test[7:])
    return {'rsiReversal':f['rsi']<=50 if r['sign']==1 else f['rsi']>=50,
            'rsiMomentum':f['rsi']>50 if r['sign']==1 else f['rsi']<50,
            'volume':f['relativeVolume']>=1,'wick':f['wickFraction']+1e-9>=.1,
            'depth':f['depth']>=.3-1e-9 and f['depth']<=.5*f['atrPrevious']+1e-9,
            'body75':r['bodyPercent']>=75-1e-9,'narrowZone':r['zoneWidthPips']<=60+1e-9,
            'recentZone':0<=f['zoneAge']<=86400,'ema200':r['sign']*(f['m5Close']-f['ema200'])>0,
            'h1Trend':r['sign']*(f['h20']-f['h50'])>0}[test]
def goal(a,b):return a['TP']>b['TP'] and a['SL']<b['SL'] and a['cost020']['netUSD']>=b['cost020']['netUSD']-1e-7 and a['cost020']['maxDrawdownUSD']<=1.25*b['cost020']['maxDrawdownUSD']+1e-7
checked=0;report_checks=[]
for stem in ['true-tp-filters-2026-12-18','true-tp-hybrid-check-2026-12-18']:
    d=json.loads((root/(stem+'.json')).read_text());assert hashlib.sha256(raw).hexdigest()==d['sourceSHA256']
    trials={t['id']:t for t in d['method']['trials']}
    for section,end in [('training',split),('later',until),('full',until)]:
        for name,paths in d[section].items():
            t=trials[name]
            for path,bundle in paths.items():
                busy=float('-inf');used={};closed=[]
                for r in bundle['rows']:
                    assert r['entryTime']>busy and r['endTime']+60<=end
                    old=used.get(r['zoneKey']);assert old==r['previousZoneExit']
                    if old is not None:assert r['entryTime']>=old+t['cooldown'] and bars['M1'][r['start']]['time']>old
                    busy=r['endTime'];used[r['zoneKey']]=busy
                    assert not r['partial'] and abs(r['currentStop']-r['initialStop'])<1e-7
                    assert t['hours']!='sessions' or session(r['entryTime'])
                    f=r['features'];j=positions['M5'][f['m5Time']];k=hpos[f['h1Time']]
                    assert f['m5Time']+300<=r['entryTime'] and f['h1Time']+3600<=r['entryTime']
                    assert j+1==len(bars['M5']) or bars['M5'][j+1]['time']+300>r['entryTime']
                    assert k+1==len(h1) or h1[k+1]['time']+3600>r['entryTime']
                    near(f['ema200'],e200[j]);near(f['rsi'],r5[j]);near(f['h20'],h20[k]);near(f['h50'],h50[k]);near(f['atrPrevious'],a1[r['index']-1])
                    b=bars['M1'][r['index']];ref=bars['M1'][r['reference']]
                    avg=sum(x.get('volume',0) for x in bars['M1'][r['index']-20:r['index']])/20
                    near(f['relativeVolume'],b.get('volume',0)/avg)
                    near(f['wickFraction'],((min(b['open'],b['close'])-b['low']) if r['sign']==1 else (b['high']-max(b['open'],b['close'])))/(b['high']-b['low']))
                    near(f['depth'],ref['low']-b['low'] if r['sign']==1 else b['high']-ref['high'])
                    near(f['zoneAge'],r['entryTime']-r['zoneActivated'])
                    assert all(allowed(r,test) for test in t['tests'])
                    near(r['entry'],bars['M1'][r['entryIndex']]['open'])
                    near(r['initialStop'],(b['low'] if r['sign']==1 else b['high'])-r['sign']*5)
                    near(r['target'],r['entry']+r['sign']*min(r['sign']*(r['entry']-r['referenceWick']),r['sign']*(r['originalTarget']-r['entry']),3*r['risk']))
                    if r['remaining']<1e-8:
                        closed.append(r);expected=r['sign']*(r['exitPrice']-r['entry'])/r['risk'];near(expected,r['netR']);near(expected*50,r['grossUSD'])
                        for cost,key in [(.2,'cost020USD'),(.5,'cost050USD')]:near(r[key],r['grossUSD']-cost/r['risk']*50)
                    checked+=1
                s=bundle['summary'];assert len(closed)==s['closed'] and s['TP']+s['SL']==s['closed'];near(sum(r['grossUSD'] for r in closed),s['gross']['netUSD'])
                assert s['TP']==s['gross']['wins'] and s['SL']==s['gross']['losses']
    eligible=[name for name,t in trials.items() if not t.get('benchmark') and all(goal(d['training'][name][p]['summary'],d['training']['baseline76'][p]['summary']) for p in ['HL','LH'])]
    assert set(eligible)==set(d['selection']['eligible'])
    eligible.sort(key=lambda n:(-min(d['training'][n][p]['summary']['cost020']['netUSD'] for p in ['HL','LH']),max(d['training'][n][p]['summary']['cost020']['maxDrawdownUSD'] for p in ['HL','LH']),n))
    assert d['selection']['selected']['id']==(eligible[0] if eligible else 'baseline76')
    assert d['selection']==json.loads((root/(stem+'-frozen-selection.json')).read_text())
    selected=d['selection']['selected']['id'];assert d['conclusion']['laterPass']==(selected!='baseline76' and all(goal(d['later'][selected][p]['summary'],d['later']['baseline76'][p]['summary']) for p in ['HL','LH']))
    report_checks.append(dict(report=stem,trials=len(trials),selected=selected,laterPass=d['conclusion']['laterPass']))
audit=dict(passed=True,tradeRowsChecked=checked,reports=report_checks,checks='Independent RSI/EMA/ATR and closed H1 values; entry-time features; every filter predicate; session/re-entry chronology; no partials; initial SL/fixed target; independent dollar costs/TP/SL totals and training-only selection reproduced.')
(root/'true-tp-filters-2026-12-18-audit.json').write_text(json.dumps(audit,indent=2));print(json.dumps(audit,indent=2))
