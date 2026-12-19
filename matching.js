// Match only a fresh ZIP download from the expected ServiceNow case.
// Refuse ambiguous downloads instead of guessing based on most recent file.
function matchesNativeZip(item, job) {
  if (!job || job.downloadId !== undefined || Date.now() > job.expires) return false;
  const started = Date.parse(item.startTime || "");
  if (!Number.isFinite(started) || started < job.started - 1500) return false;
  const sources = [item.url, item.finalUrl, item.referrer].filter(Boolean);
  const trusted = sources.some(source => {
    try { return new URL(source).origin === job.origin; }
    catch { return false; }
  });
  if (!trusted) return false;
  const filename = String(item.filename || "");
  if (!/\.zip$/i.test(filename) && !/(?:application\/zip|application\/x-zip-compressed)/i.test(item.mime || "")) return false;
  const routeId = String(item.referrer || "").match(/\/record\/sn_customerservice_case\/([a-f0-9]{32})(?:[/?#]|$)/i)?.[1];
  if (routeId && routeId.toLowerCase() !== job.caseId) return false;
  return [filename, ...sources].some(s => new RegExp("(?:^|[^0-9a-f])" + job.caseId + "(?:$|[^0-9a-f])", "i").test(s));
}
