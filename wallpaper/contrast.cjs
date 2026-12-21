'use strict';
// Serialized into the one-shot renderer bundle. Read only layout, CSS fills
// and downscaled, already decoded images. No screen capture or network access.
module.exports=function adaptiveInk(signal){
  const shells=new Set(),near=new Set(),marked=new Set(),thumbs=new WeakMap();
  const media='img,figure,[data-user-message-bubble],[data-code-block],[data-card],[style*="background-color"],[style*="background:"],.bg-white';
  const editor='.ProseMirror,[data-codex-composer][contenteditable="true"],textarea';
  const ignore='[data-composer-layout],[data-sidebar-navigation-root],[role="dialog"],[data-ink-tile],#inkmeter-wallpaper-v2';
  const id='inkmeter-contrast';
  const pixel=8;
  let frame=0,composing=null;
  const board=document.createElement('canvas');
  const ctx=board.getContext('2d',{willReadFrequently:true});
  const observed=new IntersectionObserver(changes=>{
    for(const row of changes)if(row.isIntersecting)near.add(row.target);else near.delete(row.target);
    schedule();
  });
  function track(node,add){
    if(node.nodeType!==1||(add&&node.closest(ignore)))return;
    function update(el){
      if(add){if(!el.closest(ignore))observed.observe(el);}
      else{observed.unobserve(el);near.delete(el);}
    }
    if(node.matches(media))update(node);
    if(node.childElementCount)for(const e of node.querySelectorAll(media))update(e);
  }
  const changes=new MutationObserver(records=>{
    for(const m of records){
      if(m.target.closest?.('[data-composer-layout]')){schedule();continue;}
      for(const n of m.removedNodes)track(n,false);
      for(const n of m.addedNodes)track(n,true);
      if(m.type==='attributes'||near.size||m.target.matches?.('[data-ink-ground]'))schedule();
    }
  });
  const resize=new ResizeObserver(schedule);
  function schedule(){
    if(shells.size&&!frame&&!signal.aborted&&!document.hidden)frame=requestAnimationFrame(refresh);
  }
  function reset(){
    CSS.highlights?.delete(id);
    for(const n of marked){
      n.removeAttribute('data-ink-adaptive');
      if(n.hasAttribute('data-ink-hint')){
        n.removeAttribute('data-ink-hint');n.style.removeProperty('--im-hint');
      }
      n.style.removeProperty('--im-caret');
      if(n.tagName==='BUTTON')n.style.removeProperty('--im-digits');
    }
    marked.clear();
  }
  function start(){
    track(document.body,true);
    changes.observe(document.body,{childList:true,subtree:true,attributes:true,
      attributeFilter:['src','srcset','data-has-image','data-placeholder','data-placeholder-is-label',
        'data-composer-input-variant','contenteditable','placeholder','aria-hidden','hidden']});
  }
  function stop(){
    changes.disconnect();resize.disconnect();observed.disconnect();
    near.clear();shells.clear();cancelAnimationFrame(frame);frame=0;reset();
  }
  function register(el,on){
    if(on){
      if(!shells.size)start();
      shells.add(el);resize.observe(el);schedule();
    }else if(shells.delete(el)){
      resize.unobserve(el);
      if(!shells.size)stop();else schedule();
    }
  }
  // Limit both the cost and lifetime of the image preview. A cross-origin
  // image that disallows pixel access cannot taint the shared sampling canvas.
  function thumbnail(img){
    if(!img.complete||!img.naturalWidth)return null;
    if(thumbs.has(img))return thumbs.get(img);
    let preview=null;
    try{
      const c=document.createElement('canvas'),k=Math.min(1,160/Math.max(img.naturalWidth,img.naturalHeight));
      c.width=Math.max(1,Math.round(img.naturalWidth*k));c.height=Math.max(1,Math.round(img.naturalHeight*k));
      const g=c.getContext('2d',{willReadFrequently:true});
      g.imageSmoothingQuality='medium';g.drawImage(img,0,0,c.width,c.height);
      g.getImageData(0,0,1,1);
      preview=c;
    }catch{}
    thumbs.set(img,preview);return preview;
  }
  const overlaps=(a,b)=>a.right>b.left&&a.left<b.right&&a.bottom>b.top&&a.top<b.bottom;
  function picture(img,r,fit,alpha=1,fade=false){
    const c=thumbnail(img);if(!c)return false;
    const w=img.naturalWidth,h=img.naturalHeight;
    const k=fit==='cover'?Math.max(r.width/w,r.height/h):fit==='contain'?Math.min(r.width/w,r.height/h):0;
    const width=k?w*k:r.width,height=k?h*k:r.height;
    ctx.save();ctx.beginPath();ctx.rect(r.left,r.top,r.width,r.height);ctx.clip();
    ctx.globalAlpha=alpha;
    ctx.drawImage(c,r.left+(r.width-width)/2,r.top+(r.height-height)/2,width,height);
    ctx.restore();
    if(fade){
      const grad=ctx.createLinearGradient(0,r.top+r.height*.28,0,r.bottom);
      grad.addColorStop(0,'transparent');grad.addColorStop(1,base());
      ctx.fillStyle=grad;ctx.fillRect(r.left,r.top,r.width,r.height);
    }
    return true;
  }
  const dark=()=>document.documentElement.getAttribute('data-ink-glass')==='dark';
  const base=()=>dark()?'#181818':'#f9f9f9';
  function digits(button,flip){
    const r=button.getBoundingClientRect(),y=r.top+r.height/2;
    if(!r.width)return;
    const color=on=>on?'var(--im-reverse)':'var(--fg)';
    let current=flip(r.left+1,y),stops=[color(current)+' 0px'];
    for(let x=pixel;x<r.width;x+=pixel){
      const next=flip(r.left+x,y);
      if(next===current)continue;
      stops.push(color(current)+' '+x+'px',color(next)+' '+x+'px');
      current=next;
    }
    if(!current&&stops.length===1)return;
    const mixed=stops.length>1&&!!button.querySelector('span:not([hidden])');
    button.setAttribute('data-ink-adaptive',mixed?'mixed':'inverse');
    if(mixed)button.style.setProperty('--im-digits','linear-gradient(90deg,'+stops.join(',')+')');
    marked.add(button);
  }
  // Native labels and suggested follow-ups are generated by CSS. A Range
  // cannot reach them. Clip a separate ink gradient to each visual line
  // without copying the prompt or changing the editor's text or measurement.
  function hint(host,anchor,flip,kind){
    const r=anchor.getBoundingClientRect();
    if(!r.width||!host.offsetWidth)return;
    const pseudo=kind==='before'?'::before':kind==='native'?'::placeholder':null;
    const s=getComputedStyle(anchor,pseudo);
    const line=parseFloat(s.lineHeight)||parseFloat(getComputedStyle(host).lineHeight)||20;
    const height=Math.max(line,r.height,host.getBoundingClientRect().bottom-r.top);
    const rows=Math.min(50,Math.ceil(height/line));
    const layers=[];
    const colors=dark()?['#f3f3f5','#060606']:['#18181b','#fff'];
    let changed=false;
    for(let row=0;row<rows;row++){
      const y=r.top+(row+.5)*line;
      let on=flip(r.left+1,y);
      const stops=[colors[on]+' 0px'];
      if(on)changed=true;
      for(let dx=pixel;dx<r.width;dx+=pixel){
        const value=flip(r.left+dx,y);
        if(value===on)continue;
        if(value)changed=true;
        const pos=' '+dx+'px';
        stops.push(colors[on]+pos,colors[value]+pos);on=value;
      }
      stops.push(colors[on]+' 100%');
      layers.push('linear-gradient(90deg,'+stops.join(',')+') 0 '+(row*line)+'px / 100% '+(line+.5)+'px no-repeat');
    }
    if(!changed)return;
    host.style.setProperty('--im-hint',layers.join(','));
    host.setAttribute('data-ink-hint',kind);marked.add(host);
  }
  function paint(shell,b){
    const backdrop=document.getElementById('inkmeter-wallpaper-v2');
    const paper=backdrop?.previousElementSibling;
    const main=shell.closest('[data-app-shell-main-surface]')||document;
    const tile=backdrop?.hasAttribute('data-has-image')&&main.querySelector(':scope > [data-ink-tile]>div');
    const layers=[];
    for(const el of near){
      if(!el.isConnected||!main.contains(el)||el===paper||el.contains(shell)||el.closest(ignore))continue;
      const r=el.getBoundingClientRect();
      if(!overlaps(r,b)||r.width<12||r.height<12)continue;
      const style=getComputedStyle(el);
      if(style.visibility!=='visible'||style.opacity==='0')continue;
      layers.push({el,r,style});
    }
    if(!tile&&!layers.length)return;
    const w=Math.ceil(b.width/pixel),h=Math.ceil(b.height/pixel);
    if(w<1||h<1)return;
    if(board.width!==w)board.width=w;if(board.height!==h)board.height=h;
    ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle=base();ctx.fillRect(0,0,w,h);
    ctx.setTransform(w/b.width,0,0,h/b.height,-b.left*w/b.width,-b.top*h/b.height);
    if(tile&&paper instanceof HTMLImageElement){
      const r=tile.getBoundingClientRect();
      if(overlaps(r,b))picture(paper,r,'cover',Number(tile.style.opacity),tile.style.maskImage!=='none');
    }
    layers.sort((a,b)=>Number(a.el instanceof HTMLImageElement)-Number(b.el instanceof HTMLImageElement));
    for(const {el,r,style} of layers){
      ctx.fillStyle=style.backgroundColor;ctx.fillRect(r.left,r.top,r.width,r.height);
      if(el instanceof HTMLImageElement)picture(el,r,style.objectFit,Number(style.opacity));
    }
    // Approximate the existing tint and top-to-bottom wash. Smooth over one
    // blur radius so small details in a photograph never stripe individual glyphs.
    const night=dark(),rgba=ctx.getImageData(0,0,w,h).data;
    const at=(x,y)=>Math.max(0,Math.min(w-1,x))+w*Math.max(0,Math.min(h-1,y));
    const Y=new Float32Array(w*h),flip=new Uint8Array(w*h);
    for(let i=0;i<Y.length;i++){
      const j=i*4,y=(Math.floor(i/w)+.5)/h;
      let l=(rgba[j]*.213+rgba[j+1]*.715+rgba[j+2]*.072);
      l=night?l*.935+1.24:l*.7+75.3;
      const t=Math.min(y/.45,1),u=Math.max(0,(y-.45)/.55);
      if(night)l+=(255-l)*(.1-.07*t)*(1-u)+(21-l)*.18*u;
      else l+=(255-l)*(.54-.4*t)*(1-u)+(236-l)*.12*u;
      Y[i]=l;
    }
    let count=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      let sum=0;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)sum+=Y[at(x+dx,y+dy)]*(dx?1:2)*(dy?1:2);
      count+=flip[y*w+x]=+(night?sum>=120*16:sum<120*16);
    }
    if(!count)return;
    return (x,y)=>flip[at(Math.floor((x-b.left)*w/b.width),Math.floor((y-b.top)*h/b.height))];
  }
  // Custom highlights change paint only. Keep native line wrapping, selection,
  // composition and clipboard behavior. No drafts are copied or rewritten.
  function apply(el,flip,highlight){
    const box=el.getBoundingClientRect();
    if(!box.width||!box.height)return;
    const inverse=dark()?'#080808':'#fff';
    const top=!!flip(box.left+22,box.top+13);
    const selection=window.getSelection();
    let caret=top;
    if(selection?.isCollapsed&&selection.rangeCount&&el.contains(selection.anchorNode)){
      const active=selection.getRangeAt(0).getBoundingClientRect();
      if(active.height)caret=!!flip(active.left,active.top+active.height/2);
    }
    if(top||caret){
      el.setAttribute('data-ink-adaptive',top?'inverse':'native');
      el.style.setProperty('--im-caret',caret?inverse:'var(--lg-ink)');marked.add(el);
    }
    if(el.tagName==='TEXTAREA'){
      if(el.matches(':placeholder-shown'))hint(el,el,flip,'native');
      return;
    }
    const placeholder=el.querySelector('[data-placeholder],p.placeholder');
    if(placeholder)hint(el,placeholder,flip,'before');
    if(!highlight)return;
    const lineHeight=parseFloat(getComputedStyle(el).lineHeight)||24;
    const initial=highlight.size;
    const clip=el.closest('[data-composer-input-layout]')?.getBoundingClientRect()||box;
    const text=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    const rect=document.createRange();
    const visit=(node,from,to)=>{
      rect.setStart(node,from);rect.setEnd(node,to);
      const r=rect.getBoundingClientRect();
      if(!r.width||!r.height||!overlaps(r,box)||!overlaps(r,clip))return;
      const y=r.top+r.height/2;
      let split=r.height>Math.max(28,lineHeight*1.35);
      const state=flip(r.left+r.width/2,y);
      for(let x=r.left+2;!split&&x<r.right;x+=pixel)if(flip(x,y)!==state)split=true;
      if(split&&to-from>1){
        const mid=(from+to)>>1;visit(node,from,mid);visit(node,mid,to);
      }else if(state)highlight.add(rect.cloneRange());
    };
    for(let n=text.nextNode();n;n=text.nextNode()){
      if(!n.length)continue;
      const skip=n.parentElement.closest('button,[contenteditable=false],a,code,pre,[role=button],[aria-hidden=true]');
      if(skip&&skip!==el&&el.contains(skip))continue;
      visit(n,0,n.length);
    }
    if(highlight.size>initial&&!marked.has(el)){
      el.setAttribute('data-ink-adaptive','mixed');marked.add(el);
    }
  }
  function refresh(){
    frame=0;if((composing?.isConnected&&composing===document.activeElement)||signal.aborted)return;
    reset();
    if(document.hidden||!document.documentElement.hasAttribute('data-ink-glass'))return;
    try{
      const highlight=typeof Highlight==='function'&&CSS.highlights?new Highlight():null;
      for(const shell of shells){
        if(!shell.isConnected||!shell.offsetWidth)continue;
        const flip=paint(shell,shell.getBoundingClientRect());if(!flip)continue;
        for(const el of shell.querySelectorAll(editor))apply(el,flip,highlight);
        for(const label of shell.querySelectorAll('.composer-placeholder,[data-composer-placeholder]')){
          if(!label.matches(editor)&&!label.closest('button,[role=button],[data-composer-attachments]'))hint(label,label,flip,'label');
        }
        const meter=shell.querySelector('#inkmeter-compact-v1');
        if(meter){
          const btn=window[Symbol.for('inkmeter.compact.v1')]?.readout?.();
          if(btn)digits(btn,flip);
        }
      }
      if(highlight?.size)CSS.highlights.set(id,highlight);
    }catch{reset()}
  }
  const opts={capture:true,passive:true,signal};
  for(const type of ['scroll','resize','visibilitychange','input','inkmeter-backdrop'])window.addEventListener(type,schedule,opts);
  document.addEventListener('selectionchange',()=>{if(document.activeElement?.matches(editor))schedule()},opts);
  document.addEventListener('load',e=>{if(e.target instanceof HTMLImageElement){thumbs.delete(e.target);schedule()}},opts);
  document.addEventListener('compositionstart',e=>{if(e.target.closest?.(editor))composing=e.target},opts);
  document.addEventListener('compositionend',()=>{composing=null;schedule()},opts);
  document.addEventListener('focusout',e=>{if(e.target===composing){composing=null;schedule()}},opts);
  signal.addEventListener('abort',stop,{once:true});
  return {register,schedule};
};
