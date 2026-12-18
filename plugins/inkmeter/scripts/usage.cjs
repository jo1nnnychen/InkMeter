'use strict';
// Shared by Stop and the local completion check. Both use the very same lock and IDs.
const fs = require('node:fs');
const path = require('node:path');
const {createHash, randomBytes} = require('node:crypto');
const digest = value => createHash('sha256').update(value).digest('hex').slice(0,32);
const count = value => Number.isSafeInteger(value) && value>=0;
const dayKey = d => [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');

function record(home, sessionId, turnId, total, now = new Date(), completed = now) {
  if(!count(total)||typeof sessionId!=='string'||!sessionId||typeof turnId!=='string'||!turnId||
     !path.isAbsolute(home)||/^[/\\]{2}/.test(home))throw Error('Invalid local receipt');
  const dir=path.join(home,'inkmeter');
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  if(fs.lstatSync(dir).isSymbolicLink())throw Error('Linked store');
  const db=path.join(dir,'usage.json'),lock=path.join(dir,'usage.lock');
  const temp=path.join(dir,'usage.'+randomBytes(8).toString('hex')+'.tmp');
  const end=Date.now()+650, wait=new Int32Array(new SharedArrayBuffer(4));
  const key=digest(sessionId),turn=digest(key+':'+turnId),day=dayKey(now);
  let fd;
  for(;;){
    try{fd=fs.openSync(lock,'wx',0o600);break;}catch(e){
      if(!['EEXIST','EBUSY','EPERM','EACCES'].includes(e.code)||Date.now()>=end)throw e;
      try{
        if(Date.now()-fs.lstatSync(lock).mtimeMs>60000)fs.unlinkSync(lock);
      }catch(e){if(!['ENOENT','EPERM','EACCES'].includes(e.code))throw e;}
      Atomics.wait(wait,0,0,10);
    }
  }
  try {
    let state={v:1,sessions:{},date:day,today:0};
    try{
      if(fs.lstatSync(db).isSymbolicLink())throw Error('Linked usage');
      state=JSON.parse(fs.readFileSync(db,'utf8'));
    }catch(e){if(e.code!=='ENOENT')throw e;}
    if(state.v!==1||!state.sessions||Array.isArray(state.sessions)||typeof state.sessions!=='object'||!count(state.today))throw Error('Unexpected usage file');
    const session=state.sessions[key]??={n:0,ids:[]};
    if(!count(session.n)||!Array.isArray(session.ids))throw Error('Unexpected session');
    // Late receipts belong to their session but never roll a newer day backwards.
    if(day>state.date){state.date=day;state.today=0;}
    if(!session.ids.includes(turn)){
      session.n+=total;session.ids.push(turn);
      if(dayKey(completed)===state.date)state.today+=total;
      if(!count(session.n)||!count(state.today))throw Error('Receipt overflow');
      fs.writeFileSync(temp,JSON.stringify(state),{flag:'wx',mode:0o600,flush:true});
      for(;;){
        try{fs.renameSync(temp,db);break;}catch(e){
          if(!['EPERM','EBUSY','EACCES'].includes(e.code)||Date.now()>=end)throw e;
          Atomics.wait(wait,0,0,12);
        }
      }
    }
    return {session:session.n,today:state.today};
  } finally {
    fs.closeSync(fd);
    try{fs.unlinkSync(temp);}catch{}
    fs.unlinkSync(lock);
  }
}
module.exports={record,dayKey};
