# SenaExport

A local Chrome extension for exporting a ServiceNow customer service case and its attachments into a single investigation ZIP.

## Install

1. Download the repository archive and extract it.
2. Open `chrome://extensions`, enable Developer mode if permitted, and select **Load unpacked**.
3. Choose the extracted directory that contains `manifest.json`. Remove or disable any older exporter to avoid conflicting actions.
4. Pin SenaExport.

## Use

Open a single case's Details form and click the extension icon. On first use, Chrome blocks access to the Downloads root. Create a folder named **SenaExport** inside the actual Chrome Downloads directory and select that subfolder, allowing read/write access. Only matching native attachment ZIPs are redirected automatically to this subfolder. The extension returns to the case and attempts the export. Chrome may request folder access again in subsequent sessions.

The toolbar action first saves a ZIP containing the case JSON and prompt, then tries to open the Attachments panel and its native Download All menu. The same ZIP is updated when attachments are available. If the panel is absent, cannot be identified, or the download fails, the case ZIP is still saved; the extension badge and status indicate unverified attachments. An empty panel produces a completed ZIP with no attachments. Wait for the ZIP or PART badge before using the bundle. If the menu cannot be identified uniquely, open the native Download All menu without clicking Download, then click the extension again. Deselect any selectively chosen attachments first so Download All is available. If there are no attachments, the extension can produce a bundle when the panel explicitly indicates this.

The output in Downloads/SenaExport is a single `<case>-investigation-<timestamp>-<id>.zip` with:

- `case.json`, containing only the captured field names and values, as a flat object
- `investigation.md`, the saved local prompt (or the bundled generic default)
- The original attachments from the native ZIP, preserving their original compressed bytes and names

Badge: **…** working, **ZIP** saved, **PART** JSON and prompt saved but attachments not verified, **ERR** case export error, **SET** folder authorization needed. Hover over the icon for status. Options page also displays the last status.

## Edit the prompt

Right-click the extension icon and select **Options**. Edit the investigation prompt and click **Save prompt**. The change takes effect on the next export without reinstalling or updating the extension. Reset to default restores the bundled version. The custom prompt stays in local extension storage and is not uploaded or committed to the repository.

## Implementation

The extension requests activeTab/scripting, downloads (to associate and rename a single native ZIP), storage (ephemeral job state and locally saved prompt) and alarms (timeout). It makes no external requests, performs no authentication, and does not upload or update case records. It uses a user-authorized Downloads/SenaExport directory handle stored in IndexedDB. This one-time folder grant is required for local repackaging; the extension never enumerates unrelated Downloads files.

A native archive is matched by a current job, expected instance origin, case record ID, ZIP filename/type and timing; its final filename must be the unique temporary filename under Downloads/SenaExport that the extension suggested. That temporary ZIP is removed only after the combined output is written and its size verified. On attachment errors, the existing case ZIP is retained unchanged and the UI reports unverified attachments; native downloads are retained. No case data is stored persistently by the extension itself, apart from the explicitly exported file. Browser download history can retain the temporary filename.

Uses standard customer service form names and generic custom field conventions. Includes contact and assignee fields without a separate option. Captures open shadow roots, omits unnamed controls and activity history. The JSON contains only captured form values, not exporter warnings or metadata. Does not use the attachment API or scrape credentials.

## Known limitations

This version is a prototype. It was not tested against a live workspace or the managed Chrome device. Native Download All and v1 form extraction were previously tested by the user; automatic attachment-panel discovery, download event matching, folder permission persistence and one-click bundling require live validation. If the organizational browser blocks SenaExport subfolder access, the single-click feature cannot work as designed without an approved alternative. Chrome's Ask where to save each file option should be off. The native ZIP must identify the current case in its filename or request/referrer, and an explicit Download All action must be available. ZIP32 only, 256 MB input limit. Duplicate or unsafe filenames cause a safe failure. No raw customer records, company-specific prompts, or hostnames are included in this public repository.

Use only with authorization to install the extension and handle the relevant case data. Extract the completed ZIP and provide its individual files to your approved investigation tool; the ZIP itself need not be uploaded.

## Test

`node tests/test.cjs` runs dependency-free synthetic checks for case extraction, download matching and ZIP construction.

`node tests/background.test.cjs` checks the export lifecycle against mocked Chrome APIs, including cases with no attachments, attachment UI failure, download interruption, timeout, raw JSON output, and prompt changes during an export.
