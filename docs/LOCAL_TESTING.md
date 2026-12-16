# Local development and test protocol (Windows)

Use Codex in the local Windows repository, not a cloud-only checkout, for host integration. The local shell alone is not proof of access to the desktop. Consult official [Adobe UXP documentation](https://developer.adobe.com/photoshop/uxp/) and installed tool help. Discover CLI support before choosing invocation; do not assume command names, host versions, or UI automation capability.

## Preflight
From the repository root in PowerShell, run:

    .\scripts\check-environment.ps1

If the machine blocks script execution, inspect the script and follow the user's approved execution policy; do not change machine-wide policy. The script only reads Git state, executable availability, filtered installed-app registry entries and process names. No automatic launches, installs, network calls or preference changes. A process listing cannot establish the document list or UXP connection. Treat output as private local diagnostics.

## Terminal workflow

The project can use Adobe's official UXP CLI with the running UDT service. From the repository root in PowerShell, use:

    .\scripts\uxp.ps1 Setup
    .\scripts\uxp.ps1 Apps
    .\scripts\uxp.ps1 Validate

Run Setup once per checkout. It requires Node.js, Git, tar and network access to the npm registry. It writes the pinned Adobe CLI and its Windows native helper under ignored `.local/`, without installing globally or running package lifecycle scripts. Run Help to check the installed commands. This legacy CLI is for local development; the Photoshop plugin has no dependency on it.

When the dedicated test session is authorized, the probe can be loaded, reloaded and unloaded for the exact Photoshop version shown by Apps. For the current test host:

    .\scripts\uxp.ps1 Load -PhotoshopVersion 27.11.2
    .\scripts\uxp.ps1 Reload -PhotoshopVersion 27.11.2
    .\scripts\uxp.ps1 Unload -PhotoshopVersion 27.11.2

The CLI uses the already-running UDT service. It does not start it or enable Developer Mode. Under Codex, the native helper may need a reviewed command to reach Adobe's local IPC service. A validated manifest confirms the file passed host validation. Load/reload and probe output require separate evidence. If the Photoshop Developer Mode prompt appears, the owner must verify that setting in Photoshop itself. [Adobe CLI reference](https://github.com/adobe-uxp/devtools-cli/blob/main/packages/uxp-devtools-cli/README.md) · [Adobe UXP FAQ](https://developer.adobe.com/uxp/faq/)

## Development probe

Run `node --test` and `node --check plugin/index.js` from the repository root. These checks use the local Node runtime and require no dependency install.

Before creating any Photoshop document, obtain the owner's authorization for the dedicated test session and verify the host reports zero open documents. The UDT Playground can evaluate `require("photoshop").app.documents.length` as a read-only check. Read the count only. When a development load is blocked by host Developer Mode, record the prompt and leave any preference changes to the owner.

In UDT, use **Add Plugin** to select `plugin/manifest.json`, then **Load & Watch**. In Photoshop open the **PS Time Tracker** panel under **Plugins → PS Time Tracker Dev**. Check the debugger console for `[PS Time Tracker]` markers. Use **Reload** and verify that the `plugin-load` instance ID changes. If the load fails, inspect UDT Logs and Photoshop dialogs before retrying. [Adobe UDT workflows](https://developer.adobe.com/uxp/guides/how-to/udt-deep-dive/plugin-workflows)

After each load or reload, run the following command to capture the probe markers through Adobe's loopback debugger. It collects the latest instance from the debugger's replayed console history.

    node scripts/read-uxp-logs.cjs 27.11.2

Append both captures to a new ignored log and feed it to the evidence checker:

    Get-Content -LiteralPath .\logs\readiness.txt | node .\scripts\check-host-evidence.cjs

The checker reports PASS only when two distinct loads identify the same host/runtime and the latest instance reports a visible panel, zero documents and the XMP API. Use live markers from this run. The checker neither talks to Photoshop nor independently verifies the current session after capture.

Prepare unique directories for a host integration run by invoking `.\scripts\prepare-host-run.ps1`. Keep the returned JSON locally; it includes absolute paths. The script rejects reparse points along the directory path and requires Git to ignore both outputs. Directory preparation alone does not authorize document operations. Verify fixture identity and filesystem paths again when the host test uses them.

## Isolation and permissions
Use an authorized dedicated Photoshop test session with no real documents open; prefer a separate Windows test account if the owner chooses one. Do not create accounts or change settings automatically. A folder alone is not a Photoshop sandbox. Use sandbox/ for generated disposable PSDs and logs/ for local evidence. Both are ignored; do not use real artwork even when ignored. Keep synthetic fixture generators in tests/fixtures/. The harness must verify document identity and resolved filesystem paths, and refuse unknown targets before any mutation. Do not publish raw host screenshots or logs. Do not grant broad access simply to remove approval prompts.

## Host integration sequence
1. Confirm actual Photoshop version, Developer Tool version, UXP development connection and whether the session is interactive. Verify no real documents are open before mutation.
2. Load a minimal test plugin via the official tool. Verify a known log marker and panel entrypoint. Test reload using supported Load & Watch or documented CLI. Record manual dependencies.
3. Generate a disposable synthetic PSD in the approved sandbox. Write a test-only XMP property; verify unrelated synthetic metadata is unchanged. Save explicitly, close only the test document, reopen it, and verify persistence. Remove the test property, save/reopen, and verify it is absent while other metadata remains. Record errors, dirty-state and undo effects.
4. With two synthetic documents, capture open/close/activation events, including panel hidden if possible. Test focus and inactivity, and determine whether pre-close warning is actually interceptable. Do not claim support for events not observed.
5. Verify test cleanup, save/discard semantics and limitations. Leave the user's settings intact. If safe isolation or observable host interaction cannot be established, mark blocked rather than simulating results.

## v0.1 synthetic integration workflow

In the authorized empty Photoshop session, stage a disposable plugin and start the XMP test. Set `$version` to the exact version reported by `.\scripts\uxp.ps1 Apps`:

    $version = '27.11.2'
    $run = .\scripts\prepare-xmp-run.ps1 | ConvertFrom-Json
    .\scripts\uxp.ps1 Load -PhotoshopVersion $version -HostRun $run.runId
    node scripts/read-uxp-logs.cjs $version $run.runId --start

Select only `$run.fixtures` in Photoshop's folder picker. The test refuses a different folder, any existing entry in the fixture directory, or any non-fixture Photoshop document. It creates two 32 × 32 PSDs, writes and reads the probe, verifies persistence and discard, then strips its own property and reopens the PSD to confirm the unrelated label survived. Read the `[PS Time Tracker Host]` markers and check the persisted XMP independently:

    node scripts/read-uxp-logs.cjs $version $run.runId
    node scripts/check-psd-xmp.cjs $run.runId

When the XMP marker reports PASS and zero open documents, register the listener and use Photoshop's native file opener:

    node scripts/read-uxp-logs.cjs $version $run.runId --watch
    foreach ($fixture in @('a','b','a')) {
        .\scripts\open-xmp-fixture.ps1 -HostRun $run.runId -PhotoshopVersion $version -Fixture $fixture
    }

The opener checks a fresh host status before calling Photoshop, then waits for the requested fixture to become active. Reopening A when both fixtures are open activates its existing tab. Close the two saved fixtures with Photoshop's ordinary Close command. Before each close, confirm `--status` reports only the expected fixtures and identifies the intended one as active. The listener can record closure after its own test panel is hidden. Collect the final markers and unload the development instance:

    node scripts/read-uxp-logs.cjs $version $run.runId --status
    node scripts/read-uxp-logs.cjs $version $run.runId --stop
    .\scripts\uxp.ps1 Unload -PhotoshopVersion $version -HostRun $run.runId

For a separate foreground check, use `node scripts/read-uxp-logs.cjs $version $run.runId --focus` while the plugin is still loaded and Photoshop contains zero documents. Switch focus away from Photoshop and back within the next 15 seconds, then read the markers. The probe reports the existing idle timeout without changing it. The modal XMP sequence and the native event sequence are independent checks. A successful modal operation alone gives no evidence that Photoshop delivered an event.

## v0.2 timer and v0.3 work-log integration

Run `node --test` first. Use the exact version reported by `.\scripts\uxp.ps1 Apps` with Photoshop and UDT connected. The test runner requires an authorized dedicated Photoshop session with zero documents. It generates two disposable PSDs in the repository sandbox and runs without a folder picker:

    .\scripts\test-timer-host.ps1 -PhotoshopVersion 27.11.2

The runner checks a real pause and resume, switches the active fixture without reassigning the Free timer, checks the Document timer's selected-document constraint and verifies the stop after closure. It validates fixture identity and saved state before any close. It also records two sessions for distinct synthetic artists and stages, then checks that archiving the first stage preserves its history. Check `artistStageSessions`, `sessionCount` and `archivedStageRetained` in the summary. It writes markers into the ignored run log and unloads its own development plugin. If a user document appears during a test, the runner refuses to close documents.

The foreground state is reported separately. When Photoshop does not confirm foreground, the selected fixture still satisfies the document constraint but restricted modes remain paused. Sleep/wake accounting and optional inactivity transitions also have deterministic tests. The runner reads the host idle threshold and leaves it unchanged.

## v0.4 persistence and recovery

In the same authorized empty Photoshop session, run from the repository root:

    node --test
    .\scripts\test-timer-host.ps1 -PhotoshopVersion 27.11.2 -Storage

The runner opens a fresh generated PSD, saves one synthetic session, waits for the real 15-second checkpoint with a second session and deliberately closes that fixture without saving the last change. It reloads the test plugin, reopens the PSD and accepts the pending local recovery. It writes the same snapshot twice, saves and reopens once more. Expect three PASS markers, two sessions totaling 500 ms, the control XMP label intact and zero open documents. The durations are synthetic test data. A controlled discard and plugin reload model part of crash recovery. A system crash and a second machine require separate tests.

## v0.5 panel and hands-on demo

From the repository root, use an authorized empty Photoshop session and the exact version listed by the Adobe CLI:

    .\scripts\test-timer-host.ps1 -PhotoshopVersion 27.11.2 -Panel

The harness loads the shipping panel markup, styles and controller under a disposable plugin identity. It allows XMP writes only to fixture A in its test namespace. It drives UXP controls for opt-out, setup, timing, reopen, settings and both recovery choices. On reopen, it compares the automatically displayed total to the exact recorded duration before activating any control. The test also saves a one-minute idle policy in Continuous mode, reopens it, and tests a 0.05-minute interval. Check `observedIdle` separately for an actual foreground idle pause with frozen elapsed time and `idleThresholdRestored` for restoration of the previous notification interval. The automated run closes its fixtures and unloads its plugin. It exercises DOM controls and underlying Photoshop behavior. Visual QA, keyboard use and panel resizing require a separate interactive check.

For hands-on practice, replace `-Panel` with `-Demo`. This opens fixture A and leaves the guarded demo loaded. Open **Plugins → PS Time Tracker Host Test → PS Time Tracker - Teste pratico** if needed. Follow the [walkthrough in Brazilian Portuguese](pt-BR/TESTE-DO-PAINEL.md). End the timer and save or discard the fixture yourself before closing it. The terminal prints the exact unload command for the demo instance. Do not start a second runner while the demo is open. Use `-Demo -FromRun run-…` with a prior generated demo run ID to copy its already saved PSD into the new run without modifying the original.

The development plugin uses the product XMP namespace and appears under **Plugins → PS Time Tracker Dev**. Use the guarded demo for practice.

### Privacy cleanup

    .\scripts\test-timer-host.ps1 -PhotoshopVersion 27.11.2 -Privacy

The guarded runner seeds a saved history, then writes an unrelated label and a second test-namespace property. It opens the privacy dialog, returns the erase choice, and checks that the active timer stopped, the recovery key was removed and the entire tracker namespace is absent. It saves and reopens the synthetic PSD, then uses the independent PSD parser to verify that the namespace is absent on disk and the unrelated label remains. For the separate native close warning, use a saved synthetic demo with history, run `--panel-watch-privacy`, close the one verified fixture with Ctrl+W and dismiss the alert. The `--panel-close-warning` sample records the open-document count at display.

The same runner checks that a duplicate keeps the fixture layers and unrelated XMP while the original XMP and unsaved state remain intact. For the save dialog, use a fresh guarded demo with history and run `--panel-preview-delivery`, then `--panel-save-delivery`. Save only to `sandbox/<run-id>/fixtures/<run-id>-delivery.psd`. Run `node scripts/check-psd-xmp.cjs <run-id> --delivery` to independently check the resulting file.

To test the full reopen flow, run `--panel-watch-privacy`, close the verified saved source through Photoshop and use `--panel-choose-reopen` in the alert. Select the exact generated fixture in Photoshop's Open dialog. `--panel-close-warning` reports the follow-up review. The `--panel-confirm-reopened` command confirms deletion only for the identified synthetic PSD.

### Manual time corrections

    .\scripts\test-timer-host.ps1 -PhotoshopVersion 27.11.2 -Corrections

To exercise the native PSD import picker, run the same script with `-Import` instead. Select only the exact generated fixture A printed by the script. The fixture requires a blank generated B as the destination and verifies the persisted time and attribution after excluding project finances.

The guarded panel fixture saves a timed session and adds fifteen minutes for the same artist and stage. It checks the unchanged session, the audit record and the recomputed cost, then saves and reopens the PSD. The privacy phases verify that a quick click preserves the log and a held confirmation removes it. Use `-Layout` to check the field, button, chart and dial bounds inside a 342 × 622 panel. [Reference CSS support](https://developer.adobe.com/uxp/guides/how-to/recipes/css-styling/)

### Measuring the floating panel

After the desktop is available in an authorized synthetic session, start the guarded demo. Use the run ID in the unload command to measure the panel's scroll viewport before and after a native mouse drag:

    node scripts/read-uxp-logs.cjs 27.11.2 run-… --panel-layout

Keep the demo panel visible for both measurements. Drag a native border or corner and compare the `width` and `height` markers. A changed viewport verifies native resizing in that workspace. A successful gripper request confirms only that the API accepted the request.

## Test tiers
- Unit: pure JS logic, deterministic clock and fake storage adapters. Run without Photoshop; record command/exit code.
- Host integration: real UXP/Photoshop with synthetic files and explicit safety checks. A mock is not an integration pass.
- UI: test panel layout, keyboard controls, resize and dialogues; automate only when safe and available. Ask the owner for minimal manual validation otherwise.

## Evidence template
For each run record date, branch/commit, host/tool versions (if known), scenario, expected and observed result, command or method, PASS/FAIL/BLOCKED/NOT RUN, and limitations. Keep raw output in ignored logs/; publish only sanitized summaries. A failed or unavailable host check does not prevent safe pure code work but prevents claiming host compatibility or readiness. No stable release until required acceptance gates pass.

Follow the [Pomodoro audio test protocol](POMODORO_AUDIO.md) for the guarded synthetic panel, Windows output measurement and listening checks.

### Sampling a native focus transition

For an already loaded timer harness with an empty-session preflight and fixture A open, use the following commands with its generated run ID.

    node scripts/read-uxp-logs.cjs 27.11.2 run-… --timer-focus-start
    node scripts/read-uxp-logs.cjs 27.11.2 run-… --timer-focus-sample

The first command starts a Document-mode session attributed to A. The sample returns state, elapsed milliseconds and pause reasons without injecting foreground evidence. Activate, minimize and restore the native Photoshop window and sample each state. Two samples while paused must match exactly. Returning to the target document and foreground must resume accrual. A PASS marker means the observation completed. Assess the returned state separately. Finish with the existing guarded `--timer-finish` command and unload the test harness.

### Observe taskbar focus signals without reloading the panel

With the development panel already loaded, run the following command in the repository.

    node scripts/observe-focus.cjs 27.11.2

For a Windows taskbar regression, run the following command from the repository. It starts the frame observer after the UXP listener is ready. Use a dedicated session with the development panel loaded. The window test also works with zero open documents.

    node scripts/observe-focus.cjs 27.11.2 150 --taskbar

Wait for the UXP ready marker and the first Windows sample. Bring Photoshop to the foreground. Click its taskbar icon, leave it minimized for eight seconds, then restore with the same icon. Keep Alt+Tab and title-bar controls in separate trials. Report if Windows opened thumbnail previews instead of minimizing.

Match the UTC millisecond timestamps. The PowerShell probe samples the verified Photoshop frame every 100 ms and reports changes to two flags, minimized and foreground. Overlays can share the process, so its first visible window is an unreliable substitute for the frame. UXP records notification names, boolean descriptor fields and panel focus/blur/visibility signals. It flags callback gaps above one second. A gap by itself cannot establish minimization. Listener cleanup produces a finished marker. Raw observations stay local. Verify the actual elapsed time separately with a synthetic session.
