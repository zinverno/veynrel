  // Runs inside the existing disposable desktop fixture, after real editor Undo and Redo.
  const keyLog=report.keyboard=[];
  const press=async (name,shift=false)=>{
    const code={Tab:9,Enter:13,Space:32,Escape:27,Digit3:51}[name];
    assert(code);
    for(const type of ['keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,code:name,key:name==='Space'?' ':name==='Digit3'?'3':name,
      windowsVirtualKeyCode:code,modifiers:shift?8:0,...(type==='keyDown'&&[13,32,51].includes(code)?{text:String.fromCharCode(code)}:{})});
    keyLog.push([shift?'Shift+'+name:name,await ev("document.activeElement?.getAttribute('data-health-action')||document.activeElement?.tagName")]);
  };
  const action=k=>'[data-health-action=recall-'+k+']';
  const expr=s=>'document.querySelector('+JSON.stringify(s)+')';
  const enter=async (s,key='Enter')=>{
    const el=expr(s);
    await wait(el+'?.getClientRects().length && !'+el+'.disabled');
    await ev(el+'.focus()');
    assert(await ev(el+'===document.activeElement'),s);
    await press(key);
  };
  const focused=async s=>assert(await ev('document.activeElement==='+expr(s)),s);
  await ev("app.vault.create('Mirror.md','## Flashcards\\nWhich gate?::North\\n').then(()=>app.vault.create('Other.md','## Flashcards\\nWhich gate?::South\\n')).then(()=>undefined)");
  await openRecall();await ev('recall.refreshCards()');
  await wait("!!recall.importInventory()");
  const prior=await ev('recall.service.listCards()');
  await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await cdp('Emulation.setDeviceMetricsOverride',{width:640,height:880,mobile:false,deviceScaleFactor:1});
  await ev("document.body.removeClass('theme-light');document.body.addClass('theme-dark');void 0");
  await enter(action('start'));
  await wait('!!document.querySelector("[data-recall-question]")');
  await focused('[data-recall-question]');
  await press('Tab');await focused(action('source'));
  await press('Tab');await focused(action('reveal'));
  await press('Tab',true);await focused(action('source'));await press('Tab');
  await press('Digit3');
  await pass('No reveal or grade from numeric input before a deliberate reveal',
    "!document.querySelector('[data-recall-answer]') && !recall.getSnapshot().session.revealed && !recall.history().memory.events.length");
  await pass('Dark narrow keyboard focus visible, motion reduced',
    "innerWidth===640 && document.body.hasClass('theme-dark') && matchMedia('(prefers-reduced-motion: reduce)').matches && getComputedStyle(document.activeElement).outlineStyle!=='none' && getComputedStyle(document.activeElement).animationName==='none' && getComputedStyle(document.activeElement).transitionDuration==='0s'");
  await shot('keyboard-dark');
  await press('Space');await wait("!!document.querySelector('[data-recall-answer]')");
  await focused('[data-recall-answer]');
  // Exercise actual editor text plus an editable event target inside the hotkey listener.
  await ev("window.probe=document.querySelector('.veynrel-recall-review').createEl('input');probe.focus()");
  await press('Digit3');
  await pass('Editable target consumes rating key without changing history',"probe.value==='3' && !recall.history().memory.events.length");
  await ev("probe.remove();void 0");
  await enter(action('good'));
  await wait("recall.history().memory.events.length===1 && !recall.getSnapshot().reviewSaving && !!document.querySelector('[data-health-action=recall-undo]')");
  await pass('Keyboard grade records one event', "recall.history().memory.events.length===1");
  await enter(action('undo'));
  await wait("recall.history().memory.events.length===2 && !recall.getSnapshot().session");
  assert.deepEqual(await ev('recall.service.listCards()'),prior);
  await pass('Keyboard grade Undo restores exact identities and schedules',"recall.history().memory.events[1].mode==='undo'");
  await cdp('Emulation.clearDeviceMetricsOverride');
  await ev("document.body.removeClass('theme-dark');document.body.addClass('theme-light');void 0");
  await enter('[data-recall-panel=library] > summary','Space');
  await enter(action('quality'));
  await wait("!!document.querySelector('[data-health-action=recall-pair-preview]')");
  await ev("document.querySelector('[data-health-action=recall-pair-preview]').closest('details').querySelector('summary').focus()");
  await press('Space');
  await enter(action('pair-preview'));
  await pass('Keyboard pair preview makes no change',"recall.history().memory.events.length===2");
  await shot('keyboard-pairs');
  await ev("document.querySelector('[data-recall-panel=library]').previousElementSibling.querySelector('summary').focus()");
  await press('Enter');
  await enter('[data-recall-planning=forecast] > summary');
  await enter(action('forecast'));
  await wait("document.querySelectorAll('[data-recall-planning=forecast] table tr').length===8");
  await pass('Seven day forecast with unchanged history',"recall.history().memory.events.length===2");
  await shot('keyboard-forecast');
  await enter(action('portability'));
  await wait("!!document.querySelector('[data-recall-import=source]')");
  await ev("document.querySelector('[data-recall-import=source]').focus()");
  await cdp('Input.insertText',{text:'Which mineral?,Quartz'});
  await press('Digit3');
  await enter(action('import-preview'));
  await wait("!!document.querySelector('[data-health-action=recall-import-apply]')");
  await pass('Light dialog text input safe and focus visible',"document.body.hasClass('theme-light') && getComputedStyle(document.activeElement).outlineStyle!=='none' && recall.history().memory.events.length===2");
  await shot('keyboard-light');
  await press('Escape');
  await wait("!document.querySelector('[data-recall-import=source]')");
  await focused(action('portability'));
  await pass('Escape returns focus, cancelled preview does not create a file',"!app.vault.getMarkdownFiles().some(f=>f.path.startsWith('Recall import '))");
  await ev("recall.startSession().then(()=>{recall.revealAnswer();return Promise.all([recall.rate('good'),recall.rate('again')])})");
  await pass('Concurrent submissions create exactly one grade',"recall.history().memory.events.length===3");
  await ev("Promise.all([1,2].map(()=>recall.undoRating(recall.getSnapshot().undoId)))");
  await pass('Concurrent grade Undo creates one inverse',"recall.history().memory.events.length===4 && recall.history().memory.events[3].mode==='undo'");
  assert.deepEqual(await ev('recall.service.listCards()'),prior);
  const prepareImport=async text=>{
    await enter(action('portability'));
    await wait("!!document.querySelector('[data-recall-import=source]')");
    await ev("document.querySelector('[data-recall-import=source]').focus()");
    await cdp('Input.insertText',{text});
    await enter(action('import-preview'));
    await wait("!!document.querySelector('[data-health-action=recall-import-apply]')");
  };
  await prepareImport('Which sample?,Amber');
  await enter(action('import-apply'));
  await wait("!!document.querySelector('[data-health-action=recall-import-undo]')");
  await focused(action('import-undo'));await press('Space');
  await focused(action('import-confirm-undo'));await press('Enter');
  await wait("!document.querySelector('[data-health-action=recall-import-confirm-undo]')");
  await pass('Keyboard Undo retires exactly the imported card',
    "!app.vault.getMarkdownFiles().some(f=>f.path.startsWith('Recall import ')) && recall.service.listCards({state:'retired'}).filter(c=>c.answer==='Amber').length===1");
  await press('Escape');
  await prepareImport('Which stone?,Jade');
  await ev(`(()=>{
    const v=app.vault,create=v.create;window.writes=0;
    v.create=async function(...args){writes++;await create.apply(this,args);throw Error('lost acknowledgement')};
    window.restoreCreate=()=>{v.create=create};
  })()`);
  await enter(action('import-apply'));
  await wait("!document.querySelector('[data-health-action=recall-import-apply]')");
  await pass('Lost acknowledgement reconciles disk without duplicate write or unsafe Undo',
    "writes===1 && recall.service.listCards({state:'active'}).filter(c=>c.answer==='Jade').length===1 && !document.querySelector('[data-health-action=recall-import-undo]') && /refresh cards|Проверьте файл/.test(document.querySelector('.modal-content').textContent)");
  await shot('keyboard-uncertain');await ev('restoreCreate()');await press('Escape');
  await prepareImport('Which fuel?,Jet');
  await ev("app.vault.create('Late.md','Late user change').then(()=>undefined)");
  await enter(action('import-apply'));
  await wait("!document.querySelector('[data-health-action=recall-import-apply]')");
  await pass('Late vault edit invalidates preview and survives',
    "!!app.vault.getFileByPath('Late.md') && !recall.service.listCards().some(c=>c.answer==='Jet')");
  await press('Escape');
  await openNote('Mirror.md');
  await ev("(async()=>{window.other=app.workspace.openPopoutLeaf();await other.openFile(md.file)})()");
  await wait("!!other.view.editor && other.view.containerEl.ownerDocument!==md.containerEl.ownerDocument");
  await ev("other.view.editor.setValue('## Flashcards\\nWhich gate?::East\\n');other.view.save()");
  await wait("recall.service.listCards({path:'Mirror.md',state:'active'}).some(c=>c.answer==='East')");
  await pass('Second window replaces the earlier answer without a stale active card',"recall.service.listCards({path:'Mirror.md',state:'active'}).length===1");
  await ev("other.detach();void 0");
  const history=await ev('recall.history().memory.events'),cards=await ev('recall.service.listCards()');
  await stop();
  fs.cpSync(vault,root+'/snapshot',{recursive:true});
  for(const restore of [false,true]){
    if(restore){
      fs.renameSync(vault,root+'/after-restart');
      fs.cpSync(root+'/snapshot',vault,{recursive:true});
    }
    child=start();await connect();await ev('recall.initialize()');
    assert.deepEqual(await ev('recall.history().memory.events'),history);
    assert.deepEqual(await ev('recall.service.listCards()'),cards);
    assert.deepEqual(fs.readFileSync(vault+'/Mirror.md'),fs.readFileSync(root+'/snapshot/Mirror.md'));
    report.checks.push(restore?'Full vault and settings restore':'Process restart');
    await stop();
  }
  assert.deepEqual(report.exceptions,[]);
  assert.equal(requests.length,1);
