// Only called by the isolated desktop harness with synthetic notes after a complete inventory.
export async function portability({ev,wait,shot,pass,click}) {
  await wait("!!recall.importInventory() && !!document.querySelector('[data-health-action=recall-portability]')");
  await pass("Import starts with a complete current inventory",
    "recall.getSnapshot().inventoryEstablished && recall.getSnapshot().inventoryResult?.complete!==false && !recall.getSnapshot().session");
  await ev(`window.port24={
    scope:recall.getSnapshot().scope, initial:recall.service.listCards().map(c=>[c.id,c.path,c.state,JSON.stringify(c.schedule)]),
    field:(key,n=0)=>document.querySelectorAll('[data-recall-import='+key+']')[n],
    action:key=>document.querySelector('[data-health-action=recall-import-'+key+']'),
    preview:()=>port24.action('close').parentElement.querySelector('pre'),
    existing:()=>port24.initial.every(([id,path,state,old])=>{
      const c=recall.service.getCard(id);return c?.path===path&&c.state===state&&JSON.stringify(c.schedule)===old;
    })
  };void 0`);
  const edit=(key,value,n=0)=>ev(`(()=>{const e=port24.field(${JSON.stringify(key)},${n});
    e.value=${JSON.stringify(value)};e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}))})()`);
  const open=async mode=>{
    await wait("!!recall.importInventory()");
    await click("recall-portability");
    await wait("!!port24.field('mode')");
    if(mode!=="csv") await edit("mode",mode);
  };
  const close=async()=>{
    await click("recall-import-close");
    await wait("!port24.field('mode')");
  };
  const settle=async()=>{
    // Allow the same 350 ms file-event debounce as ordinary Markdown editing.
    await ev("new Promise(resolve=>setTimeout(resolve,550))");
    await wait("!!recall.importInventory()");
  };
  const preview=async(key,count)=>{
    await click("recall-import-preview");
    await wait("!!port24.action('apply')");
    await ev(`(()=>{const box=port24.action('apply').parentElement;
      port24.${key}=box.querySelector('p').textContent;
      port24.body=box.querySelector('details pre').textContent.split('\\n\\n').slice(1).join('\\n\\n');
      port24.action('apply').scrollIntoView({block:'nearest'});
    })()`);
    await pass(key+" preview leaves the destination and inventory untouched",
      `port24.${key}.startsWith('Recall import ') && port24.body.startsWith('## Flashcards') &&
       !app.vault.getAbstractFileByPath(port24.${key}) && !recall.service.listCards({path:port24.${key}}).length`);
    await shot("port-"+key);
    await click("recall-import-apply");
    await wait("!!port24.action('undo')");
    await settle();
    await pass(key+" exact Markdown read-back and fresh independent schedules",
      `(async()=>{const f=app.vault.getFileByPath(port24.${key}),cards=recall.service.listCards({path:port24.${key},state:'active'});
        return !!f && (await app.vault.read(f))===port24.body && cards.length===${count} &&
          new Set(cards.map(c=>c.id)).size===${count} && cards.every(c=>c.schedule.reviewCount===0) && port24.existing();
      })()`);
  };
  const csv='"R24 color, east gate?",amber\nR24 color west gate?,violet';
  await open("csv");
  await ev(`(()=>{const picker=port24.field('file'),payload=new DataTransfer();
    payload.items.add(new File(['\\uFEFF',${JSON.stringify(csv)}],'portable-sample.csv',{type:'text/csv'}));
    picker.files=payload.files;picker.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await preview("csv",2);await close();
  await open("csv");await edit("source",csv);await click("recall-import-preview");
  await wait("!!port24.preview()");
  await pass("A repeated CSV identifies its source and has no confirmation action",
    "!port24.action('apply') && port24.preview().textContent.includes(port24.csv) && recall.service.listCards({path:port24.csv}).length===2");
  await shot("port-repeat");await close();

  await open("word");
  for (const [k,v] of Object.entries({term:"spring",forms:"springtime",translationLanguage:"de",
    hint:"season",answers:"Fruehling|Fruehjahr",example:"The first flowers bloom in spring."})) await edit(k,v);
  await click("recall-add-sense");
  for (const [k,v] of Object.entries({hint:"mechanism",answers:"Feder|Sprungfeder",example:"The pen contains a spring.",direction:"forward"})) await edit(k,v,1);
  await preview("word",3);await close();
  await ev("recall.setScope({kind:'vocabulary',path:port24.word});void 0");
  await pass("Two senses produce exactly two forward cards and one reverse card",
    "recall.library().length===3 && recall.library().filter(c=>c.vocabulary.direction==='reverse').length===1");
  await open("export");await click("recall-export-csv");
  await wait("!!port24.field('export')");
  await ev("port24.roundtrip=port24.field('export').value;port24.field('export').blur();void 0");
  await pass("Portable CSV retains the selected directions and variants without paths or scheduling data",
    "port24.roundtrip.startsWith('veynrel-v1,record') && port24.roundtrip.trim().split('\\n').length===4 && port24.roundtrip.includes('Sprungfeder') && !/\\.md|reviewCount|dueAt|sourceKey/.test(port24.roundtrip)");
  await shot("port-export");await close();
  await open("veynrel");await edit("source",await ev("port24.roundtrip"));await click("recall-import-preview");await wait("!!port24.preview()");
  await pass("Exported senses map back to all three present identities and cannot be added twice",
    "!port24.action('apply') && port24.preview().textContent.split(port24.word).length===4");
  await close();

  await click("recall-start");await wait("!!document.querySelector('[data-health-action=recall-reveal]')");
  await pass("Word answers and examples are absent until reveal",
    "(()=>{const c=recall.getSnapshot().session.card;return c?.path===port24.word && c.exercise?.type==='typed' && !('answer' in c) && !('example' in c.exercise)})()");
  await ev(`(()=>{const c=recall.getSnapshot().session.card;port24.graded=c.id;
    const field=document.querySelector('.veynrel-recall-review textarea');
    field.value=c.vocabulary.direction==='reverse'?'springtime':c.question.includes('season')?'FRUEHJAHR':'Sprungfeder';
    field.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await click("recall-reveal");
  await pass("A declared alternative matches in context before manual grading",
    "recall.getSnapshot().session.card.exercise.matched===true && !!recall.getSnapshot().session.card.exercise.example && !!document.querySelector('.veynrel-recall-answer')");
  await shot("port-answer");await click("recall-good");
  await wait("!recall.getSnapshot().reviewSaving && recall.getSnapshot().session?.reviewed===1");
  await ev("recall.endSession();recall.setScope(port24.scope);void 0");
  await pass("Only the chosen word direction changed schedule",
    "recall.service.listCards({path:port24.word}).every(c=>c.schedule.reviewCount===(c.id===port24.graded?1:0)) && port24.existing()");

  await open("anki");await edit("source","#separator:tab\n#html:false\n#columns:Front\tBack\nR24 east bay?\tSapphire");
  await preview("anki",1);await click("recall-import-undo");
  await pass("Undo requires a separate decision and the note still exists", "!!port24.action('confirm-undo') && !!app.vault.getFileByPath(port24.anki)");
  await click("recall-import-confirm-undo");await wait("!port24.action('confirm-undo')");await settle();
  await pass("Anki text undo removes only the imported note and archives its card",
    "!app.vault.getFileByPath(port24.anki) && recall.service.listCards({path:port24.anki,state:'retired'}).length===1 && recall.service.listCards().length===port24.initial.length+6 && port24.existing()");
  await close();await ev("delete window.port24;void 0");
}
