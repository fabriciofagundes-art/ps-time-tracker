# Functional specification — v0.0

Status: agreed product goals and proposed implementation details. See the [handoff](HANDOFF.md) for prototype progress and evidence.

## Purpose
Record the creative process without requiring billing or online services. Support professional work, study, hobby and sequential collaboration on shared PSD files.

## Document lifecycle
- On opening or creating a document, inspect its WorkLog/PS Time Tracker metadata once the plugin is available. If prior history exists, select an existing artist or add one, and offer to resume that artist's last stage, choose another existing stage, or create a new one. If no history exists, offer to create the first stage. Always allow opting out.
- Automatic startup with Photoshop and document-open detection are intended; validate UXP lifecycle behavior, including hidden panels.
- A document switch must not misattribute time. Only one active timer per local user is proposed for the first release. Manual pause, resume and stop are required.
- Allow stage creation from the Tracker and preserve existing stage identities and times.
- Allow positive manual time additions attributed to an artist and a stage. Keep the original timed sessions and previously entered reasons available. Include those sessions, additions and previously saved signed corrections in the document total and cost estimate.
- Show setup when the PSD has no record, and restore the total and last session when a record exists. The Tracker view switches between session, stage and document time. Budget has its own tab. History shows stacked artist-share bars for the document and each stage, plus a scrollable session/adjustment list. Pomodoro provides an independent configurable focus/short-break/long-break countdown during a tracking session; it never modifies recorded PSD time. New panel-created records carry a local calendar date (session start or manual inclusion); legacy undated records remain undated. The running session contributes to the report without being persisted twice.
- Offer import from a user-selected saved PSD into an empty tracker destination. Transfer time and attribution under a fresh destination work-log ID. Exclude financial settings, legacy rates and free-text correction reasons. Require a regular save to persist the import.
- On Save As, offer to inherit history or start a new record; distinguish a new copy from a renamed original.
- Use the recorded-document summary's hold-to-confirm action to remove all tracker data. When a native Photoshop close notification arrives after the tracked document has already closed, offer to reopen a PSD for privacy review. Mark removal as saved after Photoshop confirms the save and the namespace is absent.

## Artists and stages
Artists use local profiles, with stable identifiers independent of display names. Stages are shared by the document, but sessions are associated with exactly one artist and one stage. A user may return to any stage. Sequential transfer between machines is required; concurrent edits of separate PSD copies and history merging are deferred.

## Tracking policy
The panel calls the stage setting **Modo de registro**.
- **Contínuo** counts across application and document switches until the session is paused or ended.
- **Janela ativa** pauses when Photoshop loses foreground (including minimization) and resumes when Photoshop returns, regardless of the selected document.
- **Documento ativo** also pauses when another document is selected and resumes when the original document is active again. The session stays assigned to its original document, artist and stage.

Every mode offers an optional idle pause in minutes. New stages have idle pause off. Count the grace period and exclude time spent paused. After an idle pause, resume automatically when Photoshop detects activity and the recording mode allows counting. Manual pause always requires explicit resume. Photoshop provides foreground idle notifications. Continuous mode can count research outside Photoshop without monitoring the other application. Stop or checkpoint on document/app shutdown; never count time while the host is closed.

## Optional financial tracking
Enable or disable per document. Accept one project hourly rate and one project budget, the total price charged for the service. Both fields use two decimal places in the same user-chosen monetary unit. Multiply the current hourly rate by the total active time across all sessions in the document, including the current session. Round the cost once to cents. Show the difference from the budget and whether the estimated cost is below, equal to or above it. A revised hourly rate recalculates the estimate over the full document history. Provide an explicit action to remove stored financial data in the privacy workflow.

## Persistence and privacy
Store history automatically in a dedicated XMP namespace without replacing unrelated metadata. Maintain a periodic local recovery cache (initial proposal: 15 seconds). Reconcile without duplicate sessions, handle failed writes, and report pending vs persisted metadata honestly. Normal document saving is needed for portable persistence; do not force-save artwork unexpectedly. Preserve undo/history where possible.
Remove all PS Time Tracker data from a delivery PSD, including elapsed time, artists, stages, sessions, rates and project budget. Strip only the plugin-owned namespace, prevent local recovery from re-inserting the removed history, and confirm cleanup on disk. Preserve unrelated XMP. No telemetry, network transfer, mandatory account or collection of image content.

## Reporting (bonus)
- Global view: consolidated time across all artists for every stage, donut/pie chart showing stage shares, totals and percentages. Time is summed person-hours, not elapsed project duration.
- Artist view: select one artist or compare all artists; bar charts by stage with a consistent scale, absolute time and percentages.
- Tabular matrix: stages as rows, artists as columns, per-stage and per-artist totals plus grand total.
- Filter by artist, stage, date range and session as appropriate. Billing optional; currency-aware totals only if enabled. Export CSV, PDF and optionally JSON; privacy options apply to exports too.
- Derive aggregate values from session records, not independently stored totals.

## Acceptance gates
Before public release, test metadata save/reopen across machines, preservation of unrelated XMP, switching documents/artists/stages, manual and automatic pauses, sleep/crash/discard recovery, Save As, cleanup and non-reinsertion, and report arithmetic. All features above are plans, not claims of current capability.

## Minimization and input activity follow-up

Active window and Active document also observe the native UI/minimizeAppWindow event, independently of OS activationChanged. A minimization pauses restricted modes until foreground is confirmed again. Late idle-end signals cannot override minimization. Continuous keeps its existing foreground-independent behavior.

Native Photoshop userIdle notifications remain the inactivity source for the application. Trusted mousemove, pointermove, mousedown and keydown events inside the plugin panel complement that source by postponing an idle pause until the configured interval since the latest panel input expires. The adapter retains a monotonic timestamp only. Input content and cursor coordinates are discarded. Manual pause remains in effect.

Panel DOM events cover the plugin panel. Direct pointer and key observation over the canvas and native Photoshop panels requires further host validation. A panel-only inactivity timeout would falsely pause while the user paints, so expiration uses native idle evidence as well. [Adobe events](https://developer.adobe.com/photoshop/uxp/2022/ps-reference/media/eventcodes) · [Adobe keyboard scope](https://developer.adobe.com/uxp/migration-center/uxp-for-cep-devs/technical-migration-guide/)

## Pomodoro (initial scope)
User requested a Pomotroid-inspired tab using the existing visual system. Default 25/5/15 minutes, four focus rounds per long break, automatic transitions between focus and breaks after the initial manual start, pause/resume, restart round, skip and reset cycle. Local preferences only; no PSD metadata, statistics persistence or OS notifications. Natural focus and break completions play distinct gentle local audio cues (enabled by default, optional mute and previews in settings), in addition to the visual notice shared across active-session tabs. Manual controls are silent. Native audio playback requires UXP 9.1+ (Photoshop 27.4 or later); actual platform playback must be verified. Unsupported playback leaves visual notices and timing intact. Pauses when tracking ends; session state remains in memory until plugin unload. Existing tab visibility is unchanged. Validate actual Photoshop background cadence, sleep/wake and rendering before release.

For v1.0, natural alerts must play with Photoshop in the foreground, with another application in the foreground, and with Photoshop minimized. Test panel hiding as long as the host keeps the session alive. The [local WebView experiment](POMODORO_AUDIO.md) tracks acceptance and the fallback native player's limitations.
