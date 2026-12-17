"""Reconcile and display the QML/TJL2 entry-only study."""
import csv
import html
import json
from pathlib import Path

root=Path(__file__).resolve().parent
stem=root/'one-minute-qml-tjl2-2026-12-17'
study=json.loads(Path(str(stem)+'.json').read_text(encoding='utf-8'))
labels={'baseline':'All qualified entry types','exact':'External QML + TJL2 only',
        'external_family':'External QML family + TJL2','family_internal':'QML family + TJL2, including internal'}
escape=lambda v:html.escape(str(v))
def table(head,body):
    return '<table><thead><tr>'+''.join('<th>'+escape(v)+'</th>' for v in head)+'</tr></thead><tbody>'+''.join('<tr>'+''.join('<td>'+escape(v)+'</td>' for v in row)+'</tr>' for row in body)+'</tbody></table>'

totals=[];monthly=[];zones=[];combined={};audit=[]
for cohort,result in study['results'].items():
    for mode,label in labels.items():
        for path in ('hl','lh'):
            s=result[mode][path];g=s['gross']
            assert g['closed']==g['wins']+g['losses']+g['flat']
            assert g['wins']==s['TP']+s['profitablePartialThenSL']
            assert abs(g['netUSD']-g['profitUSD']-g['lossUSD'])<1e-8
            assert sum(v['gross']['closed'] for v in s['monthly'].values())==g['closed']
            assert abs(sum(v['gross']['netUSD'] for v in s['monthly'].values())-g['netUSD'])<1e-8
            filename=Path(str(stem)+f'-{cohort}-{mode}-{path}-trades.csv')
            ledger=list(csv.DictReader(filename.read_text().splitlines()))
            closed=[r for r in ledger if r['grossUSD']!='']
            assert len(closed)==g['closed']
            assert abs(sum(float(r['grossUSD']) for r in closed)-g['netUSD'])<1e-8
            assert abs(sum(float(r['USD_cost020']) for r in closed)-s['cost020']['netUSD'])<1e-8
            audit.append({'cohort':cohort,'mode':mode,'path':path,'closed':g['closed'],'netUSD':g['netUSD']})
            c=combined.setdefault(mode,{}).setdefault(path,{'closed':0,'wins':0,'losses':0,'flat':0,'TP':0,'partialProfit':0,'profitUSD':0.,'lossUSD':0.,'netUSD':0.,'cost020USD':0.,'cost050USD':0.,'unresolved':0})
            for k in ('closed','wins','losses','flat','profitUSD','lossUSD','netUSD'):c[k]+=g[k]
            c['TP']+=s['TP'];c['partialProfit']+=s['profitablePartialThenSL'];c['cost020USD']+=s['cost020']['netUSD'];c['cost050USD']+=s['cost050']['netUSD'];c['unresolved']+=len(s['unresolved'])
            totals.append([cohort,label,path.upper(),g['closed'],f"{g['wins']}/{g['losses']}/{g['flat']}",f"{g['winPercent']:.1f}%",f"{g['netUSD']:+.2f}",f"{s['cost020']['netUSD']:+.2f}",f"{s['cost050']['netUSD']:+.2f}",f"{g['drawdownUSD']:.2f}",len(s['unresolved'])])
            if path=='hl':
                for name,count in s['entryZoneCounts'].items():
                    rows=[r for r in closed if r['zoneName']==name]
                    zones.append([cohort,label,name,count,f"{sum(float(r['grossUSD']) for r in rows):+.2f}"])
        for m,s in result[mode]['hl']['monthly'].items():
            g=s['gross'];monthly.append([cohort,m,label,g['closed'],s['TP'],s['profitablePartialThenSL'],g['losses'],g['flat'],f"{g['winPercent']:.1f}%",f"{g['profitUSD']:+.2f}",f"{g['lossUSD']:.2f}",f"{g['netUSD']:+.2f}",f"{s['cost020']['netUSD']:+.2f}",len(s['unresolved'])])
for paths in combined.values():
    for s in paths.values():s['winPercent']=100*s['wins']/s['closed'] if s['closed'] else 0

combined_rows=[]
for mode,paths in combined.items():
    for path,s in paths.items():combined_rows.append([labels[mode],path.upper(),s['closed'],f"{s['wins']}/{s['losses']}/{s['flat']}",f"{s['winPercent']:.1f}%",f"{s['netUSD']:+.2f}",f"{s['cost020USD']:+.2f}",f"{s['cost050USD']:+.2f}",s['unresolved']])
doc='''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>1M Entry: QML and TJL2 only</title><style>
body{font:16px/1.6 system-ui,sans-serif;background:#f5f8fc;color:#183247;max-width:1750px;margin:40px auto;padding:0 24px}h1,h2{line-height:1.2}table{display:block;overflow:auto;border-collapse:collapse;background:white;width:100%;font-size:14px;margin:24px 0}th,td{padding:10px 12px;border-bottom:1px solid #dce4ee;white-space:nowrap;text-align:right}th{background:#17384c;color:white}th:first-child,td:first-child{text-align:left}.note{padding:18px;background:#fff2d8;border-left:4px solid #b77a00}dt{font-weight:bold;margin-top:12px}dd{margin-left:0}a{color:#176ba2}</style>'''
doc+='<h1>1M Entry: restricting entries to QML and TJL2</h1><p>Fixed $50 initial risk. Keep M1/M5/M15 direction agreement, 60% confirmation body, Nepal trading windows, existing SL and partial exits. Final targets remain any opposing 5M zone offering at least 1R.</p>'
doc+='<p class="note">The entry-zone restriction is applied before choosing a qualifying zone at each candle. This is a full rescan and portfolio replay, not a deletion of rows from the preceding 28-trade ledger. These are small, previously inspected samples; no live strategy was changed.</p>'
doc+='<h2>Entry definitions</h2><dl>'+''.join('<dt>'+escape(labels[k])+'</dt><dd>'+escape(v)+'</dd>' for k,v in study['plan']['definitions'].items())+'</dl>'
doc+='<h2>Combined separate-cohort totals</h2>'+table(['Entry scope','Path','Closed','Wins/losses/RF','Gross win %','Gross USD','USD at 0.20 cost','USD at 0.50 cost','Unresolved'],combined_rows)
doc+='<p>These sum separately initialized original (October 7-November 26) and newer (November 26-December 17) cohorts. They are not a continuous account simulation. HL/LH are two possible OHLC paths, not strict bounds for all tick sequences.</p>'
doc+='<h2>Each cohort</h2>'+table(['Sample','Entry scope','Path','Closed','Wins/losses/RF','Gross win %','Gross USD','USD at 0.20 cost','USD at 0.50 cost','Gross drawdown USD','Unresolved'],totals)
doc+='<h2>Monthly, by Nepal entry date (HL path)</h2>'+table(['Sample','Month','Entry scope','Closed','TP hits','Profit then SL','SL losses','RF','Win %','Profit USD','Loss USD','Net USD','USD at 0.20 cost','Unresolved'],monthly)
doc+='<p>TP means the final 5M target was hit. Wins also include profitable partial-close trades whose remainder hit SL. Risk-free means gross breakeven, before costs. One-position and one-fib-source entry limits are replayed independently for each version.</p>'
doc+='<h2>Zone contributions within each portfolio (HL path)</h2>'+table(['Sample','Entry scope','Entry zone','Closed','Gross USD'],zones)
doc+='<h2>Method and limits</h2><dl>'+''.join('<dt>'+escape(k)+'</dt><dd>'+escape(v)+'</dd>' for k,v in study['plan'].items() if k!='definitions')+'</dl>'
doc+='<h2>Trade files</h2><ul>'
for cohort in ('original','newer'):
    for mode,label in labels.items():
        name=stem.name+f'-{cohort}-{mode}-hl-trades.csv'
        doc+='<li><a href="'+name+'">'+escape(cohort+' - '+label)+'</a></li>'
doc+='</ul><p><a href="'+stem.name+'.json">Full candidate, result and source-hash data</a></p></html>'
Path(str(stem)+'.html').write_text(doc,encoding='utf-8')
Path(str(stem)+'-audit.json').write_text(json.dumps({'checks':'passed','monthlyAndCsvReconciled':True,'accounting':audit,'combinedSeparateCohortSums':combined},indent=2),encoding='utf-8')
print(json.dumps({'report':str(stem)+'.html','combinedSeparateCohortSums':combined},indent=2))
