(async function inkBackdropStatus(){
  if(window!==window.top||location.protocol!=='app:'||location.host!=='-'||location.pathname!=='/index.html')return 'wrong-page';
  const el=document.getElementById('inkmeter-wallpaper-v2')||document.getElementById('inkmeter-wallpaper-v1');
  const img=el?.previousElementSibling?.matches('img[aria-hidden="true"]')?el.previousElementSibling:null;
  const api=window[Symbol.for('inkmeter.layer.v2')];
  const state=api?.stored?.();
  let saved=null,available=0;
  if(state){
    available=state.alternate?3:1;
    if(state.saved)saved=state;
  }else try{
    const name='inkmeter-local-wallpaper-v1';
    if((await indexedDB.databases()).some(d=>d.name===name)){
      saved=await new Promise((resolve,reject)=>{
        const open=indexedDB.open(name);
        open.onerror=()=>reject();
        open.onsuccess=()=>{
          const db=open.result;
          const job=db.transaction('settings','readonly').objectStore('settings').get('image');
          job.onsuccess=()=>{resolve(job.result);db.close()};
          job.onerror=()=>{db.close();reject()};
        };
      });
      available=1;
    }
  }catch{available=2}
  const st=img?getComputedStyle(img):null;
  const tiles=[...document.querySelectorAll('[data-ink-tile] > div')];
  const facts={
    ...(api?.coverage?.()||{menu:0,bar:0,rail:0,chat:0}),
    options:+!!api?.regions,legacy:+!!api?.legacy,top:+(saved?.region==='top'),gradient:+!!saved?.gradient,
    host:+!!el,art:+!!img,loaded:+!!img?.naturalWidth,shown:+!!(el?.hasAttribute('data-has-image')&&tiles.some(t=>t.getClientRects().length&&getComputedStyle(t).backgroundImage.includes('url('))),opacity:Math.round(100*(Number(st?.opacity)||0)),
    night:+!!el?.hasAttribute('data-dark'),lighten:+(st?.mixBlendMode==='lighten'),darken:+(st?.mixBlendMode==='darken'),
    restricted:+matchMedia('(prefers-contrast:more),(forced-colors:active),(prefers-reduced-transparency:reduce)').matches,
    database:available,saved:+(state?state.saved:saved?.blob instanceof Blob),fade:Math.round(Number(saved?.fade)||0)
  };
  return 'ready:wall;'+Object.entries(facts).map(([k,v])=>k+'='+v).join(';');
})
