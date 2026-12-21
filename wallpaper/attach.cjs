'use strict';
// One-shot loader. Only connects to the verified, locally started Store app.
const fs=require('node:fs'), path=require('node:path'), http=require('node:http');
const {execFileSync}=require('node:child_process');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const own=p=>fs.readFileSync(path.join(__dirname,p),'utf8');
const localized=file=>own(file).replace('__CLIENT_LANGUAGE__',()=>'('+require('./locale.cjs').toString()+')');
const src=()=>localized('layer.js').replace('__CSS__',()=>JSON.stringify(own('panel.css'))).replace('__MARKUP__',()=>JSON.stringify(own('panel.html')));
const meter=()=>localized('meter.js').replace('__METER_CSS__',()=>JSON.stringify(own('meter.css')));
const glass=()=>own('glass.js')
  .replace('__INK_FRAME_FACTORY__',()=>'('+require('./frames.cjs').toString()+')')
  .replace('__INK_CONTRAST__',()=>'('+require('./contrast.cjs').toString()+')')
  .replace('__GLASS_CSS__',()=>JSON.stringify(own('glass.css')));
const themeModes=['wallcheck','glass','glasscheck','glassoff','cleanup'];
async function mount(mode,version,layer,meter,glass){
  if(window!==window.top||location.protocol!=='app:'||location.host!=='-'||location.pathname!=='/index.html')return 'wrong-page';
  function stop(){
    for(const name of ['inkmeter.compact.v1','inkmeter.glass.v1','inkmeter.layer.v2']){
      try{window[Symbol.for(name)]?.stop();}catch{}
    }
  }
  if(mode==='cleanup'){
    stop();
    if(document.querySelector('#inkmeter-wallpaper-v2,#inkmeter-compact-v1,[data-ink-glass],[data-ink-solid]'))return 'unsupported';
    try{
      localStorage.removeItem('inkmeter.glass.enabled.v1');
      localStorage.removeItem('inkmeter.wallpaper.backup.v1');
      await new Promise((ok,no)=>{
        const req=indexedDB.deleteDatabase('inkmeter-local-wallpaper-v1');
        const timer=setTimeout(no,3200);
        req.onsuccess=()=>{clearTimeout(timer);ok()};
        req.onerror=req.onblocked=()=>{clearTimeout(timer);no()};
      });
      return 'ready:clean';
    }catch{return 'unsupported'}
  }
  const doc=document;
  if(!doc.body||doc.readyState==='loading')return 'waiting';
  // A minimized main window can remain hidden throughout startup. Install only
  // on a recognizable desktop workspace and defer geometry until it is shown.
  const background=doc.visibilityState!=='visible' || innerWidth<350 || innerHeight<325;
  if(background&&(mode!=='auto'||!doc.querySelector('[data-app-shell-frame] [data-app-shell-main-surface]')))return 'waiting';
  const compatible=()=>doc.querySelector('#root,#app,main,[data-codex-window-type]')&&
    doc.querySelector('[data-composer-layout],[data-sidebar-navigation-root],[data-app-shell-main-surface],[data-app-shell-frame]');
  try{
    if(!/^\d+\.\d+\.\d+(?:\.\d+)?$/.test(version)||Number(version.split('.')[0])<26)throw Error();
    for(let n=0;n<20&&!compatible();n++)await new Promise(ok=>setTimeout(ok,200));
    if(!compatible()){
      if(mode==='auto')return 'waiting';
      throw Error();
    }
    // A second startup pass repairs a replaced document without restarting
    // working components, dismissing settings or resetting the meter.
    if(mode==='auto'&&window[Symbol.for('inkmeter.layer.v2')]?.backgroundReady===3&&
      doc.getElementById('inkmeter-wallpaper-v2')&&window[Symbol.for('inkmeter.compact.v1')]&&
      window[Symbol.for('inkmeter.glass.v1')]?.adaptive===2)return 'ready';
    const state=await layer(mode==='settings');
    if(state==='waiting')return state;
    if(state!=='ready'||meter('auto')!=='ready'||glass('auto')!=='ready')throw Error();
    if(!doc.getElementById('inkmeter-wallpaper-v2')||!window[Symbol.for('inkmeter.compact.v1')]||!window[Symbol.for('inkmeter.glass.v1')])throw Error();
    return 'ready';
  }catch{
    stop();
    if(!doc.getElementById('inkmeter-incompatible')){
      const msg=doc.createElement('div');
      msg.id='inkmeter-incompatible';msg.setAttribute('role','status');
      msg.style.cssText='position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#29292c;color:white;border-radius:12px;padding:9px 15px;z-index:2147483600;pointer-events:none';
      msg.textContent=/^zh\b/i.test(doc.documentElement.lang||navigator.language)?'墨尺暂不兼容此界面，已保留原版。':'InkMeter is incompatible with this view. Native appearance retained.';
      doc.body.append(msg);setTimeout(()=>msg.remove(),4200);
    }
    return 'notified';
  }
}
function bundle(mode,version=''){
  if(mode==='wallcheck')return own('wallcheck.js')+'()';
  if(mode==='cleanup')return '('+mount.toString()+')("cleanup")';
  if(themeModes.includes(mode))return glass()+'('+JSON.stringify(mode)+')';
  if(['compact','status','off'].includes(mode))return meter()+'('+JSON.stringify(mode)+')';
  return '('+mount.toString()+')('+[JSON.stringify(mode),JSON.stringify(version),src(),meter(),glass()].join(',')+')';
}
function desktop(t,port){
  if(t.type!=='page'||!t.webSocketDebuggerUrl||!t.id||!/^[a-f0-9-]+$/i.test(t.id))return false;
  try{
    const a=new URL(t.url),w=new URL(t.webSocketDebuggerUrl);
    return a.protocol==='app:' && a.host==='-' && a.pathname==='/index.html' && !a.username && !a.password &&
      w.protocol==='ws:' && w.host==='127.0.0.1:'+port && !w.username && !w.password && !w.search && !w.hash && w.pathname==='/devtools/page/'+t.id;
  }catch{return false;}
}
function pages(port){
  return new Promise((resolve,reject)=>{
    const req=http.get({hostname:'127.0.0.1',port,path:'/json/list',agent:false,timeout:1500},res=>{
      if(res.statusCode!==200){res.resume();reject(Error('unavailable'));return;}
      let data='';res.setEncoding('utf8');
      res.on('data',b=>{data+=b;if(data.length>1024*1024)req.destroy(Error('size'));});
      res.on('end',()=>{try{resolve(JSON.parse(data).filter(t=>desktop(t,port)));}catch{reject(Error('type'));}});
      res.on('error',reject);
    });
    req.on('timeout',()=>req.destroy(Error('timeout')));req.on('error',reject);
  });
}
function check(port,pid){
  const exe=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const ps="$ErrorActionPreference='Stop'; $app=Get-AppxPackage -Name OpenAI.Codex | Where-Object PublisherId -eq '2p2nqsd0c76g0' | Select-Object -First 1; "+
    "$main=Get-CimInstance Win32_Process -Filter 'ProcessId="+pid+"'; "+
    "$listen=@(Get-NetTCPConnection -State Listen -LocalPort "+port+"); "+
    "if(!$app -or $main.ExecutablePath -ne (Join-Path $app.InstallLocation 'app\\ChatGPT.exe') -or $main.CommandLine -match '--type=' -or $main.CommandLine -notmatch '(?:^|\\s)--inkmeter-local-wallpaper(?:\\s|$)' -or $main.CommandLine -notmatch '(?:^|\\s)--remote-debugging-address=127[.]0[.]0[.]1(?:\\s|$)' -or $main.CommandLine -notmatch '(?:^|\\s)--remote-debugging-port="+port+"(?:\\s|$)' -or $listen.Count -ne 1 -or $listen[0].OwningProcess -ne "+pid+" -or $listen[0].LocalAddress -ne '127.0.0.1'){exit 2}; 'ok'";
  return execFileSync(exe,['-NoLogo','-NoProfile','-NonInteractive','-Command',ps],{timeout:12000,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','ignore']}).trim()==='ok';
}
function completeSocket(ws,waitMs=900){
  let done=false,resolve,state,timer;
  const result=new Promise(ok=>{resolve=ok});
  ws.onclose=()=>{done=true;clearTimeout(timer);resolve(state||'closed')};
  function finish(value){
    if(done)return;
    done=true;state=value;
    timer=setTimeout(()=>resolve('close-timeout'),waitMs);
    try{ws.close()}catch{clearTimeout(timer);resolve('close-error')}
  }
  return {finish,result};
}
function install(t,mode,port,pid,version){
  return new Promise(resolve=>{
    const ws=new WebSocket(t.webSocketDebuggerUrl);
    const {finish,result}=completeSocket(ws);
    const timer=setTimeout(()=>finish('timeout'),17000);
    result.then(state=>{clearTimeout(timer);resolve(state)});
    ws.onerror=()=>finish('error');
    ws.onopen=()=>{
      try{
        if(!check(port,pid))return finish('unverified');
        ws.send(JSON.stringify({method:'Runtime.evaluate',id:1,params:{
          expression:bundle(mode,version),returnByValue:true,awaitPromise:true,
          userGesture:false,allowUnsafeEvalBlockedByCSP:false
        }}));
      }catch{finish('unverified');}
    };
    ws.onmessage=e=>{
      try{
        const r=JSON.parse(e.data);
        if(r.id===1)finish(r.result?.result?.value||'unsupported');
      }catch{finish('error');}
    };
  });
}
async function main(){
  const port=Number(process.argv[2]),pid=Number(process.argv[3]);
  if(!Number.isInteger(port)||port<49152||port>65535||!Number.isSafeInteger(pid)||pid<1||typeof WebSocket!=='function')return 2;
  const mode=process.argv[4]||'auto';
  if(!['auto','settings','compact','status','off',...themeModes].includes(mode))return 2;
  const simple=['compact','status','off',...themeModes].includes(mode);
  // Store updates sometimes leave only a splash screen for more than 32s.
  // Retry on a fresh verified connection, never keep a socket between probes.
  const end=Date.now()+(simple?8000:mode==='auto'?120000:32000);
  while(Date.now()<end){
    const views=await pages(port).catch(()=>[]);
    if(views.length){
      const results=await Promise.all(views.slice(0,5).map(t=>install(t,mode,port,pid,process.argv[5])));
      if(mode==='cleanup')return results.every(s=>s==='ready:clean')?0:4;
      if(simple){
        const themeResult=/^ready:(?:dark|light|contrast|off|solid);blur=[01];motion=[01](?:;[a-z]{3,12}=\d{1,6}\/\d{1,6}){8}$/;
        const states=results.filter(s=>typeof s==='string' && (themeModes.includes(mode)?(themeResult.test(s)||/^ready:wall(?:;[a-z]{2,12}=\d{1,3}){20}$/.test(s)||s==='not-loaded'):/^(?:ready:[a-z]+(?:;row=(?:footer|composer|none);gap=-?\d+;width=\d+;fit=\d+)?|not-loaded)$/.test(s)));
        if(states.length){console.log(states.join('\n'));return states.some(s=>s.startsWith('ready:'))?0:4;}
      }
      if(results.includes('ready'))return 0;
      if(results.includes('notified'))return 7;
      if(results.includes('unverified'))return 3;
      if(results.includes('unsupported')&&mode!=='auto')return 4;
    }
    await delay(650);
  }
  return 5;
}
if(require.main===module)main().then(code=>process.exit(code),()=>process.exit(6));
module.exports={desktop,src,meter,glass,bundle,completeSocket};
