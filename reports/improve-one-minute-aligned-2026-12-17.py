"""Offline entry-filter research using saved signals and unchanged replay outcomes.

No trading source edits, new execution engine, broker calls or live activation.
"""
import csv
import hashlib
import html
import io
import json
import math
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STEM = ROOT / 'one-minute-aligned-improvement-2026-12-17'
source = ROOT / 'one-minute-entry-study-2026-12-17.json'
prices = ROOT / 'scalp-obstacle-research-2026-11-26-market-data.json'
split = int(datetime(2026, 11, 1, tzinfo=timezone.utc).timestamp())
utc = lambda t: datetime.fromtimestamp(t, timezone.utc).isoformat()
eps = 1e-8

# Fixed before evaluating any filter's returns; no validation-based reselection.
specs = [
    ('baseline', 'Original aligned entries', {}),
    ('room05', '5M target at least 0.5R away', {'room':.5}),
    ('room1', '5M target at least 1R away', {'room':1}),
    ('room15', '5M target at least 1.5R away', {'room':1.5}),
    ('room2', '5M target at least 2R away', {'room':2}),
    ('room3', '5M target at least 3R away', {'room':3}),
    ('sweep', 'Require current/prior candle sweep', {'sweep':True}),
    ('body50', 'Confirmation body at least 50% of range', {'body':.5}),
    ('body60', 'Confirmation body at least 60% of range', {'body':.6}),
    ('close25', 'Confirmation close in directional outer 25%', {'close':.25}),
    ('equal', 'Require equal-high/low SL reference', {'equal':True}),
    ('zone_stop', 'Require FVG or order-block-proxy SL reference', {'zone_stop':True}),
    ('engulf', 'Engulfing confirmation only (comparison)', {'engulf':True}),
    ('room1_sweep', 'At least 1R room + sweep', {'room':1,'sweep':True}),
    ('room1_body50', 'At least 1R room + body at least 50%', {'room':1,'body':.5}),
    ('room1_equal', 'At least 1R room + equal-high/low SL reference', {'room':1,'equal':True}),
    ('room1_zone_stop', 'At least 1R room + FVG/order-block-proxy SL', {'room':1,'zone_stop':True}),
]
plan = {
    'createdUTC': datetime.now(timezone.utc).isoformat(),
    'scope':'Existing M1/M5/M15 aligned signals only. Entry-time filters only; unchanged entries, SL, partial exits and nearest all-type opposing M5 target.',
    'source':str(source.name), 'sourceSHA256':hashlib.sha256(source.read_bytes()).hexdigest(),
    'priceSHA256':hashlib.sha256(prices.read_bytes()).hexdigest(),
    'development':'October entries whose final exit was known before 2026-11-01 UTC.',
    'laterCheck':'November entries, through saved history end. Previously inspected period, not untouched out-of-sample.',
    'selection':'Maximize the worse of HL/LH October net R after 0.20 price-unit cost. At least max(8, ceil(50% of baseline October closed trades)) closed trades in both paths. Baseline is eligible; no replacement unless selected rule beats baseline in October.',
    'ties':'Prefer baseline, then fewer conditions, then earlier listed rule.',
    'deploymentDecision':'Selected rule must improve November 0.20-cost net R versus baseline, have positive November 0.50-cost net R, and not worsen November 0.20-cost closed-trade drawdown. Otherwise label improvement unconfirmed; do not reselect from November.',
    'sweep':'Current or previous closed M1 candle strictly sweeps its preceding candle low for BUY, high for SELL. This is a local wick-sweep proxy, not proof of major liquidity removal.',
    'features':'Confirmation body/range and directional wick/range from closed signal candle. Equal levels and SL type use original entry-time tags.',
    'censoring':'Same unresolved history-gap trades and one-position/one-fib-pivot rule as original. Censored gap ends a research segment; not a claim a broker position disappeared.',
    'multiplicity':len(specs), 'rules':[{'id':k,'label':label,'conditions':cond} for k,label,cond in specs],
}
Path(str(STEM)+'-plan.json').write_text(json.dumps(plan,indent=2),encoding='utf-8')

study = json.loads(source.read_text(encoding='utf-8'))
raw = json.loads(prices.read_text(encoding='utf-8'))
bars = sorted((b for b in raw['candles']['M1'] if b.get('complete') is not False),key=lambda b:b['time'])
index = {b['time']:i for i,b in enumerate(bars)}
aligned = [dict(r) for r in study['candidates'] if r['aligned']]
for r in aligned:
    i=index[int(datetime.fromisoformat(r['signalUTC'].replace('Z','+00:00')).timestamp())]
    b=bars[i]
    r['bodyRatio']=abs(b['close']-b['open'])/(b['high']-b['low'])
    r['directionalWickRatio']=((b['high']-b['close']) if r['direction']=='BUY' else (b['close']-b['low']))/(b['high']-b['low'])
    r['sweep']=any((bars[j]['low']<bars[j-1]['low'] if r['direction']=='BUY' else bars[j]['high']>bars[j-1]['high'])
                   for j in (i-1,i) if bars[j]['time']==bars[j-1]['time']+60)

def passes(r, cond):
    return (r['targetR']+eps>=cond.get('room',0)
            and r['bodyRatio']+eps>=cond.get('body',0)
            and r['directionalWickRatio']<=cond.get('close',1)+eps
            and (not cond.get('sweep') or r['sweep'])
            and (not cond.get('equal') or r['equalLevels'])
            and (not cond.get('zone_stop') or r['slKind'].startswith(('FVG','OB-proxy')))
            and (not cond.get('engulf') or r['confirmation']!='proper-opposite'))

def portfolio(rows, cond, path):
    result=[]
    busy=-math.inf
    used=set()
    for r in rows:
        if not passes(r,cond) or r['entryTime']<=busy or r['key'] in used:
            continue
        result.append(r)
        used.add(r['key'])
        busy=r[path]['endTime']
    return result

def metrics(selected, path, cost, cutoff=math.inf):
    closed=[r for r in selected if r[path]['status'] in ('SL','5M-zone') and r[path]['endTime']+60<=cutoff]
    pnl=[r[path]['netR']-cost/(r['riskPips']*.1) for r in closed]
    equity=peak=dd=0.
    for v in pnl:
        equity+=v;peak=max(peak,equity);dd=max(dd,peak-equity)
    win=sum(v>eps for v in pnl); loss=sum(v < -eps for v in pnl)
    return {'closed':len(closed),'win':win,'loss':loss,'flat':len(closed)-win-loss,
            'winPercent':100*win/len(closed) if closed else 0,'netR':sum(pnl),
            'meanR':sum(pnl)/len(pnl) if pnl else 0,'drawdownR':dd,
            'unresolved':len(selected)-len(closed),
            'profitFactor':sum(v for v in pnl if v>0)/-sum(v for v in pnl if v<0) if any(v<0 for v in pnl) else None}

def evaluate(rows,cond,cutoff=math.inf):
    result={}
    for path in ('hl','lh'):
        selected=portfolio(rows,cond,path)
        result[path]={'gross':metrics(selected,path,0,cutoff),
                      'cost020':metrics(selected,path,.2,cutoff),
                      'cost050':metrics(selected,path,.5,cutoff),
                      'signalIndices':[r['signalIndex'] for r in selected]}
    return result

def conservative(result,cost='cost020',field='netR'):
    return min(result[p][cost][field] for p in ('hl','lh'))

october=[r for r in aligned if r['entryTime']<split]
november=[r for r in aligned if r['entryTime']>=split]
training={key:evaluate(october,cond,split) for key,_,cond in specs}
minimum=max(8,math.ceil(training['baseline']['hl']['gross']['closed']*.5))
eligible=[key for key,_,_ in specs if min(training[key][p]['gross']['closed'] for p in ('hl','lh'))>=minimum]
rules={key:(label,cond) for key,label,cond in specs}
selected_id=max(eligible,key=lambda key:(conservative(training[key]),key=='baseline',-len(rules[key][1]),-next(i for i,s in enumerate(specs) if s[0]==key)))
selection={'selectedRule':selected_id,'label':rules[selected_id][0],
           'minimumTrainingClosed':minimum,'trainingOnlyScores':training,
           'selectionUsedNovember':False,'selectedOctoberNetCost020R':conservative(training[selected_id]),
           'baselineOctoberNetCost020R':conservative(training['baseline'])}
Path(str(STEM)+'-frozen-selection.json').write_text(json.dumps(selection,indent=2),encoding='utf-8')

# November is scored only after the October choice has been written.
later={key:evaluate(november,rules[key][1]) for key in dict.fromkeys(['baseline',selected_id])}
baseline_later=later['baseline']
selected_later=later[selected_id]
checks={
    'improvesNovemberCost020':conservative(selected_later)>conservative(baseline_later)+eps,
    'NovemberCost050Positive':conservative(selected_later,'cost050')>eps,
    'NovemberCost020DrawdownNotWorse':max(selected_later[p]['cost020']['drawdownR'] for p in ('hl','lh'))<=max(baseline_later[p]['cost020']['drawdownR'] for p in ('hl','lh'))+eps,
}
confirmed=selected_id!='baseline' and all(checks.values())
combined={key:evaluate(aligned,rules[key][1]) for key in dict.fromkeys(['baseline',selected_id])}

# Reproduce the original portfolio before accepting any comparison.
for p in ('hl','lh'):
    old=study['variants']['aligned_exit_at_near_5m'][p.upper()]
    new=combined['baseline'][p]
    assert new['signalIndices']==old['tradeIndices']
    assert new['gross']['closed']==old['gross']['closed']
    assert abs(new['gross']['netR']-old['gross']['netR'])<eps
    assert abs(new['cost020']['netR']-old['cost020']['netR'])<eps
assert not selection['selectionUsedNovember']
assert selection['selectedOctoberNetCost020R']>=selection['baselineOctoberNetCost020R']-eps

result={'plan':plan,'selection':selection,'laterCheck':later,'checks':checks,
        'improvementSupportedByLaterCheck':confirmed,'combined':combined,
        'note':'A later-period check on previously inspected historical data; results do not establish a repeatable edge. Entry filters are conditional on the original approximate SL/OB and target model. Not live enabled.',
        'features':[{k:v for k,v in r.items() if k not in ('hl','lh')} for r in aligned]}
Path(str(STEM)+'.json').write_text(json.dumps(result,indent=2),encoding='utf-8')

headers=['Version','Period','Closed','Gross wins / losses / flat','Gross R','R at 0.20 cost','R at 0.50 cost','0.20-cost drawdown R','Unresolved']
table=[]
for key in dict.fromkeys(['baseline',selected_id]):
    for period,stats in [('October selection',training[key]),('November later check',later[key]),('Whole sample',combined[key])]:
        s=stats['hl'];g=s['gross']
        table.append([rules[key][0],period,g['closed'],f"{g['win']} / {g['loss']} / {g['flat']}",
                      f"{g['netR']:+.2f}",f"{s['cost020']['netR']:+.2f}",f"{s['cost050']['netR']:+.2f}",
                      f"{s['cost020']['drawdownR']:.2f}",g['unresolved']])
        if period=='Whole sample':
            byindex={r['signalIndex']:r for r in aligned}
            csvfile=io.StringIO(newline='')
            fields=['entryUTC','direction','entry','stop','riskPips','confirmation','bodyRatio','sweep','equalLevels','slKind','target','targetZone','targetR','status','netR','cost020R']
            writer=csv.DictWriter(csvfile,fieldnames=fields);writer.writeheader()
            for i in s['signalIndices']:
                r=byindex[i];full=dict(r,**r['hl']);full['cost020R']=r['hl']['netR']-.2/(r['riskPips']*.1)*(1-r['hl']['remaining'])
                writer.writerow({k:full[k] for k in fields})
            Path(str(STEM)+f'-{key}-trades.csv').write_text(csvfile.getvalue(),encoding='utf-8',newline='')

training_table=[]
for key,_,_ in specs:
    s=training[key]['hl']
    training_table.append([rules[key][0],s['gross']['closed'],f"{s['cost020']['netR']:+.2f}",
                           f"{s['cost050']['netR']:+.2f}",'Yes' if key in eligible else 'Too few trades',
                           'SELECTED' if key==selected_id else ''])
escape=lambda s:html.escape(str(s))
def htable(head,body):
    return '<table><thead><tr>'+''.join('<th>'+escape(x)+'</th>' for x in head)+'</tr></thead><tbody>'+''.join('<tr>'+''.join('<td>'+escape(x)+'</td>' for x in row)+'</tr>' for row in body)+'</tbody></table>'
verdict='The October-selected filter improved the November check under the stated criteria.' if confirmed else 'The October-selected filter did not establish an improvement in the November check. Keep the result exploratory.'
doc='''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>1M aligned entry improvement study</title><style>
body{font:16px/1.6 system-ui,sans-serif;background:#f4f7fb;color:#183247;max-width:1400px;margin:40px auto;padding:0 24px}h1,h2{line-height:1.2}.note{padding:18px;border-left:4px solid #b77900;background:#fff3da}table{display:block;overflow:auto;border-collapse:collapse;background:white;margin:24px 0;font-size:14px;width:100%}th,td{padding:10px 14px;border-bottom:1px solid #dae2ec;white-space:nowrap;text-align:right}th{background:#17394d;color:white}th:first-child,td:first-child{text-align:left}dt{font-weight:bold;margin-top:12px}dd{margin-left:0}a{color:#166ca2}</style>'''
doc+='<h1>Improving aligned 1M Entry</h1><p class="note">'+escape(verdict)+'</p>'
doc+='<p>Original setup: M1/M5/M15 aligned; next-candle entry after qualifying M1 confirmation; original structure-based SL; half closed at 1R; 80% of remaining at 3R; final exit at nearest opposing 5M zone of any type.</p>'
doc+='<p><strong>Selected using October only:</strong> '+escape(rules[selected_id][0])+'. No November-based reselection.</p>'
doc+='<h2>Baseline versus selected filter</h2>'+htable(headers,table)
doc+='<p>HL path shown; both HL/LH paths were evaluated. “Whole sample” was replayed continuously; October and November were separately initialized for the split check, so rows need not sum exactly. Unresolved trades are excluded from completed-trade returns. Win/loss/flat above is before costs.</p>'
doc+='<h2>All October filter comparisons</h2>'+htable(['Rule','Closed','R at 0.20 cost','R at 0.50 cost','Sample eligible','Choice'],training_table)
doc+='<h2>Later check</h2><dl>'+''.join('<dt>'+escape(k)+'</dt><dd>'+escape(v)+'</dd>' for k,v in checks.items())+'</dl>'
doc+='<h2>Interpretation and limits</h2><p>Seventeen predefined rules were compared on a small development sample. November had already appeared in prior reports and is not untouched data. Filters can change later entry opportunities because only one position and one entry per fib pivot are allowed. These returns retain all assumptions of the initial approximate FVG/order-block, 60-candle SL lookback, fixed 3-pip buffer and static 5M target model. 0.20/0.50 costs are price-unit sensitivity assumptions, not measured spread or fees. Further independent candles and chart review are needed before adopting a change.</p>'
doc+='<h2>Research plan</h2><dl>'+''.join('<dt>'+escape(k)+'</dt><dd>'+escape(v)+'</dd>' for k,v in plan.items() if k!='rules')+'</dl>'
doc+='<p><a href="'+STEM.name+'.json">Complete analysis</a> · <a href="'+STEM.name+'-'+selected_id+'-trades.csv">Selected rule trade list</a></p></html>'
Path(str(STEM)+'.html').write_text(doc,encoding='utf-8')
md=['# Improving aligned 1M Entry','',verdict,'',f'Selected using October: **{rules[selected_id][0]}**.','',
    '| '+' | '.join(headers)+' |','|'+'|'.join('---' for _ in headers)+'|']
md+=['| '+' | '.join(map(str,row))+' |' for row in table]
md+=['','October comparison:',json.dumps(training_table,indent=2),'',result['note']]
Path(str(STEM)+'.md').write_text('\n'.join(md),encoding='utf-8')
print(json.dumps({'selected':selected_id,'label':rules[selected_id][0],
                  'minimumTrainingClosed':minimum,'checks':checks,'confirmed':confirmed,
                  'table':table,'allOctoberComparisons':training_table,'report':str(STEM)+'.html'},indent=2))
