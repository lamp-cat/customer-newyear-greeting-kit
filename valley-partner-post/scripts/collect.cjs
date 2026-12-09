#!/usr/bin/env node
"use strict";
// Read only the configured conversations. This collector never sends messages.
const {execFileSync}=require("node:child_process"),{read,save,check,signer}=require("./model.cjs");
const [configFile,file]=process.argv.slice(2);
function fetchPages(op,flags){
 const acc=[],seen=new Set();let cursor="";
 do{
   const args=["im",op,...flags,"--as","user","--format","json","--no-reactions","--order","asc","--page-size","50",...(cursor?["--page-token",cursor]:[])];
   const res=JSON.parse(execFileSync("lark-cli",args,{encoding:"utf8",maxBuffer:32*1024*1024,stdio:["ignore","pipe","pipe"]}));
   check(res.ok===true&&res.identity!=="bot"&&Array.isArray(res.data?.messages),"未取得完整用户消息页");
   acc.push(...res.data.messages);if(!res.data.has_more)break;
   cursor=res.data.page_token;check(cursor&&!seen.has(cursor),"分页游标缺失或重复，未完成读取");seen.add(cursor);
 }while(true);return acc;
}
function at(v){
 if(/^\d+$/.test(String(v))){const n=Number(v);return new Date(n<1e12?n*1000:n).toISOString();}
 check(Number.isFinite(Date.parse(v)),"缺少可解析的消息时间");return new Date(v).toISOString();
}
function collect(){
 check(configFile&&file,"用法：node collect.cjs 批次配置.json 制作端输入.json");
 const cfg=read(configFile),{scope}=cfg;check(scope?.groups?.length&&scope.start&&scope.end,"必须指定群和时间段");
 const signedBy=signer(cfg);
 const out=[],people=new Map((cfg.people||[]).map(p=>[p.id,p])), orgs=cfg.companies||{}, touched=new Set();
 const lo=Date.parse(scope.start),hi=Date.parse(scope.end);check(lo<hi,"时间范围不正确");
 const add=(m,g,thread)=>{
   const time=at(m.create_time);if(Date.parse(time)<lo||Date.parse(time)>=hi)return;
   if(m.msg_type==="system"||m.sender?.sender_type==="app"||["app","bot"].includes(m.sender?.type))return;
   const who=m.sender||{},sid=typeof who.id==="object"?who.id?.open_id:who.id||who.open_id;
   if(!sid&&m.deleted)return;check(m.message_id&&sid,`群 ${g} 出现无法归属的真人消息`);
   if(!people.has(sid)){const tenant=who.tenant_key||who.tenantKey||"";people.set(sid,{id:sid,name:who.name||"",tenant,company:tenant===cfg.organization.tenant?cfg.organization.name:(orgs[tenant]||""),kind:"human"});}
   let body=m.content??m.body?.content??"";
   if(typeof body==="string"){try{const j=JSON.parse(body);if(j?.text)body=j.text;}catch{}}
   out.push({id:m.message_id,group:g,sender:sid,at:time,type:m.msg_type||"text",text:typeof body==="string"?body:JSON.stringify(body),thread:m.thread_id||thread||null,replyTo:m.parent_id||null,deleted:m.deleted===true,editedAt:m.update_time?at(m.update_time):time});
 };
 for(const g of new Set(scope.groups)){
   const root=fetchPages("+chat-messages-list",["--chat-id",g,"--start",scope.start,"--end",scope.end]);
   const threads=new Set(scope.threads?.[g]||[]);
   for(const m of root){add(m,g);if(m.thread_id)threads.add(m.thread_id);if(Array.isArray(m.thread_replies))for(const r of m.thread_replies)add(r,g,m.thread_id);}
   for(const t of threads){const key=JSON.stringify([g,t]);if(touched.has(key))continue;touched.add(key);for(const m of fetchPages("+threads-messages-list",["--thread",t]))add(m,g,t);}
 }
 save(file,{example:false,year:cfg.year,signedBy,scope,organization:cfg.organization,people:[...people.values()],messages:out});
 console.log(`已读取所选 ${new Set(scope.groups).size} 个群。原始记录仅保存到制作端：${file}`);
}
try{collect();}catch(e){console.error("读取未完成，未生成新输入。",e.stderr?String(e.stderr).slice(0,1700):e.message);process.exitCode=1;}
