# Changelog

## Unreleased — privacy dialog visual consistency

- Restyle the post-close privacy warning and its review state using the existing warning card and capsule artwork. Keep the native modal and explicit privacy choices, with keyboard activation and safe dismissal.

## Unreleased — audio loading and diagnostics

- Explicitly load mounted Pomodoro media before playback; avoid resetting completed decoders and report the failure phase and native error code.

## Unreleased — repeatable Pomodoro bell alerts

- Replace melodies with soft bell sounds. Create a fresh native player per alert, release it on completion and report stalled playback.

## Unreleased — gentle Pomodoro alerts

- Play original soft descending/ascending cues at natural focus/break completion, including other tabs. Add local sound preference and previews; media errors do not interrupt countdowns. No new permissions or work-log changes.

## Unreleased — Pomodoro button consistency

- Fill enabled Skip in gray with a dark icon; keep disabled Skip outlined. Reuse the Tracker destructive capsule and full-width progress fill for Reset cycle, with a contextual hold tooltip.

## Unreleased — Pomodoro control hierarchy

- Reuse Tracker Play/Pause art, add outlined Skip, separate restart and hold-to-reset controls, round progress dots and gear settings. Move the independent-timer note below the controls.

## Unreleased — History tab

- Implement the owner’s stacked artist-share chart, overall and per-stage durations, legend and scrollable session list. Include signed adjustments and the current session without changing timing or billing.
- Store the calendar date of new sessions/manual inclusions in additive schema v5; preserve legacy undated records and import known dates. Older builds do not read v5.

## Unreleased — summary stage hover

- Animate the hovered stage in the saved-history summary ring from 5 to 14 SVG units over 200 ms, easing both ways. Keep the ring centerlines, angular proportions, colors and contextual tooltips unchanged. Respect reduced-motion where available.

## Unreleased — independent live budget refresh

- Sample the same monotonic session timer every 250 ms while the Budget tab is visible; refresh the existing plot and cost label without querying Photoshop or writing metadata. Keep the general 750 ms refresh as reconciliation.
- Isolate tab geometry errors from the full panel refresh, skip hidden clock drawing and retry the budget plot on tab entry or after a failed draw.

## Unreleased — responsive tracker and tab geometry

- Limit the dial/arrow cluster to 304 px and keep it centered in wide panels.
- Recalculate active and inactive SVG tab outlines in actual measured CSS pixels, with fixed corner geometry and unchanged baseline behavior. Use ResizeObserver when supported and the existing panel refresh as fallback.

## Unreleased — smoother Tracker navigation

- Extend clock slides to 300 ms and use a quintic ease-in/ease-out curve with zero endpoint velocity and acceleration. Keep both directions, stationary controls and reduced-motion behavior unchanged.

## Unreleased — steadier tracker digits

- Sample the monotonic timer every 100 ms for the visible Tracker digits, separately from the existing 750 ms host/graph refresh. Do not redraw graphics or write metadata on the fast path. Elapsed-time, pause and persistence semantics remain unchanged.

## Unreleased — budget warning tolerance and seven stage colors

- Show the warning emoji and near-budget status for costs from 95% to 105% of the budget, inclusive, using exact cent arithmetic. Zero budget allows only zero cost in the warning band.
- Cycle seven reference colors in stage creation order, retaining the existing clockwise ring geometry and attribution.

## Unreleased — active tab and financial detail polish

- Round the lower outward joins of the active tab without closing its open bottom edge.
- Replace square financial status marks with check/cross emoji; exact-budget status retains its distinct text and uses a check.
- Add a red 'Acima do orçamento' heading directly above the hatched zone, aligned to the same width. The label names the zone regardless of current cost.

## Unreleased — privacy warning alignment

- Align all metadata warning lines to the text column beside an independent red triangle, following the Home A reference. Preserve the notice wording and erasure-result state.

## Unreleased — unified flat picker rendering

- Render artist, stage and recording-mode pickers with the same solid frame as text fields. Native selects remain hidden selection models; custom listboxes provide pointer and keyboard selection without native border artifacts.
- Preserve existing choices, placeholders, error messages and tracking logic. Close menus on selection, Escape, outside pointer interaction or context change.

## Unreleased — field rendering regression fix

- Remove the stretched PNG field frames that rendered incompletely in UXP. Use four flat, solid, one-pixel edges for editable fields and restore single native select outlines and arrows.
- Retain the previous typography spacing, white editable text, validation and focus states.

## Unreleased — field edge and type refinement

- Replace native/CSS field borders with shared antialiased frame strips; the rounded corners stay fixed at every panel width. Preserve native text editing, select choices and validation.
- Add subtle letter spacing to small labels, form text, captions and validation messages without changing clock digits.

## Unreleased — native field appearance, tab layering and clock slide

- Explicitly opt out of native text field appearance and retain white text, editable values and visible focus styling.
- End inactive tab artwork above a separate one-pixel baseline matching the inter-tab gaps.
- Slide between session, stage and total clock views in 220 ms using persistent incoming/outgoing layers. Keep navigation arrows stationary and cancel motion on a tab/document change.

## Unreleased — flat fields, inline validation and shared button artwork

- Frame native text inputs with a flat shell and explicitly set white text; show field-specific validation beneath the affected control.
- Reuse five antialiased capsule backgrounds across the full-size panel buttons, retaining live labels and the existing erase hold gate.
- Render tabs with open-bottom SVG active shapes and independent inactive baselines instead of per-edge CSS colors.

## Unreleased — transport smoothing and contextual feedback

- Use local supersampled PNG transport artwork at the reference dimensions.
- Fill the destructive control from left to right during the existing 1.2-second hold; release still gates deletion.
- Restrict tooltips to record erasure and total-time ring segments.

## Unreleased — UI finishing pass

- Paint the budget cost bar beneath the red over-budget hatch.
- Draw the three tracker transport buttons as precise SVG capsules and glyphs, including the disabled outline state.
- Break the tab baseline beneath the active tab while retaining the line elsewhere.

## Unreleased — UI branch rendering follow-up

- Replace CSS-border Check and Play glyphs with explicit SVG shapes; retain disabled styling and keyboard behavior.
- Start the most recently created stage at twelve o'clock and grow clockwise without changing stored stage order or color assignment.
- Keep clock and budget SVG marks mounted and update their attributes in place rather than reloading image URLs on each tick. Photoshop visual acceptance remains pending.

## Unreleased — v0.8.4 UI rendering fixes

- Render the clock and budget marks over a transparent background in Photoshop.
- Paint panel actions and tabs with their reference colors and retain keyboard and disabled states.
- Show the field titles while Artist, Stage and Recording mode are empty. Populate their menus with actual choices only.

## Unreleased — v0.8.3 reference fidelity

- Matched the reference controls, typography, layout and palette. Homes and manual entry use their own untabbed layouts, and recording uses the four tabs.
- Removed the separate settings, presets, correction browser, retry and privacy shortcuts from the panel. The financial monitor applies values on field exit and the record is erased by a deliberate hold.
- Added a Photoshop layout scenario that compares the rendered boxes at 342 px with the reference dimensions after excluding the Photoshop title area.

## Unreleased — v0.8.2 panel redesign

- Reorganized setup, recorded-document summary and timer controls around the owner's Illustrator and Miro references. Added a session/stage/total time dial and a Budget comparison tab.
- Added empty History and Pomodoro tabs. The panel uses Adobe Clean with Segoe UI fallback and accepts positive manual additions in hours and minutes without a reason field.
- Added local PSD time import for documents without a record. The operation copies time and attribution and excludes finances and free-text correction reasons.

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

## Unreleased — v0.5 interactive panel
- Added document onboarding, opt-out, artist and stage selection, editable stage policies, and timer controls in Brazilian Portuguese.
- Added local defaults, optional remembered artist, save status and a choice to recover local sessions or keep the PSD history.
- Added a guarded hands-on demo and automated Photoshop panel checks.

## Unreleased — v0.5.1 panel sizing
- Share the floating and docked sizing configuration between the development panel and the guarded demo.
- Keep all controls reachable through vertical scrolling in a short panel.

## Unreleased — v0.5.2 automatic history preview
- Show the exact cumulative tracking time directly from XMP when the document becomes active.
- Request the host's native resize gripper on the development and demo panels.
- Let a new demo use a verified copy of a previously saved synthetic PSD.

## Unreleased — v0.5.3 recording modes
- Rename the three panel choices and add an optional idle pause in minutes to each one.
- Keep the stored policy format compatible with earlier PSDs and expose Resume after an idle pause.

## Unreleased — v0.5.4 minimization and input signals
- Observe the Photoshop minimization event and reject stale idle-end signals while minimized.
- Supplement native idle notifications with panel cursor and keyboard activity, retaining only the latest activity timestamp.

## Unreleased — v0.5.5 restore handling
- Consume UI activation notifications alongside OS activation to release the minimization pause.
- Use trusted panel input as additional evidence of an interactive restored panel, preserving manual pause and document attribution.

## Unreleased — v0.5.6 native minimize/restore descriptor
- Read didMinimizeWindow from Photoshop's minimizeAppWindow event so restoration releases the pause without panel input.
- Add regressions matching the observed native boolean fields and preserve manual and document constraints.

## Unreleased — v0.5.7 automatic idle resume
- Resume automatically after inactivity in all recording modes, including for existing stage policies.
- Keep the inactivity checkbox and duration in minutes. Show Resume only after a manual pause.

## Unreleased — v0.6 optional billing
- Add document hourly rates and artist overrides in BRL and USD, with separate totals.
- Keep the rate and currency used at session start through checkpoint, save and recovery.
- Read existing work logs and use schema v2 when billing is enabled.

## Unreleased — v0.6.1 project budget
- Add two-decimal fields for the project hourly rate and quoted price.
- Compare the cost of all recorded project time with the budget, including the active session.
- Read legacy work logs and preserve earlier rates when saving the new budget settings.

## Unreleased — v0.7 privacy before delivery
- Offer a privacy dialog before closing through the tracker panel and a reopen option after a native tracked-document close.
- Remove the tracker XMP namespace and linked recovery journal, and verify cleanup after saving.
- Preserve unrelated XMP and keep the PSD open for an explicit save after cleanup.

## Unreleased — v0.7.1 clean delivery copy
- Duplicate the Photoshop document with its layers, clear tracker metadata in the copy and leave it open for an explicit save.
- Reopen for privacy review through Photoshop's native Open dialog.

## Unreleased — v0.8 manual time corrections
- Add or subtract time for an assigned artist and stage with a recorded reason.
- Save corrections alongside the original timed sessions and use the adjusted total for project cost.
- Show correction history in the panel and include it in tracker privacy cleanup.

## Unreleased — v0.8.1 manual hours and stage presets
- Offer positive manual time entry and preserve signed records saved by earlier builds.
- Save named local presets from active stages and add missing stages to another PSD.

No installable release yet.

### Pomodoro (development)
- Implement independent configurable countdown, focus rounds, short/long breaks, manual transport, optional auto-start and local preferences in the existing design system. Host validation pending; no XMP or billing changes.

- Refine Pomodoro alignment, top disclaimer and settings controls; always auto-start next phase, remove completed-focus count and native numeric wheel stepping, reuse disabled capsule artwork.
