const statusEl=document.getElementById("status"),button=document.getElementById("choose");
chrome.storage.session.get("lastStatus").then(({lastStatus})=>{
  if(lastStatus) document.getElementById("last").textContent=lastStatus;
});
button.addEventListener("click",async()=>{
  try{
    if(!window.showDirectoryPicker)throw new Error("This Chrome configuration does not expose folder access.");
    const handle=await window.showDirectoryPicker({mode:"readwrite",startIn:"downloads",id:"senaexport-downloads"});
    if(handle.name!=="SenaExport")throw new Error("Create and select the SenaExport folder inside Chrome’s Downloads folder.");
    if(await handle.queryPermission({mode:"readwrite"})!=="granted")throw new Error("Read/write permission was not granted.");
    button.disabled=true;
    await saveFolder(handle);
    statusEl.textContent="SenaExport folder authorized. Returning to your case…";
    const result=await chrome.runtime.sendMessage({kind:"resume"});
    if(!result?.ok)throw new Error(result?.message||"Unable to resume export.");
    if(!result.resumed)statusEl.textContent="Ready. Open a case and click the extension icon.";
  }catch(error){
    button.disabled=false;
    statusEl.textContent=error.name==="AbortError"?"Folder selection canceled, or Chrome does not permit access to this directory.":error.message;
  }
});
