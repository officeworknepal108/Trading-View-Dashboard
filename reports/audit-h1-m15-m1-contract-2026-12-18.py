"""Independent fixed-contract, H1 cutoff, filters and partial-payoff audit."""
import hashlib
import json
from datetime import datetime,timezone
from pathlib import Path
root=Path(__file__).resolve().parent;stem='h1-m15-m1-contract-2026-12-18'
d=json.loads((root/(stem+'.json')).read_text());raw=(root/'m15-sweep-market-data-2026-12-18.json').read_bytes();higher_raw=(root/'native-higher-history-2026-12-18.json').read_bytes()
assert hashlib.sha256(raw).hexdigest()==d['sourceSHA256'];assert hashlib.sha256(higher_raw).hexdigest()==d['higherSHA256']
archive=json.loads(raw);higher=json.loads(higher_raw);m1=archive['candles']['M1']
split=int(datetime(2026,11,1,tzinfo=timezone.utc).timestamp());until=int(datetime(2026,12,18,tzinfo=timezone.utc).timestamp())
h1=[b for b in higher['candles']['H1'] if b.get('complete') is not False and b['time']+3600<=until];hpos={b['time']:i for i,b in enumerate(h1)}
def session(t):return any(a<=((t+20700)//60)%1440<=b for a,b in [(345,495),(705,885),(1065,1245)])
def near(a,b):assert abs(a-b)<1e-7,(a,b)
def allow(r,key):
    f=r['features'];different=r['kind']=='DIFFERENT-COLOR SWEEP';wick=f['wick']+1e-9>=.1
    return {'baseline':True,'different':different,'same':not different,'wick10':wick,
      'm5ema':r['sign']*(f['m5Close']-f['ema200'])>0,'m5structure':f['m5Trend']==('bullish' if r['sign']==1 else 'bearish'),
      'decliningVolume':f['volume']<f['referenceVolume'],'firstTouch':r['start']<=f['firstTouchIndex']<=r['index'],
      'clear2R':r['originalM5TargetR']>=2-1e-9,'clear3R':r['originalM5TargetR']>=3-1e-9,
      'differentWick':different and wick,'sameWick':not different and wick}[key]
checked=0
for section,end in [('training',split),('later',until),('full',until)]:
    for key,paths in d[section].items():
        for path,bundle in paths.items():
            busy=float('-inf');used={};closed=[];unknown=[]
            for r in bundle['rows']:
                assert r['entryTime']>busy and r['endTime']+60<=end and session(r['entryTime'])
                assert r['kind'] in ['SAME-COLOR SWEEP','DIFFERENT-COLOR SWEEP']
                assert r['bodyPercent']>=60-1e-7 and r['movePips']<=60+1e-7
                f=r['features'];assert f['h1Trend']==('bullish' if r['sign']==1 else 'bearish')
                j=hpos[f['h1LastTime']];assert f['h1LastTime']+3600<=r['entryTime']
                assert j+1==len(h1) or h1[j+1]['time']+3600>r['entryTime']
                assert f['h1HistoryEnd']==j+1 and f['h1FirstTime']==h1[j-1499]['time']
                assert f['m5LastTime']+300<=r['entryTime'] and allow(r,key)
                old=used.get(r['zoneKey']);assert old==r['previousZoneExit']
                if old is not None:assert r['entryTime']>=old+300 and m1[r['start']]['time']>old
                busy=r['endTime'];used[r['zoneKey']]=busy
                b=m1[r['index']];near(r['entry'],m1[r['entryIndex']]['open']);assert b['time']+60==r['entryTime']
                near(r['initialStop'],(b['low'] if r['sign']==1 else b['high'])-r['sign']*5)
                risk=r['sign']*(r['entry']-r['initialStop']);near(risk,r['risk']);near(r['target'],r['entry']+r['sign']*3*risk)
                distance=r['sign']*(r['entry']-r['referenceWick']);near(r['triggerDistance'],distance)
                if r['partial']:
                    changed=r['referenceWick']-r['sign']*.3
                    stop=max(r['initialStop'],changed) if r['sign']==1 else min(r['initialStop'],changed)
                    near(r['currentStop'],stop)
                if key=='firstTouch':
                    first=f['firstTouchIndex'];assert m1[0]['time']<=r['zoneActivated']
                    assert m1[first]['time']>=r['zoneActivated'] and m1[first]['low']<=r['zoneTop'] and m1[first]['high']>=r['zoneBottom']
                    assert not any(x['low']<=r['zoneTop'] and x['high']>=r['zoneBottom'] for x in m1[:first] if x['time']>=r['zoneActivated'])
                if r['remaining']<1e-8:
                    closed.append(r);exit_r=r['sign']*(r['exitPrice']-r['entry'])/risk
                    expected=.5*distance/risk+.5*exit_r if r['partial'] else exit_r
                    near(expected,r['netR']);near(expected*50,r['grossUSD'])
                    if r['status']=='FINAL TP':assert exit_r>=3-1e-7
                else:unknown.append(r)
                for cost,name in [(.2,'cost020USD'),(.5,'cost050USD')]:near(r[name],r['grossUSD']-cost/risk*(1-r['remaining'])*50)
                checked+=1
            s=bundle['summary'];assert len(closed)==s['closed'] and len(unknown)==s['unresolved']
            assert s['TP']+s['fullSL']+s['partialSL']==s['closed'];near(sum(r['grossUSD'] for r in closed),s['gross']['netUSD'])
            near(s['stressNetOriginalSL'],s['gross']['netUSD']+sum((r['netR']-r['remaining'])*50 for r in unknown))
def goal(a,b):return a['closed']>=12 and a['closed']>=.75*b['closed'] and a['unresolved']<=.2*a['entries'] and a['fullSL']<=b['fullSL'] and a['cost020']['netUSD']>b['cost020']['netUSD']+1e-7
eligible=[key for key in d['method']['definitions'] if key!='baseline' and all(goal(d['training'][key][p]['summary'],d['training']['baseline'][p]['summary']) for p in ['HL','LH'])]
eligible.sort(key=lambda key:(-min(d['training'][key][p]['summary']['cost020']['netUSD'] for p in ['HL','LH']),max(d['training'][key][p]['summary']['cost020']['maxDrawdownUSD'] for p in ['HL','LH']),key))
assert eligible==d['selection']['eligible'];assert d['selection']==json.loads((root/(stem+'-frozen-selection.json')).read_text())
assert d['selection']['selected']==(eligible[0] if eligible else 'baseline')
audit=dict(passed=True,configurations=12,tradeRowsChecked=checked,
  checks='All seven fixed user rules; fully closed H1 evidence with1500-bar cutoff; Nepal times; fresh re-entry; first-touch chronology; every added filter; initial risk and true3R target;50% sweep-trigger/3pip changed SL payoff and cost arithmetic; frozen training selection.',conclusion=d['conclusion'])
(root/(stem+'-audit.json')).write_text(json.dumps(audit,indent=2));print(json.dumps(audit,indent=2))
