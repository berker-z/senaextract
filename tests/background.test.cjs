const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const assert=require("node:assert/strict");
const source=name=>fs.readFileSync(path.join(__dirname,"..",name),"utf8");
const origin="https://example.service-now.com", caseId="a".repeat(32);
function readStored(blob,name){
 return blob.arrayBuffer().then(raw=>{
  const bytes=new Uint8Array(raw),v=new DataView(raw),dec=new TextDecoder();let offset=0;
  while(offset+30<=bytes.length&&v.getUint32(offset,true)===0x04034b50){
   const n=v.getUint16(offset+26,true),extra=v.getUint16(offset+28,true),size=v.getUint32(offset+18,true);
   const key=dec.decode(bytes.subarray(offset+30,offset+30+n));
   const start=offset+30+n+extra;
   if(key===name)return dec.decode(bytes.subarray(start,start+size));
   offset=start+size;
  }
  throw new Error("Entry not found: "+name);
 });
}
function fixture(action){
 const files=new Map(),store={},local={},listeners={},badges=[],removed=[];
 const stamp=Date.now();
 const handle={name:"SenaExport",queryPermission:async()=>"granted",
  async getFileHandle(name,opts){
   if(!files.has(name)){if(!opts?.create)throw Error("Missing file: "+name);files.set(name,new Blob([]));}
   return {async createWritable(){let next;return {async write(blob){next=blob},async close(){files.set(name,next)},async abort(){}};},
    async getFile(){const blob=files.get(name);return {size:blob.size,lastModified:stamp,arrayBuffer:()=>blob.arrayBuffer()}}};
  },
  async removeEntry(name){removed.push(name);files.delete(name)}
 };
 const state={action,downloadItem:null,preDownload:false};
 const event=name=>({addListener:fn=>listeners[name]=fn});
 const chrome={
  storage:{local:{get:async key=>({[key]:local[key]}),set:async data=>Object.assign(local,structuredClone(data)),remove:async key=>delete local[key],setAccessLevel:async()=>{}},session:{get:async key=>({[key]:store[key]}),set:async data=>Object.assign(store,structuredClone(data)),remove:async key=>delete store[key]}},
  action:{onClicked:event("click"),setBadgeText:async x=>badges.push(x.text),setBadgeBackgroundColor:async()=>{},setTitle:async()=>{}},
  scripting:{executeScript:async({args})=>{
   if(args[0]==="scan")return [{result:{ok:true,origin,caseId,data:{number:"TEST00001",description:"synthetic"}}}];
   state.preDownload=[...files.keys()].some(name=>name.includes("investigation"));
   if(state.action instanceof Error)throw state.action;
   return [{result:state.action}];
  }},
  runtime:{getURL:p=>p,onMessage:event("message")},tabs:{create:async()=>{},update:async()=>{}},
  downloads:{onDeterminingFilename:event("filename"),onChanged:event("changed"),search:async()=>[state.downloadItem]},
  alarms:{create:async()=>{},clear:async()=>{},onAlarm:event("alarm")}
 };
 const ctx=vm.createContext({chrome,importScripts:()=>{},getFolder:async()=>handle,runCaseAction:()=>{},fetch:async()=>({ok:true,text:async()=>"# Prompt"}),crypto:require("node:crypto").webcrypto,structuredClone,Blob,TextEncoder,TextDecoder,Uint8Array,Uint32Array,DataView,URL,setTimeout,console});
 for(const file of ["zip.js","matching.js","prompt.js","background.js"])vm.runInContext(source(file),ctx);
 return {files,store,local,listeners,badges,removed,state,ctx,async start(){await ctx.start(1)},async flush(){await vm.runInContext("serial",ctx)},async data(){const zip=[...files].find(([name])=>name.includes("investigation"))[1];return JSON.parse(await readStored(zip,"case.json"));}};
}
(async()=>{
 // Panel cannot open: JSON must be present before attachment code runs.
 for(const action of [{ok:false,message:"Open attachment tab"},new Error("UI failed"),undefined]){
  const t=fixture(action);await t.start();
  assert.equal(t.state.preDownload,true);
  assert.equal(t.files.size,1);
  assert.deepEqual(await t.data(),{number:"TEST00001",description:"synthetic"});
  assert.equal(t.badges.at(-1),"PART");
  assert.equal(t.removed.length,0);
  assert.equal(t.store.activeExport,undefined);
 }
 // Explicitly empty case is a complete, non-error export.
 const empty=fixture({ok:true,noAttachments:true});await empty.start();
 assert.equal(empty.files.size,1);assert.deepEqual(await empty.data(),{number:"TEST00001",description:"synthetic"});
 assert.equal(empty.badges.at(-1),"ZIP");
 // One pending native download: preserve base ZIP until final bundle.
 const t=fixture({ok:true,downloadRequested:true});
 await t.ctx.saveInvestigationPrompt("# Custom prompt");
 await t.start();
 // Changing the prompt while attachments download does not change this export.
 await t.ctx.saveInvestigationPrompt("# New prompt");
 assert.deepEqual(await t.data(),{number:"TEST00001",description:"synthetic"});
 const native=t.ctx.mergeZip(null,[["sample.png","synthetic attachment"]]);
 const item={id:8,url:origin+"/attachment/download",referrer:origin+"/record/sn_customerservice_case/"+caseId,filename:"sn_customerservice_case_"+caseId+".zip",mime:"application/zip",startTime:new Date().toISOString(),state:"complete",danger:"safe",fileSize:native.blob.size};
 let suggestion;t.listeners.filename(item,value=>suggestion=value);await t.flush();
 assert.equal(suggestion.filename,"SenaExport/"+t.store.activeExport.tempName);
 const temp=t.store.activeExport.tempName;t.files.set(temp,native.blob);
 t.state.downloadItem={...item,filename:"C:\\Users\\Test\\Downloads\\SenaExport\\"+temp};
 t.listeners.changed({id:8,state:{current:"complete"}});await t.flush();
 assert.equal(t.files.size,1);assert.deepEqual(await t.data(),{number:"TEST00001",description:"synthetic"});
 assert.equal(t.removed[0],temp);assert.equal(t.badges.at(-1),"ZIP");
 assert.equal(await readStored([...t.files.values()][0],"sample.png"),"synthetic attachment");
 assert.equal(await readStored([...t.files.values()][0],"investigation.md"),"# Custom prompt");
 assert.equal(await t.ctx.getInvestigationPrompt(),"# New prompt");
 assert.equal(await t.ctx.resetInvestigationPrompt(),"# Prompt");
 assert.equal(await t.ctx.getInvestigationPrompt(),"# Prompt");
 await assert.rejects(t.ctx.saveInvestigationPrompt("  "),/empty/);
 // Timed out native download still has exactly one useful case ZIP.
 const timeout=fixture({ok:true,downloadRequested:true});await timeout.start();timeout.store.activeExport.expires=Date.now()-1;
 timeout.listeners.alarm({name:"senaexport-timeout"});await timeout.flush();
 assert.equal(timeout.files.size,1);assert.deepEqual(await timeout.data(),{number:"TEST00001",description:"synthetic"});assert.equal(timeout.removed.length,0);
 // Interrupted native download also retains the base archive and doesn't delete.
 const interrupted=fixture({ok:true,downloadRequested:true});await interrupted.start();
 interrupted.store.activeExport.downloadId=9;
 interrupted.listeners.changed({id:9,state:{current:"interrupted"}});await interrupted.flush();
 assert.equal(interrupted.files.size,1);assert.deepEqual(await interrupted.data(),{number:"TEST00001",description:"synthetic"});assert.equal(interrupted.removed.length,0);
 console.log("PASS: case JSON before attachment actions; missing panel, thrown UI error, no attachments, complete attachment merge, timeout, interrupted download, exact flat fields and editable prompt snapshot.");
})().catch(error=>{console.error(error);process.exit(1)});
