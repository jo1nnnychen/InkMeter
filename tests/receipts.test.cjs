'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const fs=require('node:fs'),os=require('node:os'),{randomUUID}=require('node:crypto');
const {setTimeout:wait}=require('node:timers/promises');
const {Reader,sessionId,reconcile}=require('../wallpaper/receipts.cjs');
const {enabled,follow}=require('../wallpaper/verify-turns.cjs');
const {record,dayKey}=require('../plugins/inkmeter/scripts/usage.cjs');

function temp(t) {
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'meter-replay-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const dir=path.join(home,'sessions','2026','12','17');
  fs.mkdirSync(dir,{recursive:true});
  return {home,dir,db:()=>JSON.parse(fs.readFileSync(path.join(home,'inkmeter/usage.json'),'utf8'))};
}
const row=(type,payload,when=new Date())=>JSON.stringify({timestamp:when.toISOString(),ordinal:12,type,payload})+'\n';
const meta=(id,source='vscode')=>row('session_meta',{id,session_id:id,source,base_instructions:'test'});
const begin=t=>row('event_msg',{type:'task_started',turn_id:t,root_turn_id:t});
const use=(id,t,n)=>row('token_usage_record',{thread_id:id,session_id:id,turn_id:t,root_turn_id:t,
  turn_token_usage:{input_tokens:n-3,output_tokens:3,total_tokens:n}});
const end=(t,when)=>row('event_msg',{type:'task_complete',root_turn_id:t,turn_id:t,last_agent_message:'placeholder'},when);
const turn=(id,t,n)=>begin(t)+use(id,t,n-5)+use(id,t,n)+end(t);
const logFile=(dir,id)=>path.join(dir,'rollout-2026-12-17T15-26-00-'+id+'.jsonl');
const read=(id,lines)=>{const rd=new Reader(id),a=[];rd.consume(Buffer.from(lines),r=>a.push(r));return a};

test('only the last cumulative count of a completed top-level turn is eligible',()=>{
  const id=randomUUID(),one=randomUUID(),two=randomUUID(),other=randomUUID();
  const messages=meta(id)+row('response_item',{data:'x'.repeat(1024*1024)})+begin(one)+use(id,one,13)+
    use(id,one,42)+use(other,one,150)+end(one)+begin(two)+use(id,two,50);
  const rd=new Reader(id),collected=[],b=Buffer.from(messages);
  for(let i=0;i<b.length;i+=73)rd.consume(b.subarray(i,i+73),r=>collected.push(r));
  rd.consume(Buffer.from(row('event_msg',{type:'turn_aborted',turn_id:two})+end(two)),r=>collected.push(r));
  assert.deepEqual(collected.map(r=>r.total),[42]);
  assert.equal(read(id,meta(id,{subagent:{}})+turn(id,one,50)).length,0);
  assert.equal(read(id,meta(other)+turn(id,one,50)).length,0);
  assert.equal(read(id,meta(id)+begin(one)+use(id,one,100)+use(id,one,-1)+end(one)).length,0);
  assert.equal(sessionId(path.join('..',logFile('',id))),null);
});
test('Stop before or after fallback, repeated events and parallel conversations count once',t=>{
  const {home,db}=temp(t),id=randomUUID(),other=randomUUID(),a=randomUUID(),b=randomUUID();
  const events=read(id,meta(id)+turn(id,a,25)+turn(id,b,75)).concat(read(other,meta(other)+turn(other,b,80)));
  record(home,id,a,25);assert.equal(reconcile(home,[...events,...events]),2);
  assert.deepEqual(record(home,id,b,75),{session:100,today:180});
  assert.equal(reconcile(home,events),0);
  assert.deepEqual(Object.values(db().sessions).map(s=>s.ids.length),[2,1]);
  assert(!JSON.stringify(db()).includes(id));
});
test('a late previous-day turn does not reset or inflate today',t=>{
  const {home,db}=temp(t),id=randomUUID(),a=randomUUID(),b=randomUUID();
  const now=new Date(2026,11,18,0,0,1),yesterday=new Date(now-2000);
  record(home,id,b,200,now);
  const receipt={session:id,turn:a,total:14,when:+yesterday};
  reconcile(home,[receipt],now);
  assert.deepEqual([db().date,db().today,Object.values(db().sessions)[0].n],[dayKey(now),200,214]);
  assert.equal(reconcile(home,[receipt],now),0);
});
test('the desktop check requires an enabled plugin and reviewed hook',t=>{
  const {home}=temp(t);
  const config=path.join(home,'config.toml'),dir=path.join(home,'inkmeter');fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir,'ui.installed'),'');
  const content='[plugins."inkmeter@inkmeter-local"]\nenabled = true\n[hooks.state."inkmeter@inkmeter-local:hooks/hooks.json:stop:0:0"]\n';
  fs.writeFileSync(config,content);assert.equal(enabled(home),false);
  fs.appendFileSync(config,'trusted_hash = "sha256:'+'0'.repeat(64)+'"\n');assert.equal(enabled(home),true);
  fs.appendFileSync(config,'enabled = false\n');assert.equal(enabled(home),false);
});
test('real file notifications recover lost Stops, torn lines, replay and restart',async t=>{
  const {home,dir,db}=temp(t),id=randomUUID(),file=logFile(dir,id),first=randomUUID(),second=randomUUID();
  const errors=[];
  const start=()=>follow(home,{from:0,delay:25,interval:30000,onError:e=>errors.push(e)});
  let service=start();t.after(()=>service.stop());
  async function until(n){
    for(let i=0;i<120;i++){if(fs.existsSync(path.join(home,'inkmeter/usage.json'))&&db().today===n)return;await wait(25)}
    assert.fail('Did not reach '+n+' tokens: '+errors.join(','));
  }
  const data=meta(id)+turn(id,first,32);
  fs.writeFileSync(file,data.slice(0,-3));await wait(150);
  assert.equal(fs.existsSync(path.join(home,'inkmeter/usage.json')),false);
  fs.appendFileSync(file,data.slice(-3));await until(32);
  fs.appendFileSync(file,turn(id,second,58));await until(90);
  record(home,id,second,58);service.stop();
  fs.appendFileSync(file,turn(id,randomUUID(),19));service=start();await until(109);
  fs.appendFileSync(file,turn(id,first,32));await wait(250);
  assert.equal(db().today,109);assert.equal(Object.values(db().sessions)[0].ids.length,3);assert.deepEqual(errors,[]);
});
