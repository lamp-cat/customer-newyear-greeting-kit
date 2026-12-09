"use strict";
const fs=require("node:fs"), path=require("node:path");
const read=f=>JSON.parse(fs.readFileSync(f,"utf8").replace(/^\uFEFF/,""));
const save=(f,d)=>{fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,JSON.stringify(d,null,2),{mode:0o600});};
const check=(val,msg)=>{if(!val)throw Error(msg);};
const text=(v,label,max=160)=>{check(typeof v==="string"&&v.trim()&&v.length<=max,`字段缺失或过长：${label}`);return v.trim();};
const stamp=(v)=>typeof v==="number"?v:Date.parse(v);
function signer(input){
  const name=text(input.signedBy,"寄件人真实姓名 signedBy",35);
  check(name!==input.organization?.name?.trim()&&!/[\r\n]|敬上/.test(name),"signedBy 只填寄件人姓名，不填公司名或「敬上」");
  return name;
}
const cardName=name=>`致${name.trim()}的新春贺卡`;
function filePart(s){
  return [...s.replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g,"－").replace(/^[. ]+|[. ]+$/g,"")].slice(0,26).join("")||"贺卡";
}
function prepare(input){
  const {scope,organization,people,messages}=input;
  check(scope?.groups?.length&&Array.isArray(people)&&Array.isArray(messages),"需要群范围、成员归属和消息数组");
  text(organization?.tenant,"我方租户");text(organization.name,"我方名称");
  const start=stamp(scope.start),end=stamp(scope.end);check(start<end,"时间段使用含起点、不含终点的 ISO 时间");
  const groups=new Set(scope.groups), roster=new Map(), rows=new Map(),unknown=new Set();
  for(const p of people){text(p.id,"成员 ID");check(!roster.has(p.id),"成员表有重复 ID："+p.id);roster.set(p.id,p);}
  const skip=new Set(["system","reaction","bot","event","recall"]);
  for(const m of messages){
    if(!groups.has(m.group)||m.bot||skip.has(m.type))continue;
    const at=stamp(m.at);check(Number.isFinite(at),"消息时间无法解析："+m.id);
    if(at<start||at>=end)continue;
    text(m.id,"消息 ID");
    const old=rows.get(m.id);
    if(old){check(old.group===m.group&&old.sender===m.sender,"同一消息 ID 有冲突的群或作者");}
    if(!old || m.deleted || (!old.deleted&&stamp(m.editedAt||m.at)>=stamp(old.editedAt||old.at)))rows.set(m.id,m);
  }
  const current=[...rows.values()].filter(m=>!m.deleted);
  const byUser=new Map(), byId=new Map(current.map(m=>[m.id,m])), byThread=new Map(), replies=new Map();
  for(const m of current){
    const p=roster.get(m.sender);
    if(!p||(!p.tenant&&p.kind!=="bot")){unknown.add(m.sender||"(缺少 ID)");continue;}
    if(p.kind==="bot")continue;
    if(m.thread){const k=JSON.stringify([m.group,m.thread]);if(!byThread.has(k))byThread.set(k,[]);byThread.get(k).push(m);}
    if(m.replyTo){if(!replies.has(m.replyTo))replies.set(m.replyTo,[]);replies.get(m.replyTo).push(m);}
    if(p.tenant===organization.tenant)continue;
    if(!byUser.has(p.id))byUser.set(p.id,[]);byUser.get(p.id).push(m);
  }
  check(!unknown.size,`发言者归属未确认，不能可靠排名：${[...unknown].slice(0,16).join("、")}`);
  const ranked=[...byUser].map(([id,own])=>({person:roster.get(id),own,count:own.length,last:own.reduce((v,m)=>Math.max(v,stamp(m.at)),0)}))
    .sort((a,b)=>b.count-a.count||b.last-a.last|| (a.person.id<b.person.id?-1:1)).slice(0,10);
  check(ranked.length,"所选范围内没有外部真人发言");
  return ranked.map(({person,own,count},i)=>{
    text(person.name,"外部成员姓名");text(person.company,`${person.name} 的归属公司`);const allowed=new Map();
    for(const m of own){
      allowed.set(m.id,m);
      const linked=[byId.get(m.replyTo),...(replies.get(m.id)||[]),...(m.thread?(byThread.get(JSON.stringify([m.group,m.thread]))||[]):[])];
      for(const other of linked){if(other&&other.group===m.group&&roster.get(other.sender)?.tenant===organization.tenant&&roster.get(other.sender)?.kind!=="bot")allowed.set(other.id,other);}
    }
    return {rank:i+1,person,count,cardName:cardName(person.name),evidence:[...allowed.values()].sort((a,b)=>stamp(a.at)-stamp(b.at)).map(m=>({id:m.id,group:m.group,at:m.at,role:m.sender===person.id?"customer":"our",text:m.text||"",type:m.type||"text",thread:m.thread||null,replyTo:m.replyTo||null}))};
  });
}
function storyFor(input,row,draft){
  check(draft&&draft.memberId===row.person.id,`缺少 ${row.person.name} 的独立回顾`);
  const ev=new Map(row.evidence.map(m=>[m.id,m]));
  const event=(e,i)=>{
    check(Array.isArray(e.refs)&&e.refs.length>0&&e.refs.every(x=>ev.has(x)),`出处不属于 ${row.person.name} 的往来`);
    const refs=e.refs.map(x=>ev.get(x));check(refs.some(r=>r.role==="customer"),"每个回忆都需包含收件人自己的发言");
    check(new Set(refs.map(r=>r.group)).size===1,"同一回忆不要拼接不同群的消息");
    const timestamp=refs.find(r=>r.role==="customer").at;
    const day=new Intl.DateTimeFormat("zh-CN",{timeZone:input.scope.timezone||"Asia/Shanghai",year:"numeric",month:"long"}).format(new Date(timestamp));
    const title=e.title.map(t=>text(t,"标题",24));check(title.length>=1&&title.length<=2,"标题最多两行");
    const paragraphs=e.paragraphs.map(p=>text(p,"回顾段落",150));check(paragraphs.length>=1&&paragraphs.length<=2,"每幕一至两段");
    return {sort:stamp(timestamp),date:day,label:text(e.label,"回忆短名",22),art:["journey","together","handbook"][i%3],title,paragraphs};
  };
  check(Array.isArray(draft.moments)&&draft.moments.length>0&&draft.moments.length<=3,`为 ${row.person.name} 提供 1–3 个有据可查的时刻`);
  const moments=draft.moments.map(event).sort((a,b)=>a.sort-b.sort).map(({sort,...m})=>m);
  return {year:text(input.year,"年份",8),sender:input.organization.name,signedBy:signer(input),recipient:row.person.company,toName:row.person.name,cardName:row.cardName,
    cover:{title:["这一程，","谢谢有你。"],paragraphs:[text(draft.opening,"开信",160)]},moments,
    closing:{title:["下一程，","还想与你同行。"],paragraphs:[text(draft.thanks,"致谢",160),"祝您和家人新春快乐。愿年后再见时，我们又有好消息讲给彼此听。"]}};
}
module.exports={prepare,storyFor,read,save,check,signer,filePart};
