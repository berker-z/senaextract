importScripts("case.js", "folder.js", "zip.js", "matching.js");
const JOB = "activeExport";
const TIMER = "senaexport-timeout";
let serial = Promise.resolve();
const queue = fn => { const next = serial.then(fn); serial = next.catch(() => {}); return next; };
async function job() { return (await chrome.storage.session.get(JOB))[JOB]; }
async function put(job) { await chrome.storage.session.set({[JOB]:job}); }
async function status(tabId, badge, message, color) {
  await chrome.storage.session.set({lastStatus:message});
  if (tabId !== undefined) {
    try {
      await chrome.action.setBadgeText({tabId,text:badge});
      await chrome.action.setBadgeBackgroundColor({tabId,color:color||"#21564a"});
      await chrome.action.setTitle({tabId,title:message});
    } catch { /* tab closed */ }
  }
}
async function clear() {
  await chrome.storage.session.remove(JOB);
  await chrome.alarms.clear(TIMER);
}
async function failure(tabId, message) {
  await clear();
  await status(tabId,"ERR",message,"#962f31");
}
async function getGrantedFolder() {
  const handle=await getFolder();
  if (!handle || handle.name !== "SenaExport" || typeof handle.queryPermission !== "function" ||
      await handle.queryPermission({mode:"readwrite"})!=="granted") return null;
  return handle;
}
async function inject(tabId, ...args) {
  const [row]=await chrome.scripting.executeScript({target:{tabId},func:runCaseAction,args});
  return row?.result;
}
async function start(tabId, allowSetup=true) {
  let current=await job();
  if(current && current.expires>Date.now()) {
    await status(tabId,"…","An export is already running. Wait for it to finish.");
    return;
  }
  if(current) await clear();
  try {
    const handle=await getGrantedFolder();
    if (!handle) {
      if (!allowSetup) throw new Error("SenaExport folder permission not granted.");
      await chrome.storage.session.set({resumeTab:tabId});
      await status(tabId,"SET","Choose Downloads/SenaExport on the setup page.");
      await chrome.tabs.create({url:chrome.runtime.getURL("setup.html")});
      return;
    }
    const scan=await inject(tabId,"scan");
    if(!scan?.ok) throw new Error(scan?.message||"Could not read the visible case form.");
    if(!/^[a-f0-9]{32}$/.test(scan.caseId) || !/^https:\/\/[a-z0-9.-]+\.service-now\.com$/i.test(scan.origin)) throw new Error("Invalid case record ID.");
    const nonce=crypto.randomUUID();
    const safe=String(scan.data.case_number).replace(/[^A-Za-z0-9_-]/g,"_");
    const timestamp=new Date().toISOString().replace(/[:.]/g,"-");
    current={tabId,caseId:scan.caseId,origin:scan.origin,caseData:scan.data,nonce,
      outputName:safe+"-investigation-"+timestamp+"-"+nonce.slice(0,8)+".zip",
      tempName:"senaexport-tmp-"+nonce+".zip",started:Date.now(),expires:Date.now()+60000};
    // Save the case and prompt before touching the attachment UI. Even if
    // attachment discovery, downloading or packaging fails, the base ZIP exists.
    await saveBundle(current,handle,null,"pending","Attachment discovery has not finished.");
    current.baseSaved=true;
    await put(current);
    await chrome.alarms.create(TIMER,{when:current.expires});
    await status(tabId,"…","Case JSON and prompt saved; checking attachments…");
    // Register the pending job before dispatching the native download.
    const action=await inject(tabId,"download",current.caseId,current.caseData.case_number);
    if(action?.noAttachments) {
      await finalize(current,handle,null,"none","The attachment panel explicitly reported no attachments.");
    } else if(!action?.ok || !action.downloadRequested) {
      await finalizePartial(current,action?.message||"Could not verify the attachment panel.");
    }
  } catch(error) {
    if(current?.baseSaved) await finalizePartial(current,error.message||"Attachment check failed.");
    else await failure(tabId,error.message||"Case export failed.");
  }
}

// Match native ZIP download and suggest an exclusive temporary filename in
// the SenaExport subfolder of the default Downloads folder. Do not modify unrelated downloads.
chrome.downloads.onDeterminingFilename.addListener((item,suggest)=>{
  queue(async()=>{
    let suggestion;
    try {
      const current=await job();
      if(matchesNativeZip(item,current)){
        current.downloadId=item.id;
        current.expires=Date.now()+20*60*1000;
        await put(current);
        await chrome.alarms.create(TIMER,{when:current.expires});
        suggestion={filename:"SenaExport/"+current.tempName,conflictAction:"uniquify"};
        await status(current.tabId,"…","Receiving the case attachment ZIP…");
      }
    } catch(error){ /* leave the native download untouched */ }
    finally{suggest(suggestion);}
  });
  return true;
});

chrome.downloads.onChanged.addListener(delta=>{
  if (!delta.state || !["complete","interrupted"].includes(delta.state.current)) return;
  queue(async()=>{
    const current=await job();
    if(!current || current.downloadId!==delta.id)return;
    try{
      if(delta.state.current==="interrupted")throw new Error("Native attachment download was interrupted.");
      const [item]=await chrome.downloads.search({id:delta.id});
      if(!item || item.state!=="complete" || item.danger && item.danger!=="safe")throw new Error("Download did not complete safely.");
      const segments=(item.filename||"").split(/[\\/]/);
      const basename=segments.pop();
      if(basename!==current.tempName || segments.pop()!=="SenaExport")throw new Error("Chrome changed the expected temporary filename. Native ZIP has been left untouched.");
      const handle=await getGrantedFolder();
      if(!handle)throw new Error("SenaExport folder permission has expired. Native ZIP retained.");
      const fh=await handle.getFileHandle(current.tempName);
      const file=await fh.getFile();
      if(file.size!==item.fileSize && item.fileSize>=0)throw new Error("Native ZIP size mismatch. File retained.");
      if(file.lastModified<current.started-5000)throw new Error("Native ZIP timestamp does not match this export.");
      if(file.size>256*1024*1024)throw new Error("Native ZIP is larger than the 256 MB prototype limit. File retained.");
      await status(current.tabId,"…","Combining JSON, prompt and original attachments…");
      await finalize(current,handle,file,"included","Native ServiceNow attachment ZIP included.");
    }catch(error){await finalizePartial(current,error.message||"Attachment export failed.");}
  });
});

async function saveBundle(current,handle,file,state,detail){
  const response=await fetch(chrome.runtime.getURL("investigation.md"));
  if(!response.ok) throw new Error("Investigation prompt could not be loaded.");
  const prompt=await response.text();
  const bytes=file?await file.arrayBuffer():null;
  const data=structuredClone(current.caseData);
  data.attachment_status=state;
  data.attachment_source=state==="included"?"Native ServiceNow attachment ZIP":
    state==="none"?"Panel explicitly reported no attachments":"Not verified";
  data.attachment_detail=detail;
  if(state==="unverified"||state==="pending") {
    data.extraction_warnings=[...(data.extraction_warnings||[]),
      "Attachments are not confirmed to be included. Do not infer that there were no attachments."];
  }
  const zipped=mergeZip(bytes,[["case.json",JSON.stringify(data,null,2)+"\n"],["investigation.md",prompt]]);
  const output=await handle.getFileHandle(current.outputName,{create:true});
  const writer=await output.createWritable();
  try{await writer.write(zipped.blob);await writer.close();}
  catch(error){try{await writer.abort();}catch{}throw error;}
  const saved=await output.getFile();
  if(saved.size!==zipped.blob.size)throw new Error("Combined ZIP did not verify. Native ZIP retained.");
}
async function finalize(current,handle,file,state,detail){
  await saveBundle(current,handle,file,state,detail);
  let cleanup="";
  if(file) {
    // Delete only the exact temporary archive once the final write succeeds.
    try{
      const check=await(await handle.getFileHandle(current.tempName)).getFile();
      if(check.size===file.size && check.lastModified===file.lastModified)await handle.removeEntry(current.tempName);
      else cleanup=" Temporary ZIP retained (file changed).";
    }catch{cleanup=" Temporary ZIP retained (cleanup unavailable).";}
  }
  // After the complete file is committed, bookkeeping must not trigger a
  // fallback that replaces the finished bundle with a partial one.
  try{await clear();}catch{}
  try{await status(current.tabId,"ZIP","Saved "+current.outputName+" to Downloads/SenaExport."+cleanup,"#166534");}catch{}
}
async function finalizePartial(current,detail){
  // Keep the case export regardless of attachment failures. Overwrite the
  // same file to mark the attachments unverified. Never delete a native ZIP.
  let warning="";
  try {
    const handle=await getGrantedFolder();
    if(!handle)throw new Error("Folder permission unavailable.");
    await saveBundle(current,handle,null,"unverified",detail);
  }catch{warning=" Could not update the existing base archive; its attachment status may still say pending.";}
  await clear();
  await status(current.tabId,"PART","Case JSON and prompt saved: "+current.outputName+
    ". Attachments not verified: "+detail+warning,"#92400e");
}
chrome.alarms.onAlarm.addListener(alarm=>{
  if(alarm.name!==TIMER)return;
  queue(async()=>{
    const current=await job();
    if(current&&Date.now()>=current.expires)await finalizePartial(current,"Timed out waiting for a verified attachment ZIP. Any native downloads were retained.");
  });
});
chrome.action.onClicked.addListener(tab=>{
  if(tab.id!==undefined)queue(()=>start(tab.id));
});
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(message?.kind!=="resume" || sender.url!==chrome.runtime.getURL("setup.html"))return;
  queue(async()=>{
    const {resumeTab}=await chrome.storage.session.get("resumeTab");
    await chrome.storage.session.remove("resumeTab");
    if(resumeTab===undefined){respond({ok:true,resumed:false});return;}
    respond({ok:true,resumed:true});
    try{await chrome.tabs.update(resumeTab,{active:true});}catch{return;}
    if(sender.tab?.id!==undefined)try{await chrome.tabs.remove(sender.tab.id);}catch{}
    await start(resumeTab,false);
  }).catch(error=>respond({ok:false,message:error.message}));
  return true;
});
