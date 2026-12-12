import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export async function runRadial({main,wait,pass,shot,key,focus,phase,report,pause,vault}) {
  const ev = main.ev;
  // Electron's page clip is in device-independent pixels at non-default zoom.
  const zoomShot = async name => {
    const png=Buffer.from((await main.send('Page.captureScreenshot',{format:'png'})).data,'base64');
    const rect={x:0,y:0,width:png.readUInt32BE(16),height:png.readUInt32BE(20)};
    const viewport=await ev('({width:innerWidth,height:innerHeight,zoom:window.electronWindow.webContents.getZoomFactor()})');
    assert(Math.abs(rect.width-viewport.width*viewport.zoom)<2 && Math.abs(rect.height-viewport.height*viewport.zoom)<2);
    writeFileSync(join(dirname(vault),name+'.png'),png);
    report.screenshots.push(name+'.png');
    report.screenshotGeometry.push({name,rect,viewport,fullWindow:true});
  };
  const click = async (selector, hover = false) => {
    const point = await ev(`(()=>{const e=document.querySelector('${selector}');e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await main.send('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
    if (!hover) for (const type of ['mousePressed','mouseReleased']) await main.send('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...point});
  };
  const size = async (w,h) => {
    await ev(`window.electronWindow.setContentSize(${w},${h});void 0`);
    await wait(`innerWidth===${w} && innerHeight===${h}`);
    await pause(250);
  };
  const editor = async () => {
    await ev("window.srcLeaf=app.workspace.getLeavesOfType('markdown').find(l=>l.view.file?.path==='Source.md')??app.workspace.getLeaf('tab');srcLeaf.openFile(app.vault.getFileByPath('Source.md'),{state:{mode:'source'}})");
    await ev("app.workspace.setActiveLeaf(srcLeaf,{focus:true});window.ed=srcLeaf.view.editor;void 0");
    await wait("srcLeaf.view.getMode()==='source' && !!ed");
    await focus();
    await ev("app.commands.executeCommandById('ai-knowledge-hub:veynrel-floating-actions');void 0");
    await wait("!!document.querySelector('[data-floating=toggle]')");
    await pause(300);
  };
  const toggle = '[data-floating=toggle]';
  await ev("app.workspace.leftSplit.collapse();app.workspace.rightSplit.collapse();app.changeTheme('obsidian');void 0");
  await wait("document.body.classList.contains('theme-dark')");
  await size(1360,940);
  await wait("app.vault.getMarkdownFiles().every(f=>!!app.metadataCache.getFileCache(f))");
  await wait("!document.querySelector('.notice')");
  await click('[data-health-action=overview-tools]');
  await wait("!!document.querySelector('[data-tool-segment]')");
  if (phase === 'radial-before') {
    await shot('before-tools');
    await editor();
    await shot('before-collapsed',main,true);
    await click(toggle);
    await shot('before-expanded',main,true);
    return;
  }
  const escape = () => key('Escape','Escape',27);
  const enter = () => key('Enter','Enter',13,'\r');
  const tab = () => key('Tab','Tab',9);
  const action = id => `[data-health-action=${id}]`;
  const cta = action('tool-open-selected');
  const language = async value => {
    await ev("app.setting.open();app.setting.openTabById('ai-knowledge-hub');void 0");
    await ev(`{const s=[...app.setting.modalEl.querySelectorAll('select')].find(e=>[...e.options].some(o=>o.value==='ru'));s.value='${value}';s.dispatchEvent(new Event('change'));}void 0`);
    await ev('plugin.settingsSave'); await ev('app.setting.close();hv.render();void 0'); await focus();
  };
  const labels = async lang => {
    await pass(lang+' 16 labels and icons sit over their own hit targets',`(()=>{
      const labels=[...document.querySelectorAll('[data-label]')];
      return labels.length===16 && labels.every(el=>{
        const r=el.getBoundingClientRect();
        return el.querySelector('svg') && el.textContent.trim() && document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.dataset.toolSegment===el.dataset.label;
      })})()`);
  };
  await ev(`window.q=s=>document.querySelector(s); window.openTool=q('${cta}');window.tcalls=[];window.realLaunch=hv.launchTool.bind(hv);hv.launchTool=(...args)=>{tcalls.push(args[0]);return realLaunch(...args)};void 0`);
  await pass('T01 idle is passive with no pinned item',"openTool.disabled && !q('[data-tool-segment][aria-pressed=true]') && !q('[data-preview=true]') && !tcalls.length");
  await labels('EN'); await shot('V01-tools-idle');
  const ask = '[data-label=tool-openAskVault]', split = '[data-label=tool-openAtomization]';
  await click(ask,true);
  await pass('T02 hover previews without selecting',"q('.veynrel-tool-preview h2').textContent.includes('Ask') && openTool.disabled && !tcalls.length");
  await click(ask); await click(split,true);
  await pass('T03 temporary preview cannot launch pinned target',"openTool.disabled && q('[data-tool-segment=tool-openAskVault]').ariaPressed==='true' && !tcalls.length");
  await click(cta,true);
  await pass('T03 pointer leave restores selection',"!openTool.disabled && q('.veynrel-tool-preview h2').textContent.includes('Ask')");
  await shot('V02-tools-selected');
  await click(cta);
  await pass('T03 explanation precedes dispatch',"q('.veynrel-tool-explanation').textContent.includes('Ask') && !tcalls.length");
  await escape(); await pause(100);
  await click(action('tool-list'));
  await pass('T05 all IDs shared by list and wheel',"[...document.querySelectorAll('[data-tool-segment]')].every(e=>q('[data-health-action=select-'+e.dataset.toolSegment+']')?.offsetWidth>0)");
  await shot('tools-list');
  await click(action('tool-wheel'));
  await ev("q('[data-tool-segment=tools-process]').focus();void 0");
  await key('ArrowRight','ArrowRight',39);
  await pass('T07 arrow focus previews only',"document.activeElement.dataset.toolSegment==='tools-instructions' && !tcalls.length && openTool.disabled");
  await enter(); await tab();
  await pass('T07 select then Tab reaches visible Open',"document.activeElement===openTool && openTool.matches(':focus-visible') && !tcalls.length");
  await enter(); await wait("!!q('.veynrel-tool-explanation')");
  const onConfirm = "document.activeElement?.dataset.healthAction==='tool-info-open'";
  for (let i=0;i<4 && !(await ev(onConfirm));i++) await tab();
  await pass('T07 confirmation reachable with Tab without dispatch', onConfirm+" && !tcalls.length");
  await enter();
  await wait("!!q('.vi-panel')");
  await pass('T07 keyboard opening reaches the instructions owner',"hv.route.page==='instructions'");
  await click(action('portrait-tools')); await click(action('workspace-menu')); await click(action('nav-settings'));
  await pass('T08 Settings reachable',"app.setting.modalEl.isConnected");
  await ev('app.setting.close();void 0'); await focus();
  await click(action('nav-home')); await click(action('overview-tools'));
  await size(390,830);
  await click(action('tool-search')); await main.send('Input.insertText',{text:'vault'});
  await pass('T04 narrow filtered list fits the leaf',"q('.veynrel-tool-wheel').offsetWidth===0 && q('.veynrel-tools').scrollWidth<=q('.veynrel-tools').clientWidth && q('[data-health-action=select-tool-openAskVault]').offsetWidth>0");
  await shot('V03-tools-search');
  await main.send('Input.insertText',{text:'-no-results'});
  await pass('T04 no matches and clear',"q('.veynrel-tool-empty').offsetWidth>0 && !q('.veynrel-tool-row:not([hidden])')");
  await escape();
  await pass('T04 Escape restores all 16 entries',"document.querySelectorAll('.veynrel-tool-row:not([hidden])').length===16");
  await click(action('select-tools-process')); await shot('tools-inline');
  await language('ru'); await ev("app.changeTheme('moonstone');void 0"); await wait("document.body.classList.contains('theme-light')");
  await size(1360,940);
  await labels('RU'); await click('[data-label=tools-portrait]'); await shot('V04-tools-light');
  await ev("window.electronWindow.webContents.setZoomFactor(1.6);void 0"); await pause(350);
  await pass('T09 RU zoom switches to list without overflow',"q('.veynrel-tool-wheel').offsetWidth===0 && q('.veynrel-tools').scrollWidth<=q('.veynrel-tools').clientWidth");
  await zoomShot('tools-zoom');
  await ev("window.electronWindow.webContents.setZoomFactor(1);void 0"); await pause(200);
  await language('en'); await ev("app.changeTheme('obsidian');void 0");
  assert.equal(report.providerRequests.length,0);
  await editor();
  const control = id => `[data-floating=${id}]`;
  const screenshot = name => shot(name,main,true);
  await ev(`window.fp=plugin.floating.panels.get(document);window.calls=[];window.real=fp.host.launch;fp.host.launch=(id,s,o)=>{
    calls.push({id,path:s.path,from:s.from,to:s.to,selection:s.selection===ed.getSelection(),same:s.leaf===srcLeaf&&s.editor===ed});return real(id,s,o)};
    window.toggle=q('[data-floating=toggle]');window.menuBody=q('.veynrel-floating-body');
    window.positionOf=e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.width,r.height]};
    window.anchorBefore=positionOf(toggle);void 0`);
  const select = async () => { await ev('ed.focus();ed.setSelection({line:2,ch:0},{line:2,ch:25});void 0'); await pause(80); };
  const geometry = async (label, mode) => {
    await pause(240);
    const result = await ev(`(()=>{
      const b=fp.bounds(), nodes=[fp.element,menuBody,...menuBody.querySelectorAll('.veynrel-floating-actions button')];
      const rects=nodes.map(e=>e.getBoundingClientRect());
      const valid=rects.every((r,i)=>r.width>0&&r.height>0&&r.left>=b.left-.5&&r.top>=b.top-.5&&r.right<=b.left+b.width+.5&&r.bottom<=b.top+b.height+.5&&
        rects.slice(0,i).every(p=>p.left>=r.right||p.right<=r.left||p.top>=r.bottom||p.bottom<=r.top));
      return {valid,anchor:positionOf(toggle),mode:menuBody.dataset.layout,bounds:b,nodes:nodes.map(positionOf),contextFits:menuBody.scrollHeight<=menuBody.clientHeight+1}})()`);
    (report.geometry??={})[label]=result;
    assert.equal(result.mode,mode,label); assert(result.valid&&result.contextFits,label);
    report.checks.push('F02 '+label+' hit targets and caption inside active leaf, no overlap');
  };
  const ids = ['style','recall','tag','atomize','search','more'];
  const labelsExpected=['Close tools','Improve style','Create cards','Add tag','Split note','Semantic search','More'];
  const scopes = {
    style:'Source.md · Selection', recall:'Source.md · Selection', tag:'Source.md · Whole saved file',
    atomize:'Source.md · Whole saved file', search:'Semantic index', more:'Panel controls',
  };
  const inspectAction = async (label, id) => {
    const data = await ev(`(()=>{
      const button=q('[data-floating=${id}]'), icon=button.querySelector('svg');
      const nodes=[...menuBody.querySelectorAll('.veynrel-floating-actions button')];
      const rect=button.getBoundingClientRect(), panel=menuBody.getBoundingClientRect();
      const bounds=fp.bounds();
      return {id:button.dataset.floating, context:fp.context.textContent, hint:fp.hint.textContent, anchor:positionOf(toggle),
        panel:positionOf(menuBody), icon:positionOf(icon), description:button.getAttribute('aria-description'), nodes:nodes.map(positionOf), color:getComputedStyle(icon).color,
        focused:document.activeElement===button, fits:panel.left>=bounds.left-.5 && panel.right<=bounds.left+bounds.width+.5 &&
          panel.top>=bounds.top-.5 && panel.bottom<=bounds.top+bounds.height+.5 && menuBody.scrollHeight<=menuBody.clientHeight+1,
        gap:Math.hypot(Math.max(0,rect.left-panel.right,panel.left-rect.right),Math.max(0,rect.top-panel.bottom,panel.top-rect.bottom))}
    })()`);
    const geometry=report.geometry[label];
    assert.deepEqual(data.anchor,geometry.anchor);
    assert.deepEqual(data.nodes,geometry.nodes.slice(2));
    assert(data.fits && data.icon[2]>=20 && data.icon[3]>=20);
    assert.equal(data.hint,labelsExpected[ids.indexOf(id)+1]);
    assert(data.gap<=44, id+' caption is more than one target away');
    assert.equal(data.context,scopes[id]);
    assert.equal(data.description,scopes[id]);
    const [x,y,w,h]=data.panel;
    for (const [a,b,c,d] of [geometry.nodes[0],...data.nodes]) {
      assert(c>=44 && d>=44 && (a+c<=x || x+w<=a || b+d<=y || y+h<=b));
    }
    return data;
  };
  const hoverActions = async label => {
    const measurements=[];
    for (const id of ids) {
      await click(control(id),true);
      const data=await inspectAction(label,id);
      measurements.push(data);
      if (label==='bottom-right' || id==='style') await screenshot('hover-'+label+'-'+id);
      await pause(450);
    }
    (report.hover??={})[label]=measurements;
    await click(toggle,true);
    report.checks.push(label+' hover keeps all targets fixed and the caption clear');
  };
  const names = async () => {
    const {nodes}=await main.send('Accessibility.getFullAXTree');
    return nodes.filter(n=>!n.ignored && n.role.value==='button').map(n=>n.name.value);
  };
  const collapsed=await names();
  assert(collapsed.includes('Open tools') && !collapsed.includes('Improve style'));
  await screenshot('V05-collapsed');
  await select(); await click(toggle);
  await pass('F01 toggle retains anchor and owns a stable group',"toggle.ariaExpanded==='true' && toggle.getAttribute('aria-controls')===menuBody.id && JSON.stringify(anchorBefore)===JSON.stringify(positionOf(toggle)) && !calls.length");
  await geometry('bottom-right','fan'); await screenshot('V05-expanded');
  await hoverActions('bottom-right');
  await click(control('tag'),true);
  await pass('F06 pointer describes the tag action without launching it',"fp.hint.textContent==='Add tag' && !calls.length");
  await click(toggle); await pass('F01 center closes',"menuBody.hidden && menuBody.inert && toggle.ariaExpanded==='false' && !calls.length");
  await ev('toggle.click();toggle.click();toggle.click();void 0'); await pause(220);
  await pass('F04 last intent wins',"!menuBody.hidden && !menuBody.inert && fp.expanded && !calls.length");
  await escape(); await pass('F05 Escape returns to center',"menuBody.hidden && document.activeElement===toggle");
  await main.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await wait("matchMedia('(prefers-reduced-motion: reduce)').matches && menuBody.getAnimations({subtree:true}).length===0");
  await key(' ','Space',32,' '); await tab();
  report.motion=await ev("({focus:document.activeElement.dataset.floating,visible:document.activeElement.matches(':focus-visible'),motion:menuBody.getAnimations({subtree:true}).map(a=>a.transitionProperty)})");
  await pass('F04 F12 Space opens once, Tab reaches style and reduced motion disables motion',`document.activeElement.dataset.floating==='style' && document.activeElement.matches(':focus-visible') && menuBody.getAnimations({subtree:true}).length===0`);
  await pass('F06 keyboard tooltip and exact scope',"q('.veynrel-floating-hint').textContent.includes('Improve style') && q('.veynrel-floating-context').textContent.includes('Selection') && !calls.length");
  const expanded=await names();
  const tree=await main.send('Accessibility.getFullAXTree');
  for (const [i,id] of ids.entries()) {
    assert(tree.nodes.some(n=>!n.ignored && n.role.value==='button' && n.name.value===labelsExpected[i+1] && n.description?.value===scopes[id]),id);
  }
  report.checks.push('Accessibility tree describes each action with its own scope');
  report.accessible=labelsExpected.filter(name=>expanded.includes(name));
  assert.deepEqual(report.accessible,labelsExpected);
  report.checks.push('F12 accessibility tree has localized launcher and action names, closed controls excluded');
  await screenshot('V07-focus-selection');
  report.keyboard=[];
  for (const id of ids) {
    const data=await inspectAction('bottom-right',id);
    assert(data.focused);
    report.keyboard.push(data);
    await key('ArrowRight','ArrowRight',39);
    await pause(160);
  }
  await pass('Arrows visit the six actions in order and return to the center',"document.activeElement===toggle && !calls.length");
  await tab();
  await key('ArrowRight','ArrowRight',39);
  await pass('F12 arrow follows stable action order',"document.activeElement.dataset.floating==='recall'");
  await key('ArrowLeft','ArrowLeft',37); await enter();
  await wait("!!q('.veynrel-floating-style')");
  await pass('F08 keyboard delivers exactly one captured selection and no writes',"calls.length===1 && calls[0].id==='style' && calls[0].same && calls[0].selection && calls[0].to-calls[0].from===25 && menuBody.hidden && !uxIO.pluginWrite");
  await escape(); await wait("!q('.modal-container')");
  await select(); await click(toggle);
  await ev("ed.setCursor({line:0,ch:0});q('[data-floating=style]').click();void 0");
  await pass('F09 lost selection will not dispatch whole note',"menuBody.hidden && calls.length===1 && !q('.modal-container')");
  await click(toggle); await pause(240); await screenshot('V07-whole');
  for (const id of ['style','recall']) {
    await click(control(id),true);
    await pass(id+' describes a whole note without a selection', "fp.context.textContent==='Source.md · Whole note' && calls.length===1");
  }
  await screenshot('whole-recall');
  await click(control('style')); await wait("!!q('.veynrel-floating-style')");
  await pass('F09 explicit whole-note handoff',"calls.length===2 && calls[1].from===0 && calls[1].to===ed.getValue().length && q('.veynrel-floating-style').textContent.includes('Whole note')");
  await escape(); await wait("!q('.modal-container')");
  await click(toggle); await click('.cm-content');
  await pass('F05 outside pointer reaches editor',"menuBody.hidden && ed.hasFocus() && calls.length===2");
  await select(); await click(toggle);
  const drag = async (x,y) => {
    const grip=await ev('positionOf(fp.grip)');
    const b=await ev('fp.bounds()');
    await main.send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:grip[0]+22,y:grip[1]+22});
    const point={x:b.left+b.width*x,y:b.top+b.height*y};
    await main.send('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,...point});
    await main.send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});
  };
  for (const [label,x,y] of [['left',0,.5],['top-left',0,0],['top',.5,0],['top-right',1,0],['right',1,.5],['bottom',.5,1],['bottom-left',0,1],['center',.5,.5]]) {
    await drag(x,y); await geometry(label,label==='center'?'circle':'fan');
    if (label.includes('-')||label==='center') await screenshot('V06-'+label);
    if (label==='center') await hoverActions(label);
  }
  await pass('F11 drag preserves selection without dispatch',"ed.getSelection().length===25 && calls.length===2 && fp.expanded");
  await click(control('more')); await screenshot('more');
  await pass('More controls describe the toolbar', "fp.context.textContent==='Panel controls'");
  await pass('F07 More exposes Reset and Hide',"!fp.menu.hidden && document.activeElement.dataset.floating==='reset' && q('[data-floating=hide]').offsetWidth>0");
  await escape(); await pass('F12 Escape from More restores the trigger',"document.activeElement===fp.more && fp.expanded");
  await click(control('more')); await click(control('reset'));
  await pass('F11 Reset restores dock',"fp.position.x===1 && fp.position.y===1 && fp.menu.hidden");
  await ev("app.changeTheme('moonstone');void 0"); await size(390,860);
  await ev("window.electronWindow.webContents.setZoomFactor(1.65);void 0"); await pause(350);
  await pass('F03 list fallback retains all actions and fits',"menuBody.dataset.layout==='list' && menuBody.querySelectorAll('.veynrel-floating-actions button').length===6 && menuBody.scrollWidth<=menuBody.clientWidth && menuBody.getBoundingClientRect().right<=innerWidth");
  await zoomShot('V08-list-light');
  await ev("window.electronWindow.setContentSize(390,590);void 0"); await pause(300);
  await ev("window.fixedCenter=positionOf(toggle);toggle.focus();void 0");
  await key('ArrowUp','ArrowUp',38);
  await wait("q('.veynrel-floating-scroll').scrollTop>0");
  await pass('F13 scroll to the final action keeps the anchor and target', `document.activeElement===fp.more &&
    fp.more.getBoundingClientRect().bottom<=menuBody.getBoundingClientRect().bottom &&
    fp.context.getBoundingClientRect().top>=menuBody.getBoundingClientRect().top &&
    fp.context.getBoundingClientRect().bottom<=fp.more.getBoundingClientRect().top && fp.context.textContent==='Panel controls' &&
    JSON.stringify(fixedCenter)===JSON.stringify(positionOf(toggle)) && calls.length===2 && ed.getSelection().length===25`);
  await zoomShot('list-scroll');
  await key('ArrowUp','ArrowUp',38);
  await pass('Fallback keyboard focus shows the index without moving the editor selection', "fp.context.textContent==='Semantic index' && ed.getSelection().length===25");
  await click(control('recall'));
  await wait("!!q('.veynrel-floating-recall')");
  await pass('F07 Recall uses same selection from fallback',"calls.length===3 && calls[2].id==='recall' && calls[2].same && calls[2].to-calls[2].from===25");
  await escape(); await ev("window.electronWindow.webContents.setZoomFactor(1);void 0"); await size(1100,820);
  await main.send('Emulation.setEmulatedMedia',{features:[]});
  await select(); await click(toggle);
  await ev("window.pairLeaf=app.workspace.getLeaf('split');pairLeaf.openFile(app.vault.getFileByPath('Other.md'),{state:{mode:'source'}})");
  await ev("app.workspace.setActiveLeaf(pairLeaf,{focus:true});q('[data-floating=style]').click();void 0");
  await pass('F09 changing leaf closes the launcher without retargeting',"menuBody.hidden && calls.length===3 && !q('.modal-container')");
  await click(toggle); await geometry('split','fan');
  await ev("pairLeaf.detach();app.workspace.setActiveLeaf(srcLeaf,{focus:true});void 0");
  await ev("app.vault.create('Transient.md','# Synthetic').then(f=>srcLeaf.openFile(f,{state:{mode:'source'}}))");
  await click(toggle);
  await ev("app.vault.delete(app.vault.getFileByPath('Transient.md'))");
  await ev("q('[data-floating=style]').click();void 0");
  await pass('F09 deleted target does not launch',"menuBody.hidden && calls.length===3 && !q('.modal-container')");
  await ev("window.srcLeaf=app.workspace.getLeaf('tab');srcLeaf.openFile(app.vault.getFileByPath('Source.md'),{state:{mode:'preview'}})");
  await ev("app.workspace.setActiveLeaf(srcLeaf,{focus:true});window.ed=srcLeaf.view.editor;void 0");
  await click(toggle); await pause(240); await tab(); await enter();
  await pass('F10 disabled keyboard activation refused with a reason',"fp.expanded && calls.length===3 && document.activeElement.ariaDisabled==='true' && fp.context.textContent.includes('editing mode')");
  await click(control('style')); await pass('F10 disabled pointer activation refused',"fp.expanded && calls.length===3");
  await screenshot('read-mode');
  await click(control('search'),true);
  await pass('Read-mode search describes the index without the editing restriction', "fp.context.textContent==='Semantic index'");
  await click(toggle,true);
  await pass('Pointer exit restores keyboard scope and disabled reason', "fp.context.textContent.includes('editing mode') && fp.hint.textContent==='Improve style'");
  await ev("fp.host.launch=()=>{throw new Error('test failure')};void 0");
  await click(control('search'));
  await pass('F10 failed launch closes without writes or raw details',"menuBody.hidden && !uxIO.pluginWrite && !document.body.textContent.includes('test failure')");
  await ev("fp.host.launch=real;void 0");
  await wait("!document.querySelector('.notice')");
  await language('ru'); await focus();
  await click(toggle); await pause(240);
  await click(control('tag'),true);
  await pass('RU tag describes the complete saved file in reading mode', "q('.veynrel-floating-context').textContent==='Source.md · Весь сохранённый файл'");
  await screenshot('ru-saved-file');
  await click(control('search'),true);
  await pass('RU search scope', "q('.veynrel-floating-context').textContent==='Семантический индекс'");
  await click(control('more'),true);
  await pass('RU More scope', "q('.veynrel-floating-context').textContent==='Управление панелью'");
  await click(toggle); await language('en'); await focus();
  await click(toggle); await pause(240); await click(control('more')); await click(control('hide'));
  await pass('F07 Hide disposes launcher and preserves disabled preference',"!q('.veynrel-floating') && !plugin.settings.floatingActions.enabled");
  report.dispatch=await ev('calls');
  assert.equal(report.providerRequests.length,0); assert.deepEqual(report.externalRequests,[]);
}
