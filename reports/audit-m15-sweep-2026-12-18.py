"""Independent arithmetic and entry chronology checks for the offline study."""
import hashlib
import json
from pathlib import Path

root = Path(__file__).resolve().parent
report = json.loads((root/'m15-sweep-backtest-2026-12-18.json').read_text())
source = root/'m15-sweep-market-data-2026-12-18.json'
assert hashlib.sha256(source.read_bytes()).hexdigest() == report['method']['sourceSHA256']
archive = json.loads(source.read_text())
bars = archive['candles']['M1']
positions = {b['time']: i for i,b in enumerate(bars)}
checks = 0
outcomes = {}
for path, rows in report['trades'].items():
    used = set()
    prior_end = float('-inf')
    totals = {}
    closed = []
    for r in rows:
        i = positions[r['entryTime']]
        b, confirmation = bars[i], bars[i-1]
        assert r['entryTime'] > prior_end and r['zoneKey'] not in used
        used.add(r['zoneKey'])
        prior_end = r['endTime']
        assert b['time'] == confirmation['time']+60
        assert abs(r['entry']-b['open']) < 1e-8
        assert abs(r['initialStop'] - ((confirmation['low'] if r['sign']==1 else confirmation['high'])-r['sign']*5)) < 1e-8
        assert r['bodyPercent'] >= 60-1e-6 and r['movePips'] <= 60+1e-6
        assert r['partialTriggerPips'] > 0
        assert abs(r['changedStop']-(r['referenceWick']-r['sign']*.3)) < 1e-8
        local_minutes = ((r['entryTime']+20700)//60)%1440
        assert any(s['startMinute']<=local_minutes<=s['endMinute'] for s in report['method']['sessionsNepal'])
        swing_time = __import__('datetime').datetime.fromisoformat(r['swingUTC'].replace('Z','+00:00')).timestamp()
        si = positions[swing_time]
        assert si+1 < i
        p,a,c = bars[si], bars[si-1], bars[si+1]
        assert (p['low'] < a['low'] and p['low'] < c['low']) if r['sign']==1 else (p['high'] > a['high'] and p['high'] > c['high'])
        movement = (max(x['high'] for x in bars[si:i])-p['low']) if r['sign']==1 else (p['high']-min(x['low'] for x in bars[si:i]))
        assert abs(movement/.1-r['movePips']) < 1e-6
        if r['remaining'] > 1e-8:
            checks += 1
            continue
        if r['status'] == 'FULL SL':
            expected = r['sign']*(r['exitPrice']-r['entry'])/r['risk']
        elif r['status'] == 'PARTIAL THEN SL':
            expected = .5*(r['partialTriggerPips']*.1)/r['risk'] + .5*r['sign']*(r['exitPrice']-r['entry'])/r['risk']
        else:
            final_r = min(3,r['targetR'])
            expected = .5*(r['partialTriggerPips']*.1)/r['risk']+.5*final_r if r['partial'] else final_r
        assert abs(expected-r['netR']) < 1e-7, (r['entryUTC'],expected,r['netR'])
        assert abs(r['netR']*50-r['grossUSD']) < 1e-7
        assert abs(r['cost020USD']-(r['grossUSD']-.2/r['risk']*50)) < 1e-7
        totals[r['status']] = totals.get(r['status'],0)+r['grossUSD']
        closed.append(r)
        checks += 1
    assert len(closed)==report['results'][path]['closed']
    assert abs(sum(r['grossUSD'] for r in closed)-report['results'][path]['gross']['netUSD'])<1e-7
    outcomes[path]=totals
audit = dict(passed=True,tradeRowsChecked=checks,independentChecks='Source hash; entry/confirmation chronology; initial/changed SL; session; confirmed swing; 60-pip move; one position and one zone entry; independent closed P/L and assumed cost arithmetic.',
             amountsByOutcome=outcomes,monthly=report['monthly']['HL'],directions=report['directions']['HL'])
(root/'m15-sweep-backtest-2026-12-18-audit.json').write_text(json.dumps(audit,indent=2))
print(json.dumps(audit,indent=2))
