# Handoff — local Codex

## Current state

v0.0 lives in main (454ffcb). v0.0.1 is in progress on `chore/autonomous-dev`. The local checkout initially matched origin at 0c74860 with a clean working tree. The development probe and private run-directory preparation are ready for host validation. v0.1 remains gated on load/reload evidence and a verified empty, authorized Photoshop session.

## Windows validation — 2026-12-08 to 2026-12-09

Host observed in UDT: Adobe Photoshop 2027 (28.0.1), UXP 9.4.1, UXP Developer Tool 2.4.0.2. Photoshop 2026 (27.11.2.48) was discovered via the installed-app registry; it was not launched or tested. Node.js 24.22.3, Git 2.56.0.windows.4 and PowerShell 7.6.9 executed locally.

| Scenario and method | Expected | Observed | Result |
| --- | --- | --- | --- |
| `git status`, `git ls-remote`, targeted `git fetch`, `scripts/check-environment.ps1` | Development checkout confirmed and local runtime available | Fetch succeeded with sandbox review. Development and main matched their remote refs. Node is available. | PASS |
| `scripts/prepare-host-run.ps1` plus local write/read check | Separate, writable, ignored directories for fixtures and evidence | Unique directory pair created; local write/read probe matched. | PASS |
| `node --test` and `node --check plugin/index.js` | Probe configuration and simulated diagnostic behavior pass | Four unit tests passed, covering the probe and log-evidence checker, plus a JavaScript syntax check. | PASS |
| UDT **Connected Apps** in the dedicated session | Photoshop listed with host and UXP versions | Photoshop 28.0.1 and UXP 9.4.1 appeared in UDT 2.4.0.2. | PASS |
| UDT Playground read-only open-document count | Report the count without reading document names | UDT validated the request, but Photoshop refused development plugin loading and displayed a Developer Mode prompt. The count was not returned. | BLOCKED |
| Project-local Adobe CLI 1.2.0 with `scripts/uxp.ps1 Setup`, `Apps` and `Validate` | Reproduce CLI setup, discover the host and validate the manifest | Setup passed under `.local/`. The CLI found Photoshop 28.0.1 and the host accepted the manifest. CLI access to UDT required reviewed IPC outside the terminal sandbox. | PASS |
| CLI `Load -PhotoshopVersion 28.0.1` and UDT retry | Load the read-only development probe | CLI validation passed, but load failed. UDT probing reproduced the host's disabled Developer Mode message. | BLOCKED |
| Development plugin load, reload, panel and log markers | Observe two distinct instance IDs and verify zero documents | The owner reported enabling Developer Mode; a subsequent Photoshop prompt still showed it disabled. The Photoshop preference for this exact version needs verification. | BLOCKED |
| XMP write/read/save/reopen/clean and lifecycle events | Synthetic PSD round-trip with unrelated metadata preserved and actual events recorded | No Photoshop document mutation performed. | NOT RUN |

## Resume

1. Once the owner enables development plugin loading, establish the empty dedicated session using the read-only document count. The owner has authorized a dedicated test session using synthetic PSDs. Independently verify the document count before any document mutation.
2. Prefer the project-local Adobe CLI and use UDT for diagnosis when needed. Verify panel show, load/reload and structured logs. Keep raw evidence in ignored `logs/`.
3. After v0.0.1 passes, implement and run the XMP/lifecycle proof of concept in newly generated `sandbox/` directories. Follow [LOCAL_TESTING.md](LOCAL_TESTING.md). Preserve unrelated XMP and collect only event names and fixture IDs.
4. Commit and push reviewed project changes to the development branch. Preserve main. Report unresolved host behavior distinctly from local or simulated passes.

The official UDT workflow and XMP library are documented. The Photoshop XMP action descriptors and event behavior need live validation before any compatibility or persistence claim. [UDT plugin workflows](https://developer.adobe.com/uxp/guides/how-to/udt-deep-dive/plugin-workflows) · [UXP XMP library](https://developer.adobe.com/photoshop/uxp/2022/uxp-api/reference-js/modules/uxp/xmp/getting-started/xmp)
