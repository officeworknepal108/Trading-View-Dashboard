"""Independent fractional-payoff, pending-fill and post-fill chronology checks."""
import hashlib
import json
from datetime import datetime,timezone
from pathlib import Path
root=Path(__file__).resolve().parent
stem='sweep-payoff-research-2026-12-18'
d=json.loads((root/(stem+'.json')).read_text())
raw=(root/'m15-sweep-market-data-2026-12-18.json').read_bytes()
assert hashlib.sha256(raw).hexdigest()==d['sourceSHA256']
bars=json.loads(raw)['candles']['M1']
rules={r['id']:r for r in d['method']['rules']}
split=int(datetime(2026,11,1,tzinfo=timezone.utc).timestamp())
until=int(datetime(2026,12,18,tzinfo=timezone.utc).timestamp())
checked=0;limit_fills=0
for section,end in [('training',split),('later',until),('full',until)]:
    for name,paths in d[section].items():
        rule=rules[name]
        for path,bundle in paths.items():
            busy=float('-inf');used={};closed=[]
            for r in bundle['rows']:
                assert r['entryTime']>busy and r['endTime']+60<=end
                old=used.get(r['zoneKey']);assert old==r['previousZoneExit']
                if old is not None:assert r['signalEntryTime']>=old+rule['cooldown'] and bars[r['start']]['time']>old
                busy=r['endTime'];used[r['zoneKey']]=busy
                b=bars[r['index']]
                stop=(b['low'] if r['sign']==1 else b['high'])-r['sign']*rule['buffer']
                assert abs(stop-r['initialStop'])<1e-7
                risk=r['sign']*(r['entry']-stop);assert abs(risk-r['risk'])<1e-7
                distance=r['sign']*(r['entry']-r['referenceWick'])
                cap=rule.get('distance',float('inf'))*distance
                target=r['entry']+r['sign']*min(3*risk,cap,r['sign']*(r['originalTarget']-r['entry']))
                assert abs(target-r['target'])<1e-7
                if rule.get('retrace'):
                    limit_fills+=1
                    planned=bars[r['index']+1]['open']-r['sign']*rule['retrace']*abs(b['close']-b['open'])
                    assert abs(planned-r['plannedEntry'])<1e-7
                    fill=r['fill'];assert fill['index']>=r['index']+1 and fill['index']<r['index']+4
                    assert abs(fill['price']-r['entry'])<1e-7 and abs(fill['points'][0]-r['entry'])<1e-7
                    fill_bar=bars[fill['index']]
                    original=[fill_bar['open'],fill_bar['high'],fill_bar['low'],fill_bar['close']] if path=='HL' else [fill_bar['open'],fill_bar['low'],fill_bar['high'],fill_bar['close']]
                    if fill['status']=='FILLED OPEN':assert fill['points']==original
                    else:
                        suffix=fill['points'][1:]
                        assert any(suffix==original[j:] and min(original[j-1],original[j])-1e-7<=r['entry']<=max(original[j-1],original[j])+1e-7 for j in range(1,4))
                        assert abs(r['entry']-planned)<1e-7
                    # Verify no skipped candle/leg could already fill or cancel this order.
                    for i in range(r['index']+1,fill['index']):
                        q=bars[i]
                        assert r['sign']*(q['low']-planned)>0 if r['sign']==1 else r['sign']*(q['high']-planned)>0
                else:assert r['entryIndex']==r['index']+1 and abs(r['entry']-bars[r['entryIndex']]['open'])<1e-7
                if r['remaining']<1e-8:
                    closed.append(r)
                    if r['status']=='FULL SL':expected=r['sign']*(r['exitPrice']-r['entry'])/risk
                    elif r['status']=='PARTIAL THEN SL':expected=rule['partial']*distance/risk+(1-rule['partial'])*r['sign']*(r['exitPrice']-r['entry'])/risk
                    else:expected=rule['partial']*distance/risk+(1-rule['partial'])*r['targetR'] if r['partial'] else r['targetR']
                    assert abs(expected-r['netR'])<1e-7,(name,r['entryUTC'],expected,r['netR'])
                    assert abs(expected*50-r['grossUSD'])<1e-7
                    for cost,key in [(.2,'cost020USD'),(.5,'cost050USD')]:assert abs(r[key]-(r['grossUSD']-cost/risk*50))<1e-7
                checked+=1
            s=bundle['summary'];assert len(closed)==s['closed']
            assert abs(sum(r['grossUSD'] for r in closed)-s['gross']['netUSD'])<1e-7
            assert sum(r['grossUSD']>1e-7 for r in closed)==s['gross']['wins']
            assert s['TP']+s['profitablePartialSL']==s['gross']['wins']
            assert s['TP']+s['fullSL']+s['profitablePartialSL']+s['losingPartialSL']==s['closed']
            assert s['entries']+s['unfilled']==s['orders']
            assert sum(o['filled'] for o in bundle['orders'])==len(bundle['rows'])
def goal(a,b):return a['closed']>=b['closed'] and a['gross']['winPercent']>=65 and a['fullSL']<=b['fullSL'] and a['cost020']['netUSD']>b['cost020']['netUSD']+1e-7 and a['cost020']['maxDrawdownUSD']<=1.25*b['cost020']['maxDrawdownUSD']+1e-7
eligible=[name for name,r in rules.items() if not r.get('benchmark') and all(goal(d['training'][name][p]['summary'],d['training']['hold69'][p]['summary']) for p in ['HL','LH'])]
assert set(eligible)==set(d['selection']['eligible'])
assert d['selection']==json.loads((root/(stem+'-frozen-selection.json')).read_text())
audit=dict(passed=True,tradeRowsChecked=checked,limitFillRowsChecked=limit_fills,configurations=len(rules),newConfigurations=len(rules)-3,
           checks='Source hash, initial stop/risk, partial-weight payoff, actual limit entry and post-fill OHLC suffix, fresh re-entry chronology, P/L/cost and TP/profitable-partial win counts, frozen selection.',conclusion=d['conclusion'])
(root/(stem+'-audit.json')).write_text(json.dumps(audit,indent=2))
print(json.dumps(audit,indent=2))
