(async function inkLayer(openSettings) {
  'use strict';
  if (window!==window.top || location.protocol!=='app:' || location.host!=='-' || location.pathname!=='/index.html') return 'wrong-page';
  if(!document.body || document.visibilityState!=='visible' || innerWidth<350 || innerHeight<325 || !document.querySelector('#root, #app, [data-codex-window-type], main')) return 'waiting';
  const tag='inkmeter-wallpaper-v2';
  if(document.getElementById(tag)){
    if(openSettings) document.getElementById(tag).dispatchEvent(new Event('ink-open'));
    return 'ready';
  }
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
  const backdrop=document.createElement('img');
  backdrop.alt='';backdrop.draggable=false;backdrop.setAttribute('aria-hidden','true');
  backdrop.style.cssText='position:fixed!important;inset:0!important;display:none;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;object-fit:cover!important;object-position:center!important;pointer-events:none!important;user-select:none!important;z-index:2147483550!important;';

  const dark=matchMedia('(prefers-color-scheme:dark)');
  const restricted=matchMedia('(prefers-contrast:more), (forced-colors:active), (prefers-reduced-transparency:reduce)');
  let saved={fade:88,blob:null}, draft={...saved}, url='', current=null, seq=0, waiting=false, volatile=false;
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
    $('#ink-title').textContent=zh?'聊天背景':'Chat background';
    $('#close').title=zh?'取消更改 (Esc)':'Cancel changes (Esc)';
    $('#close').setAttribute('aria-label',zh?'取消更改':'Cancel changes');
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

  let previousRule=null;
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
    const bg=isDark?'32 32 32':'248 248 248';
    const tone='rgb('+bg+' / '+(draft.fade/100)+')';
    // Put the picture underneath the chat. It cannot cover text, uploaded images or the toolbar.
    const source=live?'url('+JSON.stringify(backdrop.src)+')':'none';
    const css=live?'[data-app-shell-main-surface="default"]{background-color:rgb('+bg+')!important;background-image:linear-gradient('+tone+','+tone+'),'+source+'!important;background-position:center!important;background-size:cover!important;background-repeat:no-repeat!important;background-blend-mode:normal,'+(draft.mono?'luminosity':'normal')+'!important}':'';
    if(previousRule!==css){paper.replaceSync(css);previousRule=css;}
    host.toggleAttribute('data-has-image',live);
    backdrop.style.display='none';
    preview.style.filter=draft.mono?'grayscale(1)':'none';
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
    $('#caption').textContent=zh?(current?'按 Ctrl + Alt + B 随时调整背景':'可拖入 JPG、PNG 或 WebP 图片，仅保存在本机'):
      (current?'Press Ctrl + Alt + B to change your background.':'Drop a JPG, PNG or WebP here. Stored locally.');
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
      draft={blob,fade:draft.fade===100?88:draft.fade};paint();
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
  fade.oninput=()=>{draft.fade=Number(fade.value);paint();};
  remove.onclick=()=>{seq++;save.disabled=false;draft={blob:null,fade:88};message('点“完成”后移除本地背景图片。');paint();};
  $('#close').onclick=cancel;
  panel.oncancel=e=>{e.preventDefault();cancel();};
  panel.addEventListener('click',e=>{if(e.target===panel){const r=panel.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)cancel();}});
  save.onclick=async()=>{
    if(waiting)return;
    waiting=true;save.disabled=choose.disabled=remove.disabled=fade.disabled=true;
    try{
      if(!volatile)await storage(draft);
      saved={...draft};panel.close();
    }catch{message('未能保存图片。请释放本地空间，或按 Esc 撤销更改。');}
    finally{waiting=false;choose.disabled=fade.disabled=save.disabled=false;paint();}
  };
  const events=new AbortController();
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey&&e.altKey&&!e.shiftKey&&!e.metaKey&&e.code==='KeyB'&&!e.repeat){
      e.preventDefault();e.stopImmediatePropagation();panel.open?cancel():show();
    }
  },{capture:true,signal:events.signal});
  host.addEventListener('ink-open',show);
  dark.addEventListener('change',theme);
  restricted.addEventListener('change',theme);
  const watch=new MutationObserver(theme);
  const key=Symbol.for('inkmeter.layer.v2');
  window[key]={language:()=>lang,bindLanguage,stop(){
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
    const config=await Promise.race([storage(),new Promise((_,fail)=>setTimeout(()=>fail(Error('timeout')),3000))]);
    if(config?.blob instanceof Blob && /^image\/(png|jpeg|webp)$/.test(config.blob.type) &&
       config.blob.size<36*1024*1024 && Number.isInteger(config.fade) && config.fade>=50 && config.fade<=100)
      saved={blob:config.blob,fade:config.fade,mono:config.mono===true};
  }catch{volatile=true;}
  draft={...saved};paint();
  if(openSettings)show();
  if(saved.blob)await backdrop.decode().catch(()=>{});
  return 'ready';
})
