"""Independent audit of frequency trials, re-entry chronology and dollar arithmetic."""
import hashlib
import json
from datetime import datetime,timezone
from pathlib import Path

root=Path(__file__).resolve().parent
raw=(root/'m15-sweep-market-data-2026-12-18.json').read_bytes()
bars=json.loads(raw)['candles']['M1']
split=int(datetime(2026,11,1,tzinfo=timezone.utc).timestamp())
until=int(datetime(2026,12,18,tzinfo=timezone.utc).timestamp())
checked=0
reports=[]
for stem in ['more-sweep-trades-2026-12-18','more-sweep-trades-regime-check-2026-12-18']:
    d=json.loads((root/(stem+'.json')).read_text())
    assert hashlib.sha256(raw).hexdigest()==d['sourceSHA256']
    trials={t['id']:t for t in d['method']['trials']}
    for section,end in [('training',split),('later',until),('full',until)]:
        for name,paths in d[section].items():
            t=trials[name]
            for path,bundle in paths.items():
                busy=float('-inf');zone_ends={};closed=[]
                for r in bundle['rows']:
                    assert r['entryTime']>busy and r['endTime']+60<=end
                    old=zone_ends.get(r['zoneKey'])
                    assert old==r['previousZoneExit']
                    if old is not None:
                        assert t['fresh'] and r['entryTime']>=old+900 and bars[r['start']]['time']>old
                    busy=r['endTime'];zone_ends[r['zoneKey']]=busy
                    f=r['features']
                    assert f['m5Time']+300<=r['entryTime']
                    if t.get('regime')=='adx':assert f['adx']<25
                    if t.get('regime')=='ema':assert r['sign']*(f['m5Close']-f['ema200'])>0
                    if r['kind']!='DIFFERENT-COLOR SWEEP':
                        assert (t['routes']=='emaAdd' and r['sign']*(f['m5Close']-f['ema200'])>0) or (t['routes']=='adxAdd' and f['adx']<25)
                    if t['hours']=='sessions':
                        minute=((r['entryTime']+20700)//60)%1440
                        assert any(a<=minute<=b for a,b in [(345,495),(705,885),(1065,1245)])
                    cap_distance=r['sign']*(r['entry']-r['referenceWick']) if t['cap']=='wick' else t['cap']*r['risk']
                    expected_target=r['entry']+r['sign']*min(cap_distance,r['sign']*(r['originalTarget']-r['entry']))
                    assert abs(expected_target-r['target'])<1e-7
                    if r['remaining']<1e-8:
                        closed.append(r)
                        trigger=r['sign']*(r['entry']-r['referenceWick'])/r['risk']
                        if r['status']=='FULL SL':expected=r['sign']*(r['exitPrice']-r['entry'])/r['risk']
                        elif r['status']=='PARTIAL THEN SL':expected=.5*trigger+.5*r['sign']*(r['exitPrice']-r['entry'])/r['risk']
                        else:expected=.5*trigger+.5*min(3,r['targetR']) if r['partial'] else min(3,r['targetR'])
                        assert abs(expected-r['netR'])<1e-7
                        assert abs(expected*50-r['grossUSD'])<1e-7
                        for cost,key in [(.2,'cost020USD'),(.5,'cost050USD')]:assert abs(r[key]-(r['grossUSD']-cost/r['risk']*50))<1e-7
                    checked+=1
                s=bundle['summary']
                assert len(closed)==s['closed'] and s['TP']+s['fullSL']+s['partialThenSL']==s['closed']
                assert abs(sum(r['grossUSD'] for r in closed)-s['gross']['netUSD'])<1e-7
    def goals(a,b):return a['closed']>b['closed'] and a['TP']>b['TP'] and a['fullSL']<b['fullSL'] and a['cost020']['netUSD']>=b['cost020']['netUSD']-1e-7 and a['cost020']['maxDrawdownUSD']<=b['cost020']['maxDrawdownUSD']+1e-7
    eligible=[name for name in trials if name!='baseline' and all(goals(d['training'][name][p]['summary'],d['training']['baseline'][p]['summary']) for p in ['HL','LH'])]
    assert set(eligible)==set(d['selection']['eligible'])
    assert d['selection']==json.loads((root/(stem+'-frozen-selection.json')).read_text())
    full_pass=[name for name in trials if name!='baseline' and all(goals(d['full'][name][p]['summary'],d['full']['baseline'][p]['summary']) for p in ['HL','LH'])]
    assert full_pass==d['conclusion']['fullPeriodAllGoals']
    reports.append(dict(report=stem,trials=len(trials),fullPeriodAllGoals=full_pass))
audit=dict(passed=True,tradeRowsChecked=checked,reports=reports,checks='Source hash, fresh re-entry cooldown and new reference, one open position, regime/session eligibility, target-cap arithmetic, independent P/L/costs, count totals and frozen goal selection.')
(root/'more-sweep-trades-2026-12-18-audit.json').write_text(json.dumps(audit,indent=2))
print(json.dumps(audit,indent=2))
