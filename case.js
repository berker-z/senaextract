/* Self-contained: Chrome serializes this function for execution in the active tab. */
async function runCaseAction(action, expectedCaseId, expectedNumber) {
  const host = location.hostname.toLowerCase();
  const path = location.pathname;
  if (location.protocol !== "https:" ||
      !host.endsWith(".service-now.com") ||
      !/\/record\/sn_customerservice_case(?:\/|$)/.test(path)) {
    return {ok: false, message: "Open a ServiceNow customer service case first."};
  }

  function visible(el) {
    if (!el.isConnected || !el.getClientRects().length) return false;
    if (typeof el.checkVisibility === "function") {
      return el.checkVisibility({opacityProperty: true, visibilityProperty: true});
    }
    const css = getComputedStyle(el);
    return css.visibility !== "hidden" && css.display !== "none";
  }

  function collect(root = document) {
    const nodes = [];
    function walk(parent) {
      for (const el of parent.querySelectorAll("*")) {
        nodes.push(el);
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    }
    walk(root);
    return nodes;
  }
  const nodes = collect();

  const inputs = nodes.filter(el => el.matches("input,textarea,select") && visible(el));
  const caseNumbers = inputs.filter(el => el.name === "number");
  if (caseNumbers.length !== 1 || !caseNumbers[0].value.trim()) {
    return {ok: false, message: "Cannot identify one visible case. Open a single case and try again."};
  }

  if (action === "download") {
    const sameCase = () => location.pathname.toLowerCase().includes("/record/sn_customerservice_case/" + expectedCaseId) &&
      collect().filter(el => el.matches("input") && el.name === "number" && visible(el) && el.value === expectedNumber).length === 1;
    if (!sameCase()) return {ok:false,message:"The active case changed before attachment download."};
    // Never click an unverified menu action (Delete sits next to Download).
    const nap = ms => new Promise(resolve => setTimeout(resolve, ms));
    const clean = value => (value || "").trim().replace(/\s+/g, " ");
    const textOf = el => clean(el.innerText || el.textContent);
    const labelOf = el => clean(el.getAttribute("aria-label") ||
      el.getAttribute("title") || el.getAttribute("data-tooltip") ||
      el.getAttribute("tooltip") || textOf(el));
    const clickable = el => el.matches("button,[role=button],[role=menuitem]") &&
      visible(el) && el.getAttribute("aria-disabled") !== "true" && !el.hasAttribute("disabled");
    const ancestry = el => el.parentElement || el.getRootNode().host;
    const findDownload = () => collect().filter(el => el.id === "download_all" &&
      el.getAttribute("role") === "menuitem" && clickable(el));
    const findHeader = () => collect().filter(el => visible(el) &&
      (el.matches("h1,h2,h3,h4,[role=heading]") || el.children.length === 0) &&
      textOf(el) === "Attachments");
    const findEmpty = () => collect().some(el => visible(el) &&
      el.children.length === 0 && /^(?:no attachments(?: found| available| yet)?|no files attached|there are no attachments)\.?$/i.test(textOf(el)));
    const waitFor = async (fn, ms = 2200) => {
      const until = Date.now() + ms;
      do { const value = fn(); if (value) return value; await nap(100); } while (Date.now() < until);
      return null;
    };
    const verifiedClick = () => {
      if (!sameCase()) return {ok:false,message:"The active case changed before attachment download."};
      const candidates = findDownload();
      if (candidates.length !== 1) return null;
      const label = labelOf(candidates[0]);
      if (!/^download(?:\s+all)?$/i.test(label)) {
        return {ok:false,message:"Download All is not verified (possibly only some attachments are selected). Deselect attachments and reopen the menu."};
      }
      candidates[0].click();
      return {ok:true,downloadRequested:true,message:"Native download requested."};
    };
    let result = verifiedClick();
    if (result) return result;
    // Discover the attachment panel using normal accessible controls.
    if (!findHeader().length) {
      const buttons = collect().filter(el => clickable(el) &&
        /^(?:attachments|show attachments|open attachments)(?:\s*\(\d+\))?$/i.test(labelOf(el)));
      if (buttons.length !== 1) return {ok:false,message:"Cannot identify the Attachments panel button. Open the Attachments panel and its Download All menu, then click the extension again."};
      buttons[0].click();
      await waitFor(() => findHeader().length || findDownload().length);
    }
    result = verifiedClick();
    if (result) return result;
    if (findHeader().length && sameCase() && findEmpty()) return {ok:true,noAttachments:true,message:"Attachment panel explicitly reports no attachments."};
    const headers = findHeader();
    // Find the closest ancestor around the Attachments heading containing
    // exactly one labelled action-menu trigger. Stop before page-wide containers.
    let menu = null;
    for (const header of headers) {
      let parent = ancestry(header);
      for (let depth=0; parent && depth<8; depth++, parent=ancestry(parent)) {
        if (parent.tagName === "BODY" || parent.tagName === "HTML") break;
        const menuButtons = collect(parent).filter(el => clickable(el) &&
          /^(?:more(?: actions| options)?|attachment(?:s)? (?:actions|menu|options)|actions|options)$/i.test(labelOf(el)));
        if (menuButtons.length === 1) {
          if (menu && menu !== menuButtons[0]) return {ok:false,message:"Several attachment action menus found. Open the correct Download All menu manually."};
          menu = menuButtons[0]; break;
        }
        if (menuButtons.length > 1) break;
      }
    }
    if (!menu) return {ok:false,message:"Cannot identify the attachment action menu. Open Download All manually, then click the extension again."};
    menu.click();
    await waitFor(() => findDownload().length);
    return verifiedClick() || {ok:false,message:"Download All did not appear. Open the attachment menu manually and retry."};
  }

  if (action !== "scan") return {ok: false, message: "Unknown action."};

  // Exact names observed in the case form; never serialize arbitrary dashboard inputs.
  const fieldNames = [
    "number", "correlation_id", "account_input", "contact_input", "product_input",
    "sold_product_input", "cmdb_ci_input", "service_offering_input",
    "opened_at-date", "due_date-date", "assignment_group_input", "assigned_to_input",
    "language_input", "short_description", "description", "business_impact",
    "resolved_at-date", "resolved_by_input", "cause", "closed_at-date",
    "closed_by_input", "close_notes"
  ];
  const allowed = new Set(fieldNames);
  const checkboxLabels = new Map([
    ["Follow the sun", "follow_the_sun"],
    ["Flight Locked", "flight_locked"],
    ["Needs attention", "needs_attention"]
  ]);
  const grouped = new Map();
  for (const el of inputs) {
    if (["hidden", "password", "file", "button", "submit", "reset", "search"].includes(el.type)) continue;
    const customCaseField = /^(?:u_|x_)[a-z0-9_]+(?:[.-][a-z0-9_]+)*$/i.test(el.name || "") &&
      !/(?:password|credential|secret|api[_-]?key|auth[_-]?token)/i.test(el.name);
    const key = allowed.has(el.name) || customCaseField ? el.name :
      el.type === "checkbox" ? checkboxLabels.get(el.getAttribute("aria-label")) : undefined;
    if (!key) continue;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(el.type === "checkbox" ? el.checked : String(el.value));
  }
  const fields = {};
  const ambiguous = [];
  for (const [key, values] of grouped.entries()) {
    if (values.length !== 1) { ambiguous.push(key); continue; }
    fields[key] = values[0];
  }
  if (ambiguous.length) return {
    ok: false,
    message: "Multiple visible controls for: " + ambiguous.join(", ") + ". Close other cases/views and try again."
  };
  if (!("short_description" in fields) || !("description" in fields)) {
    return {ok: false, message: "Case title or description field is missing. Open the case Details form first."};
  }
  const missing = fieldNames.filter(name => !(name in fields));
  const warnings = [
    "Snapshot of visible UI values only; unsaved edits may be included.",
    "Activity history, unsent comment editor and unnamed form fields are not included.",
    "Timestamps are preserved exactly as displayed; timezone is not inferred.",
    "Attachments are packaged separately in the same bundle when the native ZIP is available."
  ];
  if (missing.length) warnings.push("Whitelisted fields not found: " + missing.join(", "));
  const data = {
    schema_version: 1,
    source: "ServiceNow customer service case form",
    case_number: fields.number,
    captured_at: new Date().toISOString(),
    fields,
    extraction_warnings: warnings
  };
  const match = path.match(/\/record\/sn_customerservice_case\/([0-9a-f]{32})(?:\/|$)/i);
  if (!match) return {ok:false,message:"Cannot find a valid case record ID in the active page."};
  return {ok: true, data, origin: location.origin, caseId: match[1].toLowerCase(), count: Object.keys(fields).length};
}
