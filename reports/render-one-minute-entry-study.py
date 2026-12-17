"""Reconcile saved study ledgers and create a standalone, readable HTML report."""
import csv
import hashlib
import html
import io
import json
from pathlib import Path

root = Path(__file__).resolve().parent
stem = root / 'one-minute-entry-study-2026-12-17'
study = json.loads(stem.with_suffix('.json').read_text(encoding='utf-8'))
rows = {r['signalIndex']: r for r in study['candidates']}
escape = lambda x: html.escape(str(x))
tables = []
summary_rows = []
audit = []
labels = {
    'm1_exit_at_near_5m': 'M1 setup; exit at nearest opposing 5M zone',
    'm1_skip_5m_before_3r': 'M1 setup; require 5M target at least 3R away',
    'aligned_exit_at_near_5m': 'M1/M5/M15 aligned; exit at nearest opposing 5M zone',
    'aligned_skip_5m_before_3r': 'M1/M5/M15 aligned; require 5M target at least 3R away',
}
for name, variant in study['variants'].items():
    for path, stats in variant.items():
        selected = [rows[i] for i in stats['tradeIndices']]
        closed = [r for r in selected if r[path.lower()]['status'] in ('SL', '5M-zone')]
        assert len(closed) == stats['gross']['closed']
        assert len(selected) == stats['trades']
        assert len({r['key'] for r in selected}) == len(selected)
        net = sum(r[path.lower()]['netR'] for r in closed)
        assert abs(net - stats['gross']['netR']) < 1e-8
        assert all(r['fibZeroTime'] < r['entryTime'] for r in selected)
        assert all(r['targetZoneStart'] < r['entryTime'] for r in selected)
        assert all(32.99999 <= r['riskPips'] <= 53.00001 for r in selected)
        if 'skip' in name:
            assert all(r['targetR'] >= 3 for r in selected)
        if name.startswith('aligned'):
            assert all(r['aligned'] for r in selected)
        for a, b in zip(selected, selected[1:]):
            assert b['entryTime'] > a[path.lower()]['endTime']
        audit.append({'variant': name, 'path': path, 'closed': len(closed), 'netR': net})
        g = stats['gross']
        summary_rows.append('<tr>' + ''.join(f'<td>{escape(v)}</td>' for v in [
            labels[name], path, g['closed'], len(stats['unresolved']), f"{g['winPercent']:.1f}%",
            f"{g['netR']:+.2f}", f"{stats['cost020']['netR']:+.2f}",
            f"{stats['cost050']['netR']:+.2f}", f"{g['maxDrawdownR']:.2f}",
            stats['reached1R'], stats['reached3R']]) + '</tr>')
        fields = ['entryUTC','direction','entry','stop','riskPips','slKind','equalLevels','confirmation',
                  'entryZone','target','targetZone','targetR','aligned','status','netR','endTime']
        ledger = io.StringIO(newline='')
        writer = csv.DictWriter(ledger, fieldnames=fields)
        writer.writeheader()
        for r in selected:
            combined = dict(r, **r[path.lower()])
            writer.writerow({k: combined[k] for k in fields})
        (root / f'{stem.name}-{name}-{path}-portfolio.csv').write_text(ledger.getvalue(), encoding='utf-8', newline='')
        if path != 'HL':
            continue
        monthly = {}
        for r in closed:
            item = monthly.setdefault(r['entryUTC'][:7], {'trades':0,'win':0,'net':0.,'cost':0.})
            item['trades'] += 1
            item['win'] += r['hl']['netR'] > 1e-8
            item['net'] += r['hl']['netR']
            item['cost'] += r['hl']['netR'] - .2 / (r['riskPips']*.1)
        body = ''.join('<tr>'+''.join(f'<td>{escape(v)}</td>' for v in [m,s['trades'],
                f"{100*s['win']/s['trades']:.1f}%",f"{s['net']:+.2f}",f"{s['cost']:+.2f}"])+'</tr>'
                       for m,s in sorted(monthly.items()))
        tables.append(f'<h3>{escape(labels[name])} — monthly, HL path</h3><table><thead><tr><th>Month (entry)</th><th>Closed</th><th>Gross win rate</th><th>Gross R</th><th>R at 0.20 cost</th></tr></thead><tbody>{body}</tbody></table>')
        bytype = {}
        for r in closed:
            k = 'Proper opposite candle' if r['confirmation'] == 'proper-opposite' else 'Engulfing'
            x = bytype.setdefault(k, {'closed':0,'win':0,'netR':0.})
            x['closed'] += 1
            x['win'] += r['hl']['netR'] > 1e-8
            x['netR'] += r['hl']['netR']
        tables.append('<p>Confirmation breakdown: '+escape(json.dumps(bytype))+'. Equal-level references: '+str(stats['equalLevelTrades'])+'.</p>')

method = ''.join(f'<dt>{escape(k)}</dt><dd>{escape(v)}</dd>' for k,v in study['method'].items())
document = '''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>1M Entry — exploratory study</title><style>
body{font:16px/1.6 system-ui,sans-serif;margin:40px auto;padding:0 24px;max-width:1400px;color:#182d3d;background:#f6f8fb}
h1,h2,h3{line-height:1.2}h1{font-size:38px}.note{border-left:4px solid #b47900;background:#fff3d7;padding:16px}
table{border-collapse:collapse;background:white;width:100%;font-size:14px;margin:24px 0;display:block;overflow:auto}
th,td{padding:10px 14px;border-bottom:1px solid #dce3ec;text-align:right;white-space:nowrap}th:first-child,td:first-child{text-align:left}
th{background:#19384c;color:white}dt{font-weight:700;margin-top:14px}dd{margin-left:0;color:#415463}a{color:#126aa0}
</style><h1>1M Entry: exploratory backtest</h1>
<p class="note">This tests an explicit first interpretation of the strategy. The discretionary SL choices are approximated. Results use archived bid OHLC, with no tick-level sequence or measured execution costs. No live orders or strategy activation.</p>
'''
document += '<p>Data: '+escape(study['method']['dataStart'])+' to '+escape(study['method']['dataEnd'])+'. '+str(study['method']['m1Bars'])+' completed 1M bars. Each trade risks 1R initially.</p>'
document += '<h2>Results</h2><table><thead><tr>'+''.join('<th>'+v+'</th>' for v in ['Variant','OHLC path','Closed','Unresolved','Gross win rate','Gross R','R at 0.20 cost','R at 0.50 cost','Gross drawdown R','Reached 1R','Reached 3R'])+'</tr></thead><tbody>'+''.join(summary_rows)+'</tbody></table>'
document += '<p>HL = open → high → low → close; LH = open → low → high → close. These are two possible paths, not guaranteed bounds for every tick sequence. “Aligned” requires M1/M5/M15 direction agreement. “Skip” requires the entry-time M5 target to be at least 3R away.</p>'
document += '<p>Unresolved trades are excluded from closed-trade performance; their partial realized results and open volume remain in JSON. After a censored history gap, subsequent trades are treated as a fresh research segment. Drawdown is based on closed results, not intratrade equity.</p>'
document += '<h2>Monthly and confirmation comparisons</h2>'+''.join(tables)
document += '<h2>Exact study assumptions</h2><dl>'+method+'</dl>'
document += '<h2>Files and audit</h2><p><a href="'+stem.name+'.json">Complete data and portfolio selections</a> · <a href="'+stem.name+'-trades.csv">All signal candidates</a></p>'
document += '<p>Each variant also has an individual portfolio CSV beside this report. Ledger counts, R totals, risk ranges, target timing, direction filters and nonoverlapping positions reconciled successfully.</p>'
document += '<p>Software verification: 90 focused structure/study tests passed; TypeScript check passed. The broad suite reported 766/769 passing, with three failures in existing Abhi message expectations and an MT5 account-handshake expectation outside this study.</p></html>'
stem.with_suffix('.html').write_text(document, encoding='utf-8')
sources = ['src/services/marketStructure.ts','reports/one-minute-entry-engine.ts','reports/study-one-minute-entry-2026-12-17.ts']
audit_data = {'checks':'passed','portfolioReconciliation':audit,
              'sourceHashes':{p:hashlib.sha256((root.parent / p).read_bytes()).hexdigest() for p in sources}}
(root / f'{stem.name}-audit.json').write_text(json.dumps(audit_data,indent=2),encoding='utf-8')
print(json.dumps({'html':str(stem.with_suffix('.html')),'audit':audit_data},indent=2))
