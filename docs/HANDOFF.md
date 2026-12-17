# Handoff — local Codex

## Current state

v0.0 lives in main (454ffcb). v0.0.1 and the v0.1 XMP/lifecycle proof of concept passed locally on the authorized Windows test session. The v0.2 timer and v0.3 in-memory work-log prototypes pass their core terminal-only integration scenarios. v0.4 passed its synthetic PSD save, recovery and reopen scenario on the same host. The v0.5 development panel now passes guarded host control and recovery tests and has a hands-on demo. Tested host: Photoshop 2026 (27.11.2), UXP 9.4.1, UXP Developer Tool 2.4.0.2, Adobe CLI 1.2.0. This is one host configuration.

## Windows validation — 2026-12-08 to 2026-12-09

| Scenario and method | Expected | Observed | Result |
| --- | --- | --- | --- |
| Git, local tools and run-directory preparation | Clean branch, usable local shell and ignored writable fixture/evidence directories | Verified Git, PowerShell, Node.js and a read/write probe in a unique run directory. | PASS |
| `node --test` | Probe, log verifier, fixture guard and PSD reader checks pass | Six local tests passed. They use synthetic or simulated inputs. | PASS |
| Photoshop 2027 (28.0.1) connection | Run the development load on the initial Photoshop session | UDT found the host. Photoshop refused development loads in that session. The owner restarted into Photoshop 2026. | BLOCKED ON THAT SESSION |
| Photoshop 2026 CLI discovery, validation, load and reload | Real host reports two new instances, visible panel, zero open documents and XMPMeta | CLI commands passed. The loopback debugger and evidence checker verified two reloads and the open-document count. | PASS |
| Write/read and save/reopen XMP | Probe persists in a synthetic PSD and unrelated XMP survives | Two fixture runs matched. A clean document became dirty after the probe write, with zero added history states in the measured run. | PASS |
| Discard and selective cleanup | Unsaved change is discarded; deleting the probe persists without removing the synthetic XMP label | In-memory readback and reopen confirmed both. The independent PSD resource reader confirmed the unrelated label and absence of the test namespace on disk. | PASS |
| A → B → A lifecycle from normal Photoshop open commands | Two fixtures open, the last request activates A, and both close notifications refer to the expected IDs | Two runs captured `open`, `select` and `close`; the last run verified both fixtures individually and ended with zero documents. Closing after visually hiding the host-test panel still emitted `close`. | PASS |
| Lifecycle notifications for the plugin's own interactive modal operations | Check whether the plugin can rely on these notifications | DOM operations succeeded, but the listener received no notifications during the modal round-trip. The independent native open/close path did emit them. | OBSERVED LIMITATION |
| Foreground detection with no open documents | Observe loss and return of foreground focus | `OS/activationChanged` reported `active: false` then `active: true` when switching between Photoshop and UDT. | PASS |
| Inactivity, pre-close interception and startup loading | Verify these separately before shipping related product behavior | Idle timer reported zero and was left as found. The observed `close` events arrived after the fixture left the document list. No cancellable pre-close hook or automatic startup was tested. | NOT RUN |

## v0.2 timer validation — 2026-12-09

Photoshop 2026 (27.11.2), UXP 9.4.1, Windows. The test loads a disposable startup-mode plugin through Adobe CLI into the running host. It uses terminal-generated 32 × 32 PSDs and scoped observer commands. Automatic loading after an ordinary user restart remains a separate check.

| Scenario and method | Expected | Observed | Result |
| --- | --- | --- | --- |
| `node --test` | Timer and mocked adapter preserve timing semantics and attribution | 22 local tests passed, including all three modes, manual precedence, optional idle resume, sleep, a backward clock sample, missed close and adapter cleanup. | PASS |
| Runtime probe and `scripts/test-timer-host.ps1` | Use a monotonic runtime clock and freeze elapsed time while manually paused | `performance.now()` was present. A run captured 83 ms before and during the pause, then 172 ms after resuming. | PASS |
| Native synthetic A → B → A through the terminal | Free keeps tracking A when B is selected. Document mode notices each selection. | Free kept attribution to A and elapsed time advanced. Document mode added the document constraint with B and removed it when A was reactivated. | PASS |
| Photoshop foreground while the integration runs in the background session | Restricted modes accrue time after an actual confirmed foreground transition | Foreground remained unconfirmed in this run. Document mode stayed paused even after selecting A. v0.1 observed the OS activation event separately in a visible session. | NOT VERIFIED IN THIS RUN |
| Close both synthetic documents and unload | Close only the identified saved fixtures and stop tracking the closed target | The adapter stopped with `document-closed`, Photoshop reported zero open documents, and unload succeeded. | PASS |
| Real idle and OS sleep/wake | Confirm native idle start/end and system sleep/wake end-to-end | The existing idle threshold was zero and left unchanged. OS sleep/wake was exercised with a simulated event target. | NOT RUN ON HOST |

The checks are repeatable from the terminal and the runner preserves raw markers in an ignored run directory. An early bring-to-front probe was refused outside Photoshop's required modal scope. Retrying inside an interactive modal scope completed the runner with the conservative foreground gate intact.


## v0.3 work-log validation — 2026-12-09

| Scenario and method | Expected | Observed | Result |
| --- | --- | --- | --- |
| `node --test` | Preserve stable IDs, attribution and stage history, including on retry or close | 29 tests passed. The seven new tests cover profile sharing and renaming, stage manipulation, archive protection, elapsed intervals, overlapping and rejected starts, cleanup failure and duplicate IDs. | PASS |
| `scripts/test-timer-host.ps1` on Photoshop 27.11.2 / UXP 9.4.1 | Stop and start with a new artist and stage without reassigning earlier time | The synthetic run recorded two distinct sessions, A/Draft at 10,222 ms and B/Review at 92 ms. Archiving Draft preserved its session. The host stopped the timer on document closure, returned to zero documents and unloaded the test plugin. | PASS |
| Save, reopen and recover work logs | Preserve artists, stages and sessions between plugin runs | v0.3 uses versioned in-memory snapshots. Storage, durable ID generation and recovery are planned for v0.4. | NOT RUN |

The same host run reported an unconfirmed Photoshop foreground and an idle threshold of zero. v0.2 host limitations remain open.


## v0.4 persistence validation — 2026-12-09

Windows, Photoshop 27.11.2, UXP 9.4.1, UDT 2.4.0.2, CLI 1.2.0. All host mutations used a dedicated test instance and generated PSDs in the ignored sandbox.

| Scenario and method | Expected | Observed | Result |
| --- | --- | --- | --- |
| `node --test` | Valid restoration, stable IDs and no unintended writes or duplicate sessions | 39 local tests passed. Cases include malformed versions, missing or changed metadata, stale writers, cache/write/readback failure, local versus embedded artist names, and checkpointing an active timer under its final session ID. | PASS |
| `test-timer-host.ps1 -Storage`, periodic checkpoint | One saved record and a second pending record in a known synthetic PSD | UXP generated IDs and its 15-second scheduler wrote the two-session checkpoint to localStorage and the open document. Photoshop reported unsaved changes. | PASS |
| Discard, plugin reload and reopen | File returns to one session and local recovery still offers two | The runner discarded the last edit to its fixture, reloaded the plugin through Adobe CLI and opened the file. It verified one session on disk and recovered the candidate with both IDs. | PASS |
| Reapply twice, save and reopen again | Two records totaling 500 ms, unrelated XMP present, no pending recovery | Photoshop returned exactly two sessions totaling 500 ms and the original synthetic control label. The fixture closed, zero documents remained and the test plugin unloaded. | PASS |
| Repeat the v0.2/v0.3 host runner | Existing timer behavior and artist/stage attribution still pass | Pause held at 89 ms, resume reached 181 ms, two attributed sessions survived, and closing the target stopped the timer. Foreground remained unconfirmed. | PASS |
| Hard crash, cache eviction, cross-machine PSD transfer, pre-first-save recovery | Establish real-world recovery bounds | No process termination, machine restart or transfer was attempted. A first save of identifying XMP is needed for automatic association. | NOT RUN |

The test uses controlled durations and the isolated test XMP namespace. At v0.4 the repository's development panel was a connection probe. Interactive controls arrived in v0.5.

## v0.5 panel validation — 2026-12-09

Windows, Photoshop 27.11.2, UXP 9.4.1, UDT 2.4.0.2, local Adobe CLI 1.2.0.

| Scenario | Expected | Observed | Result |
| --- | --- | --- | --- |
| `node --test` | Preserve timing, schema and storage behavior and test panel selection and settings | 43 tests passed, including last usable stage per artist, idle settings, elapsed display and read-only confirmation of an exact save. | PASS |
| Development manifest and panel entrypoint | Validate, load and see the registered panel on the empty host | CLI validated and loaded the actual development manifest. The host emitted plugin-load and panel-show with zero documents, then unloaded. | PASS |
| `test-timer-host.ps1 -Panel` | Opt out without editing, then create a stage and time one session | UXP controls opted out with the PSD still clean, then started, paused, resumed and stopped. The open fixture had one pending session and its normal save was confirmed. | PASS |
| Reopen and recovery choices | Use the existing artist/stage and retain only the chosen sessions | The harness reused one artist and one stage, recovered two sessions after plugin reload, then kept two saved sessions when rejecting a later pending third session. The test ended with zero documents. | PASS |
| Settings reload | Save the default for future stages and see it selected after reload | An early run failed to observe Document mode after reload. The harness now waits for settings controls and checks the stored value before and after reload. The panel restores native selects by index. The regression passed. | PASS ON RETEST |
| `test-timer-host.ps1 -Demo` | Open a new guarded fixture for hands-on use and print the unload command | The command opened A and returned the demo instructions. The harness then verified the fixture, closed it and unloaded the demo. | PASS |
| Pointer and keyboard navigation, narrow panel layout, cold Photoshop launch | Confirm usability and behavior across actual workspace configurations | Control events ran via the UXP debugger. Physical interaction, visual layout/resize, a full app restart and other Photoshop versions remain unverified. | NOT RUN |

The demo and automated tests share the development panel markup, CSS and controller. A fixture-only adapter verifies the document identity and uses the test XMP namespace. See the [Portuguese walkthrough](pt-BR/TESTE-DO-PAINEL.md).

## v0.5.1 panel sizing follow-up

The owner reported difficulty resizing the pop-up. Inspection found that the disposable demo panel did not receive the development panel's size hints. The demo now uses the same panel sizing configuration with its own entrypoint, and the content scrolls within a viewport-height container. A generated demo manifest had all four size declarations identical to the development manifest. Adobe's CLI validated both manifests against Photoshop 27.11.2. The 43 local tests passed. Dragging and scrolling with a pointer were not exercised in this follow-up. See the [Portuguese resize instructions](pt-BR/TESTE-DO-PAINEL.md#ajustar-o-tamanho-do-painel).

## v0.5.2 automatic history and resize follow-up

The panel now renders the total read from document XMP before the user opts in, with millisecond precision and no clock start or metadata write. A new host regression compares the displayed milliseconds to the exact recorded session after a Photoshop save and reopen. The demo accepts an earlier synthetic run ID to start with a byte-identical PSD copy. Its isolated recovery cache belongs to the original run. Both panel entrypoints request the native corner resize gripper using the documented Photoshop core API.

| Scenario | Observed | Result |
| --- | --- | --- |
| `node --test` | 45 tests passed, including exact read-only preview under a document switch and the resize gripper call scoped to this panel. | PASS |
| `prepare-timer-run.ps1 -Panel -FromRun ...` | A prior harness PSD and the prepared copy had identical SHA-256 hashes. | PASS |
| Adobe CLI manifest validation | Photoshop 27.11.2 accepted the development manifest. | PASS |
| Photoshop re-open, resize grip and physical drag | The fixture preflight found a document outside the new run. The runner refused to proceed. No document was saved or closed by the test. The new native acceptance scenario remains pending. | BLOCKED |

[Adobe Photoshop core resize API](https://github.com/AdobeDocs/uxp-photoshop/blob/main/src/pages/ps-reference/media/photoshopcore.md#suppressresizegripper)

## Floating-panel resize reproduction

The owner's screenshot shows the development panel floating and its scroll viewport active, with no visible resize grip. Two isolated Photoshop 27.11.2 preflights reported an open document. The host accepted the fixture panel's gripper request, and the harness unloaded itself before editing any document. The new `--panel-layout` diagnostic reports viewport width and height to verify the effect of a real pointer drag. After a restart, the empty-session check passed and a 32 × 32 fixture opened. An unrelated update dialog blocked the first measurement. After the owner dismissed it, the UXP reload and two window activation attempts timed out. A drag begun while the dialog was blocking did not change the visible bounds and is inconclusive. Native resize remains unverified.

## v0.5.3 recording modes

The panel uses **Modo de registro** with **Contínuo**, **Janela ativa** and **Documento ativo**. Each mode offers an optional idle pause in minutes. Stored mode IDs and second-based thresholds remain compatible with existing PSDs. Adobe reports idle while Photoshop is in the foreground. The plugin does not monitor input in other applications.

| Scenario | Observed | Result |
| --- | --- | --- |
| Local suite, Windows | 50 tests passed. All three modes accept a selected threshold. Tests cover focus changes, document attribution, idle pause, manual pause precedence and cleanup. | PASS |
| Photoshop 27.11.2, synthetic panel save and reopen | One minute in Continuous mode was saved as 60 seconds and reopened as one minute. The panel displayed the exact 364 ms recorded in the first session before opting back in. | PASS |
| Photoshop 27.11.2, native idle | The host accepted 0.05 minutes as three seconds, emitted an idle notification, and the elapsed display stayed frozen with Resume available. The original notification threshold was restored at stop. | PASS |
| Photoshop 27.11.2, two synthetic documents | Switching to B paused the Document timer for A. Returning to A cleared the document restriction. Foreground was still unconfirmed, so this run did not demonstrate resumed counting. Cleanup reported zero documents. | PARTIAL |
| Development panel load after restarting Photoshop 27.11.2 | After the guarded probe verified an empty session, the Adobe CLI validated and loaded the development manifest. The plugin reported both load and panel show with zero documents and UXP 9.4.1. The temporary probe was unloaded. | PASS |
| Physical minimization and return, external activity, physical checkbox click and floating resize | The automated panel test drives the form through UXP. Native pointer and minimization checks remain open. | NOT VERIFIED |

Early runs found that the synthetic UXP checkbox click did not expose the options and constructing a synthetic change event failed. The panel refresh now also reads the checkbox state. The harness sets that state through the DOM and checks the visible controls and the resulting PSD policy.

## Resume

1. Use the [Windows integration protocol](LOCAL_TESTING.md) to repeat v0.1 on the same or another authorized host. Preserve only sanitized results in Git. Raw marker logs and synthetic PSDs stay under ignored run directories.
2. v0.6 starts optional per-document and per-artist billing with separate BRL and USD totals. Keep visual/keyboard panel QA, real foreground, idle and sleep validation open.
3. Preserve the open product questions for the later privacy workflow and release validation. Keep main unchanged and publish only reviewed development commits.

[Adobe UDT workflows](https://developer.adobe.com/uxp/guides/how-to/udt-deep-dive/plugin-workflows) · [UXP XMP library](https://developer.adobe.com/photoshop/uxp/2022/uxp-api/reference-js/modules/uxp/xmp/getting-started/xmp) · [Photoshop PSD format](https://www.adobe.com/devnet-apps/photoshop/fileformatashtml/)

## Native focus follow-up — 2026-12-10

Added guarded terminal commands to start and sample a Document timer without injecting foreground state. Photoshop 27.11.2 connected, the empty-session preflight passed, and generated fixture A opened. Both initial and post-activation samples remained at zero milliseconds with foreground-unconfirmed. The native minimize attempt failed with coordinate input geometry unavailable. A refreshed screenshot showed a Lazy Nezumi update dialog above Photoshop. Attempting to inspect that app ended with an expired node_repl continuation. Native minimize/restore acceptance remains BLOCKED. The terminal cleanup closed only the identified saved fixture, reported zero documents and unloaded the disposable harness.

## v0.5.4 follow-up — 2026-12-10

The owner confirmed Alt+Tab pause, title-bar minimization pause and successful resume. They reported continued counting after minimizing through the Windows taskbar icon. The adapter now subscribes to UI/minimizeAppWindow in addition to OS activationChanged, and blocks late idle notifications while minimized.

Local regressions cover minimization without an OS activation event in both restricted modes, stale idle-end signals, restoration, manual-pause precedence, Continuous mode and panel mouse/keyboard activity. The Photoshop 27.11.2 panel integration passed opt-out, timer controls, exact save/reopen at 418 ms, restoration of the original idle interval, reload and both recovery choices, ending with zero documents. This run returned observedIdle false. Real taskbar minimization and direct canvas cursor/keyboard inactivity remain NOT VERIFIED. Earlier native idle evidence remains recorded separately.

The plugin panel now observes input in capture phase and retains only its last timestamp. Expiration requires native idle evidence to avoid mistaking painting outside the panel for inactivity. These panel listeners do not establish global cursor or keyboard coverage.

The final local suite passed 55 tests. The development manifest v0.5.4 validated and loaded on Photoshop 27.11.2 / UXP 9.4.1, with plugin-load and panel-show markers and zero open documents. The desktop helper exposed no Explorer or taskbar window for a scoped taskbar click, so physical reproduction was unavailable in this run.

## v0.5.5 restore regression — 2026-12-10

The owner reported that Alt+Tab always resumes but restoring a minimized window sometimes leaves the timer paused after v0.5.4. The latch previously cleared only through OS activation or an explicit new-session confirmation. The adapter now subscribes to the documented UI activationChanged event as well. Positive activation and trusted panel input release the latch. Tests cover restoration without an OS activation event, manual pause precedence and an inactive original document. The local suite passed 57 tests. Physical minimize/restore acceptance still requires native evidence after this change.

An initial panel integration stopped at panel-next after the debugger failed to acknowledge the command. A fresh guarded status confirmed zero documents. A repeat passed exact saved-time preview at 378 ms, settings reload and recovery. The UI activation fallback was subsequently restricted to positive activation while minimized, so workspace deactivation cannot introduce another focus-loss gate. Local tests passed after that refinement. Native restoration through the taskbar remains unverified.

## Taskbar restore remains unresolved — 2026-12-10

The owner rejected the v0.5.5 result. Taskbar minimization still fails to pause, and restoration still depends on moving the pointer over the plugin panel. Alt+Tab consistently pauses and resumes automatically. These reports supersede any inference of successful taskbar handling from local state-machine tests.

Added scripts/observe-focus.cjs to collect actual OS and UI notifications from the already loaded development panel without reloading it or accessing documents. The first 45-second collection connected and cleaned up successfully but received zero events. Interaction within the observation interval has not been confirmed, so this is inconclusive. No further focus behavior change was made in this follow-up. Capture the owner's minimize/restore and Alt+Tab sequence before selecting the next correction. The existing 57 local tests passed.

## v0.5.6 native descriptor evidence — 2026-12-10

After the owner confirmed they would perform the sequence, a new read-only 45-second observer received UI/minimizeAppWindow with didMinimizeWindow false, OS activationChanged false and true, a native idle-end, another OS loss/return pair, and UI/minimizeAppWindow with didMinimizeWindow true. Listener cleanup completed. No document metadata or input content was collected.

This provides the missing event payload for the v0.5.4/v0.5.5 regression. The old handler interpreted restoration as another minimization. The v0.5.6 handler uses didMinimizeWindow to set the latch and foreground. The 59 local tests passed, including true-to-false restoration without pointer input, manual pause precedence and original-document attribution. Native post-fix acceptance is pending. Before reloading the plugin, a read-only count reported one open document. Reload was deferred while the owner saves and closes it, as required by the host safety policy.

After the owner saved and closed the document, a fresh count confirmed zero open documents. Adobe CLI reloaded the development panel v0.5.6, and both plugin-load and panel-show were observed on Photoshop 27.11.2 / UXP 9.4.1. The corrected panel is available for the owner's post-fix taskbar acceptance sequence.

### v0.5.6 post-reload acceptance — 2026-12-10

| Photoshop 27.11.2 on Windows | Observed result | Status |
| --- | --- | --- |
| Owner's physical checks | Alt+Tab and the title-bar minimize button both pause and resume. Clicking the Windows taskbar icon still lets time accrue. | PASS for Alt+Tab and title bar; FAIL for taskbar pause |
| Guarded synthetic PSD in Active document mode | The native title-bar button minimized the verified Photoshop frame for about 20.5 seconds. Two samples while minimized were identical at 42,000 ms with the background pause reason. Restoring the frame resumed counting to 48,591 ms without panel input. Cleanup closed the saved fixture, confirmed zero documents and unloaded the test harness. | PASS for title bar |
| Windows shortcut attempt | Windows reported focus loss but the frame stayed unminimized after Win+Down. | Inconclusive for taskbar |
| Isolated taskbar capture | During the 150-second observation the frame stayed visible and in the foreground and UXP reported no transitions. The automation target list did not expose the taskbar. | Physical click still needed during a measured interval |

The UXP runtime did not expose the browser document focus/visibility queries checked here. An exploratory Photoshop property query raised an unavailable-command dialog. The diagnostic was stopped and its notices dismissed. The repeatable observer uses event listeners and a timer. It compares their timestamps with an independent, read-only Windows frame probe. The generic process main-window handle sometimes resolved to an overlay, so the probe verifies the Photoshop frame class and process before sampling.

The combined command in [local testing](LOCAL_TESTING.md) passed a five-second run. All 59 local tests passed. The production timer remains v0.5.6. Capture one taskbar-only cycle, align the Windows and UXP transitions, then verify frozen elapsed time during the minimized interval on a synthetic PSD.

## v0.5.7 automatic idle resume — 2026-12-11

The owner deferred taskbar minimization and requested automatic resume after inactivity. The panel keeps the idle checkbox and minute threshold. It offers Resume only during an explicit manual pause. The timer resumes on activity when the recording mode permits it, including for old work logs that stored a false resume flag. Existing files retain their schema and are read without a migration.

| Scenario | Observed | Result |
| --- | --- | --- |
| Local timer, panel and storage suite | 59 tests passed. A legacy false flag resumes on activity when the original document is active. Manual pause still takes precedence. | PASS |
| Adobe CLI 1.2.0 and Photoshop 27.11.2 manifest validation | Adobe accepted the v0.5.7 manifest. | PASS |
| Synthetic panel and native activity | The previous debugger session was absent after startup. A subsequent read-only check verified an empty session before combined v0.6 validation below. | See v0.6 run |

## v0.6 billing and combined panel validation — 2026-12-11

The Windows Photoshop 27.11.2 session connected to UXP Developer Tool. A read-only COM query against the running Photoshop returned zero documents. This verified the empty session before loading the disposable panel. The runner generated its PSD under the approved sandbox and checked fixture identity before document operations.

| Scenario | Observed | Result |
| --- | --- | --- |
| Full local suite | 63 tests passed. Covered legacy idle resume policy, manual pause, integer currency totals, v1-to-v2 recovery and rejection of malformed rates. | PASS |
| First disposable panel run | The debugger did not acknowledge a command during fixture open. Unload succeeded and a fresh count returned zero documents. | FAIL in test transport |
| Repeated disposable panel run | Saved one BRL session and reopened its exact 393 ms. Applied a USD override to the next session and displayed separate totals. Reload and recovery preserved both rates. Turning billing off hid totals and the next session had no rate. Keeping the saved copy preserved two sessions. Cleanup reported zero documents and unloaded the disposable plugin. | PASS |
| Inactivity in the repeated run | A three-second threshold triggered a native idle pause. The display stayed frozen, the manual Resume button stayed hidden, and stopping restored the original threshold. The idle-end transition was covered with a simulated event in the adapter suite. | PASS for native pause; native resume on physical input not run |
| Development panel | Adobe accepted the v0.6.0 manifest. Load and panel-show were observed with Photoshop 27.11.2, UXP 9.4.1 and zero open documents. | PASS |

Billing activation uses work-log schema v2. Logs without billing stay on v1 until activation, and the v0.6 reader supports both formats. Older builds need updating to read v2 history. The next milestone is v0.7 privacy and selective removal. Taskbar minimization remains deferred. Floating resizing and sleep remain open validation items.

## v0.6.1 project budget — 2026-12-11

The owner requested one hourly amount and one quoted project price. Both use two decimal places in the same monetary unit. The estimate applies the current hourly rate to the sum of all active time. Below, equal and above-budget outcomes use the cost rounded to cents. Schema v3 keeps any earlier v2 rate records and waits for the user to enter a project rate and budget.

| Scenario | Observed | Result |
| --- | --- | --- |
| Local suite | 64 tests passed. Covered all three comparison outcomes, exact cents, blank and zero amounts, old logs and recovery. | PASS |
| Photoshop 27.11.2, UXP 9.4.1, guarded synthetic panel | Entered and formatted both amounts, saved the PSD and reopened its exact 347 ms. The updated hourly rate applied to both recorded sessions. The panel displayed a remaining budget and later an overrun. Reload, recovery, turning comparison off and keeping saved history all passed. Cleanup returned to zero documents. | PASS |
| Development panel | Adobe accepted the manifest. Reload and panel-show completed with zero open documents. | PASS |

## v0.7 full tracker cleanup and close warnings — 2026-12-11

The owner requested complete removal before delivery, including tracked time, artist and stage information, sessions, rates and budget. The panel's privacy prompt offers erasure or explicit close with history. Erasure drains running writes, removes the identified local recovery key and strips the tracker namespace. It leaves the PSD open for a normal save and confirms the absence of tracker data after the save.

| Scenario | Observed | Result |
| --- | --- | --- |
| Local tests | 67 tests passed, including grouped native notices, explicit close with disclosure, cancellation and stale scan handling. | PASS |
| First guarded privacy dialog attempt | Simulated button activation did not reach cleanup. The harness was unloaded and then reattached only to the identified fixture for cleanup. | FAIL in dialog automation |
| Photoshop 27.11.2, UXP 9.4.1, guarded privacy run | Used the Adobe dialog response API for the erase choice. Erase stopped the active timer and removed the recovery key, historical log and a second synthetic property in the tracker namespace. The save, reopen and independent PSD read confirmed the namespace was absent and the unrelated label remained. | PASS |
| Native Ctrl+W, same host | Closed one saved synthetic PSD and saw the real privacy dialog when Photoshop already reported zero documents. Esc dismissed it. The file chooser path after selecting Reopen and alert behavior during application quit were not exercised. | PASS for the post-close notice |
| Development panel | The Adobe CLI accepted the v0.7 manifest and the debugger observed reload and panel-show with zero open documents. | PASS |

The host's close notification arrived after the document became unavailable for editing. The panel command provides a pre-close prompt. A production warning after native close offers selection and review of a reopened PSD. A dedicated clean-copy command remains a follow-up.

## v0.7.1 clean copy and native reopening — 2026-12-11

**Criar cópia limpa** duplicates the open document with its layers, clears the tracker namespace in the duplicate, and leaves it open for a normal save to a new PSD. The original document and recovery remain available. The native close alert invokes Photoshop's Open command and requests privacy review for the one newly opened document.

| Scenario | Observed | Result |
| --- | --- | --- |
| Local tests | 69 tests passed. The new regressions verify that only the duplicate receives XMP writes, an existing ID is rejected, and a failed cleanup discards the temporary duplicate. | PASS |
| Photoshop 27.11.2, UXP 9.4.1, copy and save | A two-layer generated PSD produced a two-layer copy with the unrelated XMP label intact. The original's XMP and unsaved state stayed the same. Photoshop saved the duplicate to a new synthetic PSD. An independent read found no tracker namespace and retained the unrelated label. Cleanup left zero documents. | PASS |
| Native Ctrl+W and reopening | The initial DOM open call did not display a chooser. With Photoshop's native Open command, selected the exact generated source, received a new privacy prompt, returned Erase for that fixture and verified the namespace was absent in the open document. | PASS on retry |
| Test transport during initial delivery save | The file was written and verified after the first debugger deadline. The fixture's final refresh expected a mounted panel. The runner now waits longer for the Save As dialog and accepts cleanup without a mounted panel. A fresh run completed all stages. | RECOVERED |
| Development panel | The Adobe CLI accepted the manifest. The debugger observed v0.7.1 reload and panel-show with zero documents. | PASS |

Native closure during application quit and other host versions remain unverified.

## v0.8.0 manual time corrections — 2026-12-11

The panel records a signed duration, an artist, a stage and a reason as a separate correction. Original sessions stay available for audit. The corrected duration feeds the document total and project cost. The first correction upgrades the work log to schema v4. The current reader also opens v1–v3 logs. Older builds need updating to read a corrected PSD.

| Scenario | Observed | Result |
| --- | --- | --- |
| Local suite | 71 tests passed, including signed correction recovery, invalid duration and reason, conflicting IDs and rejected negative artist-stage balance. | PASS |
| Photoshop 27.11.2, UXP 9.4.1, corrections | The guarded panel added 15 minutes and subtracted five for the same artist and stage. It preserved the recorded session, showed both reasons and recalculated the project cost. The saved PSD reopened with a net 600,000 ms addition and the audit history visible. | PASS |
| Photoshop 27.11.2, UXP 9.4.1, privacy | Copying the corrected PSD preserved the source, both layers and the unrelated label. Erasing the corrected history cleared the linked journal. Independent inspection of the saved fixture verified the tracker namespace was absent, the unrelated XMP remained and the host returned to zero open documents. | PASS |
| Development panel | Manifest validation, load and panel-show passed in the empty Photoshop session. | PASS |

Stage presets and Save As history handling are the remaining v0.8 work.

## v0.8.1 manual hours and stage presets — 2026-12-11

The owner chose positive-only manual entry. **Incluir horas** keeps the artist, stage, duration and reason. Previously saved negative entries remain readable and keep their effect on the accumulated time. The stage preset library saves ordered names and tracking policies from active stages on this computer. Applying a preset adds missing stages, preserves the destination history and uses the normal PSD save path.

| Scenario | Observed | Result |
| --- | --- | --- |
| Local suite | 74 tests passed. Covered positive-only writes, legacy negative entries, recovery, retention of local presets, repeated application and a simulated panel workflow across two documents. | PASS |
| Photoshop 27.11.2 manifest and session | Adobe accepted the manifest. A count-only probe confirmed one open document. | PASS for validation |
| Native panel, synthetic PSD save/reopen and reload | The test runner is prepared. The authorized test session needs to be empty before running the fixture or loading v0.8.1. | BLOCKED by the occupied session |

The next product milestone is Save As history handling.

## v0.8.2 Tracker and Budget redesign — 2026-12-12

The owner provided eight Illustrator mockups and a Miro flow. The panel distinguishes a PSD without a record, a recorded PSD, manual time entry and a running or paused session. The Timer dial shows session, stage or total duration. Budget shows the project estimate with the existing exact-cent arithmetic. History and Pomodoro remain empty. The type stack starts with Adobe Clean and falls back to Segoe UI. Manual entry accepts hours and minutes, with the earlier seconds format still supported. A fixed origin label preserves compatibility with older schema-v4 readers and older saved reasons remain available.

| Scenario | Observed | Result |
| --- | --- | --- |
| Local suite | 75 tests passed, including positive manual time, legacy adjustments, PSD input bounds, and mocked cross-document import. | PASS |
| Photoshop 27.11.2 and UXP 9.4.1, panel | The harness navigated all three time views and both empty tabs, changed tabs while tracking, exercised pause and resume, observed inactivity pause, saved and restored exact milliseconds, edited the project budget, and resumed an existing stage after recovery. | PASS |
| Photoshop 27.11.2 and UXP 9.4.1, persistence and privacy | Added 15 minutes with no reason field, reopened with the updated total and audit record, reused presets, created a layered delivery copy, then erased another generated fixture while preserving unrelated XMP. Independent disk check passed. | PASS |
| Photoshop 27.11.2 and UXP 9.4.1, import | Used the real picker to import saved time from generated A into blank generated B. The disk verifier found matching time and attribution, distinct document IDs and the budget only in A. The host returned to zero documents. | PASS on retry |
| Test recovery | One debugger run timed out during the corrections fixture. A fresh isolated run completed. The initial PSD import used TextDecoder, which is unavailable in UXP. Switching to Blob.text() passed the native import. | RECOVERED |
| Development panel | The Adobe CLI validated and loaded v0.8.2. The debugger received plugin-load and panel-show markers with zero open documents. | PASS |

PSD import supports saved sources up to 128 MiB. The tab contents, timing behavior and budget values were checked on the Windows host. Further visual review can compare docked, narrow and floating layouts to the source mockups.

## v0.8.3 reference layout — 2026-12-12

The owner requested that the panel use only the controls in the Miro flow and follow the eight supplied PNGs. The normal screens no longer show settings, presets, the correction browser, retry, privacy shortcuts, opt-out or a budget apply button. The tabs appear during a session, with History and Pomodoro empty. The exact total remains in the work log and appears in the accessibility label. Seconds on the dial match the reference. Budget values save to the open PSD's work log on field exit or change of the switch. Native close privacy and exceptional recovery still protect data.

| Scenario | Observed | Result |
| --- | --- | --- |
| Local suite | 75 tests passed. The normal panel control list is checked against the Miro flow. | PASS |
| Photoshop 27.11.2 and UXP 9.4.1, reference layout | At a 342 × 622 content area, measured fields, buttons, dial, tabs, chart and primary anchors in the five screen types. The automated check allows 2 px. Native window chrome, text antialiasing and other hosts are outside this measurement. | PASS |
| Photoshop 27.11.2 and UXP 9.4.1, destructive control | A short click left fixture metadata intact. Pressing and holding removed the tracker namespace, kept the unrelated XMP label and passed the on-disk inspection after saving. | PASS |
| Photoshop 27.11.2 and UXP 9.4.1, manual time | Added 15 minutes, compared the recomputed cost and confirmed the stored audit entry after reopening. | PASS |
| Photoshop 27.11.2 and UXP 9.4.1, recovery | Continued the previous stage, changed the budget through field blur, restored two sessions from the recovery choice, and reopened the same saved baseline after discarding a later unsaved session. | PASS |

Initial native measurements showed that the UXP header placed title and subtitle on the same row. An explicit column and removal of unintended vertical overflow made the measured layout pass.

## v0.8.4 UXP rendering corrections — 2026-12-12

The owner's screenshots showed opaque black canvas surfaces on Windows, native gray fills over the styled action buttons, and the three field titles in their option lists. The dial and budget now render transparent vector graphics. Panel actions use styled, keyboard-accessible controls with explicit disabled states. The selectors keep native menu behavior; the title appears over the empty field and stays outside its option list.

| Scenario | Observed | Result |
| --- | --- | --- |
| Local suite | 77 tests passed, including the full and segmented dial and budget drawing without a background shape. | PASS |
| Photoshop 27.11.2 / UXP 9.4.1, visual check | The actual dial and budget rendered against the panel gray. Primary buttons were blue, secondary buttons were solid light gray and the destructive action retained the outlined warning state. | PASS |
| Photoshop 27.11.2 / UXP 9.4.1, fields | The blank fixture displayed Artista, Etapa and Modo de registro. Opening the native mode list showed only the three recording modes. The guarded automation also checked the artist and stage option lists and confirmed the titles disappear after assigning a selection. | PASS |
| Photoshop 27.11.2 / UXP 9.4.1, geometry | The reference layout check passed in a 342 × 622 panel with the 2 px tolerance. | PASS |

## UI branch — History tab

The separate UI branch implements the owner’s History mockup and introduces optional calendar dates in schema v5. Earlier empty-tab observations above are historical. See `UI-HANDOFF.md` for behavior and outstanding host validation. Older readers do not support schema v5; coordinate integration before using dated records in PSDs shared with earlier builds.

## Pomodoro development branch

Initial implementation based on `feature/ui-redesign` at `9c8512f`. See UI-HANDOFF for scope, design and host acceptance. New deterministic pure timer tests in `tests/pomodoro.test.cjs`; run `node --test` and `node --check plugin/pomodoro-panel.js` locally. No local Windows/Photoshop session available to this remote change; no claim of host pass. Validate background timing and sleep behavior, notification visibility and tab/session transitions. Preserve work-log semantics and main.

Remote verification: six pure timer test cases passed with a lightweight JavaScript assertion harness; five mocked-controller scenarios passed (display/pause, settings, hidden-tab transition, ending tracker and disposal). This is not the full Node suite or a UXP host run. A reproducible Node controller test is included; run the whole suite locally. Network restrictions prevented cloning into the remote test container.

Pomodoro follow-up: owner requested automatic phase transitions, shared Tracker alignment, disclaimer at top, removal of completed count, no mouse-wheel numeric stepping and settings-button disabled artwork fixes. Existing saved duration/round preferences remain readable. See UI-HANDOFF. Re-run Node and actual UXP settings/scroll/resize checks before integration.

Pomodoro controls refinement on `feature/pomodoro`: compact transport row, progress dots, separate restart and hold-to-reset, gear and bottom notice. See UI-HANDOFF. Host checks remain pending.

Pomodoro follow-up: gray filled Skip and shared Tracker destructive capsule/hold fill for Reset. Host rendering pending.

Pomodoro audible cues: owner requires sound for v1.0. Two original low-level WAVs, local sound preference and previews, native video-based playback with visual error fallback. This is a development implementation; require actual audible Windows Photoshop verification before alpha signoff. See UI-HANDOFF.

Pomodoro follow-up: fresh single-use audio player and subtle bell cues. Owner reported first alert only; repeat real audio validation before release.

## Background audio experiment

The `experiment/background-audio` branch reproduced a native UXP `E5` play error on Windows with Photoshop 28.0.1 minimized. The focus countdown completed and the WAV loaded. The local WebView measured 40 of 40 outputs at the Windows endpoint, with ten transitions in each of four conditions and 55–418 ms overall latency. Pause, resume, previews, muted phases and Tracker finish were observed separately. See the [audio investigation and test protocol](POMODORO_AUDIO.md) for the results, alternatives, listening checklist and remaining release gates.

The local follow-up uses the supplied bell for both phases and previews. The source file credits Maxim Vasilyev (Master of Dreams). The replacement keeps the validated mono PCM format and previous peak level. The 40-transition evidence predates this asset change. The replacement passed 124 automated tests. A document was open in Photoshop, so the new asset was not loaded in that session. Public redistribution of the sound file awaits confirmation of its license.
