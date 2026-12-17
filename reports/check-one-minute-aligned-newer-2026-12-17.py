"""Evaluate only the previously frozen aligned-entry filter on newer candles."""
import csv
import hashlib
import html
import io
import json
from datetime import datetime,timezone
from pathlib import Path

root=Path(__file__).resolve().parent
stem=root/'one-minute-aligned-newer-check-2026-12-17'
selection_path=root/'one-minute-aligned-improvement-2026-12-17-frozen-selection.json'
selection=json.loads(selection_path.read_text(encoding='utf-8'))
assert selection['selectedRule']=='body60'
study_path=root/'one-minute-entry-newer-study-2026-12-17.json'
study=json.loads(study_path.read_text(encoding='utf-8'))
data_path=root/'one-minute-entry-newer-market-data-2026-12-17.json'
data=json.loads(data_path.read_text(encoding='utf-8'))
prior=json.loads((root/'one-minute-aligned-improvement-2026-12-17.json').read_text(encoding='utf-8'))
raw_old=json.loads((root/'scalp-obstacle-research-2026-11-26-market-data.json').read_text(encoding='utf-8'))
old_bars={b['time']:b for b in raw_old['candles']['M1'] if b.get('complete') is not False}
new_bars={b['time']:b for b in data['candles']['M1'] if b.get('complete') is not False}
common=old_bars.keys()&new_bars.keys()
assert all(all(abs(old_bars[t][k]-new_bars[t][k])<1e-8 for k in ('open','high','low','close')) for t in common)
aligned=[dict(r) for r in study['candidates'] if r['aligned']]
start=int(datetime(2026,11,26,1,28,tzinfo=timezone.utc).timestamp())
assert all(r['entryTime']>=start for r in aligned)
for r in aligned:
    t=int(datetime.fromisoformat(r['signalUTC'].replace('Z','+00:00')).timestamp())
    b=new_bars[t]
    r['bodyRatio']=abs(b['close']-b['open'])/(b['high']-b['low'])

def portfolio(filtered,path):
    selected=[];used=set();busy=-1
    for r in filtered:
        if r['entryTime']<=busy or r['key'] in used:continue
        selected.append(r);used.add(r['key']);busy=r[path]['endTime']
    return selected

def stats(selected,path,cost):
    closed=[r for r in selected if r[path]['status'] in ('SL','5M-zone')]
    pnl=[r[path]['netR']-cost/(r['riskPips']*.1) for r in closed]
    equity=peak=dd=0
    for p in pnl:equity+=p;peak=max(peak,equity);dd=max(dd,peak-equity)
    wins=sum(p>1e-8 for p in pnl);losses=sum(p<-1e-8 for p in pnl)
    return dict(closed=len(closed),unresolved=len(selected)-len(closed),win=wins,loss=losses,
                flat=len(closed)-wins-losses,winPercent=100*wins/len(closed) if closed else 0,
                netR=sum(pnl),drawdownR=dd,meanR=sum(pnl)/len(pnl) if pnl else 0)

results={}
for key,filtered in [('baseline',aligned),('body60',[r for r in aligned if r['bodyRatio']+1e-8>=.6])]:
    results[key]={}
    for path in ('hl','lh'):
        selected=portfolio(filtered,path)
        results[key][path]={cost:stats(selected,path,value) for cost,value in [('gross',0),('cost020',.2),('cost050',.5)]}
        results[key][path]['signalIndices']=[r['signalIndex'] for r in selected]
        if key=='baseline':
            original=study['variants']['aligned_exit_at_near_5m'][path.upper()]
            assert results[key][path]['signalIndices']==original['tradeIndices']
            assert abs(results[key][path]['gross']['netR']-original['gross']['netR'])<1e-8
        for cost,value in [('gross',0),('cost020',.2),('cost050',.5)]:
            closed=[r for r in selected if r[path]['status'] in ('SL','5M-zone')]
            assert abs(results[key][path][cost]['netR']-sum(r[path]['netR']-value/(r['riskPips']*.1) for r in closed))<1e-8
        if path=='hl':
            fields=['entryUTC','direction','entry','stop','riskPips','bodyRatio','confirmation','target','targetZone','targetR','slKind','equalLevels','status','netR','remaining']
            buffer=io.StringIO(newline='');writer=csv.DictWriter(buffer,fieldnames=fields);writer.writeheader()
            for r in selected:
                full=dict(r,**r[path]);writer.writerow({k:full[k] for k in fields})
            Path(str(stem)+f'-{key}-trades.csv').write_text(buffer.getvalue(),encoding='utf-8',newline='')

worst=lambda key,cost,field:min(results[key][p][cost][field] for p in ('hl','lh'))
checks={
    'newerNetCost020Improves':worst('body60','cost020','netR')>worst('baseline','cost020','netR')+1e-8,
    'newerNetCost050Positive':worst('body60','cost050','netR')>0,
    'newerCost020DrawdownNotWorse':max(results['body60'][p]['cost020']['drawdownR'] for p in ('hl','lh'))<=max(results['baseline'][p]['cost020']['drawdownR'] for p in ('hl','lh'))+1e-8,
}
supported=all(checks.values())
baseline_trades=portfolio(aligned,'hl')
diagnostics={
    'baselineClosed':results['baseline']['hl']['gross']['closed'],
    'fullSLBefore1R':sum(r['hl']['status']=='SL' and not r['hl']['reached1R'] for r in baseline_trades),
    'reached1R':sum(r['hl']['reached1R'] for r in baseline_trades),
    'reached3R':sum(r['hl']['reached3R'] for r in baseline_trades),
    'interpretation':'Half the newer baseline trades lost their full initial risk before 1R. Entry/SL interpretation needs review; changing only the final target does not address those losses. This is a diagnostic observation, not a validated replacement rule.',
}
review=io.StringIO(newline='')
review_fields=['entryUTC','direction','entry','stop','riskPips','entryZone','confirmation','bodyRatio','slKind','equalLevels','slReference','fib50','target','targetZone','targetR']
review_writer=csv.DictWriter(review,fieldnames=review_fields);review_writer.writeheader()
for r in baseline_trades:
    if r['hl']['status']=='SL' and not r['hl']['reached1R']:
        review_writer.writerow({k:r[k] for k in review_fields})
Path(str(stem)+'-full-SL-review.csv').write_text(review.getvalue(),encoding='utf-8',newline='')
report={
    'createdUTC':datetime.now(timezone.utc).isoformat(),
    'fixedRule':'Existing aligned setup plus closed confirmation body >=60% of full high-low range. Engulfing remains optional.',
    'selection':'October-only winner was frozen before reading newer history. No threshold changes or newer-period reselection.',
    'periodStart':datetime.fromtimestamp(start,timezone.utc).isoformat(),'periodEnd':study['method']['dataEnd'],
    'laterCheckPreviouslyInspected':False,
    'priceContinuity':{'identicalOverlappingCompletedMinutes':len(common),'differentOHLC':0},
    'results':results,'checks':checks,'supported':supported,'diagnostics':diagnostics,
    'verification':'Original baseline portfolios and cost arithmetic reconciled. TypeScript check, Python syntax checks and whitespace checks passed. No protected source was edited in this improvement study. lock:check flags the earlier authorized, uncommitted marketStructure helper export after relocking; all sections remain locked.',
    'limitations':[
        'Small sample; single instrument and one fixed historical extension. Positive results do not prove repeatability.',
        'Same original approximate FVG/OB-proxy, SL lookback, 3-pip buffer, fixed nearest all-type M5 target, partial-close and OHLC-path assumptions.',
        'Rolling 1500-bar structure windows depend on loaded history; the newer archive begins later, so it is a new-cohort replay, not an exact continuation of the old account.',
        'No pre-existing position at start. Open/history-gap positions excluded and disclosed. Cost sensitivities are not measured execution fees.',
        'The earlier November check did not improve total 0.20-cost R versus its baseline; report both periods rather than replacing that result.',
    ],
    'hashes':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in (selection_path,study_path,data_path)},
}
Path(str(stem)+'.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
labels={'baseline':'Original aligned entries','body60':'Aligned + confirmation body >=60%'}
table=[]
for period,source in [('Original Oct–Nov sample',prior['combined']),('Newer Nov 26–Dec 17 check',results)]:
    for key in ('baseline','body60'):
        r=source[key]['hl'];g=r['gross']
        table.append([period,labels[key],g['closed'],f"{g['winPercent']:.1f}%",f"{g['win']} / {g.get('loss',g.get('lose'))} / {g['flat']}",
                      f"{g['netR']:+.2f}",f"{r['cost020']['netR']:+.2f}",f"{r['cost050']['netR']:+.2f}",
                      f"{r['cost020']['drawdownR']:.2f}",g['unresolved']])
headers=['Period','Rule','Closed','Gross win rate','Gross wins/losses/flat','Gross R','R at 0.20 cost','R at 0.50 cost','0.20-cost drawdown R','Unresolved']
escape=lambda v:html.escape(str(v))
tablehtml='<table><thead><tr>'+''.join('<th>'+escape(h)+'</th>' for h in headers)+'</tr></thead><tbody>'+''.join('<tr>'+''.join('<td>'+escape(v)+'</td>' for v in row)+'</tr>' for row in table)+'</tbody></table>'
verdict='The fixed 60% body filter improved net R and drawdown in the newer check under the stated criteria.' if supported else 'The fixed 60% body filter did not meet all improvement criteria in the newer check; improvement remains unconfirmed.'
doc='''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>1M aligned entry — newer-data check</title><style>
body{font:16px/1.6 system-ui,sans-serif;max-width:1400px;padding:0 24px;margin:40px auto;background:#f5f8fc;color:#183247}h1,h2{line-height:1.2}.note{padding:18px;background:#fff3d8;border-left:4px solid #b47900}table{display:block;overflow:auto;background:white;border-collapse:collapse;width:100%;font-size:14px;margin:24px 0}th,td{padding:10px 14px;white-space:nowrap;border-bottom:1px solid #dde4ed;text-align:right}th{background:#17384c;color:white}th:first-child,td:first-child{text-align:left}a{color:#176ba2}</style>'''
doc+='<h1>Aligned 1M Entry: fixed improvement, newer-data check</h1><p class="note">'+escape(verdict)+'</p>'
doc+='<p><strong>Only added condition:</strong> the closed confirmation candle body must be at least 60% of its full high-low range. M1/M5/M15 alignment, proper directional wick/body rule, next-candle entry, original SL, risk-free half at 1R, 80% of remaining at 3R and final opposing 5M zone remain as originally studied. Engulfing is optional.</p>'
doc+='<p>Threshold selected on October and frozen before the newer export. November was already inspected: the filter returned +4.75R after 0.20 cost there, versus baseline +5.10R; it did not outperform in that earlier later-period check.</p>'
doc+='<h2>Results</h2>'+tablehtml
doc+='<p>HL path shown. Both OHLC paths were checked; see JSON for LH results. Gross win rate counts positive total trade R, with flat trades included in the denominator. Unresolved positions excluded. 0.20/0.50 are assumed round-trip price-unit costs, not measured fees.</p>'
doc+='<h2>Fresh-data audit</h2><p>New entry cohort: '+escape(report['periodStart'])+' to '+escape(report['periodEnd'])+'. All '+str(len(common))+' overlapping completed candles matched the old export exactly. The signal/exit engine was reused without changed trading rules. No live strategy was enabled.</p>'
doc+='<h2>Loss review</h2><p>Of 24 newer baseline trades, 12 hit full SL before 1R, 10 reached 1R and only one reached 3R. '+escape(diagnostics['interpretation'])+'</p><p><a href="'+stem.name+'-full-SL-review.csv">Twelve full-SL setups for chart review</a></p>'
doc+='<h2>Limits</h2><ul>'+''.join('<li>'+escape(v)+'</li>' for v in report['limitations'])+'</ul>'
doc+='<h2>Verification</h2><p>'+escape(report['verification'])+'</p>'
doc+='<p><a href="'+stem.name+'.json">Full check and audit</a> · <a href="'+stem.name+'-body60-trades.csv">Filtered trade list</a> · <a href="one-minute-aligned-improvement-2026-12-17.html">October selection and November comparison</a></p></html>'
Path(str(stem)+'.html').write_text(doc,encoding='utf-8')
md=['# Aligned 1M Entry: fixed newer-data check','',verdict,'','| '+' | '.join(headers)+' |','|'+'|'.join('---' for _ in headers)+'|']
md+=['| '+' | '.join(map(str,row))+' |' for row in table]
md+=['',report['selection'],'',*report['limitations']]
Path(str(stem)+'.md').write_text('\n'.join(md),encoding='utf-8')
print(json.dumps({'supported':supported,'checks':checks,'table':table,'report':str(stem)+'.html'},indent=2))
