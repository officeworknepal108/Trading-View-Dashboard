"""Independent arithmetic, eligibility and scheduling audit across all variants."""
import hashlib
import json
from pathlib import Path

root=Path(__file__).resolve().parent
stem='m15-sweep-improvements-2026-12-18'
report=json.loads((root/(stem+'.json')).read_text())
candidate_report=json.loads((root/'m15-sweep-backtest-2026-12-18-candidates.json').read_text())
price=root/'m15-sweep-market-data-2026-12-18.json'
assert hashlib.sha256(price.read_bytes()).hexdigest()==report['sourceSHA256']==candidate_report['method']['sourceSHA256']
bars=json.loads(price.read_text())['candles']['M1']
by_time={b['time']:i for i,b in enumerate(bars)}
variants={v['id']:v for v in report['method']['variants']}
checked=0
for name, paths in report['trades'].items():
    v=variants[name]
    for path, rows in paths.items():
        busy=float('-inf')
        used=set()
        closed=[]
        for r in rows:
            assert r['entryTime']>busy and r['zoneKey'] not in used
            used.add(r['zoneKey']);busy=r['endTime']
            i=by_time[r['entryTime']]
            confirmation=bars[i-1]
            assert abs(r['entry']-bars[i]['open'])<1e-8
            assert confirmation['time']+60==r['entryTime']
            expected_stop=r['referenceWick']-r['sign']*.3 if v.get('tightStop') else (confirmation['low'] if r['sign']==1 else confirmation['high'])-r['sign']*5
            assert abs(r['initialStop']-expected_stop)<1e-8
            risk=r['sign']*(r['entry']-expected_stop)
            target_r=r['sign']*(r['target']-r['entry'])/risk
            assert risk>0 and abs(risk-r['risk'])<1e-8 and abs(target_r-r['targetR'])<1e-8
            assert not v.get('minimumR') or target_r+1e-9>=v['minimumR']
            assert not v.get('route') or r['kind']==v['route']
            assert not v.get('aligned') or r['m15Trend']==('bullish' if r['sign']==1 else 'bearish')
            assert r['bodyPercent']>=60-1e-6 and r['movePips']<=60+1e-6
            # Algebraically reconstruct P/L independently of the TS event replay.
            if r['remaining']<1e-8:
                closed.append(r)
                trigger=(r['partialTriggerPips']*.1)/risk
                if r['status']=='FULL SL':
                    expected=r['sign']*(r['exitPrice']-r['entry'])/risk
                elif r['status']=='PARTIAL THEN SL':
                    expected=.5*trigger+.5*r['sign']*(r['exitPrice']-r['entry'])/risk
                else:
                    final=min(3,target_r)
                    expected=.5*trigger+.5*final if r['partial'] else final
                assert abs(expected-r['netR'])<1e-7,(name,path,r['entryUTC'])
                assert abs(expected*50-r['grossUSD'])<1e-7
                for cost,key in [(.2,'cost020USD'),(.5,'cost050USD')]:
                    assert abs(r[key]-(r['grossUSD']-cost/risk*50))<1e-7
            checked+=1
        summary=report['results'][name][path]
        assert len(closed)==summary['closed']
        assert abs(sum(r['grossUSD'] for r in closed)-summary['gross']['netUSD'])<1e-7
        assert sum(r['grossUSD']>1e-7 for r in closed)==summary['gross']['wins']
        assert summary['TP']+summary['fullSL']+summary['partialThenSL']==summary['closed']
        assert summary['entries']==summary['closed']+summary['unresolved']

compact={}
for name in variants:
    s=report['results'][name]['HL'];t=report['results'][name]['LH']
    compact[name]=dict(closed=s['closed'],TP=s['TP'],fullSL=s['fullSL'],partialThenSL=s['partialThenSL'],winPercent=s['gross']['winPercent'],
                       netUSD=s['gross']['netUSD'],netUSD_LH=t['gross']['netUSD'],cost020=s['cost020']['netUSD'],cost050=s['cost050']['netUSD'],drawdown=s['gross']['maxDrawdownUSD'],
                       monthly={m:x['gross']['netUSD'] for m,x in report['monthly'][name]['HL'].items()})
out=dict(passed=True,tradeRowsChecked=checked,variantsChecked=len(variants),checks='Source hash, next-open entry, stop/risk/target recalculation, variant eligibility, no portfolio overlap/zone reuse, independent P/L, cost and win-count arithmetic.',results=compact,ambiguity=report['ambiguity'])
(root/(stem+'-audit.json')).write_text(json.dumps(out,indent=2))
print(json.dumps(out,indent=2))
