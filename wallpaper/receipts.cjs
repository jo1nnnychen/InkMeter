'use strict';
// A completed turn can outlive a cached Stop registration. Only follow local
// accounting events, never a stale banner, a prompt or a running token count.
const fs=require('node:fs'), path=require('node:path');
const {createHash}=require('node:crypto');
const {record}=require('../plugins/inkmeter/scripts/usage.cjs');
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,32);
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const valid=n=>Number.isSafeInteger(n)&&n>=0;
const leaf=/^rollout-[0-9T:.-]+-([a-f0-9-]{36})\.jsonl$/i;
const rootDirs=['sessions','archived_sessions'];

function sessionId(rel) {
  const parts=rel.split(path.sep), id=leaf.exec(parts.pop())?.[1];
  return id&&uuid.test(id)&&parts.every(x=>/^\d{2,4}$/.test(x))?id:null;
}

// Keep only a bounded prefix of even a multi-megabyte image or tool result.
// In Codex Desktop the session and turn IDs precede the free-text fields.
function event(line) {
  const kind=/^\{"timestamp":"[^"]+",(?:"ordinal":\d+,)?"type":"(session_meta|token_usage_record|event_msg)","payload":\{/.exec(line)?.[1];
  if(!kind)return;
  if(kind==='event_msg'&&!/^\s*"type":"(?:task_started|turn_aborted|task_complete)"/.test(line.slice(line.indexOf('"payload":{')+11)))return;
  const boundary=kind==='session_meta'?',\"base_instructions\":':kind==='event_msg'?',\"last_agent_message\":':null;
  const end=boundary?line.indexOf(boundary):-1;
  try{return JSON.parse(end===-1?line:line.slice(0,end)+'}}')}catch{return}
}

class Reader {
  constructor(id) {
    this.id=id;this.offset=0;this.partial='';this.open=new Map();this.accepted=false;
  }
  consume(bytes,emit) {
    let start=0;
    while(start<bytes.length){
      const nl=bytes.indexOf(10,start);
      const end=nl<0?bytes.length:nl;
      const room=16384-this.partial.length;
      if(room>0)this.partial+=bytes.toString('latin1',start,Math.min(end,start+room));
      if(nl<0)break;
      const r=event(this.partial);
      this.partial='';start=end+1;
      if(!r)continue;
      const p=r.payload;
      if(r.type==='session_meta'){
        this.open.clear();
        this.accepted=p.id===this.id&&(!p.session_id||p.session_id===this.id)&&
          typeof p.source==='string'&&p.source!=='subagent'&&p.thread_source!=='subagent';
        continue;
      }
      const t=p.turn_id;
      if(!this.accepted||!uuid.test(t)||(p.root_turn_id&&p.root_turn_id!==t))continue;
      if(r.type==='token_usage_record'){
        if(p.thread_id!==this.id||p.session_id!==this.id||!this.open.has(t))continue;
        const v=p.turn_token_usage;
        // Each record already contains the cumulative value for this turn.
        this.open.set(t,v&&valid(v.input_tokens)&&valid(v.output_tokens)?
          (valid(v.total_tokens)?v.total_tokens:v.input_tokens+v.output_tokens):null);
      }else if(p.type==='task_started'){
        this.open.set(t,null);
      }else if(p.type==='turn_aborted'){
        this.open.delete(t);
      }else if(p.type==='task_complete'){
        const n=this.open.get(t);this.open.delete(t);
        const when=Date.parse(r.timestamp);
        if(valid(n)&&valid(when))emit({session:this.id,turn:t,total:n,when});
      }
    }
    this.offset+=bytes.length;
  }
}

function ledger(home) {
  const db=path.join(home,'inkmeter','usage.json');
  if(!fs.existsSync(db))return {};
  if(!fs.lstatSync(db).isFile())throw Error('Invalid ledger');
  const s=JSON.parse(fs.readFileSync(db,'utf8'));
  if(s.v!==1||!s.sessions||typeof s.sessions!=='object')throw Error('Unexpected ledger');
  return s.sessions;
}
function receiptKey(r){return hash(hash(r.session)+':'+r.turn)}

function reconcile(home,items,now=new Date()) {
  const sessions=ledger(home);
  const seen=new Set();
  let missing=0;
  for(const r of items){
    const id=receiptKey(r);
    if(seen.has(id)||sessions[hash(r.session)]?.ids.includes(id))continue;
    if(r.when>now.getTime()+60000)continue;
    // A concurrent Stop may already be writing. record checks again under
    // usage.lock, atomically committing the ID and both counts together.
    record(home,r.session,r.turn,r.total,now,new Date(r.when));
    seen.add(id);missing++;
  }
  return missing;
}
module.exports={Reader,sessionId,rootDirs,reconcile,receiptKey};
