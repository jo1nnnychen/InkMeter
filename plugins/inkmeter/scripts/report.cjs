'use strict';
// InkMeter – a local Stop hook. Node 22+, no package dependencies.
const fs = require('node:fs');
const path = require('node:path');
const limit = 16 * 1024 * 1024, chunk = 64 * 1024, lineLimit = 768 * 1024;
const valid = n => Number.isSafeInteger(n) && n >= 0;
function counts(v) {
  if (!v || !valid(v.input_tokens) || !valid(v.output_tokens)) return null;
  const i = v.input_tokens, o = v.output_tokens;
  const c = valid(v.cached_input_tokens) && v.cached_input_tokens <= i ? v.cached_input_tokens : null;
  return {i, o, c, total:valid(v.total_tokens)?v.total_tokens:i+o};
}
// Read backwards. Oversized tool outputs or pasted images are never assembled.
function *records(file) {
  const fd = fs.openSync(file,'r');
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) return;
    let pos = stat.size, floor = Math.max(0, pos-limit);
    let head = '', oversized = false;
    const buf = Buffer.allocUnsafe(chunk);
    while(pos > floor) {
      const len = Math.min(pos-floor,chunk);
      pos -= len;
      const n = fs.readSync(fd,buf,0,len,pos);
      if (n !== len) return;
      // latin1 preserves every byte until complete JSON lines are reassembled.
      const parts = buf.toString('latin1',0,n).split('\n');
      for (let j=parts.length-1;j>=0;j--) {
        if (!oversized) {
          if (parts[j].length+head.length>lineLimit) {head=''; oversized=true;}
          else head=parts[j]+head;
        }
        if (j===0 && pos!==0) break;
        const s = head; head=''; oversized=false;
        const prefix=s.slice(0,600);
        if (!/"type"\s*:\s*"(?:event_msg|token_usage_record)"/.test(prefix)) continue;
        if (!/token_usage_record|task_started|task_complete|token_count|item_completed|turn_aborted/.test(prefix)) continue;
        if (prefix.includes('"item_completed"') && !prefix.includes('"AgentMessage"')) continue;
        let r;
        try {r=JSON.parse(Buffer.from(s,'latin1').toString('utf8'));} catch {continue;}
        if (r?.payload && (r.type==='event_msg'||r.type==='token_usage_record')) yield r;
      }
    }
  } finally {fs.closeSync(fd);}
}
function inspect(file,id) {
  let use=null, end=0, start=0, duration=0, text=null, lastStamp=0;
  let finalPending=false;
  let previous=null, legacy=null, sums=null, inScope=false, firstId=null;
  const seen = new Set();
  for(const r of records(file)) {
    const p=r.payload, when=Date.parse(r.timestamp);
    if(p.type==='task_started') {
      if(p.turn_id!==id) return null;
      start=when; inScope=true; break;
    }
    if(p.turn_id && p.turn_id!==id) {
      if (p.type==='task_complete'||p.type==='turn_aborted'||r.type==='token_usage_record') break;
      continue;
    }
    if(p.turn_id===id) inScope=true;
    if(p.type==='turn_aborted') return null;
    if(p.type==='task_complete') {
      if(valid(p.duration_ms)) duration=p.duration_ms;
      end=when;
    }
    if(p.type==='item_completed' && p.item?.type==='AgentMessage' && !text &&
       (!p.item.phase||p.item.phase==='final_answer') && valid(p.content_token_count) &&
       p.content_token_count>0 && valid(p.started_at_ms) && valid(p.completed_at_ms)) {
      if(!use && !lastStamp && p.item.phase==='final_answer') finalPending=true;
      const dt=p.completed_at_ms-p.started_at_ms;
      if(dt>=80 && dt<=3600000) text={n:p.content_token_count,dt};
    }
    if(r.type==='token_usage_record' && p.turn_id===id) {
      if(!lastStamp) lastStamp=when;
      if(!firstId) firstId=p.response_id;
      if(!use && (p.response_id===firstId || !p.response_id)) use=counts(p.turn_token_usage);
      if (!use && p.response_id && !seen.has(p.response_id)) {
        seen.add(p.response_id);
        const a=counts(p.usage);
        if(a) {
          if(!sums) sums={i:0,o:0,c:0,total:0};
          for(const key of ['i','o','total']) sums[key]+=a[key];
          sums.c=(sums.c===null||a.c===null)?null:sums.c+a.c;
        }
      }
      if(use && text) break;
    }
    if(p.type==='token_count' && !use && !sums && p.info) {
      const a=counts(p.info.total_token_usage), b=counts(p.info.last_token_usage);
      if(a && b && a.i>=b.i && a.o>=b.o) {
        if(!legacy){legacy=a;previous=a;lastStamp=when;}
        if(a.i<=previous.i && a.o<=previous.o) previous={i:a.i-b.i,o:a.o-b.o,
          c:(a.c==null||b.c==null)?null:a.c-b.c,total:a.total-b.total};
      }
    }
  }
  if(!inScope || finalPending) return null;
  if(!use && start && sums) use=sums;
  if(!use && start && legacy && previous) {
    const i=legacy.i-previous.i,o=legacy.o-previous.o;
    if(i>=0 && o>=0 && i+o>0) use={i,o,c:legacy.c==null||previous.c==null?null:legacy.c-previous.c,total:i+o};
  }
  if(!use) return null;
  if(!duration && start) duration=(end||lastStamp)-start;
  const normal = text && text.n<=use.o && text.n*1000/text.dt<2000;
  const speed=normal ? text.n*1000/text.dt : duration>=100 ? use.o*1000/duration : null;
  return {...use, speed: Number.isFinite(speed) && speed>=0 ? speed:null,
    kind:normal?'正文':'全轮', textTokens:normal?text.n:null, millis:normal?text.dt:duration};
}
const fmt = n=>n.toLocaleString('en-US');
// Read locale hints on each Stop. Nothing is persisted and no setting is modified.
function language(data,home,systemLang=Intl.DateTimeFormat().resolvedOptions().locale){
  const normalize=value=>typeof value==='string'&&/^[a-z]{2,3}(?:[-_][a-z\d]{2,8})*$/i.test(value)?value:null;
  let code=normalize(data?.ui_locale)||normalize(data?.locale)||normalize(process.env.CODEX_LOCALE);
  if(!code&&home&&path.isAbsolute(home)&&!/^[/\\]{2}/.test(home)){
    try{
      const file=path.join(home,'config.toml'),stat=fs.lstatSync(file);
      if(stat.isFile()&&stat.size<1024*1024){
        let section='';
        for(const line of fs.readFileSync(file,'utf8').split(/\r?\n/)){
          const table=/^\s*\[([^\]]+)/.exec(line);
          if(table){section=table[1].trim();continue;}
          if(section&&!['desktop','app'].includes(section))continue;
          const m=/^\s*(?:(?:desktop|app)\.)?(?:localeOverride|locale_override)\s*=\s*["']([a-zA-Z\d_-]+)["']\s*(?:#.*)?$/.exec(line);
          if(m&&normalize(m[1]))code=m[1];
        }
      }
    }catch{}
  }
  return /^zh(?:[-_]|$)/i.test(code||systemLang)?'zh-CN':'en';
}
function render(a,totals,lang='en') {
  const zh=lang==='zh-CN';
  const fields=[(zh?'本轮 ':'Turn ')+fmt(a.total)+(zh?' Token':' tokens'),
    (zh?'输入 ':'Input ')+fmt(a.i),(zh?'输出 ':'Output ')+fmt(a.o)];
  if(a.c!=null&&a.c>=0&&a.i>0&&a.c<=a.i)fields.push((zh?'缓存 ':'Cache ')+(100*a.c/a.i).toFixed(1)+'%');
  const kind=zh?a.kind:a.kind==='正文'?'Response':'Full turn';
  fields.push(a.speed==null?(zh?'速度 —':'Speed —'):kind+' '+a.speed.toFixed(1)+' tok/s');
  if(totals)fields.push((zh?'会话 ':'Session ')+fmt(totals.session),(zh?'今日 ':'Today ')+fmt(totals.today));
  return fields.join('  ·  ');
}
function run(data) {
  if(data?.hook_event_name!=='Stop'||data.stop_hook_active===true||data.agent_type==='subagent') return {};
  let file=data.transcript_path; const id=data.turn_id;
  if(typeof file==='string' && /^\\\\\?\\[A-Za-z]:\\/.test(file)) file=file.slice(4);
  if(typeof file!=='string'||!path.isAbsolute(file)||!file.endsWith('.jsonl')||
    /^[/\\]{2}/.test(file)||typeof id!=='string'||!id||id.length>160) return {};
  try {
    let a=inspect(file,id);
    // Some clients flush the accounting row shortly after starting the hook.
    if(!a || !a.textTokens) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,100);
      a=inspect(file,id)||a;
    }
    if(!a)return {};
    const home=process.env.CODEX_HOME||path.join(require('node:os').homedir(),'.codex');
    let totals;
    try{
      const session=data.session_id||data.thread_id||path.basename(file,'.jsonl');
      totals=require('./usage.cjs').record(home,session,id,a.total);
    }catch{} // Do not block the current turn if persistence is unavailable.
    return {systemMessage:render(a,totals,language(data,home))};
  } catch {return {};}
}
function main() {
  let result={};
  try {result=run(JSON.parse(fs.readFileSync(0,'utf8').replace(/^\uFEFF/,'')));} catch {}
  // ASCII-safe stdout for both Windows PowerShell and pwsh.
  process.stdout.write(JSON.stringify(result).replace(/[^\x20-\x7e]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'))+'\n');
}
if(require.main===module) main();
module.exports={inspect,render,run,main,language};
