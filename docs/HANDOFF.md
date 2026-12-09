# Handoff — local Codex

## Current state

v0.0 lives in main (454ffcb). v0.0.1 passed on the authorized Windows test session, running Photoshop 2026 (27.11.2), UXP 9.4.1 and UXP Developer Tool 2.4.0.2. Begin v0.1 on the development branch and recheck session isolation for each host run.

## Windows validation — 2026-12-08 to 2026-12-09

| Scenario and method | Expected | Observed | Result |
| --- | --- | --- | --- |
| Git fetch, status and Windows preflight | Clean development checkout and local runtime available | Baseline matched origin. PowerShell 7.6.9, Git 2.56.0.windows.4 and Node.js 24.22.3 ran locally. | PASS |
| Run-directory preparation and write/read probe | Separate, writable, ignored fixture and evidence paths | Unique path pair created and read/write probe matched. | PASS |
| `node --test` | Probe behavior and evidence checker pass with simulated inputs | Four unit tests passed. The live run exposed the actual UXP version format and missing `app.version`; the probe now uses `uxp.host.version` and normalizes the runtime field. | PASS |
| Project-local Adobe CLI 1.2.0 | Discover actual host and validate the manifest | Setup, Apps and Validate passed. Adobe IPC needed terminal sandbox review. | PASS |
| Photoshop 2027 (28.0.1), UXP 9.4.1 | Run the development probe | UDT connected, but Photoshop kept refusing development loads on this earlier session. The owner restarted into Photoshop 2026. | BLOCKED ON THAT SESSION |
| Photoshop 2026 (27.11.2), XMP API and dedicated session | Successful load, zero open documents and XMPMeta available | CLI Load succeeded. The live plugin reported zero documents and the XMP API. | PASS |
| CLI Reload and local debugger markers | Two distinct plugin instances on the same host and visible panel | Two reloads succeeded. The terminal captured `plugin-load` and `panel-show` from each instance; the evidence checker passed. The debugger replays older console messages, so capture selects the latest load. | PASS |
| v0.1 XMP round-trip and lifecycle | Validate actual PSD persistence, selective cleanup and notifications | Integration implementation starts after readiness. | NOT RUN |

## Resume

1. Use the authorized dedicated Photoshop 2026 session and the [Windows test protocol](LOCAL_TESTING.md). Recheck the open-document count inside the harness before any mutation.
2. Run the XMP and lifecycle proof of concept against newly created fixtures under `sandbox/`. Record host behavior and retain raw evidence in ignored run directories.
3. Keep main and user preferences intact. Commit reviewed project changes to the development branch.

[Adobe UDT workflows](https://developer.adobe.com/uxp/guides/how-to/udt-deep-dive/plugin-workflows) · [UXP XMP library](https://developer.adobe.com/photoshop/uxp/2022/uxp-api/reference-js/modules/uxp/xmp/getting-started/xmp)
