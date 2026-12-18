"""Independent audit of stop buffers, partial/no-partial sizing and re-entry exits."""
import hashlib
import json
from datetime import datetime,timezone
from pathlib import Path
root=Path(__file__).resolve().parent
stem='sweep-exit-refinement-2026-12-18'
d=json.loads((root/(stem+'.json')).read_text())
raw=(root/'m15-sweep-market-data-2026-12-18.json').read_bytes()
assert hashlib.sha256(raw).hexdigest()==d['sourceSHA256']
bars=json.loads(raw)['candles']['M1']
trials={t['id']:t for t in d['method']['trials']}
split=int(datetime(2026,11,1,tzinfo=timezone.utc).timestamp())
until=int(datetime(2026,12,18,tzinfo=timezone.utc).timestamp())
checked=0
for section,end in [('training',split),('later',until),('full',until)]:
    for name,paths in d[section].items():
        t=trials[name]
        for path,bundle in paths.items():
            busy=float('-inf');used={};closed=[]
            for r in bundle['rows']:
                assert r['entryTime']>busy and r['endTime']+60<=end
                old=used.get(r['zoneKey']);assert old==r['previousZoneExit']
                if old is not None:assert r['entryTime']>=old+t['cooldown'] and bars[r['start']]['time']>old
                busy=r['endTime'];used[r['zoneKey']]=busy
                b=bars[r['index']]
                stop=(b['low'] if r['sign']==1 else b['high'])-r['sign']*t['stopBuffer']
                assert abs(stop-r['initialStop'])<1e-7
                risk=r['sign']*(r['entry']-stop);assert abs(risk-r['risk'])<1e-7
                distance=r['sign']*(r['entry']-r['referenceWick'])
                cap=float('inf') if t['multiplier'] is None else t['multiplier']*distance
                target=r['entry']+r['sign']*min(3*risk,cap,r['sign']*(r['originalTarget']-r['entry']))
                assert abs(target-r['target'])<1e-7
                if t['partial']==0:assert not r['partial'] and abs(r['currentStop']-stop)<1e-7
                if r['remaining']<1e-8:
                    closed.append(r)
                    if r['status']=='FULL SL':expected=r['sign']*(r['exitPrice']-r['entry'])/risk
                    elif r['status']=='PARTIAL THEN SL':expected=t['partial']*distance/risk+(1-t['partial'])*r['sign']*(r['exitPrice']-r['entry'])/risk
                    else:expected=t['partial']*distance/risk+(1-t['partial'])*r['targetR'] if r['partial'] else r['targetR']
                    assert abs(expected-r['netR'])<1e-7,(name,r['entryUTC'])
                    assert abs(expected*50-r['grossUSD'])<1e-7
                    for cost,key in [(.2,'cost020USD'),(.5,'cost050USD')]:assert abs(r[key]-(r['grossUSD']-cost/risk*50))<1e-7
                checked+=1
            s=bundle['summary'];assert len(closed)==s['closed'] and s['TP']+s['fullSL']+s['partialThenSL']==s['closed']
            assert abs(sum(r['grossUSD'] for r in closed)-s['gross']['netUSD'])<1e-7
def goal(a,b):return a['closed']>=b['closed'] and a['TP']>=b['TP'] and a['fullSL']<=b['fullSL'] and a['cost020']['netUSD']>b['cost020']['netUSD']+1e-7 and a['cost020']['maxDrawdownUSD']<=1.25*b['cost020']['maxDrawdownUSD']+1e-7
eligible=[name for name,t in trials.items() if not t.get('benchmark') and all(goal(d['training'][name][p]['summary'],d['training']['hold-benchmark'][p]['summary']) for p in ['HL','LH'])]
assert set(eligible)==set(d['selection']['eligible'])
assert d['selection']==json.loads((root/(stem+'-frozen-selection.json')).read_text())
audit=dict(passed=True,tradeRowsChecked=checked,configurations=len(trials),newConfigurations=len(trials)-2,
           checks='Source hash, initial stop/risk/target recalculation, partial fraction and no-partial stop invariance, re-entry chronology, independent P/L/costs/counts and frozen selection.',conclusion=d['conclusion'])
(root/(stem+'-audit.json')).write_text(json.dumps(audit,indent=2))
print(json.dumps(audit,indent=2))
