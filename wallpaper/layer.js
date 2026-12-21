(async function inkLayer(openSettings) {
  'use strict';
  if (window!==window.top || location.protocol!=='app:' || location.host!=='-' || location.pathname!=='/index.html') return 'wrong-page';
  if(!document.body || (openSettings&&(document.visibilityState!=='visible'||innerWidth<350||innerHeight<325)) || !document.querySelector('#root, #app, [data-codex-window-type], main')) return 'waiting';
  const tag='inkmeter-wallpaper-v2',key=Symbol.for('inkmeter.layer.v2');
  const old=document.getElementById(tag);
  if(old && (window[key]?.backgroundReady===3 || old===document.activeElement)){
    if(openSettings)old.dispatchEvent(new Event('ink-open'));
    return 'ready';
  }
  window[key]?.stop?.();
  // Pre-2.0 windows have a captured shortcut with no removal API. Keep the
  // legacy host intact until the window closes and expose a second shortcut.
  if(old?.isConnected)old.id='inkmeter-wallpaper-legacy';
  const legacy=!!document.getElementById('inkmeter-wallpaper-legacy');
  const host=document.createElement('div');
  host.id=tag;
  const shadow=host.attachShadow({mode:'closed'});
  const sheet=new CSSStyleSheet();
  sheet.replaceSync(__CSS__);
  shadow.adoptedStyleSheets=[sheet];
  const tpl=document.createElement('template');
  tpl.innerHTML=__MARKUP__;
  shadow.append(tpl.content);
  const $=s=>shadow.querySelector(s);
  const thumb=document.createElement('img');
  thumb.alt='';thumb.id='preview';thumb.hidden=true;
  $('#drop').prepend(thumb);
  const panel=$('dialog'), fade=$('#fade'), preview=$('#preview'), choose=$('#choose'),
    file=$('#file'), msg=$('#message'), save=$('#save'), remove=$('#remove'), drop=$('#drop');
  const regions=[...shadow.querySelectorAll('input[name=region]')],gradient=$('#gradient');
  const backdrop=document.createElement('img');
  backdrop.alt='';backdrop.draggable=false;backdrop.setAttribute('aria-hidden','true');
  backdrop.style.cssText='position:fixed!important;inset:0!important;display:none;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;object-fit:cover!important;object-position:center!important;pointer-events:none!important;user-select:none!important;z-index:2147483550!important;';

  const dark=matchMedia('(prefers-color-scheme:dark)');
  const restricted=matchMedia('(prefers-contrast:more), (forced-colors:active), (prefers-reduced-transparency:reduce)');
  const defaults={fade:65,blob:null,region:'top',gradient:true,mono:false};
  let saved={...defaults}, draft={...saved}, url='', current=null, seq=0, waiting=false, volatile=false;
  const clientLanguage=__CLIENT_LANGUAGE__;
  let lang=clientLanguage(),zh=lang==='zh-CN',lastMessage='';
  const en={
    '当前客户端限制了图片显示。请移除背景或使用原生主题。':'This client cannot display the image. Remove it or use the native theme.',
    '系统已启用减少透明度或高对比度，背景会暂时隐藏。':'Your system contrast or transparency preference hides the background.',
    '无法使用本地存储，调整仅在本次窗口有效。':'Local storage is unavailable. Changes apply only to this window.',
    '请选择 JPG、PNG 或 WebP 图片。':'Choose a JPG, PNG or WebP file.',
    '图片超过 24 MB，请换一张较小的图片。':'Choose an image smaller than 24 MB.',
    '系统对比度或透明度偏好已暂时隐藏背景。':'The background is hidden by your display preferences.',
    '无法读取这张图片，请换一张。':'Could not read the image. Choose another file.',
    '点“完成”后移除本地背景图片。':'Select Done to remove the saved image.',
    '未能保存图片。请释放本地空间，或按 Esc 撤销更改。':'Could not save the image. Free up space or press Esc to cancel.'
  };
  function message(s=''){
    lastMessage=s;msg.textContent=zh?s:(en[s]||s);msg.hidden=!s;
  }
  function localize(){
    panel.lang=host.lang=lang;
    $('#ink-title').textContent=zh?'背景设置':'Background';
    $('#close').title=zh?'取消更改 (Esc)':'Cancel changes (Esc)';
    $('#close').setAttribute('aria-label',zh?'取消更改':'Cancel changes');
    $('legend').textContent=zh?'显示范围':'Show image in';
    regions.forEach((r,i)=>r.nextElementSibling.textContent=(zh?['仅顶部','聊天区','全窗口']:['Top only','Chat','Window'])[i]);
    $('.blend span').textContent=zh?'底部渐隐':'Fade out at bottom';
    $('label[for=fade]').textContent=zh?'图片透明度':'Image transparency';
    $('#scale').firstElementChild.textContent=zh?'更清晰':'More visible';
    $('#scale').lastElementChild.textContent=zh?'完全透明':'Transparent';
    remove.textContent=zh?'移除背景':'Remove image';
    save.textContent=zh?'完成':'Done';
    message(lastMessage);
  }
  let nav=null;
  function refreshLanguage(){
    const next=clientLanguage();
    if(lang===next)return;
    lang=next;zh=lang==='zh-CN';localize();paint();
    window.dispatchEvent(new Event('inkmeter-language'));
  }
  const languageWatch=new MutationObserver(()=>refreshLanguage());
  const navWatch=new MutationObserver(list=>{
    if(list.some(r=>(r.target.parentElement?.closest('[data-sidebar-destination]')||r.target.closest?.('[data-sidebar-destination]')||
      Array.from(r.addedNodes).some(n=>n.matches?.('[data-sidebar-destination]')))))refreshLanguage();
  });
  function bindLanguage(){
    const current=document.querySelector('[data-sidebar-navigation-root]');
    if(nav!==current){
      navWatch.disconnect();nav=current;
      if(nav)navWatch.observe(nav,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['aria-label']});
    }
    refreshLanguage();
  }
  for(const e of [document.documentElement,document.body,document.querySelector('#root,#app,[data-codex-window-type]')]){
    if(e)languageWatch.observe(e,{attributes:true,attributeFilter:['lang','data-locale']});
  }
  localize();

  const paper=new CSSStyleSheet();

  // Each native surface clips its own non-interactive slice of the same image.
  // Never apply opacity, masks or a filter to an ancestor of actual controls.
  const menu='[data-app-shell-frame][data-app-shell-application-menu-bar="true"] > :is(.h-toolbar-sm,[class*="header-tint"][class*="app-region"])';
  const title='[data-app-shell-titlebar],[data-window-titlebar]';
  const rail='.app-shell-left-panel:not([data-app-shell-floating-left-panel],[data-app-shell-floating-left-panel] *)';
  const main='[data-app-shell-main-surface="default"]';
  const bars=[menu,title,'[data-app-shell-header-toolbar]'].join(',');
  const surfaces=[bars,rail,main,'[data-app-shell-frame]','[data-app-shell-workspace-row]'].join(',');
  const tiles=new Map();
  let frame=0,source='',watching=false;
  const bounds=new ResizeObserver(queueArt);
  const shell=new MutationObserver(records=>{
    if([...tiles.keys()].some(n=>!n.isConnected) || records.some(r=>
      r.type==='attributes' || [...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&
        !n.matches('[data-ink-tile]')&&(n.matches(surfaces)||n.querySelector(surfaces))))){observeArt();queueArt();}
  });
  function queueArt(){
    if(watching&&!frame)frame=requestAnimationFrame(layoutArt);
  }
  function release(node,tile){
    tile.remove();tiles.delete(node);
    node.removeAttribute('data-ink-ground');
  }
  function clearArt(){
    watching=false;cancelAnimationFrame(frame);frame=0;
    bounds.disconnect();shell.disconnect();
    for(const [node,tile] of tiles)release(node,tile);
    if(source){source='';paper.replaceSync('');}
  }
  function coverage(){
    const visible=sel=>[...document.querySelectorAll(sel)].some(n=>n.getBoundingClientRect().width>0&&n.getBoundingClientRect().height>0);
    return {menu:+visible(menu),bar:+visible(title),rail:+visible(rail),chat:+visible(main)};
  }
  function layoutArt(){
    frame=0;
    if(!watching)return;
    const chat=draft.region==='chat',top=draft.region==='top';
    const items=[];
    let end=0;
    for(const node of document.querySelectorAll(surfaces)){
      const r=node.getBoundingClientRect();
      if(r.width<1||r.height<1||r.bottom<=0||r.right<=0||r.top>=innerHeight||r.left>=innerWidth)continue;
      if(node.matches(bars)&&r.top<150&&r.bottom<=Math.min(210,innerHeight/2))end=Math.max(end,r.bottom);
      if(node.matches(main)?top:(chat||!node.matches([menu,title,rail].join(','))))continue;
      items.push({node,r,x:r.left+node.clientLeft,y:r.top+node.clientTop,static:getComputedStyle(node).position==='static'});
    }
    // Limit the fade to the actual combined menu and toolbar, even when zoomed.
    const height=top?end:innerHeight;
    const keep=new Set();
    for(const {node,r,x,y,static:isStatic} of items){
      if(y>=height||r.bottom<=0)continue;
      keep.add(node);
      let tile=tiles.get(node);
      if(!tile){
        tile=document.createElement('div');tile.inert=true;
        tile.setAttribute('aria-hidden','true');tile.setAttribute('data-ink-tile','');
        tile.append(document.createElement('div'));
        node.setAttribute('data-ink-ground',isStatic?'relative':'positioned');
        node.append(tile);tiles.set(node,tile);
      }
      const layer=tile.firstElementChild.style;
      layer.left=-x+'px';layer.top=-y+'px';layer.height=height+'px';
      layer.opacity=String(1-draft.fade/100);
      layer.maskImage=draft.gradient?'linear-gradient(black 28%, transparent)':'none';
      layer.filter=draft.mono?'grayscale(1)':'none';
    }
    for(const [node,tile] of tiles)if(!keep.has(node))release(node,tile);
    window.dispatchEvent(new Event('inkmeter-backdrop'));
  }
  function observeArt(){
    bounds.disconnect();
    for(const node of document.querySelectorAll(surfaces))bounds.observe(node);
  }
  function renderArt(live){
    if(!live){if(watching)clearArt();return;}
    if(!watching){
      watching=true;
      shell.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-app-shell-application-menu-bar','data-app-shell-sidebar-open']});
      observeArt();
    }
    if(source!==backdrop.src){
      source=backdrop.src;
      paper.replaceSync(
        // Electron uses unclipped drag rectangles even for pointer-transparent
        // children. Reset both drag and no-drag on the viewport-sized artwork.
        '[data-ink-tile],[data-ink-tile]>div{-webkit-app-region:initial!important;app-region:initial!important}'+
        '[data-ink-ground]{isolation:isolate!important}'+
        '[data-ink-ground="relative"]{position:relative!important}'+
        '[data-ink-tile]{position:absolute!important;inset:0!important;z-index:-1!important;overflow:clip!important;contain:strict!important;pointer-events:none!important}'+
        '[data-ink-tile]>div{position:absolute!important;width:100vw!important;pointer-events:none!important;'+
        'background:center center / cover no-repeat url('+JSON.stringify(source)+')!important}');
    }
    // Chromium suspends animation frames for a minimized desktop window.
    if(document.visibilityState!=='visible'){
      cancelAnimationFrame(frame);layoutArt();
    }else queueArt();
  }


  function theme(){
    const root=document.documentElement;
    const name=root.getAttribute('data-ink-glass')||root.getAttribute('data-theme')||root.getAttribute('data-color-scheme')||root.style.colorScheme||'';
    const color=[document.body,root,document.querySelector('#root')].filter(Boolean)
      .map(x=>getComputedStyle(x).backgroundColor).find(x=>/^rgb\(/.test(x));
    const rgb=color?.match(/\d+/g)?.map(Number);
    const isDark=root.classList.contains('dark')||name==='dark'||(name!=='light'&&!root.classList.contains('light')&&
      (rgb?(rgb[0]*.213+rgb[1]*.715+rgb[2]*.072<135):dark.matches));
    host.toggleAttribute('data-dark',isDark);
    backdrop.style.mixBlendMode=isDark?'lighten':'darken';
    const live=!!(!restricted.matches && current && draft.fade<100 && backdrop.src);
    renderArt(live);
    host.toggleAttribute('data-has-image',live);
    backdrop.style.display='none';
    preview.style.filter=draft.mono?'grayscale(1)':'none';
    preview.style.opacity=String(1-draft.fade/100);
    preview.style.maskImage=draft.gradient?'linear-gradient(black 28%, transparent)':'none';
  }
  backdrop.onerror=()=>{
    if(!current)return;
    if(backdrop.getAttribute('src')?.startsWith('blob:')){
      const previous=current,reader=new FileReader();
      reader.onload=()=>{if(current===previous){backdrop.src=reader.result;preview.src=reader.result;theme();}};
      reader.readAsDataURL(current);
    }else if(backdrop.hasAttribute('src')){
      message('当前客户端限制了图片显示。请移除背景或使用原生主题。');
    }
  };
  function paint() {
    if(current!==draft.blob) {
      const old=url;current=draft.blob;
      url=current?URL.createObjectURL(current):'';
      if(url){preview.src=url;backdrop.src=url;}
      else {preview.removeAttribute('src');backdrop.removeAttribute('src');}
      if(old)URL.revokeObjectURL(old);
    }
    preview.hidden=!current;
    choose.querySelector('span').textContent=zh?(current?'更换图片':'选择图片'):(current?'Replace image':'Choose image');
    const shortcut=legacy?'Ctrl + Alt + Shift + B':'Ctrl + Alt + B';
    $('#caption').textContent=zh?(current?'按 '+shortcut+' 随时调整背景':'可拖入 JPG、PNG 或 WebP 图片，仅保存在本机'):
      (current?'Press '+shortcut+' to change your background.':'Drop a JPG, PNG or WebP here. Stored locally.');
    for(const r of regions)r.checked=r.value===draft.region;
    gradient.checked=draft.gradient;
    remove.disabled=!current||waiting;
    fade.value=String(draft.fade);$('#value').textContent=draft.fade+'%';
    fade.setAttribute('aria-valuetext',draft.fade+(zh?'% 透明':'% transparent'));
    backdrop.style.opacity=String((100-draft.fade)/100);
    theme();
  }
  function storage(value) {
    return new Promise((resolve,reject)=>{
      let req;
      try{req=indexedDB.open('inkmeter-local-wallpaper-v1',1);}catch(e){reject(e);return;}
      req.onupgradeneeded=()=>req.result.createObjectStore('settings');
      req.onerror=req.onblocked=()=>reject(new Error('storage unavailable'));
      req.onsuccess=()=>{
        const db=req.result;
        try{
          const tx=db.transaction('settings',value===undefined?'readonly':'readwrite');
          const store=tx.objectStore('settings');
          const op=value===undefined?store.get('image'):value.blob?store.put(value,'image'):store.delete('image');
          tx.oncomplete=()=>{db.close();resolve(op.result)};
          tx.onabort=tx.onerror=()=>{db.close();reject(new Error('storage write failed'));};
        }catch(e){db.close();reject(e);}
      };
    });
  }
  // If the client's IndexedDB cannot open, keep only the explicitly chosen
  // wallpaper in a separate, origin-local slot. Never touch another database.
  const alternate='inkmeter.wallpaper.backup.v1';
  let usingAlternate=false;
  function fromLocal(value){
    if(!value)return;
    const row=JSON.parse(value);
    if(row?.removed===true)return {...defaults};
    if(typeof row?.data!=='string'||row.data.length>5242880)return;
    const comma=row.data.indexOf(','),header=row.data.slice(0,comma);
    const match=/^data:(image\/(?:png|webp|jpeg));base64$/.exec(header);
    if(!match)return;
    const binary=atob(row.data.slice(comma+1));
    const bytes=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    const blob=new Blob([bytes],{type:match[1]});
    return {blob,fade:row.fade,region:row.region,gradient:row.gradient,mono:row.mono,recovered:row.recovered===true};
  }
  async function persist(value){
    if(!usingAlternate){
      try{
        await storage(value);
        try{localStorage.removeItem(alternate)}catch{}
        return;
      }catch{usingAlternate=true;}
    }
    if(!value.blob){
      localStorage.setItem(alternate,JSON.stringify({removed:true}));
      return;
    }
    const {blob,fade,region,gradient,mono}=value;
    const data=await new Promise((ok,no)=>{
      const reader=new FileReader();
      reader.onload=()=>ok(reader.result);reader.onerror=()=>no(reader.error);
      reader.readAsDataURL(blob);
    });
    localStorage.setItem(alternate,JSON.stringify({data,fade,region,gradient,mono}));
  }
  async function readSettings(){
    let backup;
    try{backup=fromLocal(localStorage.getItem(alternate))}catch{}
    let timer;
    try{
      const primary=await Promise.race([storage(),new Promise((_,fail)=>{timer=setTimeout(()=>fail(Error('timeout')),3000)})]);
      // An explicitly saved fallback wins over an older copy. A recovered
      // picture is only a suggestion if the original settings become available.
      return backup&&!backup.recovered?backup:primary||backup;
    }catch{
      usingAlternate=true;
      try{localStorage.getItem(alternate)}catch{volatile=true}
      return backup;
    }finally{clearTimeout(timer)}
  }
  function show(){
    if(panel.open)return;
    bindLanguage();
    save.disabled=false;
    draft={...saved};paint();
    message(restricted.matches?'系统已启用减少透明度或高对比度，背景会暂时隐藏。':volatile?'无法使用本地存储，调整仅在本次窗口有效。':'');
    panel.showModal();
    window[Symbol.for('inkmeter.glass.v1')]?.localPopover?.(panel);
  }
  function cancel(){
    if(waiting)return;
    ++seq;draft={...saved};paint();panel.close();
  }
  async function pick(f){
    if(!f||waiting)return;
    message();
    if(!['image/jpeg','image/png','image/webp'].includes(f.type))return message('请选择 JPG、PNG 或 WebP 图片。');
    if(f.size>24*1024*1024)return message('图片超过 24 MB，请换一张较小的图片。');
    const ticket=++seq;save.disabled=true;
    let bitmap;
    try{
      bitmap=await createImageBitmap(f);
      if(ticket!==seq || !panel.open)return;
      const scale=Math.min(1,2880/Math.max(bitmap.width,bitmap.height));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.91));
      canvas.width=canvas.height=1;
      if(!blob)throw new Error();
      if(ticket!==seq || !panel.open)return;
      draft={...draft,blob};paint();
      if(restricted.matches)message('系统对比度或透明度偏好已暂时隐藏背景。');
    }catch{if(ticket===seq)message('无法读取这张图片，请换一张。');}
    finally{bitmap?.close();if(ticket===seq||!panel.open)save.disabled=false;}
  }
  choose.onclick=()=>file.click();
  file.onchange=()=>{const f=file.files[0];file.value='';pick(f);};
  for(const k of ['dragenter','dragover','dragleave','drop']) drop.addEventListener(k,e=>{
    e.preventDefault();e.stopPropagation();drop.classList.toggle('drag',k==='dragenter'||k==='dragover');
    if(k==='drop')pick(e.dataTransfer.files[0]);
  });
  for(const r of regions)r.onchange=()=>{if(r.checked){draft.region=r.value;paint();}};
  gradient.onchange=()=>{draft.gradient=gradient.checked;paint();};
  fade.oninput=()=>{draft.fade=Number(fade.value);paint();};
  remove.onclick=()=>{seq++;save.disabled=false;draft={...defaults};message('点“完成”后移除本地背景图片。');paint();};
  $('#close').onclick=cancel;
  panel.oncancel=e=>{e.preventDefault();cancel();};
  panel.addEventListener('click',e=>{if(e.target===panel){const r=panel.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)cancel();}});
  save.onclick=async()=>{
    if(waiting)return;
    waiting=true;
    const controls=[save,choose,remove,fade,gradient,...regions];
    controls.forEach(el=>el.disabled=true);
    try{
      if(!volatile)await persist(draft);
      saved={...draft};panel.close();
    }catch{message('未能保存图片。请释放本地空间，或按 Esc 撤销更改。');}
    finally{waiting=false;controls.forEach(el=>el.disabled=false);paint();}
  };
  const events=new AbortController();
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey&&e.altKey&&e.shiftKey===legacy&&!e.metaKey&&e.code==='KeyB'&&!e.repeat){
      e.preventDefault();e.stopImmediatePropagation();panel.open?cancel():show();
    }
  },{capture:true,signal:events.signal});
  window.addEventListener('resize',queueArt,{signal:events.signal});
  document.addEventListener('visibilitychange',queueArt,{signal:events.signal});
  host.addEventListener('ink-open',show);
  dark.addEventListener('change',theme);
  restricted.addEventListener('change',theme);
  const watch=new MutationObserver(theme);
  window[key]={regions:true,hasFallback:true,backgroundReady:3,legacy,coverage,
    stored:()=>({alternate:usingAlternate,saved:!!saved.blob,fade:saved.fade,region:saved.region,gradient:saved.gradient}),
    language:()=>lang,bindLanguage,stop(){
    clearArt();
    languageWatch.disconnect();navWatch.disconnect();
    ++seq;events.abort();watch.disconnect();dark.removeEventListener('change',theme);
    restricted.removeEventListener('change',theme);
    if(panel.open)panel.close();
    host.remove();backdrop.remove();if(url)URL.revokeObjectURL(url);
    document.adoptedStyleSheets=document.adoptedStyleSheets.filter(s=>s!==paper);
    delete window[key];
  }};
  bindLanguage();
  document.body.append(backdrop,host);
  document.adoptedStyleSheets=[...document.adoptedStyleSheets,paper];
  watch.observe(document.documentElement,{attributes:true,attributeFilter:['class','data-theme','data-color-scheme','style','data-ink-glass']});
  try{
    const config=await readSettings();
    if(config?.blob instanceof Blob && /^image\/(png|jpeg|webp)$/.test(config.blob.type) &&
       config.blob.size<36*1024*1024 && Number.isInteger(config.fade) && config.fade>=0 && config.fade<=100)
      saved={blob:config.blob,fade:config.fade,mono:config.mono===true,
        region:regions.some(el=>el.value===config.region)?config.region:'chat',gradient:config.gradient===true};
  }catch{volatile=true;}
  draft={...saved};paint();
  if(openSettings)show();
  if(saved.blob)await backdrop.decode().catch(()=>{});
  return 'ready';
})
