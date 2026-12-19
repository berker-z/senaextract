/* Self-contained: Chrome serializes this function for execution in the active tab. */
function runCaseAction(action, includePeople = false) {
  const host = location.hostname.toLowerCase();
  const path = location.pathname;
  if (location.protocol !== "https:" ||
      host !== "amadeus.service-now.com" ||
      !/\/record\/sn_customerservice_case(?:\/|$)/.test(path)) {
    return {ok: false, message: "Open an ASC customer case on Amadeus ServiceNow first."};
  }

  function visible(el) {
    if (!el.isConnected || !el.getClientRects().length) return false;
    if (typeof el.checkVisibility === "function") {
      return el.checkVisibility({opacityProperty: true, visibilityProperty: true});
    }
    const css = getComputedStyle(el);
    return css.visibility !== "hidden" && css.display !== "none";
  }

  const nodes = [];
  function walk(root) {
    for (const el of root.querySelectorAll("*")) {
      nodes.push(el);
      if (el.shadowRoot) walk(el.shadowRoot);
    }
  }
  walk(document);

  const inputs = nodes.filter(el => el.matches("input,textarea,select") && visible(el));
  const caseNumbers = inputs.filter(el => el.name === "number");
  if (caseNumbers.length !== 1 || !caseNumbers[0].value.trim()) {
    return {ok: false, message: "Cannot identify one visible case. Open a single case and try again."};
  }

  if (action === "download") {
    const menu = nodes.filter(el => el.id === "download_all" &&
      el.getAttribute("role") === "menuitem" &&
      visible(el) &&
      el.getAttribute("aria-disabled") !== "true" &&
      !el.hasAttribute("disabled"));
    if (menu.length !== 1) {
      return {ok: false, message: "Open the Attachments menu and use Download All or the extension shortcut. No action was taken."};
    }
    const label = (menu[0].getAttribute("aria-label") || menu[0].innerText ||
      menu[0].textContent || "").trim().replace(/\s+/g, " ");
    if (!/^download(?:\s+all|\s*\(\d+\))?$/i.test(label)) {
      return {ok: false, message: "The download menu label could not be verified. Use ServiceNow’s Download action manually."};
    }
    menu[0].click();
    return {ok: true, message: "Native download requested. Check Chrome Downloads for the ZIP."};
  }

  if (action !== "scan") return {ok: false, message: "Unknown action."};

  // Exact names observed in the case form; never serialize arbitrary dashboard inputs.
  const fieldNames = [
    "number", "u_win_aproach_id", "correlation_id", "account_input",
    "sold_product_input", "product_input", "cmdb_ci_input",
    "u_customer_xref", "u_integrated_case", "u_component_input",
    "service_offering_input", "x_amfr_ama_ranking_case_score",
    "x_amfr_ama_ranking_case_token_input", "opened_at-date", "due_date-date",
    "assignment_group_input", "u_planned_load_date_if_applicable-date",
    "u_acknowledgement_date-date", "u_keywords", "language_input",
    "short_description", "description",
    "u_machine_translation_repository.translated_short_description",
    "u_machine_translation_repository.translated_description",
    "business_impact", "resolved_at-date", "cause", "closed_at-date",
    "close_notes"
  ];
  if (includePeople) fieldNames.push("contact_input", "assigned_to_input",
    "resolved_by_input", "closed_by_input");

  const allowed = new Set(fieldNames);
  const checkboxLabels = new Map([
    ["Follow the sun", "follow_the_sun"],
    ["Flight Locked", "flight_locked"],
    ["Needs attention", "needs_attention"]
  ]);
  const grouped = new Map();
  for (const el of inputs) {
    if (["hidden", "password", "file", "button", "submit", "reset", "search"].includes(el.type)) continue;
    const key = allowed.has(el.name) ? el.name :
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
    "Activity history, unsent comment editor, attachments and unnamed form fields are not included.",
    "Timestamps are preserved exactly as displayed; timezone is not inferred.",
    "Attachments must be downloaded separately through ServiceNow."
  ];
  if (!includePeople) warnings.push("Contact and assignee/resolver/closer names excluded from form fields. Free-text fields may still contain personal information.");
  if (missing.length) warnings.push("Whitelisted fields not found: " + missing.join(", "));
  const data = {
    schema_version: 1,
    source: "ServiceNow ASC case form",
    case_number: fields.number,
    captured_at: new Date().toISOString(),
    fields,
    extraction_warnings: warnings
  };
  return {ok: true, data, count: Object.keys(fields).length};
}
