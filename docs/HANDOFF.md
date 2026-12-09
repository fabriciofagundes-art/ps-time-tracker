# Handoff — local Codex

## Current state

v0.0 lives in main (454ffcb). v0.0.1 and the v0.1 XMP/lifecycle proof of concept passed locally on the authorized Windows test session. Tested host: Photoshop 2026 (27.11.2), UXP 9.4.1, UXP Developer Tool 2.4.0.2, Adobe CLI 1.2.0. This is one host configuration.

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

## Resume

1. Use the [Windows integration protocol](LOCAL_TESTING.md) to repeat v0.1 on the same or another authorized host. Preserve only sanitized results in Git. Raw marker logs and synthetic PSDs stay under ignored run directories.
2. v0.2 starts with the pure timer state machine and deterministic timing tests. Account for active intervals and manual pause precedence. Validate idle detection, focus and throttling separately against the host before wiring automatic pauses.
3. Preserve the open product questions for the later privacy workflow and release validation. Keep main unchanged and publish only reviewed development commits.

[Adobe UDT workflows](https://developer.adobe.com/uxp/guides/how-to/udt-deep-dive/plugin-workflows) · [UXP XMP library](https://developer.adobe.com/photoshop/uxp/2022/uxp-api/reference-js/modules/uxp/xmp/getting-started/xmp) · [Photoshop PSD format](https://www.adobe.com/devnet-apps/photoshop/fileformatashtml/)
