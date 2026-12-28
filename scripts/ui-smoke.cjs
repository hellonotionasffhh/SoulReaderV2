const {chromium}=require('playwright-core');
const {pathToFileURL}=require('node:url');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const project=process.cwd();
const asset=(name,baseline=false)=>pathToFileURL((baseline?process.env.SOUL_V3_BASELINE:project)+'/app/src/main/assets/'+name).href;
const viewport={width:393,height:780};
const samples=(theme)=>({
 books:Array.from({length:19},(_,i)=>({index:i,title:i===0?'The Art of Reading':('Test Book '+i),author:'Demo Author',type:'EPUB',shelf:i<9?'Read later':'',opened:i<4?9-i:0,currentPage:21,totalPages:84,progress:25,todaySeconds:i*10,weekSeconds:i*31,monthSeconds:i*52})),
 shelves:['Read later','Reference'],days:Array.from({length:30},(_,i)=>({day:i+1,seconds:i*26})),hours:Array.from({length:24},(_,i)=>({day:i+1,seconds:i*4})),
 scanReview:[{name:'A document.pdf',uri:'content://fixture/review',reason:'Needs review'}],quotes:[],tab:0,goal:30,
 settings:{light:theme!=='dark',theme,showRecent:true,showProgress:true,progressiveBlur:true,accent:'#e43d45',libraryLayout:'grid',profileName:'Test Reader',font:16,margin:22,spacing:160,brightness:72,blurStrength:4,glassStrength:65}
});
const readerState=(paper,tab='contents')=>({session:1,panel:tab,paper,isEpub:true,page:9,total:84,accent:'#e43d45',
 chapters:Array.from({length:35},(_,i)=>({label:'Chapter '+(i+1),page:i+1,selected:i===8})),bookmarks:[{index:0,page:24}],notes:[{text:'Original saved note',label:'Page 9'}],
 font:16,spacing:160,margin:22,brightness:75,alignment:'start',family:'serif',progressiveBlur:true,paperTexture:true
});
async function shot(page,name){const out=process.env.SOUL_UI_OUTPUT;if(out){fs.mkdirSync(out,{recursive:true});await page.screenshot({path:out+'/'+name+'.png',animations:'disabled'});}}
const click=(p,s)=>p.locator(s).first().click();
const hide=p=>p.waitForFunction(()=>!document.getElementById('overlay').firstElementChild);
const setLibrary=(p,t)=>p.evaluate(d=>window.setData(d),samples(t));
const setReader=(p,t,view)=>p.evaluate(s=>{window.fixture=s;document.documentElement.style.background=s.paper===2?'#29292d':'#f3f2f0';window.setReaderState(s)},readerState(t,view));
async function blurSnapshot(p,ids){return p.evaluate(ids=>ids.map(sel=>{
 const n=document.querySelector(sel),s=getComputedStyle(n);return [s.backdropFilter,s.maskImage,s.display,s.height,s.pointerEvents];
}),ids);}
const libraryBlur=['#scrollGlass','#scrollGlassSoft','#bottomGlass','#bottomGlassSoft','.sr-material'];
const panelBlur=['.edge-top-soft','.edge-top-strong','.edge-bottom-soft','.edge-bottom-strong'];
async function recordBaseline(p,theme){
 await p.goto(asset('library.html',true));await setLibrary(p,theme);
 const b=await blurSnapshot(p,libraryBlur);await shot(p,'before-'+theme+'-library');
 for(const t of [1,2]){await click(p,'.sr-tab[data-v="'+t+'"]');if(t===2){await click(p,'[data-a="period"][data-v="Week"]');await p.locator('#libraryViewport').evaluate(e=>e.scrollTop=0);}await shot(p,'before-'+theme+(t===1?'-shelves':'-activity'));}
 await click(p,'#top [data-a="settings"]');await shot(p,'before-'+theme+'-settings');
 const paper=theme==='dark'?2:0;
 await p.goto(asset('reader-panel.html',true));await setReader(p,paper);
 const q=await blurSnapshot(p,panelBlur);await shot(p,'before-'+theme+'-contents');
 await setReader(p,paper,'tools');await shot(p,'before-'+theme+'-tools');
 return {b,q};
}
async function checkLibrary(p,theme,baseline){
 await p.goto(asset('library.html'));await setLibrary(p,theme);
 await p.evaluate(()=>window.updateLibraryProgress(0,44,1153,3));
 assert(await p.locator('.hero-progress-head').getByText('Page 44 of 1,153',{exact:true}).isVisible()); await p.evaluate(()=>{const b=document.querySelector('.hero-read');b.click();b.click();if(window.bridge.filter(([key])=>key==='open').length!==1)throw Error('Book tap did not dispatch immediately and once');});
 await setLibrary(p,theme);

 const dock=await p.locator('#navigation').boundingBox();assert(dock);
 assert((await blurSnapshot(p,libraryBlur)).slice(0,4).some(x=>x[0]!=='none'));
 if(baseline)assert.deepEqual(await blurSnapshot(p,libraryBlur),baseline.b,'V3 library blur layers changed');
 await shot(p,'after-'+theme+'-library');
 const rail=p.locator('#libraryViewport');
 await rail.evaluate(v=>v.scrollTop=465);
 await p.waitForFunction(()=>+document.getElementById('scrollGlass').style.opacity>.95);
 await rail.evaluate(v=>v.scrollTop=0);
 await p.waitForFunction(()=>+document.getElementById('scrollGlass').style.opacity<.05);
 for(const t of [1,2,0,1,2,0]){await click(p,'.sr-tab[data-v="'+t+'"]');assert(Math.abs((await p.locator('#navigation').boundingBox()).y-dock.y)<1,'Dock moved between tabs');}
 await p.evaluate(async()=>{for(const t of [1,2,1,2,0]){await new Promise(resolve=>setTimeout(resolve,32));document.querySelector('.sr-tab[data-v="'+t+'"]').click();}});
 await p.waitForFunction(()=>document.querySelector('.sr-tab[data-v="0"]')?.classList.contains('sr-selected'),null,{timeout:1500});
 await p.waitForFunction(()=>!document.querySelector('#main').getAnimations().some(a=>a.playState==='running'),null,{timeout:900});
 await p.locator('#search').fill('Test Book 11');assert.equal(await p.locator('#books .book').count(),1);await p.locator('#search').fill('');
 for(let n=0;n<2;n++){await click(p,'[data-a="libraryFilter"]');assert(await p.getByRole('dialog',{name:'Filter library'}).isVisible());await p.keyboard.press('Escape');await hide(p);}
 await click(p,'#navigation [data-a="import"]');
 await click(p,'#overlay [data-a="scan"]');
 assert(await p.getByRole('heading',{name:'Scanning for books'}).isVisible());
 await p.evaluate(()=>window.updatePhoneScan({phase:'running',examined:4,added:1,message:'Checking local files…'}));
 assert((await p.locator('[data-scan-message]').textContent()).includes('4 book files'));
 await p.evaluate(()=>window.updatePhoneScan({phase:'permission',message:'Choose a folder.'}));
 assert(await p.getByRole('heading',{name:'Scan for books'}).isVisible());
 await click(p,'#overlay [data-a="storagePermission"]');assert(await p.evaluate(()=>window.bridge.some(([a,v])=>a==='storagePermission'&&v==='scan')));
 await p.evaluate(()=>window.updatePhoneScan({phase:'running',examined:7,added:2,message:'Checking local files…'}));
 assert(await p.getByRole('heading',{name:'Scanning for books'}).isVisible());
 await shot(p,'after-'+theme+'-scan-progress');
 await p.evaluate(()=>window.updatePhoneScan({phase:'complete',examined:8,added:2,review:1,failed:1,preview:['Example.epub','Reader.pdf']}));
 assert(await p.getByText('Example.epub',{exact:true}).isVisible());
 assert(await p.getByText('2 books added · 1 file awaiting review · 1 file unreadable',{exact:true}).isVisible());
 await shot(p,'after-'+theme+'-scan-result');
 await click(p,'#overlay [data-a="showScannedBooks"]');await hide(p);
 await click(p,'#navigation [data-a="import"]');await click(p,'#overlay [data-a="scan"]');
 await p.evaluate(()=>window.updatePhoneScan({phase:'error',message:'This folder could not be opened.'}));
 assert(await p.getByRole('heading',{name:'Scan couldn’t finish'}).isVisible());
 await p.keyboard.press('Escape');await hide(p);
 await p.evaluate(()=>window.updatePhoneScan({phase:'complete',added:0}));
 assert.equal(await p.locator('[data-phone-scan]').count(),0,'Background scan reopened its dismissed sheet');
 await click(p,'#navigation [data-a="import"]');await click(p,'#overlay [data-a="scan"]');
 await p.evaluate(()=>window.updatePhoneScan({phase:'complete',added:0}));
 assert(await p.getByText('No new EPUB or PDF files were found.',{exact:true}).isVisible());
 await p.keyboard.press('Escape');await hide(p);
 await click(p,'.sr-tab[data-v="1"]');await shot(p,'after-'+theme+'-shelves');
 await click(p,'[data-a="newShelf"]');
 assert.equal(await p.locator('#shelfInput').evaluate(e=>document.activeElement===e),true);
 assert.equal(await p.locator('.shelf-name-sheet').evaluate(e=>getComputedStyle(e).transform),'none');
 await p.keyboard.press('Escape');await hide(p);

 await click(p,'[data-a="openShelf"]');
 assert.equal(await p.locator('.books .book').count(),9);
 await click(p,'[data-a="addShelfBooks"]');
 const shelfList=p.locator('.shelf-picker-list');
 await p.waitForFunction(()=>+getComputedStyle(document.querySelector('.v3-shelf-edge.edge-bottom.soft')).opacity>0);
 await shelfList.evaluate(e=>e.scrollTop=e.scrollHeight);
 await p.waitForFunction(()=>getComputedStyle(document.querySelector('.v3-shelf-edge.edge-bottom.soft')).opacity==='0');
 assert.equal(await shelfList.evaluate(e=>getComputedStyle(e).maskImage),'none');
 await p.locator('#shelfPickerSearch').fill('no fixture matches');
 assert(await p.getByText('No matching books',{exact:true}).isVisible());
 await p.locator('#shelfPickerSearch').fill('Test Book 17');assert.equal(await p.locator('.shelf-pick:not([hidden])').count(),1);
 assert(await p.getByRole('button',{name:'No changes'}).isDisabled());
 await click(p,'.shelf-pick:not([hidden])');
 assert(!(await p.getByRole('button',{name:'Save selection'}).isDisabled()));
 await p.setViewportSize({width:viewport.width,height:515});
 await p.waitForFunction(()=>{const b=document.querySelector('[data-a="applyShelfBooks"]')?.getBoundingClientRect();return b&&b.bottom<=window.innerHeight+1;});
 const sb=await p.locator('[data-a="applyShelfBooks"]').boundingBox();assert(sb&&sb.y+sb.height<=516,JSON.stringify({bounds:sb,viewport:p.viewportSize()}));
 await p.setViewportSize(viewport);await p.keyboard.press('Escape');await hide(p);
 await click(p,'.sr-tab[data-v="2"]');await click(p,'[data-a="period"][data-v="Week"]');await rail.evaluate(v=>v.scrollTop=0);
 await shot(p,'after-'+theme+'-activity');
 await click(p,'#top [data-a="settings"]');await shot(p,'after-'+theme+'-settings');
 await p.locator('#settingsSearch').fill('font');assert(await p.locator('.settings-row:visible').count()>0);await p.locator('#settingsSearch').fill('');
 assert.equal(await p.getByText(/^(Listening|Key passages)$/).count(),0);
 await click(p,'[data-a="settingPage"][data-v="statistics"]');
 const goal=p.getByRole('spinbutton',{name:'Daily reading goal'});
 assert.equal(await goal.getAttribute('aria-valuenow'),'30');await goal.press('ArrowUp');
 assert.equal(await goal.getAttribute('aria-valuenow'),'31');
 await goal.evaluate(e=>e.scrollTop=(42-1)*28);
 await p.waitForFunction(()=>window.bridge.some(([k,v])=>k==='goalWheel'&&+v===42));
 assert.equal(await goal.getAttribute('aria-valuenow'),'42');
 await goal.press('Home');assert.equal(await goal.getAttribute('aria-valuenow'),'1');
 await goal.press('End');assert.equal(await goal.getAttribute('aria-valuenow'),'60');
 assert.equal(await p.locator('#goal-wheel input').count(),0);
 await click(p,'#top [data-a="back"]');
 for(const sub of ['reading','library','statistics','quotes','motion','storage','privacy','about']){
  await click(p,'[data-a="settingPage"][data-v="'+sub+'"]');assert(await p.locator('#main .tile').count()>0,'Missing settings page: '+sub);await click(p,'#top [data-a="back"]');
 }
 await click(p,'#main [data-v="profile"]');await click(p,'[data-a="editProfile"]');await p.locator('#profileName').fill('Sample name');
 await p.keyboard.press('Escape');await hide(p);
}
async function checkReader(p,theme,baseline){
 const paper=theme==='dark'?2:0;
 await p.goto(asset('reader-panel.html'));await setReader(p,paper);
 const newBlur=await blurSnapshot(p,panelBlur);
 assert(newBlur.every(([filter,mask,,height,pointer])=>filter.startsWith('blur(')&&mask.startsWith('linear-gradient(')&&parseFloat(height)>0&&pointer==='none'));
 await p.waitForFunction(()=>getComputedStyle(document.querySelector('.edge-top-soft')).opacity==='0'&&+getComputedStyle(document.querySelector('.edge-bottom-soft')).opacity>0);
 await p.locator('#content').evaluate(e=>e.scrollTop=e.scrollHeight);
 await p.waitForFunction(()=>getComputedStyle(document.querySelector('.edge-bottom-soft')).opacity==='0');
 await p.evaluate(()=>window.setReaderState({...window.fixture,progressiveBlur:false}));
 await p.waitForFunction(()=>[...document.querySelectorAll('.scroll-edge')].every(e=>getComputedStyle(e).opacity==='0'));
 await setReader(p,paper); await p.locator('#content').evaluate(e=>e.scrollTop=0);
 await shot(p,'after-'+theme+'-contents');
 await p.evaluate(()=>window.setReaderState({...window.fixture,page:44,total:1153,percent:3}));
 assert.equal(await p.locator('.progress-page-count').textContent(),'44 of 1,153 pages');
 assert.equal(await p.locator('#pinned .pct').textContent(),'3%');
 const pageSlider=p.getByRole('slider',{name:'Reading progress'});assert.equal(await pageSlider.getAttribute('aria-valuenow'),'44');
 await pageSlider.focus();await pageSlider.press('ArrowRight');await pageSlider.press('End');
 assert(await p.evaluate(()=>window.bridge.some(([k,v])=>k==='jump'&&v==='45')&&window.bridge.some(([k,v])=>k==='jump'&&v==='1153'))); assert.notEqual(await p.locator('.chapter-list').evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)');
 for(const sel of ['[data-searchbook]','[data-newnote]','[data-opennote]','[data-mark]'])await click(p,sel);
 assert(await p.evaluate(()=>['searchBook','newNote','openNote','openMark'].every(a=>window.bridge.some(([k])=>k===a))));
 assert.equal(await p.getByText(/key passages|narration/i).count(),0);
 const scroll=p.locator('#content');
 await scroll.evaluate(e=>e.scrollTop=211);
 await p.waitForFunction(()=>document.querySelector('.scroll-shell').classList.contains('blur-top'));
 await p.evaluate(()=>window.setReaderState({...window.fixture,page:11}));assert.equal(await scroll.evaluate(e=>e.scrollTop),211);
 await p.evaluate(()=>window.setReaderState({...window.fixture,session:3}));assert.equal(await scroll.evaluate(e=>e.scrollTop),0);
 await p.evaluate(()=>window.setReaderState({...window.fixture,panel:'tools',session:4}));
 assert(await p.getByRole('group',{name:'Reading appearance'}).isVisible());
 assert.equal(await p.getByText('Typography',{exact:true}).count(),0);
 await p.evaluate(()=>{window.setReaderState({...window.fixture,panel:'contents',session:4});window.setReaderState({...window.fixture,panel:'tools',session:4});});
 await p.waitForFunction(()=>document.querySelector('.panel').dataset.mode==='tools');
 await p.waitForFunction(()=>!document.getAnimations().some(a=>a.playState==='running'&&(a.animationName||'').startsWith('reader-tab-')));
 assert.equal(await p.locator('#readerEffect, .sample').count(),0);
 const slider=p.locator('input[data-slider="font"]');await slider.focus();await slider.press('ArrowRight');
 assert(await p.evaluate(()=>window.bridge.some(([k,v])=>k==='font'&&+v>16)));
 await p.evaluate(()=>{const slider=document.querySelector('input[data-slider="margin"]');slider.value='32';slider.dispatchEvent(new Event('input',{bubbles:true}));});
 await p.waitForFunction(()=>window.bridge.some(([k,v])=>k==='previewMargin'&&v==='32'));
 await p.evaluate(()=>{const slider=document.querySelector('input[data-slider="margin"]');slider.dispatchEvent(new Event('change',{bubbles:true}));});
 assert(await p.evaluate(()=>window.bridge.some(([k,v])=>k==='margin'&&v==='32')));
 const more=p.getByRole('button',{name:'More settings'});
 await more.click();
 assert.equal(await p.getByRole('button',{name:'Less settings'}).getAttribute('aria-expanded'),'true');
 const toolsBlur=await blurSnapshot(p,panelBlur);
 assert.deepEqual(toolsBlur.map(row=>row.slice(0,2)),newBlur.map(row=>row.slice(0,2)),'Tools must retain the same progressive blur layers as Contents');
 const sw=p.getByRole('switch',{name:'Page-turn animation'});
 await sw.click();assert.equal(await sw.getAttribute('aria-checked'),'true');await sw.click();assert.equal(await sw.getAttribute('aria-checked'),'false');
 await p.getByRole('switch',{name:'Paper texture'}).click();
 assert(await p.evaluate(()=>window.bridge.some(([k])=>k==='paperTexture')));
 await p.getByRole('button',{name:'Less settings'}).click();
 assert.equal(await p.getByRole('button',{name:'More settings'}).getAttribute('aria-expanded'),'false');
 await scroll.evaluate(e=>e.scrollTop=0);
 await shot(p,'after-'+theme+'-tools');
 for(const value of [paper===2?0:2,paper,paper===2?0:2,paper]){
  await click(p,'[data-paper="'+value+'"]');await p.evaluate(v=>window.confirmReaderPaper(v),value);
  assert.equal(await p.locator('html').getAttribute('data-paper'),String(value));
 }
 await p.setViewportSize({width:320,height:620});await p.evaluate(()=>window.setReaderState({...window.fixture,panel:'tools',session:5,reduceMotion:true}));
 assert(await p.locator('.panel').evaluate(e=>e.classList.contains('reduce-motion')));
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
 await p.setViewportSize({width:369,height:575});
 await p.evaluate(()=>window.setReaderState({...window.fixture,panel:'tools',session:6,reduceMotion:true}));
 const compact=p.getByRole('button',{name:'More settings'});
 const fontBox=await p.getByRole('slider',{name:'Text size'}).boundingBox();
 const moreBox=await compact.boundingBox();
 assert(fontBox.y+fontBox.height<moreBox.y&&moreBox.y+moreBox.height<=575,'Text size and More Settings must both fit in the restored full-height sheet');
 await shot(p,'full-height-'+theme+'-tools');
 await p.setViewportSize(viewport);
}
async function checkPageMotion(p){
 await p.goto('about:blank');
 await p.setContent('<div id="soul-pages" data-page-width="360" data-page-margin="20" style="position:absolute;left:20px;width:360px;height:600px"></div>');
 await p.addScriptTag({path:project+'/app/src/main/assets/reader-format.js'});
 await p.evaluate(()=>{
  document.getElementById('soul-pages').innerHTML='<p>PRINCIPLE</p><p id="chapter-one">1</p><h2>Take 100% Responsibility for Your Life</h2><hr><blockquote id="opening" style="border-top:3px solid white"><span>__________</span><br>Sample opening <em>text</em>.</blockquote><p>JIM ROHN</p><h3>America’s foremost business philosopher</h3><h3 id="normal">Another subheading</h3>';
  window.soulFormatChapterLabels(document.getElementById('soul-pages'));
  window.soulCleanChapterRule(document.getElementById('soul-pages'));
 });
 assert.equal(await p.locator('.soul-compact-label').textContent(),'PRINCIPLE 1');
 assert.equal(await p.locator('#chapter-one.soul-joined-number').count(),1);
 assert.equal(await p.locator('.soul-chapter-heading').count(),1);
 assert.equal(await p.locator('.soul-chapter-rule').count(),2);
 assert.equal(await p.locator('#opening.soul-suppress-rule em').textContent(),'text');
 assert.equal(await p.locator('.soul-credit').textContent(),'JIM ROHN');
 assert.equal(await p.locator('.soul-credential').textContent(),'America’s foremost business philosopher');
 assert.equal(await p.locator('#normal').getAttribute('class'),null);

 const samples=await p.evaluate(async()=>{
   const page=document.getElementById('soul-pages'),range=document.createRange();range.selectNodeContents(document.querySelector('#opening em'));
   const before=range.getBoundingClientRect(),frames=[];
   window.soulTurnPage(1,true);
   for(let i=0;i<6;i++){
    await new Promise(resolve=>requestAnimationFrame(resolve));
    const r=range.getBoundingClientRect(),x=page.getBoundingClientRect().left;
    frames.push({dx:x,w:r.width,h:r.height,grid:x*devicePixelRatio,transform:getComputedStyle(page).transform,scale:getComputedStyle(page).scale});
   }
   window.soulTurnPage(0,true);
   return {before:[before.width,before.height],frames};
 });
 assert(samples.frames.some(x=>x.dx<20&&x.dx>-340),'Sampled frames should show a turn in progress');
 assert(samples.frames.every(f=>Math.abs(f.w-samples.before[0])<.02&&Math.abs(f.h-samples.before[1])<.02&&Math.abs(f.grid-Math.round(f.grid))<.02&&f.transform==='none'&&f.scale==='none'),'Text geometry and physical-pixel alignment changed during the page turn');
 await p.evaluate(()=>window.soulTurnPage(0,true));
 await p.waitForFunction(()=>{const x=document.querySelector('#soul-pages');return !x.style.translate&&x.getBoundingClientRect().left===20;});
 await p.evaluate(()=>window.soulDragPage(-0.35));
 await p.waitForFunction(()=>Math.abs(document.querySelector('#soul-pages').getBoundingClientRect().left+106)<1);
 await p.evaluate(()=>window.soulTurnPage(1,false));
 assert.equal(await p.locator('#soul-pages').evaluate(x=>x.getBoundingClientRect().left),-340);
}
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{}),args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport,deviceScaleFactor:2,isMobile:true,hasTouch:true});
  page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{window.bridge=[];window.Native={action:(...a)=>window.bridge.push(a)};window.ReaderUI={action:(...a)=>window.bridge.push(a)};});
  for(const theme of ['light','dark']){
   console.log('Comparing '+theme+' V3 surfaces, library, scan states, rapid navigation and reader');
   const baseline=process.env.SOUL_V3_BASELINE?await recordBaseline(page,theme):null;
   await checkLibrary(page,theme,baseline);await checkReader(page,theme,baseline);
  }
  await checkPageMotion(page);
  assert.deepEqual(errors,[]);console.log('V3 UI, scan-state bridge, motion continuity and blur regression checks passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
