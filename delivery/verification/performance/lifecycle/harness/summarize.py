from pathlib import Path
import hashlib,shutil,csv,json,math,statistics,platform,zipfile,sys
r=Path(__file__).resolve().parent;e=r.parents[2];out=e/'delivery/verification/performance/lifecycle';out.mkdir(parents=True,exist_ok=True);data=out/'raw';data.mkdir(exist_ok=True)
def js(f,v):f.parent.mkdir(parents=True,exist_ok=True);f.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def sha(f):return hashlib.sha256(f.read_bytes()).hexdigest()
def read(f):return json.loads(f.read_text())
def cp(f,d):d.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(f,d)
freeze=read(r/'freeze.json');assert len(freeze['order'])==10
for k,v in freeze['harness'].items():assert sha(r/k)==v
for k,v in freeze['fixture_paths'].items():assert sha(r/'fixture'/k)==v
for name in ['protocol.md','freeze.json']:cp(r/name,out/name)
for name in ['run.py','code/probe.mjs','code/session.py','summarize.py']:cp(r/name,out/'harness'/name)
with zipfile.ZipFile(out/'neutral-vault.zip','w',zipfile.ZIP_DEFLATED)as z:
 for rel in sorted(freeze['fixture_paths']):z.write(r/'fixture'/rel,rel)
rows=[];tests=[];coldKeys=['layoutMs','pluginReadyMs','metadataReadyMs'];opKeys=['inboxFirstPageMs','healthScanMs','recallInventoryMs','recallReviewMs'];hostVersions=set();allRead=0
for serial,arm in enumerate(freeze['order'],1):
 src=r/'measurement'/(f'{serial:02d}-'+arm);datafile=src/'result.json';integrity=read(src/'integrity.json');report=read(datafile);assert report.get('complete') and report['sha256']==freeze['asset_hashes'][arm]['main.js'] and len(report['warm'])==5;assert integrity['all_fixture_bytes_and_paths_unchanged'] and integrity['external_routes']==0 and not report['httpRequests'];assert report['environment']['notes']==93;hostVersions.add((report['environment']['obsidian'],report['environment']['electron']));cp(datafile,data/(src.name+'.json'));cp(src/'integrity.json',data/(src.name+'-integrity.json'))
 for k in coldKeys:rows.append({'process':serial,'build':arm,'phase':'cold process','iteration':0,'path':k,'ms':report['cold'][k]})
 for ix,row in enumerate([report['cold']['firstOperations'],*report['warm']]):
  assert (row['visible'],row['inboxSize'],row['active'],row['dueBefore'],row['dueAfter'])==(32,64,32,32-ix,31-ix);assert row['health']['last']['status']=='completed' and row['health']['reconciled'];allRead+=row['inboxReadCalls'];tests.append({'process':serial,'arm':arm,'iteration':ix,'visible_rows':row['visible'],'inventory_rows':row['inboxSize'],'inbox_body_reads':row['inboxReadCalls'],'health_notes_seen':row['health']['last']['notesSeen'],'health_complete':row['health']['reconciled'],'active':row['active'],'due_before':row['dueBefore'],'due_after':row['dueAfter']})
  for k in opKeys:rows.append({'process':serial,'build':arm,'phase':'cold first operation' if ix==0 else 'warm operation','iteration':ix,'path':k,'ms':row[k]})
assert len(hostVersions)==1
cp(r/'calibration/01-r10/result.json',out/'calibration/r10-excluded.json')
def dump(f,rs):
 with f.open('w')as b:w=csv.DictWriter(b,fieldnames=rs[0].keys());w.writeheader();w.writerows(rs)
dump(out/'samples.csv',rows);dump(out/'outcomes.csv',tests)
summary=[];details={}
for phase in ('cold process','cold first operation','warm operation'):
 for k in coldKeys if phase=='cold process' else opKeys:
  vals={};deltaCell={}
  for arm in ['r10','r11']:
   vr=[x for x in rows if x['phase']==phase and x['path']==k and x['build']==arm];ds=[x['ms'] for x in vr];sessions=[statistics.median(x['ms'] for x in vr if x['process']==p) for p in sorted({x['process'] for x in vr})];assert len(sessions)==5;vals[arm]=statistics.median(sessions);deltaCell[arm]={'samples':len(ds),'process_medians':sessions,'median_ms':vals[arm],'min':min(ds),'max':max(ds),'p95_within_pooled_observations':sorted(ds)[math.ceil(len(ds)*.95)-1] if len(ds)>=20 else None}
  pct=100*(vals['r11']/vals['r10']-1);summary.append({'phase':phase,'operation':k,'processes_per_version':5,'observations_per_version':deltaCell['r10']['samples'],'r10_median_ms':round(vals['r10'],2),'r11_median_ms':round(vals['r11'],2),'r11_minus_r10_ms':round(vals['r11']-vals['r10'],2),'relative_change_pct':round(pct,2),'over_20pct':pct>20,'r10_warm_p95_ms':deltaCell['r10']['p95_within_pooled_observations'],'r11_warm_p95_ms':deltaCell['r11']['p95_within_pooled_observations']});details[phase+' '+k]=deltaCell
dump(out/'summary.csv',summary);js(out/'distributions.json',details)
print('all operations',len(tests),'inbox body reads',allRead,'flags',[(x['phase'],x['operation'],x['relative_change_pct'])for x in summary if x['over_20pct']]);
head='''# Нативная производительность R10 и R11\n\nПять новых процессов использованы для каждой версии. В одном процессе после первого прохода выполнены пять тёплых повторов. Все десять приложений работали последовательно на одном компьютере с тем же синтетическим vault. Всего проверено 60 полных циклов.\n\n| Условие | Операция | R10, мс | R11, мс | Разница |\n|---|---|---:|---:|---:|\n''';labels={'cold process':'Новый процесс','cold first operation':'Первое действие','warm operation':'Повторное действие','layoutMs':'Готово окно Obsidian','pluginReadyMs':'Загружен Veynrel','metadataReadyMs':'Готов MetadataCache','inboxFirstPageMs':'Страница Inbox','healthScanMs':'Локальный Health','recallInventoryMs':'Инвентаризация Recall','recallReviewMs':'Оценка Good и сохранение'};text=head+''.join(f"| {labels[x['phase']]} | {labels[x['operation']]} | {x['r10_median_ms']:.1f} | {x['r11_median_ms']:.1f} | {x['relative_change_pct']:+.1f}% |\n" for x in summary)
flags=[x for x in summary if x['over_20pct']];text+='\n';text+=('Порог замедления 20% пересечён по следующим измеренным медианам. '+', '.join(labels[x['phase']].lower()+' — '+labels[x['operation']]+f" ({x['relative_change_pct']:+.1f}%, {x['r11_minus_r10_ms']:+.1f} мс)" for x in flags)+'. Пять процессов и совместная загрузка машины ограничивают вывод о причине.\n' if flags else 'Ни одна из измеренных медиан не пересекла порог замедления 20%. На этой серии это описательное наблюдение.\n');text+=f'''\nКаждый проход вернул 64 элемента Inbox и 32 видимые строки. Совокупное число вызовов `cachedRead` при открытии списка равно {allRead}. Health завершил согласование результатов во всех 60 сканированиях. Каждая оценка Good уменьшила число доступных сейчас карточек ровно на одну при сохранении 32 активных. После каждого процесса подтверждены исходные байты всех 94 файлов, отдельно записан объём служебного состояния. Нативный сетевой наблюдатель не зафиксировал HTTP-запросов от момента подключения CDP, а пространство сети каждого процесса не имело внешнего маршрута.\n\nВремя старта включает запуск Electron и штатное подтверждение доверия при первом открытии. У уже работающего приложения для старта нет отдельного события. Замер повторов описывает работу в этом процессе. Системный page cache, CPU governor и параллельная нагрузка хоста не контролировались. Запись пяти холодных значений для p95 недостаточна. Медиана тёплого пути построена из пяти медиан процессов. 25 вложенных наблюдений используются только для описательного тёплого p95. Первая калибровка сохранена отдельно.\n\n[Методика](protocol.md) · [Все времена](samples.csv) · [Проверка условий каждого прохода](outcomes.csv) · [Диапазоны по процессам](distributions.json) · [Версии, хеши и конфигурация](freeze.json)\n''';(out/'README.md').write_text(text)
