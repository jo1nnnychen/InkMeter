(function inkCompact(mode) {
  'use strict';
  if (window!==window.top || location.protocol!=='app:' || location.host!=='-' || location.pathname!=='/index.html') return 'wrong-page';
  if (!document.body || !document.querySelector('#root,#app,[data-codex-window-type],main')) return 'waiting';
  const key=Symbol.for('inkmeter.compact.v1');
  if(mode==='status')return window[key]?.status()||'not-loaded';
  window[key]?.stop();
  if(mode==='off')return 'ready:original';

  // Only the exact local report inside a dismissible hook banner is eligible.
  // Never search editor contents, messages, or the transcript.
  const report=/^(?:本轮|Turn) ([\d,]+) (?:Token|tokens)\s*·\s*(?:输入|Input) ([\d,]+)\s*·\s*(?:输出|Output) ([\d,]+)(?:\s*·\s*(?:缓存|Cache) (\d{1,3}\.\d%))?\s*·\s*(?:(正文|全轮|Response|Full turn) ([\d.]+) tok\/s|(?:速度|Speed) —)(?:\s*·\s*(?:会话|Session) ([\d,]+)\s*·\s*(?:今日|Today) ([\d,]+))?$/;
  const footer='[data-composer-footer-responsive],[class*="ComposerFooter-"]';
  const surface='[data-composer-layout],[data-composer-input-layout]';
  const attachments='[data-composer-attachments-row],[data-composer-attachments-scroll-container],[data-composer-attachment-pill],[data-composer-attachments],[data-composer-attachment-preview]';
  const single='[data-composer-layout="single-line"],[data-composer-input-layout="single-line"]';
  const editors='[data-composer-input-layout],.ProseMirror,[contenteditable]:not([contenteditable="false"]),[role="textbox"],textarea,input:not([type]),input[type="text"],input[type="search"]';
  const composerRoot='[data-codex-composer-root],[data-composer-surface-variant],[class*="ComposerSurface-"],form';
  const controls='button,[role="button"],[role="combobox"],[role="switch"],[data-composer-navigation-target],a[href],input:not([type="hidden"])';
  const banner='[role="status"],aside[role="alert"]';
  const holder=document.createElement('div');
  holder.id='inkmeter-compact-v1';
  const shadow=holder.attachShadow({mode:'closed'});
  const styles=new CSSStyleSheet();
  styles.replaceSync(__METER_CSS__);
  shadow.adoptedStyleSheets=[styles];
  const btn=document.createElement('button'), tip=document.createElement('aside');
  btn.type='button';
  const total=document.createElement('span'), speed=document.createElement('span');
  const ns='http://www.w3.org/2000/svg';
  const icon=document.createElementNS(ns,'svg'), mark=document.createElementNS(ns,'path');
  icon.setAttribute('viewBox','0 0 16 16');
  icon.setAttribute('aria-hidden','true');
  mark.setAttribute('d','M2.5 12.5v-3m3.7 3v-7m3.6 7v-5m3.7 5v-10');
  icon.append(mark);
  btn.append(icon,total,speed);
  tip.setAttribute('popover','manual');
  tip.setAttribute('role','tooltip');
  shadow.append(btn,tip);

  const sheet=new CSSStyleSheet();
    sheet.replaceSync('[data-inkmeter-folded="v1"]{display:none!important}[data-inkmeter-anchor="local"]{position:relative!important}');
  const positionWatch=new MutationObserver(schedule);
  let anchor=null;
  function pin(row){
    if(row!==anchor){anchor?.removeAttribute('data-inkmeter-anchor');anchor=row;positionWatch.disconnect();if(row)positionWatch.observe(row,{attributes:true,attributeFilter:['class','style']});}
    if(row&&row.matches(footer)&&getComputedStyle(row).position==='static')row.setAttribute('data-inkmeter-anchor','local');
  }
  document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet];
  const dark=matchMedia('(prefers-color-scheme:dark)');
  const controller=new AbortController(), opts={signal:controller.signal};
  let raw='', frame=0, active=true, stopped=false, dismissed=false;
  let observed=[], lastMode='waiting', lastGap=0;
  const resize=new ResizeObserver(schedule);

  const folded=new Set();
  const generations=new WeakMap();
  let generation=0;
  const excluded='[contenteditable="true"],[data-message-author-role],pre,blockquote,[role="log"]';
  // Separate native banner suppression from both the animation and the footer.
  function syncFold(next){
    if(next.size&&!document.adoptedStyleSheets.includes(sheet))document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet];
    for(const node of folded)if(!next.has(node)){
      node.removeAttribute('data-inkmeter-folded');folded.delete(node);
    }
    for(const node of next){
      if(!folded.has(node)||node.getAttribute('data-inkmeter-folded')!=='v1')node.setAttribute('data-inkmeter-folded','v1');
      folded.add(node);
    }
  }
  function findReport(){
    const next=new Set(),hits=[];
    if(active && !stopped)for(const box of document.querySelectorAll(banner)){
      if(box.closest(excluded))continue;
      if(!box.matches('aside[role="status"]')&&!box.querySelector('button[aria-label]'))continue;
      const rows=[];
      for(const p of box.querySelectorAll('p')){
        if(p.closest(banner)!==box||p.closest(excluded)||p.querySelector(controls))continue;
        const text=p.textContent.trim().replace(/[\u200b\u200e\u200f\ufeff]/g,'').replace(/\s+/g,' ');
        if(text.length>210)continue;
        const m=report.exec(text);
        if(!m)continue;
        const nums=m.slice(1,4).map(x=>Number(x.replaceAll(',','')));
        if(!nums.every(Number.isSafeInteger))continue;
        let meta=generations.get(p);
        if(!meta||meta.text!==text){
          meta={text,stamp:++generation};generations.set(p,meta);
        }
        rows.push({p,text,m,n:nums[0],stamp:meta.stamp,box});
      }
      if(!rows.length)continue;
      // Whole groups are collapsible only if every non-button text node belongs to InkMeter.
      const onlyMeter=el=>{
        if(el.querySelector('[role="alert"],[contenteditable],input,select,textarea,a[href],img,video,canvas'))return false;
        const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
        for(let t=walker.nextNode();t;t=walker.nextNode()){
          if(!t.data.trim()||t.parentElement.closest('button[aria-label],svg'))continue;
          if(!rows.some(r=>r.p.contains(t)))return false;
        }
        return true;
      };
      const rail=box.closest('[data-composer-rail-item]');
      let foldNode=null;
      if(onlyMeter(box)){
        foldNode=box;
        if(rail && rail.querySelectorAll(banner).length===1 && onlyMeter(rail) &&
          [...rail.querySelectorAll(controls)].every(c=>box.contains(c)))foldNode=rail;
        next.add(foldNode);
      }else for(const r of rows)next.add(r.p);
      const outside=(foldNode||box).parentElement;
      if(!outside||box.closest('[inert],[aria-hidden="true"],[hidden]'))continue;
      const visible=!!outside.closest('[data-app-shell-main-surface],[data-above-composer-portal],[data-codex-composer-root]');
      let hidden=false;
      for(let e=outside;e&&e!==document.body;e=e.parentElement){
        if(e.hasAttribute('data-inkmeter-folded'))continue;
        const st=getComputedStyle(e);
        if(st.display==='none'||st.visibility==='hidden'){hidden=true;break;}
      }
      if(!hidden)for(const row of rows)hits.push({...row,visible});
    }
    syncFold(next);
    if(hits.length<2)return hits[0]||null;
    // Transition copies, hidden tabs and multiple Stop entries can coexist.
    return hits.sort((a,b)=>Number(b.visible)-Number(a.visible)||b.stamp-a.stamp)[0];
  }

  // Bound the gap by real controls in the same row. Never shrink their hit areas.
  function rowFor(el){
    if(el.closest(attachments)||el.closest('[inert],[aria-hidden=true],[hidden],[role=dialog]'))return null;
    const root=el.closest(composerRoot)||el.closest(surface)||el.parentElement;
    if(!el.matches(footer)&&root?.querySelector(attachments))return null;
    // In a collapsed question composer the space between + and Stop IS the editor.
    // Reject the whole row, including the ancestor fallback used during reflow.
    if(el.closest(single)||[...root.querySelectorAll(single)].some(n=>n.getClientRects().length))return null;
    const bounds=el.getBoundingClientRect();
    if(bounds.width<140 || bounds.height<18 || bounds.bottom<0 || bounds.top>=innerHeight ||
      el.closest('[inert],[aria-hidden="true"],[role="dialog"]'))return null;
    const items=[];
    for(const b of el.querySelectorAll(controls)){
      if(b.closest(attachments))continue;
      if(b.closest('[role="status"],[role="alert"],[contenteditable="true"],[inert],[aria-hidden="true"]'))continue;
      const r=b.getBoundingClientRect();
      if(r.width<6||r.height<8||r.width>bounds.width*.75||r.right<bounds.left||
        r.left>bounds.right||r.bottom>bounds.bottom+6||r.top<bounds.top-6||getComputedStyle(b).visibility==='hidden')continue;
      items.push({b,r,y:(r.top+r.bottom)/2});
    }
    if(items.length<2)return null;
    const low=Math.max(...items.map(i=>i.y));
    const row=items.filter(i=>Math.abs(i.y-low)<13).sort((a,b)=>a.r.left-b.r.left);
    if(row.length<2)return null;
    let right=row[0].r.right,best=null;
    for(const i of row.slice(1)){
      const gap=i.r.left-right;
      if(!best||gap>best.gap)best={left:right,gap};
      right=Math.max(right,i.r.right);
    }
    if(!best || row[0].r.left>bounds.left+bounds.width*.45 || right<bounds.left+bounds.width*.55)return null;
    const y=row.reduce((s,i)=>s+i.y,0)/row.length;
    const fields=[...root.querySelectorAll(editors)];
    for(const field of fields){
      const r=field.getBoundingClientRect();
      if(r.width&&r.height&&r.top<y+13&&r.bottom>y-13&&r.left<best.left+best.gap&&r.right>best.left)return null;
    }
    return {el,...best,y,root,watch:[...new Set([el,root,el.parentElement,...items.map(i=>i.b),...fields,...root.querySelectorAll(attachments)].filter(Boolean))]};
  }
  function locate(box){
    let list=[];
    for(const selector of [footer,surface]){
      list=Array.from(document.querySelectorAll(selector),rowFor).filter(Boolean);
      if(list.length)break;
    }
    if(!list.length){
      for(const edit of document.querySelectorAll('.ProseMirror[contenteditable="true"]')){
        let el=edit.parentElement;
        for(let depth=0;el&&depth<8&&el!==document.body;depth++,el=el.parentElement){
          const r=el.getBoundingClientRect();
          if(r.height>460)break;
          const row=rowFor(el);
          if(row){list.push(row);break;}
        }
      }
    }
    if(list.length===1)return list[0];
    if(box)for(let root=box.parentElement;root;root=root.parentElement){
      const inside=list.filter(row=>root.contains(row.el));
      if(inside.length===1)return inside[0];
      if(inside.length>1 && inside.every(row=>row.el.contains(inside[0].el)||inside[0].el.contains(row.el)))return inside[0];
    }
    return null;
  }
  function watch(list){
    if(list.length===observed.length&&list.every((el,i)=>el===observed[i]))return;
    resize.disconnect(); observed=list; for(const el of list)resize.observe(el);
  }

  function hideTip(){if(tip.matches(':popover-open'))tip.hidePopover();}
  function showTip(){
    if(dismissed||!holder.isConnected||!tip.showPopover)return;
    if(!tip.matches(':popover-open'))tip.showPopover();
    window[Symbol.for('inkmeter.glass.v1')]?.localPopover?.(tip);
    const r=btn.getBoundingClientRect(), w=tip.offsetWidth, h=tip.offsetHeight;
    tip.style.left=Math.round(Math.max(10,Math.min(innerWidth-w-10,r.left+(r.width-w)/2)))+'px';
    tip.style.top=Math.round(Math.max(8,r.top-h-8))+'px';
  }
  function reset(state){
    hideTip();if(state==='original')syncFold(new Set());holder.remove();pin(null);lastMode=state;
    if(state!=='narrow')watch([]);
    if(state!=='narrow'){raw='';lastGap=0;}
  }
  function compact(n){
    const units=['','K','M','B','T','Q'];
    let index=0;
    while(n>=999.5&&index<units.length-1){n/=1000;index++;}
    return Number(n.toFixed(n>=100?0:n>=10?1:2))+units[index];
  }
  const clientLanguage=__CLIENT_LANGUAGE__;
  const getLocale=()=>window[Symbol.for('inkmeter.layer.v2')]?.language?.()||clientLanguage();
  let zh=false,labels;
  function localeChanged(scheduleUpdate=true){
    holder.lang=getLocale();zh=holder.lang==='zh-CN';
    labels=zh?
      {turn:'本轮',session:'会话',today:'今日',input:'输入',output:'输出',cache:'缓存',speed:'速度',message:'正文速度',whole:'全轮速度'}:
      {turn:'Turn',session:'Session',today:'Today',input:'Input',output:'Output',cache:'Cache hit rate',speed:'Speed',message:'Response speed',whole:'Full turn speed'};
    raw='';if(scheduleUpdate)schedule();
  }
  window.addEventListener('inkmeter-language',localeChanged,opts);
  function fill(v){
    if(raw===v.text)return;
    if(v.pending){
      raw=v.text;dismissed=false;
      btn.setAttribute('aria-label',v.text);if(!tip.showPopover)btn.title=v.text;
      const hint=document.createElement('span');hint.textContent=v.text;
      hint.style.gridColumn='1/-1';tip.replaceChildren(hint);return;
    }
    raw=v.text;dismissed=false;
    const [,sum,input,output,cache,kind,rate]=v.m;
    tip.replaceChildren();
    const field=(a,b,head=false)=>{
      const x=document.createElement(head?'b':'i'),y=document.createElement(head?'b':'strong');
      x.textContent=a;y.textContent=b;tip.append(x,y);
    };
    field(labels.turn,sum+(zh?' Token':' tokens'),true);
    if(v.m[7]){field(labels.session,v.m[7]);field(labels.today,v.m[8]);}
    field(labels.input,input);field(labels.output,output);
    if(cache)field(labels.cache,cache);
    const speedLabel=!kind?labels.speed:['正文','Response'].includes(kind)?labels.message:labels.whole;
    field(speedLabel,rate?rate+' tok/s':'—');
    const accessible=Array.from(tip.children,x=>x.textContent).join(' ');
    btn.setAttribute('aria-label',accessible);if(!tip.showPopover)btn.title=accessible;
  }
  function paint(v,row){
    const room=Math.floor(row.gap)-12;
    lastGap=Math.floor(row.gap);
    if(room<26)return reset('narrow');
    pin(row.el);
    if(holder.parentElement!==row.el)row.el.append(holder);
    const bg=row.el.closest('[data-composer-dark]')?.getAttribute('data-composer-dark');
    const html=document.documentElement;
    const cs=getComputedStyle(row.el);
    const rgb=cs.color.match(/\d+/g)?.map(Number);
    const night=html.hasAttribute('data-ink-glass')?html.getAttribute('data-ink-glass')==='dark':bg===''||bg==='true'||(bg!=='false' && (html.classList.contains('dark')||
      (rgb?rgb[0]*.213+rgb[1]*.715+rgb[2]*.072>145:dark.matches)));
    if(holder.hasAttribute('data-dark')!==night)holder.toggleAttribute('data-dark',night);
    fill(v);
    const count=compact(v.n);
    const choices=[];
    if(v.pending)choices.push([v.pending,v.pending==='running'?'Token …':'Token —',''],[v.pending,'','']);
    else if(v.m[7]){
      const session=compact(Number(v.m[7].replaceAll(',',''))),today=compact(Number(v.m[8].replaceAll(',','')));
      const turn=labels.turn+' '+count,chat=labels.session+' '+session;
      choices.push(['full',turn+' · '+chat+' · '+labels.today+' '+today,''],
        ['short',turn+' · '+chat,''],['short',turn,'']);
    }
    else if(v.m[6])choices.push(['full',count+' Token',v.m[6]+'/s'],['short',count,v.m[6]+'/s']);
    else choices.push(['full',count+' Token','']);
    if(!v.pending)choices.push(['total',count,''],['icon','','']);
    for(const [label,a,b] of choices){
      icon.style.display=a?'none':'block';
      total.hidden=!a;speed.hidden=!b;
      if(total.textContent!==a)total.textContent=a;
      if(speed.textContent!==b)speed.textContent=b;
      lastMode=label;
      if(btn.offsetWidth<=room)break;
    }
    if(btn.offsetWidth>room||btn.offsetWidth<20||!holder.offsetParent)return reset('narrow');
    const base=holder.offsetParent, origin=base.getBoundingClientRect();
    const space=Math.max(8,Math.min(14,(row.gap-btn.offsetWidth)/2));
    const x=Math.round(row.left+space-origin.left-base.clientLeft+base.scrollLeft);
    const y=Math.round(row.y-13-origin.top-base.clientTop+base.scrollTop);
    if(holder.style.left!==x+'px')holder.style.left=x+'px';
    // The native prompt expands upwards for image previews. Position from its
    // bottom so even intermediate frames stay alongside the actual controls.
    const bottom=base.clientHeight-y-26;
    if(holder.style.bottom!==bottom+'px')holder.style.bottom=bottom+'px';
    const at=btn.getBoundingClientRect();
    // If the host temporarily drops the toolbar during attachment reflow,
    // prefer no statistic to obscuring a preview or an attachment action.
    for(const node of row.root.querySelectorAll(attachments)){
      if(node.contains(row.el))continue;
      const r=node.getBoundingClientRect();
      if(r.width>0&&r.height>0&&r.right>at.left&&r.left<at.right&&r.bottom>at.top&&r.top<at.bottom)return reset('narrow');
    }
    if(at.left<row.left+3||at.right>row.left+row.gap-3||Math.abs(at.top+13-row.y)>3||
       at.left<0||at.right>innerWidth||at.top<0||at.bottom>innerHeight)return reset('narrow');

    window[Symbol.for('inkmeter.glass.v1')]?.checkInk?.();
    if(tip.matches(':popover-open'))showTip();
  }
  // The plugin is global. For project chats with no visible Stop event,
  // reserve the same gap without guessing usage or keeping another chat's result.
  const stopLabel=/^(?:停止|停止生成|停止任务|停止回答|停止响应|stop(?: task| generating| generation| response)?)(?:\s*[（(].*)?$/i;
  const pending=running=>running?
    {pending:'running',text:zh?'Token 用量将在本轮结束后显示':'Usage appears when this turn ends',n:0}:
    {pending:'waiting',text:zh?'还没有收到本轮 Token 用量':'No token usage received for this turn',n:0};
  const superseded=new WeakMap();let displayed=null;
  function render(){
    frame=0;
    try {
      if(!active)return reset('original');
      const v=findReport();
      const row=locate(v?.box);
      if(!row){reset('unmatched');watch([...document.querySelectorAll(footer+','+surface)]);return;}
      watch(row.watch);
      const running=[...row.el.querySelectorAll('button[aria-label],[role="button"][aria-label],button[title]')].some(el=>
        !el.closest(attachments)&&el.getClientRects().length>0&&stopLabel.test((el.getAttribute('aria-label')||el.title||'').trim()));
      if(running&&v&&v.p===displayed?.p&&v.stamp===displayed.stamp)superseded.set(v.p,v.stamp);
      const current=v&&!running&&superseded.get(v.p)!==v.stamp;displayed=current?v:null;
      paint(current?v:pending(running),row);
    } catch {reset('fallback');}
  }
  function schedule(){if(!stopped&&!frame)frame=requestAnimationFrame(render);}
  btn.addEventListener('pointerenter',()=>{dismissed=false;showTip();});
  btn.addEventListener('pointerleave',()=>{if(!btn.matches(':focus-visible'))hideTip();});
  btn.addEventListener('focus',()=>{dismissed=false;showTip();});
  btn.addEventListener('blur',hideTip);
  btn.addEventListener('pointerdown',e=>e.stopPropagation());
  btn.addEventListener('mousedown',e=>{e.preventDefault();e.stopPropagation();});
  btn.addEventListener('contextmenu',e=>{
    const panel=document.getElementById('inkmeter-wallpaper-v2');
    if(!panel||!window[Symbol.for('inkmeter.layer.v2')]?.regions)return;
    e.preventDefault();e.stopPropagation();hideTip();panel.dispatchEvent(new Event('ink-open'));
  });
  btn.addEventListener('click',e=>{e.stopPropagation();dismissed=false;showTip();});
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&tip.matches(':popover-open')){dismissed=true;hideTip();}
    if(e.ctrlKey&&e.altKey&&!e.shiftKey&&!e.metaKey&&e.code==='KeyM'&&!e.repeat){
      e.preventDefault();active=!active;if(!active)reset("original");else retry();schedule();
    }
  },opts);
  window.addEventListener('resize',schedule,opts);
  document.addEventListener('visibilitychange',schedule,opts);
  dark.addEventListener('change',schedule,opts);
  // The app moves the composer between portals and changes inert/aria-hidden
  // after mount. Recheck when the layout settles, without polling at idle.
  let retries=[];
  const retry=()=>{
    for(const t of retries)clearTimeout(t);
    retries=[90,340,960].map(ms=>setTimeout(schedule,ms));
  };
  const structure=[banner,footer,surface,attachments,'[data-composer-rail-item]'].join(',');
  const changes=new MutationObserver(records=>{
    if(!active||stopped)return;
    let rescan=false,metrics=false;
    for(const rec of records){
      const el=rec.target.nodeType===1?rec.target:rec.target.parentElement;
      if(!el||el===holder)continue;
      if(el.closest('[data-sidebar-navigation-root],[data-message-author-role],[data-markdown-formatted-text-label],[data-user-message-bubble],pre,code,[contenteditable=true]'))continue;
      if(rec.type==='attributes'){
        if(el.matches(structure)||el.closest(surface)||el.closest(banner)||el.closest(footer)||el.querySelector(structure)){
          rescan=true;metrics=true;
        }
        continue;
      }
      if(el.closest(banner)||[...folded].some(node=>node.contains(el))){
        metrics=true;rescan=true;continue;
      }
      if(rec.type!=='childList')continue;
      if([...rec.addedNodes,...rec.removedNodes].every(n=>n===holder)&&(holder.isConnected||lastMode==='narrow'||lastMode==='unmatched'))continue;
      if(el.closest(attachments)||el.closest(footer)||el.closest('[data-composer-rail-item]'))rescan=true;
      for(const n of [...rec.addedNodes,...rec.removedNodes]){
        if(n.nodeType===1&&n.matches('[data-ink-glide],[data-sidebar-navigation-root],[data-message-author-role],[data-markdown-formatted-text-label],[data-user-message-bubble]'))continue;
        if(n===holder){if(!holder.isConnected&&lastMode!=='narrow')rescan=true;continue;}
        if(n.nodeType!==1)continue;
        if(n.matches(structure)||n.querySelector(structure)){
          rescan=true;if(n.matches(banner)||n.querySelector(banner))metrics=true;
        }
      }
    }
    if(!rescan)return;
    if(metrics){findReport();retry();}
    schedule();
  });
  changes.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,
    attributeFilter:['inert','hidden','aria-hidden','role','data-composer-expanded','data-composer-layout','data-composer-input-layout','data-composer-attachments-row','aria-label','title']});
  for(const name of ['transitionend','animationend'])document.addEventListener(name,e=>{
    if(active && e.target.closest?.(structure))schedule();
  },{...opts,capture:true});
  window.addEventListener('focus',schedule,opts);

  const theme=new MutationObserver(schedule);
  theme.observe(document.documentElement,{attributes:true,attributeFilter:['class','style','data-theme','data-color-scheme','data-ink-glass']});
  // A layout check uses our own hidden, inert control only. It never inserts a banner.
  function measure(row){
    if(holder.isConnected || !row || !active || stopped)return 0;
    const prev=lastMode, gap=lastGap;
    holder.style.visibility='hidden';holder.inert=true;
    try{
      paint({text:'',m:[null,null,null,null,null,null,'99.9'],n:1230000,node:null},row);
      if(!holder.isConnected)return 0;
      const b=btn.getBoundingClientRect();
      for(let parent=row.el;parent&&parent!==document.body;parent=parent.parentElement){
        const clip=parent.getBoundingClientRect(),s=getComputedStyle(parent);
        if(clip.width&&s.overflowX!=='visible'&&(b.left<clip.left-1||b.right>clip.right+1))return 0;
        if(clip.height&&s.overflowY!=='visible'&&(b.top<clip.top-1||b.bottom>clip.bottom+1))return 0;
      }
      return btn.offsetWidth;
    }finally{
      holder.remove();pin(null);holder.inert=false;holder.style.removeProperty('visibility');
      lastMode=prev;lastGap=gap;raw='';
    }
  }
  const api={
    readout:()=>btn,
    stop(){
      stopped=true;for(const t of retries)clearTimeout(t);controller.abort();changes.disconnect();theme.disconnect();cancelAnimationFrame(frame);
      reset('original');document.adoptedStyleSheets=document.adoptedStyleSheets.filter(s=>s!==sheet);
      if(window[key]===api)delete window[key];
    },
    status(){
      const row=locate();
      return 'ready:'+lastMode+';row='+(row?(row.el.matches(footer)?'footer':'composer'):'none')+
        ';gap='+Math.floor(row?.gap||lastGap)+';width='+(holder.isConnected?btn.offsetWidth:0)+';fit='+measure(row);
    }
  };
  window[key]=api;
  localeChanged(false);render();retry();
  return mode==='compact'?api.status():'ready';
})
