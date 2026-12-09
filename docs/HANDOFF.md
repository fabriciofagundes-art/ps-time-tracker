# Handoff — local Codex

## Current state
Milestone v0.0: product specification and planning are in main (454ffcb). v0.0.1 prepares autonomous development. No plugin runtime or host tests exist yet. This handoff was prepared remotely; no access to the owner's Windows session, local checkout, Photoshop or UXP Developer Tool has been verified. The owner reports installing VS Code and UXP Developer Tool.

## Start here
1. Open the local repository in Codex on Windows. Read AGENTS.md and this file; inspect git status and remote. Do not overwrite local work.
2. Fetch the remote and check out chore/autonomous-dev if safe. Run the read-only scripts/check-environment.ps1 from PowerShell and inspect its output locally; it does not launch apps or modify the machine.
3. Identify actual installed Photoshop/UXP Developer Tool versions, available JavaScript runtime and official CLI capabilities. Validate command syntax against installed help and current Adobe documentation. Do not install or change global components without approval.
4. Establish a dedicated, user-authorized Photoshop test session with no real documents open; if unavailable, continue pure logic and documentation instead. Confirm sandbox path and write permission. Follow docs/LOCAL_TESTING.md.
5. Create a minimal UXP test plugin and verify load/reload, logs, XMP write/read/save/reopen/cleanup and lifecycle notifications in disposable PSDs. Use Load & Watch or documented CLI where supported; record any manual prerequisites.
6. Implement repeatable automated host tests as supported. Run pure tests separately; capture evidence and update the handoff. If a UI-only step is unavoidable, request only that step and explain why.
7. Commit and push scoped changes to the development branch (or a new feature branch). Do not merge main or publish a release. Prepare v0.1 only after readiness is established, and report blockers honestly.

## Ready-to-use task
Continue PS Time Tracker autonomously within AGENTS.md. First complete v0.0.1 local readiness and evidence; then proceed toward the v0.1 XMP/lifecycle proof of concept where safe. Use the existing specification. Do not touch real artwork or global settings. Prefer documented programmatic host APIs over UI clicking. Keep the owner informed in pt-BR and ask only for genuine blockers.

## Readiness gates
| Gate | State |
| --- | --- |
| Remote project documentation | Present |
| Agent policy and test protocol | Prepared in development branch |
| Local checkout, shell and tool discovery | NOT RUN |
| Photoshop / UXP connection | NOT RUN |
| Safe isolated host session | NOT RUN |
| Load/reload and diagnostic logging | NOT RUN |
| Actual XMP/lifecycle tests | NOT RUN |
| Unit tests | NOT IMPLEMENTED |

No runtime code, release or Windows validation is represented by this handoff.
