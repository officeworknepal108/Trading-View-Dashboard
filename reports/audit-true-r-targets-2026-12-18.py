"""Independent true-R target, 1R partial, censoring and selection checks."""
import hashlib
import json
from datetime import datetime,timezone
from pathlib import Path
root=Path(__file__).resolve().parent
stem='true-r-targets-2026-12-18'
d=json.loads((root/(stem+'.json')).read_text());raw=(root/'m15-sweep-market-data-2026-12-18.json').read_bytes()
assert hashlib.sha256(raw).hexdigest()==d['sourceSHA256']
archive=json.loads(raw);split=int(datetime(2026,11,1,tzinfo=timezone.utc).timestamp());until=int(datetime(2026,12,18,tzinfo=timezone.utc).timestamp())
bars={k:[b for b in archive['candles'][k] if b.get('complete') is not False and b['time']+s<=until] for k,s in [('M1',60),('M5',300)]}
pos={b['time']:i for i,b in enumerate(bars['M5'])}
def wilder(v,n):
    total=0;value=float('nan');out=[]
    for i,x in enumerate(v):
        if i<n:total+=x
        if i==n-1:value=total/n
        elif i>=n:value=(value*(n-1)+x)/n
        out.append(value)
    return out
def indicators(v):
    tr=[];plus=[];minus=[];ema=[];value=float('nan');total=0
    for i,b in enumerate(v):
        p=v[i-1] if i else b;up=b['high']-p['high'];down=p['low']-b['low']
        tr.append(max(b['high']-b['low'],abs(b['high']-p['close']) if i else 0,abs(b['low']-p['close']) if i else 0))
        plus.append(up if up>down and up>0 else 0);minus.append(down if down>up and down>0 else 0)
        if i<200:total+=b['close']
        if i==199:value=total/200
        elif i>=200:value+=2/201*(b['close']-value)
        ema.append(value)
    p=wilder(plus,14);m=wilder(minus,14);dx=[100*abs(a-b)/(a+b) if a+b>0 else 0 for a,b in zip(p,m)]
    return wilder(tr,14),[float('nan')]*13+wilder(dx[13:],14),ema
atr1,_,_=indicators(bars['M1']);_,adx5,e200=indicators(bars['M5'])
def near(a,b):assert abs(a-b)<1e-7,(a,b)
def session(t):return any(a<=((t+20700)//60)%1440<=b for a,b in [(345,495),(705,885),(1065,1245)])
trials={t['id']:t for t in d['method']['trials']};checked=0;unresolved_checked=0
for section,end in [('training',split),('later',until),('full',until)]:
    for name,paths in d[section].items():
        t=trials[name]
        for path,bundle in paths.items():
            busy=float('-inf');used={};closed=[];unresolved=[]
            for r in bundle['rows']:
                assert r['entryTime']>busy and r['endTime']+60<=end
                old=used.get(r['zoneKey']);assert old==r['previousZoneExit']
                if old is not None:assert r['entryTime']>=old+300 and bars['M1'][r['start']]['time']>old
                busy=r['endTime'];used[r['zoneKey']]=busy
                b=bars['M1'][r['index']];near(r['entry'],bars['M1'][r['entryIndex']]['open'])
                near(r['initialStop'],(b['low'] if r['sign']==1 else b['high'])-r['sign']*5)
                near(r['risk'],r['sign']*(r['entry']-r['initialStop']))
                near(r['target'],r['entry']+r['sign']*t['targetR']*r['risk'])
                near(r['sign']*(r['target']-r['entry'])/r['risk'],t['targetR'])
                near(r['triggerDistance'],r['risk'])
                if t['clearM5']:assert r['originalM5TargetR']+1e-9>=t['targetR']
                f=r['features'];j=pos[f['m5Time']]
                assert f['m5Time']+300<=r['entryTime'] and (j+1==len(bars['M5']) or bars['M5'][j+1]['time']+300>r['entryTime'])
                near(f['ema200'],e200[j]);near(f['adx'],adx5[j]);near(f['atrPrevious'],atr1[r['index']-1])
                if t['filter']=='sessions':assert session(r['entryTime'])
                elif t['filter']=='ema200':assert r['sign']*(f['m5Close']-f['ema200'])>0
                elif t['filter']=='adxRange':assert f['adx']<25
                else:assert f['wick']+1e-9>=.1 and (session(r['entryTime']) or (r['sign']*(f['m5Close']-f['ema200'])>0 and f['depth']>=.3-1e-9 and f['depth']<=.5*f['atrPrevious']+1e-9))
                if t['partial']==0:assert not r['partial'];near(r['currentStop'],r['initialStop'])
                if r['remaining']<1e-8:
                    closed.append(r)
                    exit_r=r['sign']*(r['exitPrice']-r['entry'])/r['risk']
                    expected=t['partial']+(1-t['partial'])*exit_r if r['partial'] else exit_r
                    near(expected,r['netR']);near(expected*50,r['grossUSD'])
                    if r['status']=='FINAL TP':assert exit_r>=t['targetR']-1e-7
                    if r['status']=='PARTIAL THEN SL':assert r['partial'] and t['partial']>0
                else:
                    unresolved.append(r);unresolved_checked+=1
                    assert r['status'] in ['HISTORY GAP','OPEN']
                for cost,key in [(.2,'cost020USD'),(.5,'cost050USD')]:near(r[key],r['grossUSD']-cost/r['risk']*(1-r['remaining'])*50)
                checked+=1
            s=bundle['summary'];assert len(closed)==s['closed'] and len(unresolved)==s['unresolved']
            assert s['TP']+s['fullSL']+s['partialSL']==s['closed']
            near(sum(r['grossUSD'] for r in closed),s['gross']['netUSD'])
            near(sum((r['netR']-r['remaining'])*50 for r in unresolved),s['unresolvedStressOriginalSL_USD'])
            near(s['gross']['netUSD']+s['unresolvedStressOriginalSL_USD'],s['netIncludingUnresolvedAtOriginalSL_USD'])
def eligible(v):return all(v[p]['summary']['closed']>=12 and v[p]['summary']['unresolved']<=.2*v[p]['summary']['entries'] and v[p]['summary']['cost020']['netUSD']>0 for p in ['HL','LH'])
names=[n for n,t in trials.items() if not t.get('control') and eligible(d['training'][n])]
names.sort(key=lambda n:(-min(d['training'][n][p]['summary']['cost020']['netUSD'] for p in ['HL','LH']),max(d['training'][n][p]['summary']['cost020']['maxDrawdownUSD'] for p in ['HL','LH']),n))
assert names==d['selection']['eligible'];assert d['selection']==json.loads((root/(stem+'-frozen-selection.json')).read_text())
selected=d['selection']['selected']['id'] if d['selection']['selected'] else None
assert selected==(names[0] if names else None)
assert d['conclusion']['laterPass']==(selected is not None and eligible(d['later'][selected]))
audit=dict(passed=True,tradeRowsChecked=checked,unresolvedRowsChecked=unresolved_checked,configurations=len(trials),
  checks='Independent EMA/ATR/ADX; original initial R and exact2/3/4R target; half-close trigger exactly1R; full/partial payout arithmetic; no earlier M5 exit; censor/stress accounting; fresh re-entry; frozen training-only selection.',conclusion=d['conclusion'])
(root/(stem+'-audit.json')).write_text(json.dumps(audit,indent=2));print(json.dumps(audit,indent=2))
