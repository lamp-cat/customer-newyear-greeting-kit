#!/usr/bin/env node
"use strict";
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),crypto=require("node:crypto");
const {parseArgs}=require("node:util"),{pathToFileURL}=require("node:url");
const {prepare,storyFor,read,save,check,signer,filePart}=require("./model.cjs"),{esc,poster,consolePage}=require("./views.cjs");
const {values:a,positionals:[cmd]}=parseArgs({allowPositionals:true,options:Object.fromEntries(["input","brands","notes","out","base","template","chrome"].map(k=>[k,{type:"string"}]))});
const packed=path.join(__dirname,"../assets/letter"), template=path.resolve(a.template||(fs.existsSync(packed)?packed:path.join(__dirname,"../../../../纸飞机合作贺卡")));
const out=path.resolve(a.out||"batch-output"),js=v=>JSON.stringify(v).replace(/</g,"\\u003c").replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029");
const doc=f=>fs.readFileSync(f,"utf8"),toURL=f=>pathToFileURL(f).href;
function bind(root,base=""){
 if(base){const u=new URL(base);check(u.protocol==="https:"&&!u.username&&!u.password&&!u.search&&!u.hash,"请使用发布成功后的 HTTPS 站点根地址");base=u.href.replace(/\/?$/,"/");}
 const ledger=read(path.join(root,"private/ledger.json"));
 fs.writeFileSync(path.join(root,"交付台.html"),consolePage(ledger,base));
 const rows=ledger.cards.map(c=>[c.cardName,c.name,c.company,c.imageName,base?new URL(c.path,base).href:"未发布",`长图/${c.imageName}`]);
 const csv=v=>`"${String(v).replace(/^[=+\-@\t\r]/,"'$&").replace(/"/g,'""')}"`;
 fs.writeFileSync(path.join(root,"外发清单.csv"),"\uFEFF"+[["卡片名称","收件人姓名","客户公司","长图文件名","外发链接","本地长图路径"],...rows].map(r=>r.map(csv).join(",")).join("\r\n"));
}
function realInput(){
 check(a.input,"请用 --input 提供真实聊天与成员资料");
 const input=read(a.input);
 check(input.example===false,"新版仅制作有真实聊天依据的贺卡；样例不参与生成");
 signer(input);
 return input;
}
async function build(){
 check(a.notes&&a.brands,"需要 --notes 真实回顾文稿和 --brands 正式 Logo 库");
 const input=realInput(),rank=prepare(input),drafts=read(a.notes),brandDir=path.resolve(a.brands),match=require(path.join(template,"brand-match.js")).match;
 check(Array.isArray(drafts),"回顾文稿必须是按收件人分组的 JSON 数组");
 check(!fs.existsSync(out),"输出目录已存在；请用新目录生成，绑定外链用 bind 命令");
 const manifest=fs.existsSync(path.join(brandDir,"brands.json"))?read(path.join(brandDir,"brands.json")):[];
 check(Array.isArray(manifest),"品牌库中的 brands.json 必须是数组");
 const indexed=new Set(manifest.map(b=>b.file));
 const brands=manifest.concat(fs.readdirSync(brandDir).filter(f=>!indexed.has(f)&&/\.(png|webp|jpe?g|svg)$/i.test(f)).map(f=>({name:path.parse(f).name,file:f})));
 const brand=name=>{
   const r=match(name,brands), f=r.brand?.file;
   check(r.state==="matched"&&typeof f==="string"&&f===path.basename(f)&&!/[\\\/]/.test(f)&&/\.(png|webp|jpe?g|svg)$/i.test(f),`Logo 未唯一匹配：${name}`);
   const loc=path.join(brandDir,f);check(fs.lstatSync(loc).isFile()&&fs.statSync(loc).size>0,`Logo 文件无效：${name}`);return loc;
 };
 const senderLogo=brand(input.organization.name);
 const imageNames=new Set();
 const jobs=rank.map(r=>{
   const notes=drafts.filter(n=>n.memberId===r.person.id);check(notes.length===1,`需要一份可外发的回顾：${r.person.name}`);
   const stem=`${filePart(r.person.company)}－${filePart(r.person.name)}－新春贺卡`;
   const key=s=>s.normalize("NFKC").toLowerCase();
   let imageName=`${stem}.jpg`;
   for(let n=2;imageNames.has(key(imageName));n++)imageName=`${stem}－${n}.jpg`;
   imageNames.add(key(imageName));
   return {row:r,story:storyFor(input,r,notes[0]),marks:[senderLogo,brand(r.person.company)],refs:notes[0].moments.map(m=>m.refs),imageName};
 });
 const {chromium}=require("playwright-core");
 const chrome=a.chrome||process.env.CHROME_BIN||["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome","/usr/bin/chromium","/usr/bin/google-chrome",process.env.PROGRAMFILES&&path.join(process.env.PROGRAMFILES,"Google/Chrome/Application/chrome.exe")].filter(Boolean).find(fs.existsSync);
 const browser=await chromium.launch({headless:true,...(chrome?{executablePath:chrome}:{})});
 fs.mkdirSync(path.dirname(out),{recursive:true});
 const stage=fs.mkdtempSync(path.join(path.dirname(out),".valley-build-")),tmp=fs.mkdtempSync(path.join(os.tmpdir(),"valley-poster-"));
 try{
   const pub=path.join(stage,"public"),shared=path.join(pub,"shared");fs.mkdirSync(shared,{recursive:true});
   const images=path.join(stage,"长图");fs.mkdirSync(images);
   for(const f of ["styles.css","flight.js","app.js","brand-match.js"])fs.copyFileSync(path.join(template,f),path.join(shared,f));
   fs.mkdirSync(path.join(shared,"assets/type"),{recursive:true});
   for(const f of ["journey.jpg","handbook.jpg","takeoff.jpg","tomorrow.jpg","together.jpg","type/MaShanZheng.woff2","type/OFL.txt"])fs.copyFileSync(path.join(template,"assets",f),path.join(shared,"assets",f));
   fs.writeFileSync(path.join(pub,"index.html"),'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>新春贺卡</title><body style="background:#fff5e5;color:#912e29;text-align:center;padding:18vh 22px;font:20px/1.8 serif"><h1>新春贺卡</h1><p>请从收到的专属链接打开。</p></html>');
   fs.writeFileSync(path.join(pub,"robots.txt"),"User-agent: *\nDisallow: /\n");
   const ledger={cards:[]};
   const page=await browser.newPage({viewport:{width:540,height:800},deviceScaleFactor:2});
   for(const {row,story:s,marks,refs,imageName} of jobs){
     const token=crypto.randomBytes(16).toString("hex"),folder=path.join(pub,"c",token);fs.mkdirSync(path.join(folder,"marks"),{recursive:true});
     const libs=marks.map((src,i)=>{const file=(i?"partner":"sender")+path.extname(src).toLowerCase();fs.copyFileSync(src,path.join(folder,"marks",file));return {name:i?s.recipient:s.sender,file};});
     let html=doc(path.join(template,"index.html")).replace(/<title>[^<]*<\/title>/,()=>`<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><meta property="og:title" content="${esc(s.cardName)}"><title>${esc(s.cardName)}</title>`)
       .replace('href="styles.css"','href="../../shared/styles.css"')
       .replace('<script src="story-data.js" defer></script>',()=>`<script>window.PARTNERSHIP_STORY=${js(s)};</script>`)
       .replace('<script src="brand-library.js" defer></script>',()=>`<script>window.BRAND_LIBRARY=${js(libs)};</script>`)
       .replace('src="brand-match.js"','src="../../shared/brand-match.js"').replace('src="flight.js"','src="../../shared/flight.js"')
       .replace('src="app.js"','src="../../shared/app.js" data-art="../../shared/assets/" data-brands="marks/"');
     fs.writeFileSync(path.join(folder,"index.html"),html);
     const sheet=path.join(tmp,"sheet.html");fs.writeFileSync(sheet,poster(s,toURL(path.join(shared,"assets"))+"/",libs.map(b=>toURL(path.join(folder,"marks",b.file)))));
     await page.goto(toURL(sheet));await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()));if(!document.fonts.check('32px ink'))throw Error("书法字体未加载");});
     await page.screenshot({path:path.join(folder,"letter.jpg"),type:"jpeg",quality:87,fullPage:true});
     fs.copyFileSync(path.join(folder,"letter.jpg"),path.join(images,imageName));
     ledger.cards.push({rank:row.rank,memberId:row.person.id,name:row.person.name,company:row.person.company,cardName:s.cardName,imageName,count:row.count,refs,path:`c/${token}/index.html`,image:`c/${token}/letter.jpg`});
   }
   save(path.join(stage,"private/ledger.json"),ledger);bind(stage);fs.renameSync(stage,out);console.log(`完成 ${jobs.length} 封互动贺卡和 ${jobs.length} 张 1080px 宽长图：${out}`);
 }finally{await browser.close();fs.rmSync(tmp,{recursive:true,force:true});fs.rmSync(stage,{recursive:true,force:true});}
}
async function run(){
 if(cmd==="prepare"){const groups=prepare(realInput());save(path.join(out,"按人整理的证据.json"),groups);console.log(`已准备 ${groups.length} 位收件人的卡片名和制作端证据：${out}`);return;}
 if(cmd==="build")return build();
 if(cmd==="bind"){check(a.base,"缺少 --base");bind(out,a.base);console.log("已更新本地交付台和外发清单");return;}
 throw Error("命令：prepare --input | build --input --notes --brands | bind --base；均支持 --out。");
}run().catch(e=>{console.error(e.message);process.exitCode=1;});
