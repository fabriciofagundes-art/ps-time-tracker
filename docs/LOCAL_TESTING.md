# Local development and test protocol (Windows)

Use Codex in the local Windows repository, not a cloud-only checkout, for host integration. The local shell alone is not proof of access to the desktop. Consult official [Adobe UXP documentation](https://developer.adobe.com/photoshop/uxp/) and installed tool help. Discover CLI support before choosing invocation; do not assume command names, host versions, or UI automation capability.

## Preflight
From the repository root in PowerShell, run:

    .\scripts\check-environment.ps1

If the machine blocks script execution, inspect the script and follow the user's approved execution policy; do not change machine-wide policy. The script only reads Git state, executable availability, filtered installed-app registry entries and process names. No automatic launches, installs, network calls or preference changes. A process listing cannot establish the document list or UXP connection. Treat output as private local diagnostics.

## Isolation and permissions
Use an authorized dedicated Photoshop test session with no real documents open; prefer a separate Windows test account if the owner chooses one. Do not create accounts or change settings automatically. A folder alone is not a Photoshop sandbox. Use sandbox/ for generated disposable PSDs and logs/ for local evidence. Both are ignored; do not use real artwork even when ignored. Keep synthetic fixture generators in tests/fixtures/. The harness must verify document identity and resolved filesystem paths, and refuse unknown targets before any mutation. Do not publish raw host screenshots or logs. Do not grant broad access simply to remove approval prompts.

## Host integration sequence
1. Confirm actual Photoshop version, Developer Tool version, UXP development connection and whether the session is interactive. Verify no real documents are open before mutation.
2. Load a minimal test plugin via the official tool. Verify a known log marker and panel entrypoint. Test reload using supported Load & Watch or documented CLI. Record manual dependencies.
3. Generate a disposable synthetic PSD in the approved sandbox. Write a test-only XMP property; verify unrelated synthetic metadata is unchanged. Save explicitly, close only the test document, reopen it, and verify persistence. Remove the test property, save/reopen, and verify it is absent while other metadata remains. Record errors, dirty-state and undo effects.
4. With two synthetic documents, capture open/close/activation events, including panel hidden if possible. Test focus and inactivity, and determine whether pre-close warning is actually interceptable. Do not claim support for events not observed.
5. Verify test cleanup, save/discard semantics and limitations. Leave the user's settings intact. If safe isolation or observable host interaction cannot be established, mark blocked rather than simulating results.

## Test tiers
- Unit: pure JS logic, deterministic clock and fake storage adapters. Run without Photoshop; record command/exit code.
- Host integration: real UXP/Photoshop with synthetic files and explicit safety checks. A mock is not an integration pass.
- UI: test panel layout, keyboard controls, resize and dialogues; automate only when safe and available. Ask the owner for minimal manual validation otherwise.

## Evidence template
For each run record date, branch/commit, host/tool versions (if known), scenario, expected and observed result, command or method, PASS/FAIL/BLOCKED/NOT RUN, and limitations. Keep raw output in ignored logs/; publish only sanitized summaries. A failed or unavailable host check does not prevent safe pure code work but prevents claiming host compatibility or readiness. No stable release until required acceptance gates pass.
