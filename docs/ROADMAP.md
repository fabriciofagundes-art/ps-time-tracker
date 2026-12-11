# Roadmap

These are milestone goals, not release dates or guarantees.

v0.0.1 and v0.1 passed on the Windows Photoshop 27.11.2 test host. The v0.2 timer prototype is implemented and verified for manual control, document selection and closure in that host. The v0.5.3 panel subsequently demonstrated a real foreground idle pause. Physical window minimization and sleep remain validation items. The v0.3 prototype passed in-memory artist, stage and session attribution tests on the same host. The v0.4 storage prototype passed a real 15-second checkpoint, discard, plugin reload, recovery and PSD reopen on this host. The v0.5 panel integrates opt-in, artists, stages, timer controls, settings and recovery. The v0.5.3 follow-up exposes optional idle minutes in all three recording modes. v0.6 optional billing is next. See [verified results and limitations](HANDOFF.md).

| Version | Milestone |
| --- | --- |
| v0.0 | Repository, requirements, documentation and environment |
| v0.0.1 | Local agent policy, isolated host test protocol, environment readiness and handoff |
| v0.1 | Metadata and lifecycle proof of concept: read/write/save/reopen/clean XMP; document activation and closure |
| v0.2 | Timer state machine, optional pauses and tracking modes |
| v0.3 | Custom stages, sessions, multiple artists |
| v0.4 | Recovery cache, reconciliation and persistence |
| v0.5 | Panel, settings and document-open onboarding |
| v0.5.3 | Recording modes and optional foreground idle pause in minutes for all three modes. Validate physical focus, idle and floating-panel sizing in Photoshop. |
| v0.5.4 | Native minimization signal and panel input activity. Validate taskbar minimization and canvas input coverage. |
| v0.5.5 | Restore handling through UI activation and trusted panel input. Validate repeated native minimize/restore cycles. |
| v0.5.6 | Owner verified Alt+Tab and title-bar minimize/restore. Taskbar minimization remains an open issue deferred by the owner. |
| v0.5.7 | Resume automatically after inactivity in all modes. Preserve explicit manual pause and read existing PSD histories. |
| v0.6 | Optional per-artist/document billing, BRL/USD |
| v0.7 | Privacy warning, selective removal, clean-copy workflow |
| v0.8 | Manual corrections, stage presets, Save As handling |
| v0.9 | Consolidated donut chart, artist bar charts, filters and exports |
| v1.0 | Integration tests, documentation and first stable public release |

Privacy and reliability constraints apply from the first prototype. Plan independent CCX distribution only after packaging and installation validation. Concurrent history merge and other file formats are future candidates.
