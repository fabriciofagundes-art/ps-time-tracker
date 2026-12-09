# Changelog

## Unreleased — v0.0 planning
- Initialized project documentation and roadmap.
- Defined time tracking, shared stages, multi-artist sessions, optional financial tracking, XMP persistence and recovery goals.
- Defined privacy requirements and global/artist reporting views.

- Prepared v0.0.1 agent policy, read-only Windows preflight, local test protocol and handoff; host validation remains pending.

## Unreleased — v0.0.1 development readiness
- Added a read-only UXP development probe, local unit checks and private run-directory preparation.
- Verified the local Windows runtime and the Photoshop connection to UXP Developer Tool. See the handoff for host load and integration status.

- Added a project-local Windows CLI workflow and verified Adobe host discovery and manifest validation.

## Unreleased — v0.1 XMP and lifecycle proof of concept
- Tested write, save/reopen, discard and selective cleanup of a synthetic XMP property in Photoshop 27.11.2.
- Observed native open, select and close notifications and foreground changes, with a separate workflow for reproducible synthetic fixture tests.
- Added an independent PSD resource check and a guard against mutating unknown documents.

## Unreleased — v0.2 timer prototype
- Added an interval-based timer with Free, Photoshop and Document modes, explicit manual pause and configurable inactivity policy.
- Added a Photoshop adapter and terminal-only fixture runner for timer verification, with deterministic tests for idle, sleep and clock behavior.

## Unreleased — v0.3 work-log prototype
- Added local artist profiles and ordered document stages with editing and archive behavior.
- Connected the timer to attributed sessions in versioned, in-memory work logs.
- Extended the synthetic Photoshop test to check attribution across a change of artist and stage.

## Unreleased — v0.4 storage prototype
- Added schema-checked restoration, durable IDs and checkpointing of active sessions.
- Added a 15-second local recovery journal, guarded XMP persistence and explicit recovery or discard.
- Added a terminal-only Photoshop test for save, discard, plugin reload, recovery and reopen.

No installable release yet.
