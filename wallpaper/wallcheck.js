(async function inkBackdropStatus(){
  if(window!==window.top||location.protocol!=='app:'||location.host!=='-'||location.pathname!=='/index.html')return 'wrong-page';
  const el=document.getElementById('inkmeter-wallpaper-v2')||document.getElementById('inkmeter-wallpaper-v1');
  const img=el?.previousElementSibling?.matches('img[aria-hidden="true"]')?el.previousElementSibling:null;
  let saved=null,available=0;
  try{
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
  const facts={
    host:+!!el,art:+!!img,loaded:+!!img?.naturalWidth,shown:+!!(el?.hasAttribute('data-has-image')&&[...document.querySelectorAll('[data-app-shell-main-surface="default"]')].some(m=>getComputedStyle(m).backgroundImage.includes('url('))||st&&st.display!=='none'&&st.visibility!=='hidden'),opacity:Math.round(100*(Number(st?.opacity)||0)),
    night:+!!el?.hasAttribute('data-dark'),lighten:+(st?.mixBlendMode==='lighten'),darken:+(st?.mixBlendMode==='darken'),
    restricted:+matchMedia('(prefers-contrast:more),(forced-colors:active),(prefers-reduced-transparency:reduce)').matches,
    database:available,saved:+(saved?.blob instanceof Blob),fade:Math.round(Number(saved?.fade)||0)
  };
  return 'ready:wall;'+Object.entries(facts).map(([k,v])=>k+'='+v).join(';');
})
