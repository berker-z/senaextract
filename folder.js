function openFolderDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("senaexport-folder", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("handles");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function getFolder() {
  const db = await openFolderDb();
  try {
    return await new Promise((resolve, reject) => {
      const req = db.transaction("handles").objectStore("handles").get("downloads");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally { db.close(); }
}
async function saveFolder(handle) {
  const db = await openFolderDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction("handles", "readwrite");
      tx.objectStore("handles").put(handle, "downloads");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("Folder permission could not be saved."));
    });
  } finally { db.close(); }
}
