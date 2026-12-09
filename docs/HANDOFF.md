# Handoff — local Codex

## Current state

v0.0 lives in main (454ffcb). v0.0.1 and the v0.1 XMP/lifecycle proof of concept passed locally on the authorized Windows test session. The v0.2 timer and v0.3 in-memory work-log prototypes pass their core terminal-only integration scenarios. Tested host: Photoshop 2026 (27.11.2), UXP 9.4.1, UXP Developer Tool 2.4.0.2, Adobe CLI 1.2.0. This is one host configuration.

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


## Resume

1. Use the [Windows integration protocol](LOCAL_TESTING.md) to repeat v0.1 on the same or another authorized host. Preserve only sanitized results in Git. Raw marker logs and synthetic PSDs stay under ignored run directories.
2. v0.4 starts with validation and restoration of versioned work logs, durable IDs and local recovery. Validate restricted-mode counting with a visible host, and run native idle and sleep/wake checks before depending on them for automatic pauses.
3. Preserve the open product questions for the later privacy workflow and release validation. Keep main unchanged and publish only reviewed development commits.

[Adobe UDT workflows](https://developer.adobe.com/uxp/guides/how-to/udt-deep-dive/plugin-workflows) · [UXP XMP library](https://developer.adobe.com/photoshop/uxp/2022/uxp-api/reference-js/modules/uxp/xmp/getting-started/xmp) · [Photoshop PSD format](https://www.adobe.com/devnet-apps/photoshop/fileformatashtml/)
