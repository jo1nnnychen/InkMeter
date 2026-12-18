'use strict';
// Runs only for the lifetime of a desktop session started by InkMeter.
// No network, debugger, background service, startup task or transcript copies.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {Reader,rootDirs,sessionId,reconcile,receiptKey}=require('./receipts.cjs');
const marker=home=>path.join(home,'inkmeter','ui.installed');
function enabled(home) {
  try{
    if(!fs.lstatSync(marker(home)).isFile()||
       !fs.lstatSync(path.join(home,'inkmeter')).isDirectory())return false;
    const file=path.join(home,'config.toml'),info=fs.lstatSync(file);
    if(!info.isFile()||info.size>1048576)return false;
    const config=fs.readFileSync(file,'utf8');
    const plugin='plugins."inkmeter@inkmeter-local"';
    const hook='hooks.state."inkmeter@inkmeter-local:hooks/hooks.json:stop:0:0"';
    let section='',active=false,trusted=false;
    for(const line of config.split(/\r?\n/)){
      const header=/^\s*\[([^\]]+)\]/.exec(line);
      if(header){section=header[1].trim().replaceAll("'",'"');continue}
      if(section===plugin&&/^\s*enabled\s*=\s*true\b/.test(line))active=true;
      if(section===hook&&/^\s*trusted_hash\s*=\s*["']sha256:[a-f0-9]{64}["']/.test(line))trusted=true;
      if(((section===hook||section==='hooks')&&/^\s*enabled\s*=\s*false\b/.test(line))||
         (section==='features'&&/^\s*hooks\s*=\s*false\b/.test(line)))return false;
    }
    return active&&trusted;
  }catch{return false}
}

function follow(home,{from,alive=()=>true,delay=900,interval=45000,onBatch=()=>{},onError=()=>{}}={}){
  if(!path.isAbsolute(home)||/^[/\\]{2}/.test(home)||!fs.lstatSync(home).isDirectory())throw Error('Local home required');
  const since=from??fs.statSync(marker(home)).birthtimeMs;
  const readers=new Map(),batch=new Map(),watchers=new Map(),dirty=new Map();
  let stopped=false,busy=false,refresh,guard,flushTimer,readTimer;
  const attempt=()=>{
    flushTimer=null;
    if(stopped||!batch.size)return;
    if(!alive())return stop();
    try{
      const receipts=[...batch.values()];
      const missing=reconcile(home,receipts);
      batch.clear();onBatch(missing,receipts.length);
    }catch(e){
      onError(e.code||'store');
      flushTimer=setTimeout(attempt,3000);
    }
  };
  function collect(r){
    if(stopped||r.when<since)return;
    batch.set(receiptKey(r),r);
    if(!flushTimer)flushTimer=setTimeout(attempt,delay);
  }
  function schedule(root,rel){
    if(stopped||!rel||!sessionId(rel))return;
    dirty.set(path.join(root,rel),{root,rel});
    if(!busy&&!readTimer)readTimer=setTimeout(drain,Math.min(delay,300));
  }
  async function drain(){
    readTimer=null;busy=true;
    try{
      while(!stopped&&dirty.size){
        const [file,{root,rel}]=dirty.entries().next().value;
        dirty.delete(file);
        try{
          let dir=root;
          for(const part of [''].concat(rel.split(path.sep).slice(0,-1))){
            dir=path.join(dir,part);
            if(!fs.lstatSync(dir).isDirectory())throw Error('Not a local directory');
          }
          const st=fs.lstatSync(file);
          if(!st.isFile()||st.mtimeMs<since||!st.size)continue;
          let rd=readers.get(file);
          if(!rd||rd.ino!==st.ino||rd.offset>st.size){
            rd=new Reader(sessionId(rel));rd.ino=st.ino;readers.set(file,rd);
          }
          if(rd.offset===st.size)continue;
          const input=fs.createReadStream(file,{start:rd.offset,end:st.size-1,highWaterMark:128*1024});
          for await(const b of input){
            if(stopped)break;
            rd.consume(b,collect);
          }
        }catch(e){if(e.code!=='ENOENT')onError(e.code||'file')}
      }
    }finally{busy=false}
  }
  function scan(root,rel=''){
    if(stopped)return;
    for(const ent of fs.readdirSync(path.join(root,rel),{withFileTypes:true})){
      const name=path.join(rel,ent.name);
      if(ent.isDirectory()&&/^\d{2,4}$/.test(ent.name)&&name.split(path.sep).length<=3)scan(root,name);
      else if(ent.isFile()&&sessionId(name)){
        const full=path.join(root,name),st=fs.lstatSync(full),saved=readers.get(full);
        if(st.mtimeMs>=since&&(!saved||saved.offset!==st.size||saved.ino!==st.ino))schedule(root,name);
      }
    }
  }
  function sweep(){
    if(!alive())return stop();
    for(const name of rootDirs){
      const root=path.join(home,name);
      try{
        if(!fs.lstatSync(root).isDirectory())continue;
        if(!watchers.has(root)){
          try{
            const watcher=fs.watch(root,{recursive:true},(_,rel)=>schedule(root,rel));
            watchers.set(root,watcher);
            watcher.on('error',()=>{watcher.close();watchers.delete(root)});
          }catch{} // Periodic sweeps cover unsupported or coalesced notifications.
        }
        scan(root);
      }catch(e){if(e.code!=='ENOENT')onError(e.code||'scan')}
    }
  }
  function stop(){
    stopped=true;
    for(const watcher of watchers.values())watcher.close();
    clearInterval(refresh);clearInterval(guard);clearTimeout(readTimer);clearTimeout(flushTimer);
    watchers.clear();readers.clear();batch.clear();dirty.clear();
  }
  refresh=setInterval(sweep,interval);
  guard=setInterval(()=>{if(!alive())stop()},5000);
  sweep();
  return {stop,sweep};
}

if(require.main===module){
  const pid=Number(process.argv[2]),home=process.env.CODEX_HOME||path.join(os.homedir(),'.codex');
  const alive=()=>{
    if(!Number.isSafeInteger(pid)||pid<1||!enabled(home))return false;
    try{process.kill(pid,0);return true}catch{return false}
  };
  if(alive())follow(home,{alive});
}
module.exports={follow,enabled};
