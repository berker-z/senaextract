const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const read=name=>fs.readFileSync(path.join(__dirname,"..",name),"utf8");
const id="a".repeat(32), number="TEST00001";
const location={hostname:"example.service-now.com",origin:"https://example.service-now.com",protocol:"https:",pathname:"/now/cwf/agent/record/sn_customerservice_case/"+id};
function node(opts={}){
 const attrs=opts.attrs||{};
 return {name:"",id:"",type:"text",value:"",textContent:"",innerText:"",children:[],isConnected:true,shadowRoot:null,
  matches:s=>opts.clickable? s.includes("[role=menuitem]"):opts.input!==false?s.includes("input"):false,
  getClientRects:()=>opts.hidden?[]:[{}],checkVisibility:()=>!opts.hidden,
  getAttribute:key=>attrs[key]??null,hasAttribute:key=>key in attrs,
  ...opts};
}
const root=nodes=>({querySelectorAll:()=>nodes});
let downloaded=0,deleted=0;
const download=node({input:false,clickable:true,id:"download_all",innerText:"Download All",attrs:{role:"menuitem"},click:()=>downloaded++});
const del=node({input:false,clickable:true,id:"delete_all",innerText:"Delete All",attrs:{role:"menuitem"},click:()=>deleted++});
const fields=[node({name:"number",value:number}),node({name:"short_description",value:"Synthetic"}),node({name:"description",value:"Live text",attrs:{value:"Old text"}}),
 node({name:"contact_input",value:"Example Person"}),node({name:"u_example_key",value:"00042"}),node({type:"checkbox",attrs:{"aria-label":"Flight Locked"},checked:true}),
 node({name:"u_secret_key",value:"excluded"}),node({name:"comments",value:"draft"}),download,del];
const document=root([node({input:false,shadowRoot:root(fields)}),node({name:"dashboardSearch",value:"not a case field"})]);
const ctx=vm.createContext({document,location,getComputedStyle:()=>({visibility:"visible",display:"block"}),setTimeout,TextEncoder,TextDecoder,Uint8Array,Uint32Array,DataView,Blob,URL});
for(const file of ["case.js","matching.js","zip.js"])vm.runInContext(read(file),ctx);
(async()=>{
 let result=await ctx.runCaseAction("scan");
 assert.equal(result.ok,true);assert.equal(result.caseId,id);assert.equal(result.data.fields.description,"Live text");assert.equal(result.data.fields.contact_input,"Example Person");
 assert.equal(result.data.fields.u_example_key,"00042");
 for(const key of ["u_secret_key","comments","dashboardSearch"]) assert.equal(key in result.data.fields,false,key);
 assert.equal((await ctx.runCaseAction("download",id,number)).ok,true);assert.equal(downloaded,1);assert.equal(deleted,0);
 download.innerText="Delete All";assert.equal((await ctx.runCaseAction("download",id,number)).ok,false);assert.equal(downloaded,1);
 download.innerText="Download All";assert.equal((await ctx.runCaseAction("download",id,"OTHER")).ok,false);
 const job={origin:location.origin,caseId:id,started:Date.now()-1000,expires:Date.now()+50000};
 const item={url:location.origin+"/attachment/download",referrer:location.origin+location.pathname,filename:"sn_customerservice_case_"+id+".zip",startTime:new Date().toISOString(),mime:"application/zip"};
 assert.equal(ctx.matchesNativeZip(item,job),true);
 assert.equal(ctx.matchesNativeZip({...item,filename:"random.zip",referrer:"https://unrelated.example"},job),false);
 assert.equal(ctx.matchesNativeZip({...item,startTime:new Date(Date.now()-100000).toISOString()},job),false);
 assert.equal(ctx.matchesNativeZip(item,{...job,downloadId:3}),false);
 assert.equal(ctx.matchesNativeZip({...item,url:"https://other.example",referrer:"https://other.example",filename:id+".zip"},job),false);
 assert.equal(ctx.matchesNativeZip({...item,referrer:location.origin+"/record/sn_customerservice_case/"+"b".repeat(32)},job),false);
 const original=ctx.mergeZip(null,[["sample.png",new Uint8Array([0,255,1,7])],["sample.docx",new Uint8Array([0,3,9,0])]]);
 const merged=ctx.mergeZip(await original.blob.arrayBuffer(),[["case.json","{}"],["investigation.md","# Test"]]);
 assert.equal(merged.attachmentCount,2);assert.ok(merged.blob.size>original.blob.size);
 assert.throws(()=>ctx.mergeZip(new Uint8Array([1,2]).buffer,[]),/ZIP/);
 assert.throws(()=>ctx.mergeZip(null,[["../escape.txt","x"]]),/Unsafe/);
 const duplicate=await original.blob.arrayBuffer();
 assert.throws(()=>ctx.mergeZip(duplicate,[["sample.png","collision"]]),/Duplicate/);
 const fixture=process.argv[2], out=process.argv[3];
 if(fixture&&out){const raw=fs.readFileSync(fixture);const archive=ctx.mergeZip(raw,[["case.json","{}"],["investigation.md","# Test"]]);fs.writeFileSync(out,Buffer.from(await archive.blob.arrayBuffer()));}
 console.log("PASS: shadow roots, current field values, names, custom and excluded fields, case-bound download click, native download matching, and ZIP merge safeguards.");
})().catch(e=>{console.error(e);process.exit(1)});
