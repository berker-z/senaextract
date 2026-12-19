importScripts("case.js");

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== "download-attachments") return;
  const tabId = tab?.id ?? (await chrome.tabs.query({active: true, currentWindow: true}))[0]?.id;
  if (!tabId) return;
  let result;
  try {
    const [injection] = await chrome.scripting.executeScript({
      target: {tabId}, func: runCaseAction, args: ["download"]
    });
    result = injection?.result;
  } catch {
    result = {ok: false, message: "Cannot access this tab. Use ServiceNow’s native Download action."};
  }
  await chrome.action.setBadgeText({tabId, text: result?.ok ? "REQ" : "MENU"});
  await chrome.action.setBadgeBackgroundColor({tabId, color: result?.ok ? "#166534" : "#92400e"});
  await chrome.action.setTitle({tabId, title: result?.message || "No action taken"});
});
