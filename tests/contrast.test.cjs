'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {bundle}=require('../wallpaper/attach.cjs');
let chromium,PNG;
try{chromium=require('playwright').chromium;PNG=require('pngjs').PNG}catch{}
const edge=process.env.EDGE||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const mock=mode=>bundle(mode,'26.1215.5372.0').replaceAll("location.protocol!=='app:'","location.protocol!=='https:'").replaceAll("location.host!=='-'","location.host!=='inkmeter.invalid'").replaceAll("attachShadow({mode:'closed'})","attachShadow({mode:'open'})");
const html=`<!doctype html><html lang=zh-CN data-theme=dark><meta charset=utf-8>
<style>
*{box-sizing:border-box}body{margin:0;background:#19191b;color:#fff;font:16px/1.55 "Segoe UI","Microsoft YaHei UI",sans-serif}
main{position:relative;height:100vh;background:#19191b}
img{position:absolute;left:0;top:0;width:48%;height:100%;display:block}
form{position:absolute;inset:auto 24px 32px 24px;border-radius:24px;transform:translateZ(0);padding:16px 18px 12px;overflow:auto;will-change:transform}
[data-composer-body]{z-index:10;position:relative;will-change:opacity}
[data-composer-footer-responsive]{position:relative;container-type:inline-size}
[data-composer-input-layout]{mask-image:linear-gradient(black,black);overflow:auto;contain:layout;min-height:64px}
.ProseMirror{outline:none;position:relative}p{position:relative;margin:0}
.row{display:flex;align-items:center;justify-content:space-between}
button{height:32px;width:32px;border:0;background:#777;border-radius:50%;color:white}
</style><body><div id=root data-app-shell-frame><main data-app-shell-main-surface="default">
<img alt="">
<aside role=status><p>本轮 614,000 Token · 输入 610,000 · 输出 4,000 · 缓存 50.0% · 正文 50.1 tok/s · 会话 3,200,000 · 今日 18,500,000</p></aside>
<form data-composer-layout=multiline class="ComposerSurface-preview"><div data-composer-body>
<div data-composer-footer-responsive>
<div data-composer-input-layout=multiline><div class="ProseMirror" data-codex-composer contenteditable=true><p>请把周末的徒步路线整理成一页行程单，标出沿途的观景台和休息点。</p><p>从湖边步道出发，经过木桥和灯塔，日落前回到起点。</p></div></div>
<div class=row><button type=button>+</button><button type=button>↑</button></div>
</div></div></form></main></div></body></html>`;
test('one glass composer adapts over bright images without altering the draft or controls',{skip:!chromium||!PNG||!fs.existsSync(edge)},async t=>{
 const browser=await chromium.launch({executablePath:edge,headless:true,args:['--disable-background-networking','--disable-component-update']});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:736,height:200},offline:true,reducedMotion:'reduce'});
 const errors=[],requests=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>{
   if(r.request().url()==='https://inkmeter.invalid/index.html')return r.fulfill({contentType:'text/html',body:html});
   requests.push(r.request().url());return r.abort();
 });
 await page.goto('https://inkmeter.invalid/index.html');
 const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))));
 const setImage=async color=>{await page.evaluate(async color=>{
   const c=document.createElement('canvas');c.width=360;c.height=300;
   const g=c.getContext('2d');g.fillStyle=color;g.fillRect(0,0,360,300);
   const img=document.querySelector('main > img');img.src=c.toDataURL();await img.decode();
 },color);await settle()};
 await setImage('#fff');
 const draft=page.locator('.ProseMirror');
 const initial=await draft.innerHTML();
 assert.equal(await page.evaluate(mock('auto')),'ready');await settle();
 const snap=async name=>{
   await settle();
   const data=await page.screenshot({animations:'disabled'});
   if(process.env.INK_TEST_SHOTS)fs.writeFileSync(process.env.INK_TEST_SHOTS+'/'+name+'.png',data);
   return PNG.sync.read(data);
 };
 const rangeCount=()=>page.evaluate(()=>CSS.highlights.get('inkmeter-contrast')?.size||0);
 const at=async(s)=>page.locator(s).first().boundingBox();
 const ink=(image,box,left,right,low)=>{
    let count=0;
    for(let y=Math.ceil(box.y)+1;y<Math.floor(box.y+box.height)-1;y++)for(let x=Math.ceil(left);x<right;x++){
      const i=(y*image.width+x)*4;
      if(low?image.data[i]<65:image.data[i]>204)count++;
    }
    return count;
 };
 const p=await at('.ProseMirror p'),m=await at('#inkmeter-compact-v1');
 const first=await snap('adaptive');
 assert.ok(ink(first,p,p.x+4,295,true)>130,'left side must have dark glyphs');
 assert.ok(ink(first,p,408,670,false)>100,'right side must retain white glyphs');
 assert.ok(ink(first,m,m.x,Math.min(300,m.x+m.width),true)>30,'meter must adapt too');
 await setImage('#f0ead8');assert.ok(await rangeCount());
 await page.locator('main > img').evaluate(el=>{el.style.width='28%';window.dispatchEvent(new Event('scroll'))});
 const split=await snap('token-split');
 assert.ok(ink(split,m,m.x,178,true)>30);
 assert.ok(ink(split,m,234,m.x+m.width,false)>15);
 await page.locator('main > img').evaluate(el=>{el.style.width='48%';window.dispatchEvent(new Event('scroll'))});
 await draft.focus();
 await draft.dispatchEvent('compositionstart');await setImage('#141416');
 assert.ok(await rangeCount(),'no restyle during composition');
 await draft.dispatchEvent('compositionend');await settle();
 assert.equal(await rangeCount(),0);
 await setImage('#18181b');assert.equal(await rangeCount(),0);
 await setImage('#fff');
 await page.evaluate(()=>{document.querySelector('main > img').style.top='-410px';window.dispatchEvent(new Event('scroll'))});
 await settle();assert.equal(await rangeCount(),0);
 await page.evaluate(()=>{document.querySelector('main > img').style.top='0';window.dispatchEvent(new Event('scroll'))});
 await settle();assert.ok(await rangeCount());
 await draft.evaluate(n=>{const r=new Range();r.selectNodeContents(n.firstChild);getSelection().removeAllRanges();getSelection().addRange(r)});
 const selected=await page.evaluate(()=>getSelection().toString());
 assert.equal(selected,await page.locator('.ProseMirror p').first().textContent());
 assert.equal(await draft.innerHTML(),initial);
 await page.evaluate(()=>getSelection().removeAllRanges());
 await page.keyboard.press('Control+Alt+g');await settle();assert.equal(await rangeCount(),0);
 await page.keyboard.press('Control+Alt+g');await settle();assert.ok(await rangeCount());
 await page.evaluate(()=>document.documentElement.dataset.theme='light');
 await setImage('#111111');
 assert.ok(await rangeCount(),'white text over a dark photo in light theme');
 await snap('light-theme');
 await setImage('#fff');assert.equal(await rangeCount(),0);
 await page.evaluate(()=>{document.documentElement.dataset.theme='dark';const el=document.createElement('figure');
   el.style.cssText='background-color:ivory;position:absolute;inset:0;margin:0';
   document.querySelector('main > img').replaceWith(el)});
 await settle();assert.ok(await rangeCount(),'plain CSS panels');
 await page.emulateMedia({forcedColors:'active'});await settle();
 assert.equal(await rangeCount(),0);
 await page.emulateMedia({forcedColors:'none'});await settle();
 assert.equal(await page.evaluate(mock('cleanup')),'ready:clean');assert.equal(await rangeCount(),0);
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
});
