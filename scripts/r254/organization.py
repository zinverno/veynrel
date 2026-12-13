"""Fresh method transfer. Original four destinations and neutral hashed titles, no field hints."""
from pathlib import Path
import json,os,hashlib,random,shutil
b=Path(os.environ['BASE'])
root=Path('research/r254')
dest=b/'transfer'
rows=[
 ('Design','На макете упаковки знак теряется в малом размере. Упростить контур логотипа и проверить чёрно-белую версию при печати.'),
 ('Transport','During the station reconstruction, route 35 will bypass the bridge. Transfer from the tram to the replacement bus at South Square.'),
 ('Botany','У трёх проростков фасоли семядоли поднялись над почвой. Первую пару настоящих листьев измерим после раскрытия.'),
 ('Music','For the last four bars the cello repeats the tonic while the violas resolve the suspension on beat three. Mark the change of bow direction in the score.'),
 (None,'Проверить последний вариант к пятнице и дать ответ координатору.'),
 ('Transport','При закрытии перегона поезда дальнего следования пропускают через восточный узел. План оборота составов придётся пересчитать.'),
 ('Design','The new dashboard layout aligns labels to a common baseline. Increase the left margin and compare contrast ratios on the two button states.'),
 ('Music','Отрепетировать переход от размера 6/8 к 3/4 без изменения длительности восьмой. Вступление кларнета на второй доле.'),
 ('Botany','The fern has clusters of sporangia on the underside of mature fronds. Record their distribution on both sides of the midrib.'),
 (None,'Two empty columns remain in the shared list. Ask for the missing information.'),
 ('Music','The chorus modulates from C major to A minor. Keep the third of the chord audible in the backing vocals.'),
 ('Design','На афише сократить расстояние между строками заголовка и выровнять колонки по модульной сетке. Проверить иерархию текста на светлом фоне.'),
 ('Transport','A bike lane crossing the loading zone needs a protected intersection. Move the delivery bay past the bus stop and review the traffic counts.'),
 ('Botany','У черенков смородины корни появились на узлах, погружённых во влажный субстрат. Подсчитать число укоренившихся побегов.'),
 (None,'Прислали фотографии и два замечания без пояснений. Выяснить, к какому проекту они относятся.'),
 ('Botany','The pollen germinated on the stigma. Under the microscope we traced pollen tubes through the style toward the ovules.'),
 ('Transport','Остановка трамвая у концертного зала перегружена после вечерних выступлений. Сравнить интервалы движения и загрузку вагонов.'),
 ('Design','For the botanical exhibition poster, crop the photograph and align the captions with the inner grid. Test how the typeface reads at a distance.'),
 ('Music','В партитуре пьесы «Паровоз» повторяющийся ритм ударных поддерживает мелодию флейты. В коде снять акцент с первой доли.'),
 (None,'Compare the two proposals before the next meeting. No supporting documents have arrived yet.')]
assert len(rows)==20
random.Random(254).shuffle(rows)
panel=[]
for target,text in rows:
    id=hashlib.sha256(text.encode()).hexdigest()[:16]
    panel.append(dict(id=id,path='Inbox/'+id[:10]+'.md',text=text+'\n',target=target))
with (root/'panel/org.json').open('x') as out:json.dump(panel,out,ensure_ascii=False,indent=2)
v=dest/'assets/ORG/vault'
for p in ('Inbox','Links','Music','Design','Botany','Transport'):
    (v/p).mkdir(parents=True)
    if p not in ('Inbox','Links'):(v/p/'Index.md').write_text('# '+p+'\n')
for r in panel:
    path=Path(r['path'])
    (v/path).write_text(r['text'])
    (v/'Links'/path.name).write_text('[['+str(path.with_suffix(''))+'|source]]\n')
(v.parent/'cases.jsonl').write_text(''.join(json.dumps(dict(id=r['id'],path=r['path']))+'\n' for r in panel))
shutil.copytree(b/'assets/clip-tidy',dest/'assets/clip-tidy')
shutil.copy2(b/'offline',dest/'offline')
(dest/'runs').mkdir()
