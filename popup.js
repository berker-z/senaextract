const $ = id => document.getElementById(id);
let snapshot = null;

async function invoke(action) {
  const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  if (!tab?.id) throw new Error("No active tab.");
  const [injected] = await chrome.scripting.executeScript({
    target: {tabId: tab.id}, func: runCaseAction,
    args: [action, $("people").checked]
  });
  if (!injected?.result) throw new Error("No result from the current tab.");
  return injected.result;
}

function clearSnapshot() {
  snapshot = null;
  $("preview").textContent = "";
  $("case-number").textContent = "";
  $("count").textContent = "";
  $("result").hidden = true;
}
$("people").addEventListener("change", () => {
  clearSnapshot();
  $("status").textContent = "Read the case again to apply the selection.";
});
$("scan").addEventListener("click", async () => {
  clearSnapshot();
  $("scan").disabled = true;
  $("people").disabled = true;
  $("status").textContent = "Reading the visible case form…";
  try {
    const result = await invoke("scan");
    if (!result.ok) { $("status").textContent = result.message; return; }
    snapshot = result.data;
    $("case-number").textContent = snapshot.case_number;
    $("count").textContent = result.count + " fields";
    $("preview").textContent = JSON.stringify(snapshot, null, 2);
    $("status").textContent = "Review the case before exporting.";
    $("result").hidden = false;
  } catch {
    $("status").textContent = "Cannot read the active tab. Open the approved ServiceNow case view.";
  } finally {
    $("scan").disabled = false;
    $("people").disabled = false;
  }
});
$("save").addEventListener("click", () => {
  if (!snapshot) return;
  const filename = snapshot.case_number.replace(/[^A-Za-z0-9_-]/g, "_") + ".json";
  const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot, null, 2) + "\n"], {type: "application/json"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  $("status").textContent = "JSON download requested.";
});
$("copy").addEventListener("click", async () => {
  if (!snapshot) return;
  try {
    await navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2));
    $("status").textContent = "JSON copied.";
  } catch {
    $("status").textContent = "Clipboard unavailable. Save the JSON file instead.";
  }
});
$("download").addEventListener("click", async () => {
  $("download").disabled = true;
  try {
    const result = await invoke("download");
    $("attachment-status").textContent = result.message;
  } catch {
    $("attachment-status").textContent = "Cannot access active tab. Use ServiceNow’s native Download option.";
  } finally { $("download").disabled = false; }
});
