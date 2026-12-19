# ASC Case Exporter v0.1.0

A small, local-only Chrome Manifest V3 prototype. Use only on company-approved devices and with approved case data. No API, external network calls, credentials, persistence, or automatic upload. The extension uses temporary active-tab access and requires an explicit action.

## Installation
1. Extract the distribution archive to a directory.
2. In Chrome, open `chrome://extensions`.
3. If permitted, enable Developer mode and select Load unpacked.
4. Select the directory containing `manifest.json`. Pin the extension, if desired.
5. If company policy blocks installation, use the approved IT deployment route instead.

## Export a case
Open one case's Details form, click the extension icon, and select **Read case fields**. Review the preview and select **Save case JSON** or **Copy JSON**.
The optional checkbox includes the named contact and assignee/resolver/closer fields; default is off. Free-text case fields can still contain personal information.

It reads the live values of whitelisted visible fields within open shadow roots. It does not capture all possible custom fields, unnamed dropdowns, or controls that are not rendered. If duplicate visible case controls are detected, it refuses to export. Fields are left in their original form (dates, identifiers, leading zeros, blank values), including unsaved changes to the UI.

## Attachments
Open the ServiceNow Attachments panel, select all if necessary, and open the menu. Click ServiceNow's native Download action or press `Alt+Shift+Y` while its Download All item is visible (check `chrome://extensions/shortcuts` if the shortcut is unassigned). The popup also has a trigger button, but opening the popup may cause the ServiceNow menu to close. When no single visible verified Download All menu item is found, nothing is clicked. A REQ badge means the click was dispatched, not that a ZIP was successfully downloaded. Check Chrome Downloads.

ServiceNow produces a **separate ZIP**. Extract it locally and submit the case JSON and supported individual attachments to the company's approved Rovo environment. No automatic ZIP unpacking or Rovo submission is implemented. Images may require a company-approved OCR workflow if the Rovo deployment cannot read them.

## Scope and testing
The prototype assumes `https://amadeus.service-now.com/.../record/sn_customerservice_case/...` and the observed UI field names and `#download_all[role="menuitem"]` selector. It has not been tested against the actual internal workspace. Validate it using a synthetic case first; actual field names and menu behavior may vary. Activity history, unsent comment drafts, attachment metadata/content in JSON, and unrecognized form fields are intentionally omitted.

No changes are made to the case, no delete or send actions are invoked. The only ServiceNow action is a verified native download menu click.

## Developer check
From the extracted directory, run `node tests/case.test.cjs` to exercise the extractor and download safeguards against a simulated DOM. This is a unit test, not a real Chrome or ServiceNow integration test.
