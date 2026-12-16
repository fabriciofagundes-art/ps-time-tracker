# Roadmap

These are milestone goals, not release dates or guarantees.

The Windows Photoshop 27.11.2 host passed the environment, XMP, timer, attribution, recovery and interactive panel prototypes. The panel supports an optional idle threshold with automatic resume on activity. The v0.6.1 build compares the cost of total time against the project budget. See [verified results and limitations](HANDOFF.md).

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
| v0.6 | Optional document billing, artist overrides, historical rate snapshots and separate BRL/USD totals. Synthetic save, reopen, recovery and disabling passed on Photoshop 27.11.2. |
| v0.6.1 | Use one project hourly rate and quoted price. Show estimated cost, budget status and the difference. |
| v0.7 | Privacy prompt, full tracker-data removal, save verification and native post-close notice. |
| v0.7.1 | Layered delivery copy with original history preserved. Native reopen for privacy review and clean PSD on-disk verification passed on Photoshop 27.11.2. |
| v0.8 | Manual corrections with an audit history and adjusted project cost. Stage presets and Save As handling are the next parts of this milestone. |
| v0.8.1 | Positive-only manual time entry and a local library of stage presets. |
| v0.8.2 | Redesign the Tracker and Budget flows from the owner's mockups. Add PSD time import, remove the reason input and reserve empty History and Pomodoro tabs. Save As history handling follows. |
| v0.8.3 | Align panel colors, type, spacing and controls to the reference PNGs and Miro flow. Keep the main screens free of legacy commands. |
| v0.8.4 | Verify transparent plots, reference button fills and empty-field titles in the actual Photoshop renderer. |
| v0.9 | Consolidated donut chart, artist bar charts, filters and exports |
| Pomodoro (development) | Independent countdown, automatic phase transitions, local settings and gentle audio cues. The experimental local WebView produced audio output in Windows Photoshop while minimized. Complete the [audio validation matrix](POMODORO_AUDIO.md). |
| v1.0 | Reliable Pomodoro alerts in foreground, background and minimized conditions, integration tests, documentation and first stable public release. |

Privacy and reliability constraints apply from the first prototype. Plan independent CCX distribution only after packaging and installation validation. Concurrent history merge and other file formats are future candidates.
