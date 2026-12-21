'use strict';
// Optional integration test. This uses an isolated synthetic page, never the desktop app.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {bundle}=require('../wallpaper/attach.cjs');
const html=`<!doctype html><html lang="zh-CN" data-theme="dark"><meta charset=utf-8>
<style>
*{box-sizing:border-box}body{margin:0;font:14px "Segoe UI","Microsoft YaHei UI";background:#181818;color:#f3f3f3}
html[data-theme=light] body{background:#f9f9f9;color:#242424}
.h-toolbar-sm,header{display:flex;align-items:center;height:36px;padding:0 18px;background:var(--lg-strip)}
[data-app-shell-workspace-row]{display:flex;height:calc(100vh - 36px)}
.app-shell-left-panel{width:224px;position:relative;flex:none;padding:14px}
main{flex:1;min-width:0;position:relative}
header{height:46px;position:absolute;inset:0 0 auto;z-index:2}
article{margin:90px 40px}
button{color:inherit;background:none;border:none;padding:0 8px;min-width:28px;height:28px}
form{position:absolute;bottom:24px;left:5%;width:90%;padding:12px;border-radius:19px;background:#8882}
[data-composer-footer-responsive]{height:32px;display:flex;align-items:center;justify-content:space-between}
[data-composer-input-layout]{height:52px}
[data-composer-input-layout=single-line],.overlap{position:absolute;left:46px;right:50px;bottom:12px;height:32px;line-height:32px}
[role=status]{position:absolute;bottom:180px}
</style><body><div id=root><div data-app-shell-frame data-app-shell-application-menu-bar="true">
<div class="h-toolbar-sm">文件　　 编辑　　 视图　　 帮助</div>
<div data-app-shell-workspace-row><aside class=app-shell-left-panel><div data-sidebar-navigation-root><b>Codex</b><p>新聊天</p><p>收藏</p></div></aside>
<main data-app-shell-main-surface="default">
<header data-app-shell-titlebar><strong data-app-shell-header-toolbar>周末计划</strong></header>
<article><h2>步行路线</h2><p>沿着湖岸走到图书馆，再去附近的咖啡店。</p></article>
<aside role=status><p>本轮 614,000 Token · 输入 610,000 · 输出 4,000 · 缓存 50.0% · 正文 50.1 tok/s · 会话 3,200,000 · 今日 18,500,000</p></aside>
<form data-composer-surface-variant="default" data-composer-layout="multiline">
<div data-composer-input-layout="multiline"><div class=ProseMirror contenteditable=true>和 Codex 一起工作</div></div>
<div data-composer-footer-responsive><div><button type=button>＋</button></div><button type=button>发送</button></div>
</form></main></div></div></div></body></html>`;
const mock=mode=>bundle(mode,'26.1.0').replaceAll("location.protocol!=='app:'","location.protocol!=='https:'").replaceAll("location.host!=='-'","location.host!=='inkmeter.invalid'").replaceAll("attachShadow({mode:'closed'})","attachShadow({mode:'open'})");
let chromium,PNG;
try{chromium=require('playwright').chromium;PNG=require('pngjs').PNG}catch{}
const edge=process.env.EDGE||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
test('question layout and local wallpaper controls', {skip:!chromium||!PNG||!fs.existsSync(edge)},async t=>{
 const browser=await chromium.launch({executablePath:edge,headless:true,args:['--disable-background-networking','--disable-component-update']});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1120,height:740},reducedMotion:'reduce',offline:true});
 page.setDefaultTimeout(3500);
 const errors=[],outbound=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{
   if(route.request().url()==='https://inkmeter.invalid/index.html')return route.fulfill({contentType:'text/html',body:html});
   outbound.push(route.request().url());return route.abort();
 });
 await page.goto('https://inkmeter.invalid/index.html');
 const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))));
 const run=async(mode='auto')=>{const ret=await page.evaluate(mock(mode));await settle();return ret;};
 const snap=async(name)=>{
   await settle();
   const data=await page.screenshot({animations:'disabled'});
   if(process.env.INK_TEST_SHOTS)fs.writeFileSync(path.join(process.env.INK_TEST_SHOTS,name+'.png'),data);
   return PNG.sync.read(data);
 };
 const pixel=(p,x,y)=>p.data.readUInt32BE((y*p.width+x)*4);
 assert.equal(await run(),'ready');
 const badge=page.locator('#inkmeter-compact-v1');
 assert.match(await run('status'),/^ready:full/);
 const question=async state=>{
   await page.evaluate(layout=>{
     document.querySelector('form').dataset.composerLayout=layout;
     document.querySelector('[data-composer-input-layout]').dataset.composerInputLayout=layout;
   },state);
   await settle();
 };
 await question('single-line');
 assert.equal(await badge.count(),0);
 await snap('question');
 await question('multiline');
 assert.equal(await badge.count(),1);
 const input=page.locator('form > div').first();
 await input.evaluate(el=>{el.className='overlap';el.removeAttribute('data-composer-input-layout');});
 await settle();
 assert.equal(await badge.count(),0);
 await input.evaluate(el=>{el.className='';el.dataset.composerInputLayout='multiline'});
 await settle();
 assert.equal(await badge.count(),1);
 await page.evaluate(()=>{
   const el=document.createElement('div');el.setAttribute('data-composer-attachments-row','');el.style.height='72px';
   document.querySelector('form').prepend(el);
 });
 await settle();
 assert.equal(await badge.count(),1);
 await page.locator('[data-composer-attachments-row]').evaluate(el=>el.remove());
 // Mirror the opposite inherited Electron drag regions of the two native bars.
 await page.evaluate(()=>{
   document.querySelector('.h-toolbar-sm').style.setProperty('-webkit-app-region','drag');
   document.querySelector('header').style.setProperty('-webkit-app-region','no-drag');
 });
 const assertNativeRegions=async()=>{
   const regions=await page.evaluate(()=>{
     const state=e=>getComputedStyle(e).getPropertyValue('-webkit-app-region');
     return ['.h-toolbar-sm','header'].map(s=>{
       const root=document.querySelector(s);
       return [state(root),...Array.from(root.querySelectorAll('[data-ink-tile],[data-ink-tile]>div'),state)];
     });
   });
   assert.deepEqual(regions,[['drag','none','none'],['no-drag','none','none']]);
 };
 const initial=await snap('before');
 const panel=page.locator('#inkmeter-wallpaper-v2');
 const control=sel=>panel.locator(sel);
 const check=async()=>page.evaluate(mock('wallcheck'));
 const open=async()=>{await page.keyboard.press('Control+Alt+b');await control('dialog').waitFor({state:'visible',timeout:2500})};
 const done=async()=>{await control('#save').click();await control('dialog').waitFor({state:'hidden',timeout:2500});await settle()};
 const change=async n=>control('#fade').evaluate((e,n)=>{e.value=n;e.dispatchEvent(new Event('input'))},n);
 const choose=async(red=202)=>{
   const img=new PNG({width:500,height:230});
   for(let i=0;i<img.data.length;i+=4){
     const x=(i/4)%500,y=Math.floor(i/2000);
     img.data[i]=red;img.data[i+1]=Math.round(x/3);img.data[i+2]=Math.round(y*.95);img.data[i+3]=255;
   }
   await control('#file').setInputFiles({name:'test.png',mimeType:'image/png',buffer:PNG.sync.write(img)});
   await page.waitForFunction(()=>document.querySelector('#inkmeter-wallpaper-v2').shadowRoot.querySelector('#preview').naturalWidth>0);
   await settle();
 };
 await open();assert.equal(await control('[value=top]').isChecked(),true);
 await choose();await change(25);
 await snap('settings');
 await control('#gradient').uncheck();
 await done();
 const upper=await snap('top');
 await assertNativeRegions();
 const status=await check();assert.match(status,/top=1;gradient=0/);assert.match(status,/shown=1;opacity=75/);
 for(const [x,y] of [[700,15],[130,61],[700,61]])assert.notEqual(pixel(initial,x,y),pixel(upper,x,y),'missing upper image '+x+','+y);
 // Composited gradients can vary by one 8-bit dither level.
 for(let i=initial.width*82*4;i<initial.data.length;i++)assert(Math.abs(initial.data[i]-upper.data[i])<=1,'top option affects content below toolbar');
 await open();await control('#gradient').check();await done();
 const fade=await snap('fade');
 assert.notEqual(pixel(fade,800,75),pixel(upper,800,75));
 const diff=(x,y)=>Math.abs((pixel(fade,x,y)>>>24)-(pixel(initial,x,y)>>>24));
 assert(diff(800,80)<diff(800,40));
 await open();await control('[value=window]').check();await change(0);await control('#gradient').uncheck();await done();
 const whole=await snap('whole');
 await assertNativeRegions();
 for(const [x,y] of [[700,15],[130,401],[700,401]])assert.notEqual(pixel(initial,x,y),pixel(whole,x,y));
 await open();await control('[value=chat]').check();await change(56);await choose(45);await done();
 const chat=await snap('chat');
 assert.equal(pixel(initial,130,401),pixel(chat,130,401));
 assert.equal(pixel(initial,700,15),pixel(chat,700,15));
 assert.notEqual(pixel(initial,700,401),pixel(chat,700,401));
 await open();await change(100);await done();
 assert.match(await check(),/shown=0;opacity=0/);
 await open();await change(35);await control('[value=top]').check();await control('#gradient').check();await done();
 await page.reload();assert.equal(await run(),'ready');
 assert.match(await check(),/top=1;gradient=1.*shown=1;opacity=65.*saved=1;fade=35/);
 await page.setViewportSize({width:800,height:635});await settle();
 await page.evaluate(()=>{document.querySelector('header').style.height='58px'});await settle();
 assert.equal(await page.locator('header [data-ink-tile]>div').evaluate(e=>e.style.height),'94px');
 await page.evaluate(()=>{document.documentElement.dataset.theme='light';document.documentElement.lang='en'});await settle();
 await badge.locator('button').click({button:'right'});await settle();
 assert.equal(await control('#ink-title').innerText(),'Background');
 await snap('light');
 await change(99);await control('[value=window]').check();await page.keyboard.press('Escape');await settle();
 assert.match(await check(),/top=1;gradient=1.*shown=1;opacity=65/);
 await page.setViewportSize({width:355,height:340});await open();
 assert(await control('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
 await control('#remove').click();await done();assert.match(await check(),/saved=0/);
 assert.equal(await page.locator('[data-ink-tile],[data-ink-ground]').count(),0);
 // A broken IndexedDB must not lose the choice after a reload.
 await page.addInitScript(()=>Object.defineProperty(window,'indexedDB',{value:{open(){throw Error('offline store')},deleteDatabase:window.indexedDB.deleteDatabase.bind(window.indexedDB)}}));
 await page.reload();assert.equal(await run(),'ready');
 await open();await choose(90);await change(47);await control('[value=top]').check();await done();
 await page.reload();
 await page.evaluate(()=>{
   Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});
   const menu=document.querySelector('.h-toolbar-sm');menu.style.height='36px';
   menu.className='app-region-drag bg-header-tint';
 });
 assert.equal(await run('settings'),'waiting');
 assert.equal(await run(),'ready');
 await page.evaluate(()=>{window.oldMeter=window[Symbol.for('inkmeter.compact.v1')]});
 assert.equal(await run(),'ready');
 assert(await page.evaluate(()=>window.oldMeter===window[Symbol.for('inkmeter.compact.v1')]));
 assert.match(await check(),/menu=1;.*shown=1/);
 await page.evaluate(()=>{delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'))});
 assert.match(await check(),/top=1;gradient=1.*shown=1;opacity=53.*database=3;saved=1;fade=47/);
 await open();await control('#remove').click();await done();
 await page.reload();assert.equal(await run(),'ready');assert.match(await check(),/shown=0;.*saved=0/);
 await page.evaluate(()=>document.documentElement.dataset.theme='dark');
 await page.setViewportSize({width:1120,height:740});
 await page.evaluate(()=>{window[Symbol.for('inkmeter.layer.v2')].stop();const el=document.createElement('div');el.id='inkmeter-wallpaper-v2';document.body.append(el)});
 assert.equal(await run(),'ready');
 await page.keyboard.press('Control+Alt+Shift+b');assert(await control('dialog').isVisible());
 await page.keyboard.press('Escape');
 assert.equal(await run('cleanup'),'ready:clean');
 assert.equal(await page.evaluate(()=>localStorage.getItem('inkmeter.wallpaper.backup.v1')),null);
 assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
});
