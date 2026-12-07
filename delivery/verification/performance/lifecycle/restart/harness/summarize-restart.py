from pathlib import Path
import hashlib,shutil,csv,json,statistics,zipfile,sys,re
r=Path(__file__).resolve().parent;e=r.parents[2];out=e/'delivery/verification/performance/lifecycle';dest=out/'restart';dest.mkdir(parents=True,exist_ok=True)
def load(f):return json.loads(f.read_text())
def cp(s,d):d.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(s,d)
freeze=load(r/'restart-freeze.json');cs=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
for p,h in freeze.items():assert cs(r/p)==h
for src in freeze:cp(r/src,dest/('harness/'+src if src.endswith(('.py','.mjs')) else src))
cp(r/'restart-freeze.json',dest/'freeze.json');cp(r/'summarize-restart.py',dest/'harness/summarize-restart.py')
rows=[];agg=[]
for arm in ['r11','r10']:
 for rep in range(6):
  f=r/'restart'/arm/(f'start-{rep}.json');v=load(f);assert v['complete'] and not v['httpRequests'] and v['sha256']==load(r/'freeze.json')['asset_hashes'][arm]['main.js'];cp(f,dest/'raw'/(arm+'-'+f.name));rows.append(dict(arm=arm,repeat=rep,include=rep>0,trust_prompt=v['trustPrompt'],layout_ms=v['cold']['layoutMs'],plugin_ready_ms=v['cold']['pluginReadyMs'],metadata_ready_ms=v['cold']['metadataReadyMs']))
for k in ['layout_ms','plugin_ready_ms','metadata_ready_ms']:
 a=[v[k]for v in rows if v['arm']=='r10' and v['include']];b=[v[k]for v in rows if v['arm']=='r11' and v['include']];assert len(a)==len(b)==5;aa,bb=statistics.median(a),statistics.median(b);agg.append(dict(metric=k,per_version=5,r10_median_ms=round(aa,1),r11_median_ms=round(bb,1),change_pct=round((bb/aa-1)*100,1),r10_range_ms=f'{min(a):.1f}–{max(a):.1f}',r11_range_ms=f'{min(b):.1f}–{max(b):.1f}'))
def dump(f,rs):
 with f.open('w')as b:w=csv.DictWriter(b,fieldnames=rs[0].keys());w.writeheader();w.writerows(rs)
dump(dest/'samples.csv',rows);dump(dest/'summary.csv',agg);text='\n## Повторный запуск приложения\n\n';text+='После подготовки профиля выполнены пять дополнительных перезапусков Electron для каждой версии. Данные профиля и vault сохранялись. В измеряемых перезапусках диалог доверия появился '+str(sum(r['trust_prompt'] for r in rows if r['include']))+' раз из 10. Медианное время от запуска процесса до готовности плагина составило '+f"{agg[1]['r10_median_ms']:.0f} мс для R10 и {agg[1]['r11_median_ms']:.0f} мс для R11 ({agg[1]['change_pct']:+.1f}%). ";text+='Серии проходили последовательно сначала для R11, затем для R10. Это отдельная группа рядом с основным чередующимся сравнением. [Сырые замеры](restart/samples.csv) · [Сводка и наблюдаемые диапазоны](restart/summary.csv) · [Протокол перезапусков](restart/restart-protocol.md)\n';p=out/'README.md';s=p.read_text();p.write_text(s.split('\n## Повторный запуск приложения')[0]+text);print(agg)
