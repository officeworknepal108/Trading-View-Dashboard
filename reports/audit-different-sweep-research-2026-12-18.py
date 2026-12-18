"""Independent check of frozen selection, closed P/L, indicators and chronology."""
import hashlib
import json
from datetime import datetime
from pathlib import Path

root=Path(__file__).resolve().parent
stem='different-sweep-research-2026-12-18'
d=json.loads((root/(stem+'.json')).read_text())
raw=(root/'m15-sweep-market-data-2026-12-18.json').read_bytes()
assert hashlib.sha256(raw).hexdigest()==d['sourceSHA256']
c=json.loads(raw)['candles']
# Derive boundaries explicitly; host timezone never controls study chronology.
from datetime import timezone
start=int(datetime(2026,9,18,tzinfo=timezone.utc).timestamp())
split=int(datetime(2026,11,1,tzinfo=timezone.utc).timestamp())
end=int(datetime(2026,12,18,tzinfo=timezone.utc).timestamp())
bars={k:[b for b in v if b.get('complete') is not False and b['time']+s<=end]
      for k,v,s in [('M1',c['M1'],60),('M5',c['M5'],300),('M15',c['M15'],900)]}
positions={k:{b['time']:i for i,b in enumerate(v)} for k,v in bars.items()}
def ema(v,n):
    out=[]; value=float('nan'); total=0
    for i,b in enumerate(v):
        if i<n: total+=b['close']
        if i==n-1: value=total/n
        elif i>=n:value+=2/(n+1)*(b['close']-value)
        out.append(value)
    return out
e200=ema(bars['M5'],200);e20=ema(bars['M5'],20);e50=ema(bars['M5'],50);e15=ema(bars['M15'],50)
def wilder(v,n):
    out=[];total=0;value=float('nan')
    for i,x in enumerate(v):
        if i<n:total+=x
        if i==n-1:value=total/n
        elif i>=n:value=(value*(n-1)+x)/n
        out.append(value)
    return out
def components(v):
    tr=[];plus=[];minus=[]
    for i,b in enumerate(v):
        p=v[i-1] if i else b
        tr.append(max(b['high']-b['low'],abs(b['high']-p['close']) if i else 0,abs(b['low']-p['close']) if i else 0))
        up=b['high']-p['high'] if i else 0;down=p['low']-b['low'] if i else 0
        plus.append(up if up>down and up>0 else 0);minus.append(down if down>up and down>0 else 0)
    p=wilder(plus,14);m=wilder(minus,14)
    dx=[100*abs(a-b)/(a+b) if a+b>0 else 0 for a,b in zip(p,m)]
    adx=[float('nan')]*13+wilder(dx[13:],14)
    return wilder(tr,14),adx,p,m
atr1,_,_,_=components(bars['M1']);_,adx5,plus5,minus5=components(bars['M5'])
def near(a,b): assert abs(a-b)<1e-7,(a,b)
checked=0
for section,lo,hi in [('training',start,split),('later',split,end),('full',start,end)]:
    for name,paths in d[section].items():
        for path,bundle in paths.items():
            rows=bundle['rows'];busy=float('-inf');used=set();closed=[]
            for r in rows:
                assert lo<=r['entryTime']<hi and r['entryTime']>busy and r['zoneKey'] not in used
                used.add(r['zoneKey']);busy=r['endTime'];assert r['endTime']+60<=hi
                f=r['features'];j=positions['M5'][f['m5Time']];k=positions['M15'][f['m15Time']]
                assert f['m5Time']+300<=r['entryTime'] and f['m15Time']+900<=r['entryTime']
                assert j+1==len(bars['M5']) or bars['M5'][j+1]['time']+300>r['entryTime']
                assert k+1==len(bars['M15']) or bars['M15'][k+1]['time']+900>r['entryTime']
                near(f['ema200'],e200[j]);near(f['ema20'],e20[j]);near(f['ema50'],e50[j]);near(f['ema15'],e15[k]);near(f['adx'],adx5[j])
                near(f['atrPrevious'],atr1[r['index']-1]);near(r['triggerDistance'],r['sign']*(r['entry']-r['referenceWick'])+r['triggerBuffer'])
                if name=='adxrange':assert f['adx']<25
                if name=='adxtrend':assert f['adx']>=25 and (plus5[j]-minus5[j])*r['sign']>0
                if name=='ema200':assert r['sign']*(f['m5Close']-f['ema200'])>0
                if name=='ema2050':assert r['sign']*(f['ema20']-f['ema50'])>0
                if name=='ema15':assert r['sign']*(f['m15Close']-f['ema15'])>0
                if name=='atr':assert f['confirmationRange']<=2*f['atrPrevious']
                if name.startswith('target'):assert r['targetR']+1e-9>={'target05':.5,'target1':1,'target15':1.5}[name]
                if name=='strongClose':assert f['strongClose']
                if r['remaining']<1e-8:
                    closed.append(r)
                    if r['status']=='FULL SL':expected=r['sign']*(r['exitPrice']-r['entry'])/r['risk']
                    elif r['status']=='PARTIAL THEN SL':expected=.5*r['triggerDistance']/r['risk']+.5*r['sign']*(r['exitPrice']-r['entry'])/r['risk']
                    else:expected=.5*r['triggerDistance']/r['risk']+.5*min(3,r['targetR']) if r['partial'] else min(3,r['targetR'])
                    near(expected,r['netR']);near(expected*50,r['grossUSD'])
                    near(r['cost020USD'],r['grossUSD']-.2/r['risk']*50)
                checked+=1
            near(sum(r['grossUSD'] for r in closed),bundle['summary']['gross']['netUSD'])
            assert len(closed)==bundle['summary']['closed']
def worst_net(v):return min(v[p]['summary']['cost020']['netUSD'] for p in ['HL','LH'])
def worst_dd(v):return max(v[p]['summary']['cost020']['maxDrawdownUSD'] for p in ['HL','LH'])
eligible=[r for r in d['method']['rules'] if r['id']!='baseline' and min(d['training'][r['id']][p]['summary']['closed'] for p in ['HL','LH'])>=12
          and worst_net(d['training'][r['id']])>worst_net(d['training']['baseline'])+1e-7 and worst_dd(d['training'][r['id']])<=worst_dd(d['training']['baseline'])+1e-7]
eligible.sort(key=lambda r:(-worst_net(d['training'][r['id']]),worst_dd(d['training'][r['id']]),r['id']))
assert d['selection']['selected']['id']==(eligible[0]['id'] if eligible else 'baseline')
frozen=json.loads((root/(stem+'-frozen-selection.json')).read_text());assert frozen==d['selection']
audit=dict(passed=True,tradeRowsChecked=checked,variants=12,checks='Independent EMA/ATR/ADX calculations; entry-time feature availability; no overlapping positions/zone reuse; period cutoffs; independent P/L; cost arithmetic; training-only selection reproduced.',selection=d['selection'],conclusion=d['conclusion'])
(root/(stem+'-audit.json')).write_text(json.dumps(audit,indent=2))
print(json.dumps(audit,indent=2))
print('COMPACT RESULTS')
for rule in d['method']['rules']:
    key=rule['id'];s=d['full'][key]['HL']['summary'];t=d['full'][key]['LH']['summary']
    print(key,s['closed'],s['TP'],s['fullSL'],s['partialThenSL'],round(s['gross']['winPercent'],2),round(s['gross']['netUSD'],2),round(t['gross']['netUSD'],2),round(s['cost050']['netUSD'],2))
print('ADX MONTHLY',json.dumps({m:round(s['gross']['netUSD'],2) for m,s in d['monthly']['adxrange']['HL'].items()}))
