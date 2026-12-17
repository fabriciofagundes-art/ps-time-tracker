# UI development handoff

## Baseline — 2026-12-12

Branch `feature/ui-redesign` starts from `2097f1dc3bfaf67473e62fe26ffbc439869e9896` (v0.8.4) on `chore/autonomous-dev`. The main and autonomous development branches are not modified by this handoff. Follow `AGENTS.md` and the existing product, privacy and host-testing requirements.

## Reference status

The existing handoff records eight Illustrator PNG mockups and a Miro flow supplied by the owner. These are not present in the baseline tracked tree. Obtain approved, non-confidential references before changing visual direction; store only owner-approved assets in this public repository. Existing reference geometry is 342 × 622 px with a 2 px tolerance; this is not a comprehensive visual acceptance criterion.

## UI inventory

- `plugin/index.html`: setup, existing-record summary, active/paused timer, manual time entry and budget; History and Pomodoro are empty placeholders.
- `plugin/panel.css`: visual styles and narrow-panel breakpoint.
- `plugin/panel-display.js`: SVG clock and budget graphics and presentation calculations.
- `plugin/panel.js`: shared controller; coordinate changes with functional development.
- `plugin/manifest.json`: UXP panel dimensions and configuration.
- `tests/panel.test.cjs`, `tests/panel-display.test.cjs` and guarded host fixtures: regression coverage.

## Parallel work protocol

1. UI work stays on `feature/ui-redesign`; functional development stays on `chore/autonomous-dev`. Do not merge into main without owner approval.
2. Before each change inspect both remote heads and coordinate overlapping controller, markup, manifest and test changes. Integrate upstream functional updates explicitly; avoid force pushes and preserve user work.
3. Keep core, host and storage behavior unchanged for visual-only changes. Preserve accessibility, tracking semantics, privacy and recovery.
4. Preserve known UXP workarounds: transparent SVG image graphics, styled keyboard-accessible actions and native selectors with separate empty-field labels. Do not assume browser CSS/API support.
5. Use small commits and document visual acceptance, dimensions, reference version and actual test evidence. Do not claim host validation from browser previews or mocked tests.

## Proposed backlog (not yet approved or implemented)

- Obtain approved mockups and flow; identify screen/state mapping and exact visual discrepancies.
- Audit current UI against the references in Photoshop; record synthetic screenshots, with no private artwork or machine information.
- Consolidate recurring visual values into a UXP-compatible design system without changing approved appearance.
- Validate docked, floating, narrow and short layouts, keyboard access and supported theme behavior.
- Specify History and Pomodoro with the owner before implementing their content; keep functional scope unchanged until approved.

## Verification

The Codex handoff reports 77 local tests passing and host rendering/geometry checks passing on Photoshop 27.11.2 / UXP 9.4.1 for v0.8.4. This handoff independently inspected remote source and documentation only; no tests or Photoshop host session were run. The source mockups and any unpushed local changes remain unverified.

## Rendering follow-up — owner report, 2026-12-12

The owner observed malformed Check/Play icons and blinking clock/budget graphics, and requested clockwise growth for newly created stages. This change uses explicit inline SVG icons and persistent SVG geometry, with newest-stage-first display order and unchanged stage colors. The previous image-based approach reloaded SVG data URLs during timer updates; this is a likely cause, not a host-confirmed diagnosis. Adobe documents inline SVG and createElementNS, but host repaint behavior requires physical validation. No PSD, core timing, financial arithmetic or privacy behavior changes. Review on Photoshop 27.11.2 / UXP 9.4.1: both transport states, manual confirmation, a second/third stage, resumed old stage, both charts during live time, and narrow/floating dimensions. Do not merge before visual acceptance.

## Visual finishing pass — 2026-12-12

The owner reported that the previous Check/Play, clockwise stages and chart flicker corrections are validated. Three follow-up details: budget hatch must overlay the yellow bar, tracker buttons need smooth capsule silhouettes, and the baseline must stop beneath the selected tab. SVG paint order now places both bars below the hatch; the existing mounted-node update mechanism remains unchanged. Transport backgrounds and glyphs are explicit SVG paths in the existing 85 × 32 controls. The tab baseline is divided into inactive-tab borders and fixed gap segments so no parent border runs underneath the active tab. The 44 px strip height is preserved; tab boxes include the final baseline pixel (28 px rather than 27 px). No timing, billing or storage semantics changed. Host visual verification of this finishing pass is pending. Test above-budget overlap, all three transport controls and active tab changes at several panel widths.

## Transport smoothing and contextual feedback

Residual SVG edge artifacts were reported by the owner. Static buttons now use transparent PNGs supersampled 8x at 85 × 32 logical pixels, reproducible with `node scripts/generate-transport-art.cjs`. Live graphs stay SVG. The existing 1200 ms hold-and-release gate and keyboard privacy-dialog alternative remain unchanged. Cancellation, document/screen changes and disposal reset the visual fill. Native title hints are removed; custom HTML tips are limited to erase and total-time ring segments via polar hit testing. Host rendering and pointer behavior remain to be validated. No PSD was accessed or modified.

## Flat fields and button/tab refinement

Owner validated the transport button smoothing but observed residual border artifacts elsewhere, inset field styling and the active tab baseline. This pass keeps native editing and numeric semantics, moves the decorative field border onto a separate shell and places validation messages below their relevant fields (global errors remain for host/storage issues). The five shared nominal-size wide PNGs add 115700 bytes uncompressed on disk; existing small artwork is unchanged. Text and controls remain live. The erase fill now uses the same pre-antialiased capsule silhouette. Tab SVG paths explicitly omit the active bottom edge; this avoids Adobe's documented single border-color limitation. Host validation remains pending, especially native input styling and number input, focus, error clearance, all button states, tab widths and erase cancellation. No Photoshop or PSD mutations performed.

## Native field appearance and clock motion

Owner screenshots show the earlier input shell did not remove the native inset chrome, and inactive SVG baselines appear lighter/darker than the connecting gaps. Apply `appearance: none` with an opaque background and white foreground, as recommended by Adobe UXP engineering for native text fields (https://forums.creativeclouddeveloper.com/t/native-inputs-have-appearance-bug/3116/2). Keep the number input and existing validation unchanged; verify the native host respects the override for both input types. Inactive tab fills stop above a separate one-pixel HTML baseline, with the same color as the gaps. The active baseline stays hidden. The three clock views now slide with two persistent layers and a bounded 220 ms JavaScript animation of `left`, rather than unsupported CSS transitions. The previous face is a visual snapshot; the incoming clock remains live. Rapid navigation settles the prior slide; tab/document changes, session end and disposal cancel motion. No timer or persistence changes. Host validation remains pending, especially numeric-field appearance and selection, layout at narrow/wide widths, both directions, rapid clicks and tooltip hit testing after movement. No Photoshop or PSD access.

## Field edge and typography refinement

The owner confirmed removal of inset text-field chrome visually but reported irregular field outlines and cramped small labels. Shared nominal-size transparent PNG strips now form a 1 px frame with fixed 3 px corner radius, including focus and invalid states. The 9 files total 4278 bytes; the center strip alone stretches, so panel width does not deform the corner geometry. Selects use the same shell and a separate chevron, with native options and existing input validation preserved. Apply 0.25 px letter-spacing to small informational labels and 0.15 px to field values, tab labels and document subtitle; leave time digits unchanged. Verify native select click/keyboard behavior, arrow duplication/visibility, field focus and invalid state, native number editing, and rendering at narrow and wide widths. Host testing remains pending. No PSD or storage behavior was changed.

## Field rendering regression fix

The owner reported broken horizontal frame lines and doubled selector borders after `ee0a25c`. Restore the working native selector markup from `f4bd179`, removing the extra frame and arrow. Editable fields now use four opaque HTML edge strips, not stretched PNGs or rounded CSS borders. Square corners are an explicit temporary visual tradeoff for reliable continuous geometry. Preserve field dimensions (26 px outer, 24 px input), native appearance override, white text, focus/invalid colors, and the last typography adjustments. Remove unused field artwork and generator. Verify all fields, resizing, keyboard input and error states in Photoshop; no host execution or PSD access was performed.

## Unified flat picker rendering

The owner's latest screenshot shows continuous editable-field outlines but remaining irregular native select borders. Avoid another native CSS override: artist/stage/mode now have custom flat framed comboboxes and scrollable inline listboxes. The existing hidden select elements retain the choice indexes and option data; the controller uses the same selection-change logic. Inline expansion temporarily shifts lower form controls, a deliberate compatibility tradeoff to avoid unsupported popup stacking. Verify click, keyboard (Enter/Space, arrows, Home/End, Escape/Tab), long lists, validation, narrow/wide panels and form transitions in Photoshop. No timing, metadata or billing changes. The editable input frames and typography remain unchanged. Host testing pending.

## Tracker digit cadence review

Owner reported occasional seconds appearing delayed. Source review found the 750 ms full-panel refresh quantizes the visible seconds, producing alternating 750/1500 ms intervals in a simple ideal simulation. The core already uses elapsed intervals from monotonic performance.now(), not counts of callbacks, so this alone is not evidence of lost recorded time. A separate 100 ms numeric-only sample uses the adapter's read-only peekElapsed() and the same elapsed time and stage/project offsets as the normal render. It avoids host document enumeration, graph updates and persistence; full refresh still reconciles missing host events and updates the rest of the panel. Numeric updates are gated to the tracked document, Tracker tab, and non-busy mounted panel, and stop on disposal. No change to pause, idle, sleep or billing arithmetic. The nominal callback delay is reduced from up to 750 ms to up to 100 ms in an unblocked event loop; Photoshop workload can still delay painting. Host acceptance: compare continuous mode without idle to an independent stopwatch, observe digit changes for at least a minute, check all three views, manual/automatic pause and resume, and confirm final saved elapsed duration. No local Photoshop session or PSD was accessed.

## Clock slide easing refinement

The owner requested more perceptible ease-in/ease-out. The existing 220 ms cubic smoothstep already eased both ends; replace it with a 300 ms quintic smootherstep, which starts and ends with zero velocity and acceleration and has no overshoot. Both clock layers follow the same curve in opposite positions. Existing direction, cancellation, reduced-motion preference, stationary controls and monotonic timer sampling are unchanged. Duration is an initial visual tuning choice; Photoshop smoothness remains to be assessed interactively.

## Responsive refinement before alpha

Owner confirmed the current UX direction, declined a new running indicator, deferred pagination dots and stop affordance to observation, and requested a separate typography/palette preview before adoption. Only agreed responsive fixes were applied: center and cap the clock/arrow cluster at 304 px (the original 342 px panel minus its two 19 px margins); retain the existing narrow breakpoint. Tab outlines now use the measured CSS width as their SVG viewBox, with fixed 4 px lower joins and 5 px upper corner geometry, rather than horizontally stretching a 100-unit drawing. Both active and inactive paths are recalculated only when the width changes; ResizeObserver (documented by Adobe since UXP 8.1) plus the existing full refresh provide resize reconciliation. Cancel an in-progress slide if its viewport width actually changes. No palette, typography, tracking or persistence changes. Host validation remains pending at 240, 342, 600 and ~1150 px widths and short/docked panels; older UXP hosts without ResizeObserver use the existing refresh fallback. The owner will evaluate the type and palette proposals separately.

## Live budget refresh regression review

The owner chose to retain the current seven-color palette and defer typography. No visual styling was changed in this pass. Source review found that the financial plot depended on the 750 ms full render and the recent tab-resizing step could abort that render if UXP rejected an SVG attribute update. This is a plausible failure path, not a reproduced host diagnosis. The hidden Tracker also continued drawing while Budget was selected. Add a dedicated 250 ms presentation-only Budget refresh from the same adapter.peekElapsed() used by the numeric clock, only for the current tracked document and visible Budget tab, with committed budget settings and exact recorded + live milliseconds. Full refresh remains authoritative for host reconciliation. Reuse drawBudget and its persistent SVG nodes; invalidate its signature on reentry/missing values, and only cache successful draws. Pause samples remain valid and unchanged; stopped or mismatched samples are rejected. Geometry refresh runs through the existing guarded resize handler so it cannot prevent the remaining full render. No extra host queries or metadata writes, no financial formula/palette/font changes. Host regression fixture now checks that both cost label and actual bar geometry advance without explicit panel.refresh() calls and without replacing the bar. Host testing still pending; no local PSD accessed.

## Saved-history ring hover

Owner requested a soft thickness animation when hovering a stage in the "Histórico de registro encontrado" summary (not the running Tracker or the future History tab). Increase only the hovered segment from 5 to 14 SVG units over 200 ms using cubic smoothstep; leave returns to 5, changing segments interpolates from currently painted widths. The original centerline, angles and palette are unchanged; the wider stroke fits in the existing viewBox. Hit-testing uses the painted width and stable stage IDs, keeping the existing name tooltip. Reuse mounted SVG paths and update only their stroke-width during the animation. Stop animation/reset on context changes and disposal; use the final width immediately if reduced-motion is requested. No timing, storage, layout or budget changes. Host visual validation remains pending (multiple segments, quick mouse movement, exit, document switch, starting a session and narrow panels).

## History tab implementation

Owner supplied a new reference with an artist legend, total and stage-level stacked bars, and a scrollable four-column session list (artist/date/stage/duration). Use the existing seven-color cycle independently for artist identity, fixed 15/5 px bars, 258 px max-height list and hh/mm display. Include the running session live, signed manual corrections and archived/zero stages. Total and every stage are normalized independently to show shares. New records store only the local start/inclusion calendar date; legacy records show an em dash and appear below dated rows; same-day ties use reverse stored order within record kind, not fabricated timestamps. Manual additions use their registration date, not an inferred work date. Schema v5 is additive for new readers but older builds reject v5; use synthetic PSDs/backups during alpha and coordinate with Codex before integration. Existing privacy cleanup covers dates. Import retains dates and strips rates/budget and free-text reasons. The tab remains accessible during a session, as in the existing navigation; Pomodoro unchanged. Pure report and schema tests plus updated host fixture. Host appearance/scrolling and live updates require local verification.

## Pomodoro tab — initial implementation

Owner requested implementation using the existing UX/UI and Pomotroid as a functional reference (https://github.com/Splode/pomotroid). Reuse approved 208/170 px dial, Adobe Clean stack, seven-color palette (focus amber, short break teal, long break green), shared static capsule art and flat field shells. Fixed controls and text labels; persistent SVG arc drains with remaining time. Focus/break durations and cycle length are editable; auto-start toggles independent, off by default. Countdown is independent of the work log: no XMP, billing, artist or tracker pause changes. Existing session-only tab navigation preserved; timer pauses when tracking ends and stays in memory until unload. Settings saved locally only. Visual completion notice appears on other active-session tabs; audio, desktop notifications, global shortcuts and sleep semantics deferred. No upstream code/assets copied. Host validation pending: 240/342/600 px, all controls, config validation and restore, switching tabs, finishing tracker, hide/show panel, background/sleep and actual UXP rendering. No real PSD accessed.

## Pomodoro owner refinements

Move independence disclaimer above the dial; remove completed-focus counter (retain round position). Use exactly the shared Tracker `.dial-text`, `.dial-label`, `.dial-digits` and `.dial-seconds` stack, with minutes and unit on the main line and seconds below; round position outside the ring. Focus and breaks always auto-start after initial manual start; legacy flags ignored. Skip retains running/paused state; restart/reset remain stopped. Settings-open disabled buttons now explicitly swap to the existing wide-disabled PNG with legible label, no whole-button opacity. Replace all five native numeric inputs with text + inputmode, preserving existing JS validation and normal panel scrolling; this removes native wheel stepping rather than suppressing all panel wheel events. Existing text fields unchanged. Host validation pending.

## Pomodoro controls refinement

Owner approved shared 85 × 32 Play/Pause and outlined Skip controls, separate restart and low-emphasis reset, gear settings, progress dots reflecting 1–12 configured rounds, and the independence notice below the controls. Current round is a ring with phase-colored center; prior rounds are filled neutral dots. Reset uses the existing 1200 ms hold-and-release threshold (pointer or keyboard); exit, blur, tab changes, settings opening and disposal cancel it. A red progress line fills left-to-right. Existing restart/skip semantics, automatic transitions, local preferences and PSD timing are unchanged. Reuse Tracker PNGs and add three supersampled transport assets. Host visual/interaction validation pending; no PSD or local Photoshop access.

## Pomodoro button consistency

Owner requested a filled gray Skip button when available, outline only when disabled, and the same destructive capsule as Tracker's Erase record for Reset cycle. Reuse the existing gray (#b3b3b3) and dark (#535353) secondary colors, regenerate only skip.png, and reuse the wide-danger, wide-progress and wide-disabled assets for the 180 × 32 Reset button. Share the existing fill geometry and tooltip positioning. The 1200 ms pointer/keyboard hold and release rule is unchanged; reset affects only the Pomodoro cycle. Host rendering remains pending.

## Pomodoro audible completion cues

Owner considers sound indispensable to v1.0 and requests subtle, non-startling signals. Original synthetic mono PCM WAV assets (22.05 kHz, 16-bit, 0.95 s each) use two gentle descending/ascending notes, smooth 55 ms attacks and 220 ms releases, and conservative peak amplitude. No third-party sounds or network/OS permissions. Native UXP video elements are mounted outside the tab, following Photoshop 27.4 / UXP 9.1 audio support (https://developer.adobe.com/photoshop/uxp/ps_reference/changelog/). The media nodes do not affect layout. Only natural focus/break completion triggers playback, including when other tabs are selected; manual skip/reset/restart is silent. Preferences default to sound on and remain local; the settings form offers mute and previews of both cues. Older/unsupported hosts keep the visual notice and countdown; media errors surface in the notice or settings rather than interrupting timing. No manifest minimum change; compatibility decision for older hosts deferred to release validation. Actual audible playback, local media resolution, background/hidden panel behavior and perceived volume on Windows/macOS remain unverified. In particular audio-only media playback has been reported to fail on Windows in another UXP host, so native verification is required before declaring this feature complete. Test 1-minute focus and break, both previews, other tabs, mute persistence, reset/skip, ending the Tracker, and older host behavior. No PSD changes.

## Pomodoro bell and repeated playback correction

Owner heard only the first alert while visual phase notices continued. Previous adapter reused two preloaded players; host failure not reproduced remotely. Use one fresh native video element per cue outside the tab, stop/remove on completion, error, cancellation and disposal; no seek or decoder reuse. Existing timer tick retires stuck playback after eight seconds. Replace melodies with single-strike soft bell cues (440/523.25 Hz, 1.45 s, six decaying partials, 24 ms attack and 300 ms tail fade). Preferences, previews and automatic-only alert policy unchanged. Validate at least two complete cycles and repeated previews in actual Photoshop; audible playback and subjective timbre pending.

## Explicit media load and error diagnostics

Owner observed the audio error fallback after a short break in c5ef5d8. It does not establish the native cause. Follow Adobe HTMLVideoElement lifecycle: mount fresh media, set local source, call load(), await loadeddata, then play exactly once. Avoid stop/seek of completed player. Track load/play/playing separately with 8s timeout per phase; surface cue/phase/reason/native numeric error code in the existing warning and preview status. No audio asset, timer or permission changes. Test both previews and automatic transitions on Windows. If still failing, obtain the diagnostic code and UXP console; do not treat simulated tests as proof of host audio support.

## Privacy close dialog polish

Owner requested the post-close privacy warning follow the established UI. Keep the native UXP modal and its existing explicit reopen/review flow; use the panel's gray background, red triangle, left-aligned warning card, Adobe Clean font stack and existing 180 × 32 PNG capsule artwork (blue reopen, red outline erase, gray cancel). Both states of the shared privacy dialog use the same design. Fixed 360 × 280 logical window; long document names may scroll in the message block. Preserve the actual warning wording, native file picker, save verification, and all metadata/deletion behavior. Keyboard Enter/Space and click are supported, hidden buttons are not focusable, dismissal/unknown results cancel, and listeners are removed after each opening. Native emergency `app.showAlert` messages and the separate recovery dialog remain unchanged. Host visual validation pending; no Photoshop document accessed. Audio experiment branch left untouched.
