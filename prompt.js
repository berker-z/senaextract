const PROMPT_KEY="investigationPrompt";
async function getDefaultPrompt(){
  const response=await fetch(chrome.runtime.getURL("investigation.md"));
  if(!response.ok)throw new Error("Default prompt could not be loaded.");
  return await response.text();
}
async function getInvestigationPrompt(){
  const stored=(await chrome.storage.local.get(PROMPT_KEY))[PROMPT_KEY];
  return typeof stored==="string"&&stored.trim()?stored:await getDefaultPrompt();
}
async function saveInvestigationPrompt(text){
  if(typeof text!=="string"||!text.trim())throw new Error("The prompt cannot be empty.");
  await chrome.storage.local.set({[PROMPT_KEY]:text});
}
async function resetInvestigationPrompt(){
  const text=await getDefaultPrompt();
  await chrome.storage.local.remove(PROMPT_KEY);
  return text;
}
