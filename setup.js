const byId=id=>document.getElementById(id);
const statusEl=byId("status"),button=byId("choose"),folderState=byId("folder-state");
const input=byId("prompt"),save=byId("save-prompt"),reset=byId("reset-prompt"),promptStatus=byId("prompt-status");
let savedText="";
async function refreshFolder(){
  try{
    const folder=await getFolder();
    if(folder?.name==="SenaExport"&&await folder.queryPermission({mode:"readwrite"})==="granted"){
      folderState.textContent="Downloads/SenaExport is authorized.";
      return;
    }
  }catch{}
  folderState.textContent="Create a folder named SenaExport in Downloads and select it once.";
}
refreshFolder();
chrome.storage.session.get("lastStatus").then(({lastStatus})=>{
  if(lastStatus)byId("last").textContent=lastStatus;
}).catch(()=>{});
button.addEventListener("click",async()=>{
  try{
    if(!window.showDirectoryPicker)throw new Error("This Chrome configuration does not expose folder access.");
    const handle=await window.showDirectoryPicker({mode:"readwrite",startIn:"downloads",id:"senaexport-downloads"});
    if(handle.name!=="SenaExport")throw new Error("Create and select the SenaExport folder inside Chrome’s Downloads folder.");
    if(await handle.queryPermission({mode:"readwrite"})!=="granted")throw new Error("Read/write permission was not granted.");
    button.disabled=true;
    await saveFolder(handle);
    await refreshFolder();
    statusEl.textContent="Folder authorized.";
    const result=await chrome.runtime.sendMessage({kind:"resume"});
    if(!result?.ok)throw new Error(result?.message||"Unable to resume export.");
    if(!result.resumed){statusEl.textContent="Ready. Open a case and click the extension icon.";button.disabled=false;}
  }catch(error){
    button.disabled=false;
    statusEl.textContent=error.name==="AbortError"?"Folder selection canceled, or Chrome does not permit access to this directory.":error.message;
  }
});
async function loadPrompt(){
  try{
    savedText=await getInvestigationPrompt();
    input.value=savedText;
    input.disabled=false;reset.disabled=false;save.disabled=true;
  }catch(error){promptStatus.textContent=error.message;}
}
loadPrompt();
input.addEventListener("input",()=>{
  const changed=input.value!==savedText;
  save.disabled=!changed||!input.value.trim();
  promptStatus.textContent=changed?"Unsaved changes.":"Saved.";
});
save.addEventListener("click",async()=>{
  try{
    const next=input.value;
    await saveInvestigationPrompt(next);
    savedText=next;
    save.disabled=input.value===savedText||!input.value.trim();
    promptStatus.textContent=input.value===savedText?"Saved.":"Unsaved changes.";
  }catch(error){promptStatus.textContent=error.message;}
});
reset.addEventListener("click",async()=>{
  if(!confirm("Replace the saved prompt with the bundled default?"))return;
  try{
    savedText=await resetInvestigationPrompt();
    input.value=savedText;save.disabled=true;
    promptStatus.textContent="Default prompt restored.";
  }catch(error){promptStatus.textContent=error.message;}
});
