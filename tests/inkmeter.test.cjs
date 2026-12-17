'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process');
const src=path.resolve(__dirname,'..'),file=n=>fs.readFileSync(path.join(src,n),'utf8');
const api=require('../plugins/inkmeter/scripts/report.cjs');
const attach=require('../wallpaper/attach.cjs');
function temp(t){const d=fs.mkdtempSync(path.join(os.tmpdir(),'inkmeter-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;}
function sample(t) {
 const d=temp(t),p=path.join(d,'fake.jsonl'),usage={input_tokens:610000,output_tokens:4000,cached_input_tokens:305000,total_tokens:614000};
 const event=(type,data)=>({type,timestamp:new Date().toISOString(),payload:{turn_id:'test-turn',...data}});
 fs.writeFileSync(p,[event('event_msg',{type:'task_started'}),event('event_msg',{type:'item_completed',item:{type:'AgentMessage',phase:'final_answer'},content_token_count:100,started_at_ms:100,completed_at_ms:2100}),event('token_usage_record',{turn_token_usage:usage,response_id:'r1'}),event('event_msg',{type:'task_complete',duration_ms:10000})].map(x=>JSON.stringify(x)).join('\n')+'\n');
 return {d,p,data:{turn_id:'test-turn',session_id:'test-session',locale:'en-US',transcript_path:p,hook_event_name:'Stop'}};
}
test('one resolver, portable hooks and scripts',()=>{
 const hook=JSON.parse(file('plugins/inkmeter/hooks/hooks.json')).hooks.Stop[0].hooks[0];
 assert.doesNotMatch(hook.commandWindows,/PROGRA~|[A-Z]:\\/i);
 for(const n of ['manage.ps1','wallpaper/launch.ps1','plugins/inkmeter/scripts/stop.ps1'])assert.match(file(n),/runtime\.ps1/);
});
test('disconnect on success and failure, validate local endpoint',async()=>{
 const addr='ws://127.0.0.1:50000/devtools/page/AB-12';
 const page={id:'AB-12',type:'page',webSocketDebuggerUrl:addr,url:'app://-/index.html'};
 assert(attach.desktop(page,50000));assert(!attach.desktop({...page,webSocketDebuggerUrl:addr.replace('127.0.0.1','example.com')},50000));
 for(const state of ['ready','error','timeout']){
 let closes=0,closed=false;
 const fake={close(){closes++;setTimeout(()=>{closed=true;fake.onclose()},5)}};
 const pending=attach.completeSocket(fake,50);pending.finish(state);pending.finish('other');
 assert.equal(await pending.result,state);assert.equal(closes,1);assert(closed);
 }
});
test('current accounting, duplicate hooks and subagents',t=>{
 const {d,p,data}=sample(t);const a=api.inspect(p,data.turn_id);
 assert.deepEqual([a.total,a.i,a.o,a.c,a.kind,a.speed],[614000,610000,4000,305000,'正文',50]);
 const prior=process.env.CODEX_HOME;process.env.CODEX_HOME=d;
 try{
 for(let i=0;i<2;i++)assert.match(api.run(data).systemMessage,/Turn 614,000 tokens.*Input 610,000.*Output 4,000.*Cache 50.0%.*Response 50.0 tok\/s.*Session 614,000.*Today 614,000/);
 assert.deepEqual(api.run({...data,agent_type:'subagent'}),{});
 assert.deepEqual(api.run({...data,stop_hook_active:true}),{});
 assert(!fs.readFileSync(path.join(d,'inkmeter','usage.json'),'utf8').includes('test-session'));
 }finally{if(prior===undefined)delete process.env.CODEX_HOME;else process.env.CODEX_HOME=prior}
});
test('restart, cross-session, midnight and replay',t=>{
 const {record}=require('../plugins/inkmeter/scripts/usage.cjs'),d=temp(t);
 const add=(s,r,n,k)=>record(d,s,r,n,new Date(2026,11,k,12));
 assert.deepEqual(add('a','1',15,2),{session:15,today:15});
 assert.deepEqual(add('b','1',24,2),{session:24,today:39});
 assert.deepEqual(add('a','2',13,3),{session:28,today:13});
 assert.deepEqual(add('a','1',15,3),{session:28,today:13});
});
test('parallel writers do not double-count',async t=>{
 const mod=require.resolve('../plugins/inkmeter/scripts/usage.cjs'),d=temp(t);
 await Promise.all(Array.from({length:12},(_,i)=>new Promise((ok,no)=>{
 const ps=spawn(process.execPath,['-e',"require(process.argv[1]).record(process.argv[2],'parallel',process.argv[3],5)",mod,d,''+(i%6)],{windowsHide:true,stdio:['ignore','ignore','inherit']});
 ps.on('error',no);ps.on('exit',n=>n?no(Error('writer failed')):ok());
 })));
 assert.deepEqual(require(mod).record(d,'parallel','0',5),{session:30,today:30});
});
test('frame guard requires three consecutive slow windows',()=>{
 const sample=require('../wallpaper/frames.cjs');
 const rate=sample();let time=0;
 const simulate=ms=>{let flag=false;for(let n=0;n<2000;n+=ms){time+=ms;flag=rate(time)||flag}return flag};
 rate(0);assert(!simulate(50));assert(!simulate(50));assert(!simulate(20));
 assert(!simulate(50));assert(!simulate(50));assert(simulate(50));
});
test('unknown structure and keyboard settings',()=>{
 assert.match(attach.bundle('auto'),/inkmeter-incompatible/);
 assert.match(file('wallpaper/glass.js'),/1\.28/);
 assert.match(file('wallpaper/glass.js'),/focus-within/);
});
test('damaged store preserves original data and per-turn output', t=>{
 const {d,data}=sample(t),dir=path.join(d,'inkmeter'),db=path.join(dir,'usage.json');
 fs.mkdirSync(dir);fs.writeFileSync(db,'{incomplete');
 const prior=process.env.CODEX_HOME;process.env.CODEX_HOME=d;
 try{
   const out=api.run(data);
   assert.match(out.systemMessage,/Turn 614,000/);assert.doesNotMatch(out.systemMessage,/Session/);
   assert.equal(fs.readFileSync(db,'utf8'),'{incomplete');
   assert.deepEqual(fs.readdirSync(dir),['usage.json']);
 }finally{if(prior===undefined)delete process.env.CODEX_HOME;else process.env.CODEX_HOME=prior}
});
test('format is accepted by the meter including unavailable fields',()=>{
 const code=attach.meter().match(/const report=\/(.*?)\/;/)[1],pattern=new RegExp(code);
 for(const speed of [null,49.5])for(const c of [null,12]){
   const s=api.render({total:614000,i:610000,o:4000,c,kind:'全轮',speed},{session:3200000,today:18500000});
   assert.deepEqual(pattern.exec(s.replace(/\s+/g,' ')).slice(7),['3,200,000','18,500,000']);
 }
});
test('frame target and suspended windows',()=>{
 const rate=require('../wallpaper/frames.cjs')();
 let time=0;rate(time);
 for(let i=0;i<240;i++)assert(!rate(time+=1000/30-0.001));
 for(let i=0;i<2;i++){for(let j=0;j<60;j++)assert(!rate(time+=50));assert(!rate(time+=10000))}
});
test('Stop has no outbound network dependency',t=>{
 const {d,data}=sample(t);
 const script=String.raw`
 let attempted=false;
 function blocked(){attempted=true;throw Error('offline')}
 require('node:net').Socket.prototype.connect=blocked;
 for(const name of ['http','https'])for(const op of ['get','request'])require('node:'+name)[op]=blocked;
 globalThis.WebSocket=globalThis.fetch=blocked;
 const result=require(process.argv[1]).run(JSON.parse(process.argv[2]));
 if(!result.systemMessage||attempted)process.exitCode=1;
 `;
 const child=require('node:child_process').spawnSync(process.execPath,['-e',script,require.resolve('../plugins/inkmeter/scripts/report.cjs'),JSON.stringify(data)],{
   env:{...process.env,CODEX_HOME:d},windowsHide:true});
 assert.equal(child.status,0,String(child.stderr));
});

test('Stop follows client language, keeps totals and uses system language as fallback',t=>{
 const {d,data}=sample(t);
 const env=process.env.CODEX_LOCALE;delete process.env.CODEX_LOCALE;
 const prior=process.env.CODEX_HOME;process.env.CODEX_HOME=d;
 try {
   const english=api.run({...data,locale:'en-US'}).systemMessage;
   assert.match(english,/^Turn 614,000 tokens.*Input 610,000.*Output 4,000.*Cache 50.0%.*Response 50.0 tok\/s.*Session 614,000.*Today 614,000$/);
   const chinese=api.run({...data,ui_locale:'zh-Hans'}).systemMessage;
   assert.match(chinese,/^本轮 614,000 Token.*会话 614,000.*今日 614,000$/);
   assert.equal(api.language({},d,'fr-FR'),'en');
   assert.equal(api.language({},d,'zh-TW'),'zh-CN');
   fs.writeFileSync(path.join(d,'config.toml'),'[desktop]\nlocaleOverride = "en-US"\n[other]\nlocaleOverride = "zh-CN"');
   assert.equal(api.language({},d,'zh-CN'),'en');
   fs.writeFileSync(path.join(d,'config.toml'),'[desktop]\nlocaleOverride = "zh-CN"');
   assert.equal(api.language({},d,'en-GB'),'zh-CN');
   assert.equal(api.language({locale:'en'},d,'zh-CN'),'en');
   assert.equal(api.language({locale:'ja-JP'},d,'zh-CN'),'en');
   assert.deepEqual(fs.readdirSync(path.join(d,'inkmeter')),['usage.json']);
 }finally{if(env!==undefined)process.env.CODEX_LOCALE=env;if(prior===undefined)delete process.env.CODEX_HOME;else process.env.CODEX_HOME=prior}
});
test('Both language formats parse with the same values, including v2.0 messages',()=>{
 const report=new RegExp(attach.meter().match(/const report=\/(.*?)\/;/)[1]);
 for(const lang of ['en','zh-CN'])for(const kind of ['正文','全轮'])for(const speed of [null,24]){
    const v=api.render({total:3000,i:2000,o:1000,c:500,kind,speed},{session:3100,today:4900},lang);
    assert.equal(v.startsWith('本轮 '),lang==='zh-CN');
    const m=report.exec(v.replace(/\s+/g,' '));assert(m,v);
    assert.deepEqual([m[1],m[4],m[7],m[8]],['3,000','25.0%','3,100','4,900']);
 }
 assert(report.test('本轮 3,000 Token · 输入 2,000 · 输出 1,000 · 速度 —'));
 assert(!report.test('Today 2,000'));
});
