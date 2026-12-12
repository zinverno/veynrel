"""Inject checks only into temporary copies. Run inside a network namespace."""
import base64,hashlib,json,sys,subprocess,zipfile,tempfile,os
from pathlib import Path
assert os.environ['HOME']=='/home/test'
orders=[]
for i in [1,2]:
    with zipfile.ZipFile('/packets/Reviewer-%s.zip'%i) as z:
        assert z.testzip() is None
        for name in ['1-Practice.html','2-Review.html']:
            html=z.read(name).decode()
            data=json.loads(base64.b64decode(html.split('atob("')[1].split('")')[0]))
            assert all(set(r)=={'id','source','cards','explicit_no_card','atoms'} for r in data['rows'])
            if data['mode']=='blank':
                assert len(data['rows'])==192 and not any(r['cards'] for r in data['rows'])
                orders.append([r['id'] for r in data['rows']])
            else:assert data['mode']=='demo' and len(data['rows'])==4
            if i==2:continue
            checks="""
            function verify(t){if(!t)throw Error()}
            verify($("jump").options.length===rows.length && $("finish").disabled);
            if(!ready){verify($("save").disabled&&$("done").disabled&&$("open").disabled)}
            else{
              for(let i=0;i<rows.length;i++){
                render(i);
                if(rows[i].cards.length)verify($("done").disabled);
                for(const field of $("cards").querySelectorAll('select')){field.value="false";field.onchange()}
                verify(!$("done").disabled);$("done").click();
              }
              verify(!$("finish").disabled && ratings.every(valid));
              const before=JSON.stringify(ratings);
              const broken=JSON.parse(before);broken[0].id="wrong";
              verify(!broken.every(valid));
              $("note").value="correction";$("note").dispatchEvent(new Event('input'));
              verify($("finish").disabled);
            }
            dirty=false;
            document.body.setAttribute("data-verified","ok");
            """
            with tempfile.TemporaryDirectory() as tmp:
                p=Path(tmp)/'copy.html'
                p.write_text(html.replace('</script>',checks+'</script>'))
                result=subprocess.run(['chromium','--headless','--disable-gpu','--no-sandbox','--disable-dev-shm-usage','--no-first-run',
                    '--disable-background-networking','--user-data-dir='+tmp+'/profile','--dump-dom',p.as_uri()],capture_output=True,timeout=60)
                assert result.returncode==0 and b'<body data-verified="ok">' in result.stdout
assert orders[0]!=orders[1] and set(orders[0])==set(orders[1]) and len(set(orders[0]))==192
print("PASS: two opaque orders, offline blank and training forms, completion, bad ID and editing")
