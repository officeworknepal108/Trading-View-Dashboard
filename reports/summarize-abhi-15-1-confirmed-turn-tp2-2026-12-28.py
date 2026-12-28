import json
from pathlib import Path
stem=Path(__file__).resolve().parent/'abhi-15-1-confirmed-turn-tp2-2026-12-28'
r=json.loads(stem.with_suffix('.json').read_text())
base=r['runs']['OBSERVED_BARS']['HL']
summary={}
for mode,run in base.items():
 rows=run['rows']; closed=[t for t in rows if t.get('grossUSD') is not None]
 summary[mode]={**run['summary'],
  'tp1Hits':sum(t['threeRHit'] for t in closed),
  'oneRHits':sum(t['oneRHit'] for t in closed),
  'oneRThenBE':sum(t['status']=='ONE_R_THEN_BE' for t in closed),
  'tp1ThenBE':sum(t['status']=='THREE_R_THEN_BE' for t in closed),
  'positiveCash':sum(t['grossUSD']>0 for t in closed),
  'targetRangeR':[min(t['targetR'] for t in closed),max(t['targetR'] for t in closed)],
  'tp2WinRate':100*run['summary']['TP2']/len(closed),
  'cashWinRate':100*sum(t['grossUSD']>0 for t in closed)/len(closed),
  'slRate':100*run['summary']['SL']/len(closed)}
old=base['OLD_ZONE_ONLY']['rows'];new=base['NEW_LEVEL_OR_ZONE']['rows']
assert [t['id'] for t in old]==[t['id'] for t in new], 'Portfolio entries diverge; report paired results separately.'
result={'summary':summary,'samePortfolioEntries':True,'paired':r['paired']['OBSERVED_BARS']['HL']['rows']}
print(json.dumps(result,indent=2))
stem.with_name(stem.name+'-summary.json').write_text(json.dumps(result,indent=2))
md='\n## TP1 and TP2 hit counts and R multiples\n\n'
md+='TP1 is 3R. TP2 hits also count as TP1 hits. RF is a final break-even stop after partial profit. Cash wins include profitable partial exits.\n\n'
md+='| Metric | Original | Corrected |\n|---|---:|---:|\n'
keys=['filled','tp1Hits','TP2','SL','oneRThenBE','tp1ThenBE','tp2WinRate','cashWinRate','slRate','grossUSD','cost020USD','cost050USD','netR']
for key in keys:
 values=[summary[m][key] for m in ['OLD_ZONE_ONLY','NEW_LEVEL_OR_ZONE']]
 md+='| '+key+' | '+' | '.join(f'{v:.2f}' if isinstance(v,float) else str(v) for v in values)+' |\n'
md+='\n| Nepal plan | Side | Risk USD | Original TP2 R | Corrected TP2 R | Original result | Corrected result | Original USD | Corrected USD |\n|---|---|---:|---:|---:|---|---|---:|---:|\n'
for t in result['paired']:
 md+=f"| {t['plannedNepal']} | {t['direction']} | {t['cashRisk']:.2f} | {t['oldTargetR']:.3f} | {t['newTargetR']:.3f} | {t['oldStatus']} | {t['newStatus']} | {t['oldGrossUSD']:.2f} | {t['newGrossUSD']:.2f} |\n"
with stem.with_suffix('.md').open('a') as f:f.write(md)
