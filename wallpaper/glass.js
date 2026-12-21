(function inkGlass(action) {
  'use strict';
  if(window!==window.top || location.protocol!=='app:' || location.host!=='-' || location.pathname!=='/index.html')return 'wrong-page';
  if(!document.body || !document.querySelector('#root,#app,[data-codex-window-type],main'))return 'waiting';
  const key=Symbol.for('inkmeter.glass.v1');
  if(action==='glasscheck')return window[key]?.status()||'not-loaded';
  const root=document.documentElement, pref='inkmeter.glass.enabled.v1';
  let preference='';
  try{preference=localStorage.getItem(pref)||''}catch{}
  let solid=preference==='solid',enabled=!solid&&preference!=='off';
  if(action==='glass'||action==='glassoff'){enabled=action==='glass';solid=false;}
  let sampled=action!=='auto'||preference==='manual';
  const sheet=new CSSStyleSheet();
  sheet.replaceSync(__GLASS_CSS__);
  if(!sheet.cssRules.length)return 'unsupported';
  const dark=matchMedia('(prefers-color-scheme: dark)');
  const contrast=matchMedia('(forced-colors: active),(prefers-contrast: more)');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const opaque=matchMedia('(prefers-reduced-transparency: reduce)');
  const events=new AbortController();
  let adaptive=null;
  function scheme(){
    const requested=[root,document.body,document.getElementById('root')].filter(Boolean);
    for(const el of requested){
      const label=el.getAttribute('data-theme')||el.getAttribute('data-color-scheme');
      if(label==='light'||label==='dark')return label;
      if(el.classList.contains('dark'))return 'dark';
      if(el.classList.contains('light'))return 'light';
    }
    const node=document.querySelector('[data-app-shell-main-surface],[data-composer-layout]')||document.body;
    const style=getComputedStyle(node);
    if(['light','dark'].includes(style.colorScheme))return style.colorScheme;
    const rgb=style.color.match(/\d+/g)?.map(Number);
    if(rgb?.length>=3)return rgb[0]*.213+rgb[1]*.715+rgb[2]*.072>145?'dark':'light';
    return dark.matches?'dark':'light';
  }
  function update(){
    if(!canGlide()){halt();dropLight();}
    queueScan();
    if(solid&&!contrast.matches)root.setAttribute('data-ink-solid',scheme());
    else root.removeAttribute('data-ink-solid');
    if(!enabled||contrast.matches){root.removeAttribute('data-ink-glass');return;}
    const next=scheme();
    if(root.getAttribute('data-ink-glass')!==next)root.setAttribute('data-ink-glass',next);
  }
  function remember(){
    try{localStorage.setItem(pref,solid?'solid':enabled?'manual':'off');}catch{}
  }
  function toggle(e){
    if(e.code!=='KeyG'||!e.ctrlKey||!e.altKey||e.shiftKey||e.metaKey||e.repeat||
       e.isComposing||e.defaultPrevented||e.getModifierState('AltGraph'))return;
    e.preventDefault();
    sampled=true;cancelProbe();solid=false;enabled=!enabled;remember();update();
  }
  // Ambient sampling is bounded. A manual choice takes priority over future probes.
  let probe=0,started=null,rate=null;
  function cancelProbe(){
    cancelAnimationFrame(probe);probe=0;started=rate=null;
  }
  function observeFrame(now){
    probe=0;
    if(!enabled||contrast.matches||opaque.matches||document.hidden||!document.hasFocus()){
      started=rate=null;return;
    }
    if(started===null)started=now;
    if(now-started>=1500){
      if(!rate)rate=__INK_FRAME_FACTORY__();
      if(rate(now)){
        solid=true;enabled=false;remember();update();return;
      }
    }
    if(now-started<16500)probe=requestAnimationFrame(observeFrame);
    else sampled=true;
  }
  function arm(){
    if(!sampled&&!probe&&enabled&&!document.hidden&&document.hasFocus())probe=requestAnimationFrame(observeFrame);
  }
  function pauseProbe(){if(!sampled)cancelProbe();}
  window.addEventListener('focus',arm,{signal:events.signal});
  window.addEventListener('blur',pauseProbe,{signal:events.signal});
  document.addEventListener('visibilitychange',()=>document.hidden?pauseProbe():arm(),{signal:events.signal});
  const navSelector='[data-sidebar-navigation-root]';
  // One inert travelling highlight shared by all threads. Navigation never waits for it.
  const trackItem='.sidebar-item,[data-sidebar-cycle-item],[data-sidebar-indicator]';
  const selectedItem='[data-sidebar-active-conversation="true"] .sidebar-item,.sidebar-item[aria-current="page"],.sidebar-item[aria-current="true"],.sidebar-item[data-active="true"]';
  let pendingAck=false,ackTimer=0,rail=null,activeItem=null,intent=null,flight=null,chip=null,intentTime=0;
  const canGlide=()=>enabled&&!document.hidden&&!reduce.matches&&!opaque.matches&&!contrast.matches;
  function releaseChip(){
    clearTimeout(ackTimer);
    if(!pendingAck)return;
    pendingAck=false;
    if(!chip||!flight)return;
    if(flight.playState==='finished'){
      flight.cancel();
      flight=chip.animate([{opacity:.61},{opacity:0}],{duration:120,easing:'ease-out'});
    }
  }
  function halt(){
    clearTimeout(ackTimer);pendingAck=false;
    flight?.cancel();flight=null;intent=null;
    chip?.remove();chip=null;
  }
  function glide(from,to,pressed=false){
    if(!canGlide()||!from?.isConnected||!to?.isConnected||from===to)return;
    const a=flight?.playState==='running'&&chip?.isConnected?chip.getBoundingClientRect():from.getBoundingClientRect();
    const b=to.getBoundingClientRect();
    if(a.width<80||b.width<80||a.height<18||b.height<18||a.height>78||b.height>78||
       b.y<0||b.bottom>innerHeight+1||a.top<0||a.bottom>innerHeight+1||Math.abs(a.left-b.left)>80)return;
    const dx=a.x-b.x+(a.width-b.width)/2,dy=a.y-b.y+(a.height-b.height)/2;
    if(Math.abs(dy)<2)return;
    if(!chip){
      chip=document.createElement('div');
      chip.inert=true;
      chip.setAttribute('aria-hidden','true');
      chip.setAttribute('data-ink-glide','');
      document.body.append(chip);
    }
    clearTimeout(ackTimer);
    flight?.cancel();pendingAck=pressed;
    Object.assign(chip.style,{top:b.top+'px',left:b.left+'px',width:b.width+'px',height:b.height+'px'});
    const elastic=Math.min(.38,.16+Math.abs(dy)/440);
    const pose=(offset,x,y,sx,sy,opacity)=>({offset,opacity,
       transform:'translate3d('+x+'px,'+y+'px,0) scale('+sx+','+sy+')'});
    const sign=Math.sign(dy);
    // No layout reads, style changes or JS work between these keyframes.
    try{
      flight=chip.animate([
        pose(0,dx,dy,a.width/b.width,a.height/b.height,.56),
        pose(.32,dx*.59,dy*.59,.967,1+elastic,.99),
        pose(.70,dx*.035,dy*.035,1.004,1.044,.89),
        pose(.84,0,-sign*1.28,1.0088,.9664,.56),
        pose(1,0,0,1,1,pressed ? .61 : 0)
      ],{duration:150,easing:'cubic-bezier(.29,.19,.27,1)',fill:pressed?'forwards':'none'});
      if(pressed){
        const held=flight;
        // Stay on the intended row while Codex accepts the switch. Never wait on it.
        held.onfinish=()=>{if(flight===held&&!pendingAck)held.cancel()};
        ackTimer=setTimeout(releaseChip,1100);
      }
    }catch{halt()}
  }
  function startGlide(e){
    if(!canGlide()||e.button!==0||!e.isPrimary||e.metaKey||e.shiftKey||e.ctrlKey||e.altKey)return;
    const item=e.target.closest?.(trackItem);
    if(!item||!rail?.contains(item)||item.matches('[aria-disabled=true],:disabled,[aria-haspopup],[aria-expanded],[data-sidebar-project-mode],[data-sidebar-destination]'))return;
    const control=e.target.closest('button,[role=button],input,[contenteditable=true]');
    if(control&&control!==item&&item.contains(control))return;
    const from=activeItem?.isConnected?activeItem:rail.querySelector(selectedItem);
    if(from===item){halt();return;}
    intent=item;intentTime=performance.now();glide(from,item,true);
  }
  const selections=new MutationObserver(records=>{
    if(!enabled||!rail)return;
    if(!records.some(m=>m.target.matches('[data-sidebar-active-conversation],.sidebar-item,[data-sidebar-cycle-item]')||m.attributeName==='data-sidebar-active-conversation'))return;
    const next=rail.querySelector(selectedItem);
    if(!next||next===activeItem)return;
    const prev=activeItem;activeItem=next;dropLight();
    // Pointer input already started motion. Native keyboard and menu navigation use the same path.
    const handled=intent&&performance.now()-intentTime<3200&&(intent===next||intent.contains(next)||next.contains(intent));
    intent=null;
    if(handled){releaseChip();return;}
    releaseChip();
    // Keyboard and programmatic changes may arrive in the middle of a large DOM commit.
    requestAnimationFrame(()=>{if(activeItem===next&&!intent&&rail?.contains(next))glide(prev,next)});
  });
  function bindRail(){
    if(rail?.isConnected)return;
    selections.disconnect();halt();activeItem=null;
    rail=document.querySelector(navSelector);
    window[Symbol.for('inkmeter.layer.v2')]?.bindLanguage?.();
    if(!rail)return;
    activeItem=rail.querySelector(selectedItem);
    selections.observe(rail,{subtree:true,attributes:true,attributeFilter:['aria-current','data-sidebar-active-conversation']});
  }
  const userInput={capture:true,passive:true,signal:events.signal};
  window.addEventListener('pointerdown',startGlide,userInput);
  window.addEventListener('pointercancel',halt,userInput);
  window.addEventListener('dragstart',halt,userInput);
  window.addEventListener('scroll',e=>{if(chip&&e.target?.nodeType&&rail?.contains(e.target))halt()},userInput);
  window.addEventListener('resize',halt,userInput);


  const svgNS='http://www.w3.org/2000/svg';
  const optics=new Map();
  let serial=0, scanId=0, defHost=null;
  const clip=n=>Math.min(1,Math.max(0,n));

  const nodes=(tag,attrs,parent)=>{
    const el=document.createElementNS(svgNS,tag);
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));
    parent.append(el);return el;
  };
  // One continuous backdrop. Red/green move samples along the normal of the
  // rounded perimeter. The zero-slope falloff leaves a flat center and no sharp strip.
  const maps=new Map();
  const radiusFor=(w,h)=>Math.min(w/2,h/2,26);
  function bake(w,h,r,kind){
    if(!CSS.supports('backdrop-filter','url(#x)'))return {};
    const key=[w,h,r,kind].join(':');
    if(maps.has(key))return maps.get(key);
    const ratio=Math.min(1,1024/w,640/h);
    const W=Math.max(1,Math.round(w*ratio)),H=Math.max(1,Math.round(h*ratio));
    const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
    const ctx=canvas.getContext('2d');if(!ctx)return {};
    const map=ctx.createImageData(W,H),data=map.data;
    const bezel=Math.min(18,h*.28,r*.88);
    for(let j=0;j<H;j++)for(let i=0;i<W;i++){
      const at=(j*W+i)*4,x=((i+.5)/W-.5)*w,y=((j+.5)/H-.5)*h;
      const qx=Math.abs(x)-w/2+r,qy=Math.abs(y)-h/2+r;
      const u=Math.max(0,qx),v=Math.max(0,qy),len=Math.sqrt(u*u+v*v);
      const d=r-len-Math.min(0,Math.max(qx,qy));
      const nx=Math.sign(x)*(len?u/len:Number(qx>=qy)),ny=Math.sign(y)*(len?v/len:Number(qy>qx));
      const t=clip(1-Math.max(0,d)/bezel);
      const side=clip((Math.abs(x)-w/2+2.35*r)/(2.35*r));
      const weight=t*t*t*(10+t*(-15+6*t));
            // Strongest near the curved ends. At the inner boundary both slope and offset vanish.
      const curve=side*side*(3-2*side);
      const bend=weight*(.31+.65*curve);
      data[at]=128-Math.round(127*nx*bend);
      data[at+1]=128-Math.round(127*ny*bend);
      data[at+3]=255;
    }
    ctx.putImageData(map,0,0);
    const result={displacement:canvas.toDataURL(),bezel};
    canvas.width=canvas.height=1;
    if(maps.size>=8)maps.delete(maps.keys().next().value);
    maps.set(key,result);return result;
  }

  function definitions(){
    if(!defHost){
      defHost=nodes('svg',{width:0,height:0,'aria-hidden':'true',focusable:'false'},document.body);
      defHost.style.cssText='position:absolute;pointer-events:none;overflow:hidden;width:0;height:0;inset:0 auto auto 0';
    }
    return defHost;
  }

  // One mobile specular reflection per window. Keep the editor and backdrop static.
  let light=null,shard=null,owner=null,tick=0,sample=null,bounds=null,bearing=NaN,target=0,previous=0;
  const traceOK=()=>canGlide()&&CSS.supports('mask-composite','exclude');
  function fadeLight(){
    if(tick)cancelAnimationFrame(tick);
    tick=0;sample=null;bounds=null;previous=0;bearing=NaN;
    light?.removeAttribute('data-bright');
  }
  function dropLight(){
    fadeLight();light?.remove();light=shard=owner=null;
  }
  function followEdge(e){
    if(!e.currentTarget.matches(':focus-within')||e.pointerType!=='mouse'||e.buttons||!traceOK()||e.target.closest?.('[data-composer-attachments-row],[data-composer-attachments-scroll-container],[data-composer-drag-active]')){
      if(owner===e.currentTarget)fadeLight();
      return;
    }
    if(owner!==e.currentTarget||!light?.isConnected){
      dropLight();owner=e.currentTarget;
      light=document.createElement('span');light.setAttribute('data-ink-edge','');
      light.inert=true;light.setAttribute('aria-hidden','true');
      shard=document.createElement('span');light.append(shard);owner.append(light);
    }
    sample={x:e.clientX,y:e.clientY};
    if(!tick)tick=requestAnimationFrame(reflect);
  }
  function reflect(now){
    tick=0;
    if(!owner?.isConnected||!owner.matches(':focus-within')||!light?.isConnected||!traceOK())return dropLight();
    if(sample){
      const p=sample;sample=null;
      const b=owner.getBoundingClientRect(),w=b.width/2,h=b.height/2;
      if(!w||!h)return fadeLight();
      const u=(p.x-b.x)/w-1,v=(p.y-b.y)/h-1;
      if(Math.max(Math.abs(u),Math.abs(v))>1.025)return fadeLight();
      if(Math.abs(u)+Math.abs(v)<.025&&Number.isFinite(bearing))target=bearing;
      else target=Math.atan2(v,u);
      if(!Number.isFinite(bearing))bearing=target;
      bounds={w,h};
    }
    if(!bounds)return;
    const delta=Math.atan2(Math.sin(target-bearing),Math.cos(target-bearing));
    const dt=previous?Math.min(56,Math.max(1,now-previous)):16;
    previous=now;
    bearing+=delta*(1-Math.exp(-dt/29));
    const {w,h}=bounds;
    const R=Math.min(26,w,h),a=w*Math.cos(bearing),b=h*Math.sin(bearing);
    let lo=0,hi=1.42;
    for(let i=0;i<14;i++){
      const k=(lo+hi)/2,x=Math.max(0,Math.abs(a)*k-w+R),y=Math.max(0,Math.abs(b)*k-h+R);
      if(x*x+y*y<=R*R)lo=k;else hi=k;
    }
    const x=a*lo,y=b*lo;
    const nx=Math.sign(x)*Math.max(0,Math.abs(x)-w+R),ny=Math.sign(y)*Math.max(0,Math.abs(y)-h+R);
    const edge=Math.atan2(ny,nx)+Math.PI/2;
    const scale=Math.min(1,w/190)*(1-.53*Math.abs(Math.cos(edge-Math.PI/2)));
    shard.style.transform='translate3d('+x.toFixed(2)+'px,'+y.toFixed(2)+'px,0) rotate('+edge.toFixed(5)+'rad) scaleX('+scale.toFixed(3)+')';
    if(!light.hasAttribute('data-bright'))light.setAttribute('data-bright','');
    if(Math.abs(delta)>.0017)tick=requestAnimationFrame(reflect);
    else previous=0;
  }
  function leaveEdge(e){if(owner===e.currentTarget)fadeLight();}
  function lightHost(el,on){
    const event=on?'addEventListener':'removeEventListener';
    el[event]('pointermove',followEdge,{passive:true});
    el[event]('pointerenter',followEdge,{passive:true});
    for(const name of ['pointerleave','pointercancel','pointerdown','focusout'])el[event](name,leaveEdge,{passive:true});
    if(!on&&owner===el)dropLight();
  }
  window.addEventListener('blur',fadeLight,{signal:events.signal});


  function clearLens(el){
    const item=optics.get(el);if(!item)return;
    if(item.pad)adaptive?.register(el,false);
    if(item.pad)lightHost(el,false);
    sizes.unobserve(el);item.filter?.remove();
    el.removeAttribute('data-ink-lens');
    for(const name of ['--im-bend','--im-dock-pad'])el.style.removeProperty(name);
    optics.delete(el);
  }
  function fitLens(el,kind){
    const w=el.offsetWidth,h=el.offsetHeight;
    if(w<54||h<18||w>1850||h>950)return clearLens(el);
    const old=optics.get(el);
    // The editor only needs a padding change when crossing a width threshold.
    if(kind==='compose'){
      if(old?.waiting&&getComputedStyle(el).getPropertyValue('--im-painted').trim()!=='compose')return clearLens(el);
      const pad=Math.max(10,Math.min(14,Math.round(w*.026)));
      if(old?.pad===pad)return;
      if(old?.filter){old.filter.remove();el.style.removeProperty('--im-bend');}
      el.style.setProperty('--im-dock-pad',pad+'px');
      el.setAttribute('data-ink-lens',kind);
      if(!old)sizes.observe(el);
      if(!old?.pad){lightHost(el,true);adaptive?.register(el,true)}
      optics.set(el,{pad});return;
    }
    const r=radiusFor(w,h),signature=[kind,w,h,r,devicePixelRatio].join('_');
    if(old?.signature===signature)return;
    const {displacement}=bake(w,h,r,kind);
    let filter=null;
    if(displacement){
      definitions();
      const id='ink-optic-'+(++serial);
      filter=nodes('filter',{id,x:0,y:0,width:w,height:h,filterUnits:'userSpaceOnUse','color-interpolation-filters':'sRGB'},defHost);
      nodes('feImage',{href:displacement,width:w,height:h,preserveAspectRatio:'none',result:'vector'},filter);
      nodes('feDisplacementMap',{in:'SourceGraphic',in2:'vector',scale:kind==='menu'?12:14,
        xChannelSelector:'R',yChannelSelector:'G'},filter);
      // Blur the entire sample before refraction, including the outermost pixel.
      el.style.setProperty('--im-bend','var(--lg-blur) url(#'+id+')');
    }
    old?.filter?.remove();
    if(!old)sizes.observe(el);
    optics.set(el,{signature,filter});

    el.setAttribute('data-ink-lens',kind);
  }
  const lensHosts="[data-composer-layout][class*=\"ComposerSurface-\"],[class^=\"ComposerSurface-\"],[class*=\" ComposerSurface-\"],:is([data-radix-menu-content],[data-radix-popper-content-wrapper] > [role=\"dialog\"],[data-menu-overlay-surface] [role=\"menu\"],[role=\"dialog\"]:not(:has(.shadow-form-dialog),[aria-hidden=true],[data-fullscreen],[class*=\"inset-0\"]),dialog[open],.shadow-form-dialog,.shadow-popover-overlay,[class*=\"--shadow-dropdown-overlay\"]):not([role=\"alertdialog\"] *,[role=\"alertdialog\"],[class*=\"--shadow-dropdown-overlay\"] *,[data-radix-menu-content] *,[role=\"dialog\"] [role=\"dialog\"]),:is([data-docked-chat-toolbar],[data-app-shell-floating-page-actions],[data-floating-chat-surface],[data-floating-dock],[data-thread-floating-chat-actions] > [role=\"toolbar\"]):not([role=\"alertdialog\"] *)";
  function scan(){
    scanId=0;
    adaptive?.schedule();
    bindRail();
    const wanted=new Map();
    if(enabled&&!contrast.matches&&!opaque.matches&&root.hasAttribute('data-ink-glass')){
      for(const el of document.querySelectorAll(lensHosts)){
        if(el.closest(navSelector+', [role="alertdialog"]'))continue;
        if(!el.getClientRects().length){
          // Cached conversations may be hidden via a class rather than an attribute.
          if(el.matches('[class*="ComposerSurface-"]')&&!optics.has(el)){
            sizes.observe(el);optics.set(el,{waiting:true});
          }
          continue;
        }
        const kind=getComputedStyle(el).getPropertyValue('--im-painted').trim();
        if(kind==='compose'||kind==='menu'||kind==='dock')wanted.set(el,kind);
      }
    }
    for(const el of optics.keys())if(!wanted.has(el)){
      if(el.isConnected&&enabled&&!opaque.matches&&!contrast.matches&&
         (optics.get(el).waiting||el.getAttribute('data-ink-lens')==='compose')&&!el.getClientRects().length)continue;
      clearLens(el);
    }
    for(const [el,kind] of wanted){
      try{fitLens(el,kind);}catch{clearLens(el);}
    }
  }
  function queueScan(){if(!scanId)scanId=requestAnimationFrame(scan);}
  // Resize only the changed control. Opening a larger composer must not scan the transcript.
  const sizes=new ResizeObserver(entries=>{
    if(!enabled||opaque.matches||contrast.matches)return;
    for(const {target:el} of entries){
      const kind=optics.get(el)?.waiting?'compose':el.getAttribute('data-ink-lens');
      if(!kind||!optics.has(el))continue;
      if(!el.isConnected){clearLens(el);continue;}
      if(!el.getClientRects().length){if(owner===el)dropLight();continue;}
      try{fitLens(el,kind);}catch{clearLens(el);}
    }
  });
  // Register newly inserted controls once. Caching threads can reparent the same
  // editor hundreds of times, so avoid rescanning hidden transcripts on navigation.
  const pending=new Set();
  let workFrame=0;
  function flushAdded(){
    workFrame=0;
    if(!rail?.isConnected)bindRail();
    for(const el of optics.keys())if(!el.isConnected)clearLens(el);
    const batch=[...pending];pending.clear();
    if(!enabled||contrast.matches||opaque.matches||!root.hasAttribute('data-ink-glass'))return;
    const hosts=new Set();
    for(const n of batch){
      if(!n.isConnected||n.closest(navSelector))continue;
      if(optics.has(n)||n.matches(lensHosts))hosts.add(n);
      if(n.childElementCount&&!n.matches('[data-ink-glide]'))for(const el of n.querySelectorAll(lensHosts))hosts.add(el);
    }
    for(const el of hosts){
      if(!el.matches(lensHosts)||el.closest('[data-sidebar-navigation-root],[role="alertdialog"]')){clearLens(el);continue;}
      if(!el.getClientRects().length){
        if(el.matches('[class*="ComposerSurface-"]')){
          if(!optics.has(el)){sizes.observe(el);optics.set(el,{waiting:true});}
        }else clearLens(el);
        continue;
      }
      const kind=getComputedStyle(el).getPropertyValue('--im-painted').trim();
      if(kind==='compose'||kind==='menu'||kind==='dock')try{fitLens(el,kind)}catch{clearLens(el)}
    }
  }
  const changesSelector='[data-ink-edge],[data-ink-glide],[data-message-author-role],[data-user-message-bubble],[data-markdown-formatted-text-label],pre,code,[contenteditable=true],#inkmeter-compact-v1';
  const additions=new MutationObserver(list=>{
    if(scanId||!enabled||contrast.matches||opaque.matches)return;
    let removed=false;
    for(const m of list){
      if(m.target.closest?.(navSelector+','+changesSelector))continue;
      if(m.type==='attributes'){
        if(optics.has(m.target)||m.attributeName==='data-thread-floating-chat-actions'||m.target.matches(lensHosts))pending.add(m.target);
        else if(m.attributeName!=='data-state'&&m.target.childElementCount&&m.target.matches('[role=dialog],[data-radix-popper-content-wrapper],[data-menu-overlay-surface]'))pending.add(m.target);
      }else{
        if(m.removedNodes.length)removed=true;
        for(const n of m.addedNodes){
          if(n.nodeType!==1||n.matches(changesSelector))continue;
          if(n.childElementCount||n.matches(lensHosts))pending.add(n);
        }
      }
    }
    if(!workFrame&&(pending.size||!rail?.isConnected||(removed&&[...optics.keys()].some(el=>!el.isConnected))))workFrame=requestAnimationFrame(flushAdded);
  });

  function cleanupLenses(){
    dropLight();selections.disconnect();halt();pending.clear();cancelAnimationFrame(workFrame);
    additions.disconnect();sizes.disconnect();cancelAnimationFrame(scanId);
    for(const el of optics.keys())clearLens(el);
    maps.clear();defHost?.remove();
  }

  const watch=new MutationObserver(()=>{if((enabled||solid)&&!contrast.matches&&scheme()!==root.getAttribute(solid?'data-ink-solid':'data-ink-glass'))update()});
  function status(){
    const mode=root.getAttribute('data-ink-glass')||(solid?'solid':enabled?'contrast':'off');
    const sections={
      bar:'[data-app-shell-titlebar],[data-window-titlebar]',
      side:'.app-shell-left-panel,[data-app-shell-floating-left-panel],[data-sidebar-navigation-root]',
      list:'[data-sidebar-navigation-root] :is(.sidebar-item,[data-sidebar-destination],[data-sidebar-indicator],[data-sidebar-cycle-item])',
      selected:'[data-sidebar-navigation-root] :is([aria-current="page"],[aria-current="true"],[data-active="true"],[data-sidebar-active-conversation="true"])',
      compose:'[data-composer-layout][class*="ComposerSurface-"],[data-composer-layout] [class^="ComposerSurface-"],[data-composer-layout] [class*=" ComposerSurface-"]',
      paper:'[data-app-shell-main-surface="default"]',
      lens:'[data-ink-lens]',
      menu:'[data-radix-menu-content],[class*="--shadow-dropdown-overlay"]'
    };
    const stats=Object.entries(sections).map(([name,selector])=>{
      const els=[...document.querySelectorAll(selector)].filter(el=>el.getClientRects().length);
      const touched=name==='lens'?els.filter(el=>optics.has(el)):els.filter(el=>getComputedStyle(el).getPropertyValue('--im-painted').trim()===name);
      return name+'='+touched.length+'/'+els.length;
    });
    return ['ready:'+mode,'blur='+Number(enabled&&!opaque.matches&&!contrast.matches&&CSS.supports('backdrop-filter','blur(1px)')),
      'motion='+Number(enabled&&!reduce.matches&&!contrast.matches),...stats].join(';');
  }
  function stop(){
    enabled=false;sampled=true;cancelProbe();root.removeAttribute('data-ink-solid');cleanupLenses();watch.disconnect();events.abort();root.removeAttribute('data-ink-glass');
    document.adoptedStyleSheets=document.adoptedStyleSheets.filter(s=>s!==sheet);
    if(window[key]===api)delete window[key];
  }
  // The two local popovers have isolated styles. Keep references and filter definitions
  // in their own shadow root so that there is no second backdrop over the app.
  function localPopover(el){
    if(!enabled||opaque.matches||contrast.matches||!el?.isConnected)return;
    const scope=el.getRootNode();
    if(!(scope instanceof ShadowRoot)||!['inkmeter-compact-v1','inkmeter-wallpaper-v2'].includes(scope.host.id))return;
    const w=el.offsetWidth,h=el.offsetHeight;
    if(w<12||h<12)return;
    const stamp=w+'-'+h;
    let svg=scope.getElementById('ink-overlay-optic');
    if(svg?.getAttribute('data-size')===stamp)return;
    try{
      const {displacement}=bake(w,h,radiusFor(w,h),'menu');
      if(!displacement)return;
      svg?.remove();
      svg=nodes('svg',{id:'ink-overlay-optic','data-size':stamp,width:0,height:0,'aria-hidden':'true'},scope);
      svg.style.cssText='position:absolute;pointer-events:none;inset:0 auto auto 0';
      const filter=nodes('filter',{id:'ink-overlay-map',x:0,y:0,width:w,height:h,filterUnits:'userSpaceOnUse','color-interpolation-filters':'sRGB'},svg);
      nodes('feImage',{href:displacement,width:w,height:h,preserveAspectRatio:'none',result:'lens'},filter);
      nodes('feDisplacementMap',{in:'SourceGraphic',in2:'lens',scale:10,xChannelSelector:'R',yChannelSelector:'G'},filter);
      el.style.setProperty('--lg-overlay-effect','var(--lg-blur) url(#ink-overlay-map)');
    }catch{el.style.removeProperty('--lg-overlay-effect');}
  }

  const api={stop,status,localPopover,get adaptive(){return adaptive?1:0},checkInk:()=>adaptive?.schedule()};
  window[key]?.stop();
  try{adaptive=__INK_CONTRAST__(events.signal)}catch{}
  try{
    document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet];
    for(const el of [root,document.body,document.getElementById('root')].filter(Boolean)){
      watch.observe(el,{attributes:true,attributeFilter:['data-theme','data-color-scheme','class','style']});
    }
    additions.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','data-state','hidden','aria-hidden','data-app-shell-floating-page-actions','data-docked-chat-toolbar','data-floating-chat-surface','data-floating-dock','data-thread-floating-chat-actions']});
    window.addEventListener('resize',queueScan,{passive:true,signal:events.signal});
    for(const mq of [dark,contrast,opaque,reduce])mq.addEventListener('change',update,{signal:events.signal});
    window.addEventListener('keydown',toggle,{capture:true,signal:events.signal});
    window.addEventListener('pageshow',update,{signal:events.signal});
    document.addEventListener('visibilitychange',update,{signal:events.signal});
    window[key]=api;
    update();cancelAnimationFrame(scanId);scan();arm();
    if(action==='glass'||action==='glassoff')remember();
    return action==='auto'?'ready':status();
  }catch{stop();return 'unsupported';}
})
