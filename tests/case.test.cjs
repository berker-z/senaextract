const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../case.js"), "utf8");
let downloads = 0, deletes = 0;

function root(nodes) {
  return {querySelectorAll: () => nodes};
}
function element(options = {}) {
  const attrs = options.attrs || {};
  return {
    name: "", id: "", type: "text", value: "", innerText: "", textContent: "",
    checked: false, isConnected: true, shadowRoot: null,
    matches: () => options.isInput !== false,
    getClientRects: () => options.hidden ? [] : [{}],
    checkVisibility: () => !options.hidden,
    getAttribute: name => attrs[name] ?? null,
    hasAttribute: name => name in attrs,
    ...options
  };
}

const description = element({name: "description", value: "Current live text", attrs: {value: "Original value"}});
const download = element({
  isInput: false, id: "download_all", attrs: {role: "menuitem"},
  innerText: "Download All", click: () => downloads++
});
const deleteItem = element({
  isInput: false, id: "delete_all", attrs: {role: "menuitem"},
  innerText: "Delete All", click: () => deletes++
});
const inner = [
  element({name:"number", value:"CS0000001"}),
  element({name:"short_description", value:"Synthetic case"}),
  description,
  element({name:"u_customer_xref", value:"00042"}),
  element({name:"opened_at-date", value:"01/12/2026 11:16:32"}),
  element({name:"contact_input", value:"Example Person"}),
  element({name:"comments", value:"Unsaved draft"}),
  element({type:"checkbox", attrs:{"aria-label":"Flight Locked"}, checked:true}),
  element({name:"cause", hidden:true, value:"Not visible"}),
  download, deleteItem
];
const document = root([
  element({isInput:false, shadowRoot:root(inner)}),
  element({name:"dashboardSearch", value:"Exclude"})
]);
const location = {
  hostname:"amadeus.service-now.com",
  protocol:"https:",
  pathname:"/now/cwf/agent/record/sn_customerservice_case/synthetic-fixture"
};
const ctx = vm.createContext({document, location, getComputedStyle:()=>({visibility:"visible",display:"block"})});
vm.runInContext(source, ctx);
const run = (action, people=false) => ctx.runCaseAction(action, people);

let r = run("scan");
assert.equal(r.ok, true);
assert.equal(r.data.case_number, "CS0000001");
assert.equal(r.data.fields.description, "Current live text");
assert.equal(r.data.fields.u_customer_xref, "00042");
assert.equal(r.data.fields.flight_locked, true);
for (const key of ["contact_input","dashboardSearch","comments","cause"]) assert.equal(key in r.data.fields, false, key);
assert.equal(run("scan", true).data.fields.contact_input, "Example Person");
assert.equal(run("download").ok, true);
assert.equal(downloads, 1);
assert.equal(deletes, 0);
download.innerText = "Delete All";
assert.equal(run("download").ok, false);
assert.equal(downloads, 1);
download.innerText = "Download All";
download.attrs["aria-disabled"] = "true";
assert.equal(run("download").ok, false);
delete download.attrs["aria-disabled"];
inner.push(element({name:"number",value:"CS0000002"}));
assert.equal(run("scan").ok, false);
assert.equal(run("download").ok, false);
inner.pop();
location.hostname = "unrelated.example";
assert.equal(run("scan").ok, false);
assert.equal(run("download").ok, false);
console.log("PASS: synthetic DOM, current values, nested shadow roots, stable fields, optional names, guarded download, rejection of delete label and disabled action, duplicate cases, and host restriction.");
