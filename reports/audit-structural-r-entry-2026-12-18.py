"""Independent structural-stop, pullback-fill, true-R and cost audit."""
import hashlib
import json
from datetime import datetime,timezone
from pathlib import Path
root=Path(__file__).resolve().parent;stem='structural-r-entry-study-2026-12-18'
d=json.loads((root/(stem+'.json')).read_text());raw=(root/'m15-sweep-market-data-2026-12-18.json').read_bytes()
assert hashlib.sha256(raw).hexdigest()==d['sourceSHA256']
bars=json.loads(raw)['candles']['M1'];rules={r['id']:r for r in d['method']['rules']}
split=int(datetime(2026,11,1,tzinfo=timezone.utc).timestamp());until=int(datetime(2026,12,18,tzinfo=timezone.utc).timestamp())
checked=0;fills=0
def near(a,b):assert abs(a-b)<1e-7,(a,b)
for section,end in [('training',split),('later',until),('full',until)]:
    for name,paths in d[section].items():
        rule=rules[name]
        for path,bundle in paths.items():
            used={};busy=float('-inf');closed=[]
            for r in bundle['rows']:
                assert r['entryTime']>busy and r['endTime']+60<=end
                old=used.get(r['zoneKey']);assert old==r['previousZoneExit']
                if old is not None:assert r['signalEntryTime']>=old+rule['cooldown'] and bars[r['start']]['time']>old
                busy=r['endTime'];used[r['zoneKey']]=busy
                if not rule.get('structural'):continue
                near(r['initialStop'],r['referenceWick']-r['sign']*.3)
                risk=r['sign']*(r['entry']-r['initialStop']);near(risk,r['risk'])
                near(r['target'],r['entry']+r['sign']*rule['targetR']*risk);near(r['triggerDistance'],risk)
                if rule.get('retrace'):
                    fills+=1;b=bars[r['index']]
                    near(r['plannedEntry'],bars[r['index']+1]['open']-r['sign']*rule['retrace']*abs(b['close']-b['open']))
                    fill=r['fill'];assert r['index']+1<=fill['index']<r['index']+4
                    near(fill['points'][0],r['entry']);near(fill['price'],r['entry'])
                    b=bars[fill['index']];points=[b['open'],b['high'],b['low'],b['close']] if path=='HL' else [b['open'],b['low'],b['high'],b['close']]
                    if fill['status']=='FILLED OPEN':assert fill['points']==points
                    else:
                        near(r['entry'],r['plannedEntry']);suffix=fill['points'][1:]
                        assert any(suffix==points[j:] and min(points[j-1],points[j])-1e-7<=r['entry']<=max(points[j-1],points[j])+1e-7 for j in range(1,4))
                else:near(r['entry'],bars[r['index']+1]['open'])
                if rule['partial']==0:assert not r['partial'];near(r['currentStop'],r['initialStop'])
                if r['remaining']<1e-8:
                    closed.append(r);exit_r=r['sign']*(r['exitPrice']-r['entry'])/risk
                    expected=rule['partial']+(1-rule['partial'])*exit_r if r['partial'] else exit_r
                    near(expected,r['netR']);near(expected*50,r['grossUSD'])
                    if r['status']=='FINAL TP':assert exit_r>=rule['targetR']-1e-7
                    if r['status']=='PARTIAL THEN SL':near(r['netR'],0)
                for cost,key in [(.2,'cost020USD'),(.5,'cost050USD')]:near(r[key],r['grossUSD']-cost/risk*(1-r['remaining'])*50)
                checked+=1
            if not rule.get('structural'):continue
            s=bundle['summary'];assert len(closed)==s['closed']
            assert s['TP']+s['fullSL']+s['profitablePartialSL']+s['losingPartialSL']+s['flatPartialSL']==s['closed']
            near(sum(r['grossUSD'] for r in closed),s['gross']['netUSD'])
            assert s['entries']+s['unfilled']==s['orders']
def eligible(v):return all(v[p]['summary']['closed']>=12 and v[p]['summary']['TP']>v[p]['summary']['fullSL'] and v[p]['summary']['unresolved']<=.2*v[p]['summary']['entries'] and v[p]['summary']['cost020']['netUSD']>0 for p in ['HL','LH'])
names=[n for n,r in rules.items() if r.get('structural') and eligible(d['training'][n])]
names.sort(key=lambda n:(-min(d['training'][n][p]['summary']['cost020']['netUSD'] for p in ['HL','LH']),max(d['training'][n][p]['summary']['cost020']['maxDrawdownUSD'] for p in ['HL','LH']),n))
assert names==d['selection']['eligible']
assert d['selection']==json.loads((root/(stem+'-frozen-selection.json')).read_text())
selected=d['selection']['selected']['id'];assert selected==(names[0] if names else 'hold69')
assert d['conclusion']['laterPass']==(bool(names) and eligible(d['later'][selected]))
new=[n for n,r in rules.items() if r.get('structural')]
worst={n:min(d['full'][n][p]['summary']['cost050']['netUSD'] for p in ['HL','LH']) for n in new}
audit=dict(passed=True,structuralConfigurations=len(new),tradeRowsChecked=checked,pullbackFillRowsChecked=fills,
    positiveWorstPathAtCost050=sum(v>0 for v in worst.values()),bestWorstPathNetAtCost050=max(worst.values()),
    checks='Source hash; structural stop and fixed true-R target; half-at1R payout and breakeven residual; pullback entry/post-fill suffix; fresh re-entry; independent dollar costs/counts and frozen selection.',conclusion=d['conclusion'])
(root/(stem+'-audit.json')).write_text(json.dumps(audit,indent=2));print(json.dumps(audit,indent=2))
