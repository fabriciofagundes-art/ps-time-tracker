# Technical architecture

Proposed local-first Adobe Photoshop UXP plugin in JavaScript. Validate host support rather than assuming browser/Node APIs are available.

## Modules
- plugin/core: pure timer state machine, sessions, artist and stage management, financial arithmetic.
- plugin/storage: XMP read/write adapter, local settings and recovery cache, schema migrations and reconciliation.
- plugin/ui: dockable panel, open-document onboarding, settings, privacy actions.
- plugin/reports: aggregations and export adapters.
- tests: pure logic unit tests and documented Photoshop integration scenarios.

## Data model (draft)
Document: schema version, stable document ID, shared stages, artists, sessions and privacy/billing settings. Stage: ID, label, order, tracking policy. Artist: ID, display name (optional/pseudonymous), optional rate settings. Session: unique ID, artist ID, stage ID, UTC start/end (if retained), active duration in integer milliseconds, optional currency and rate snapshot. Corrections should reference a session or stage/artist and remain auditable. Aggregate on read. Use versioned schema and collision-resistant IDs; validate untrusted metadata before parsing/rendering. Never execute embedded content.

## Work logs and attribution

A v0.3 work log is scoped to a caller-provided stable document ID. A Photoshop document ID only identifies the open document for the lifetime of a timer. Local artist profiles are shared across logs and identified independently of display names. Each work log lists the relevant artists, its ordered stages with tracking policies, and completed sessions with one artist ID, one stage ID and elapsed milliseconds.

A single session tracker coordinates the timer across logs. Starting a session freezes its artist, stage and policy. To change artist or stage, stop the current session and start another. The tracker records the final elapsed time when it observes a stop and drops zero-duration sessions. A stage with history is archived to preserve its sessions and can be restored later. Stages with zero sessions and no running timer may be removed.

The v0.4 storage modules restore versioned work logs and use UXP crypto.randomUUID() for new document, artist, stage and session IDs. A sampled running session uses its final session ID and the elapsed time through the sample. Restoration keeps that sampled duration and starts no timer.

## Timing

`plugin/core/timer.js` tracks a single document at a time and accumulates intervals in integer milliseconds. It receives a clock, so tests can control time precisely. The Photoshop adapter uses the runtime's monotonic `performance.now()`. Paused intervals accrue zero time, independent of refresh frequency. A backward sample from an injected clock is bounded by the last observation.

- The UI labels Continuous, Active window and Active document map to the existing stored values `free`, `photoshop` and `document`. Continuous runs across focus and document changes. Active window requires Photoshop foreground. Active document also requires the session’s original tab.
- Manual pause persists across focus, idle and sleep events. Resume clears the manual pause and respects every remaining constraint.
- An enabled inactivity policy counts through the configured grace period, then pauses on the host's idle-start event. It resumes on activity when the other timing constraints allow it. All three modes can opt in. The panel converts minutes to seconds for both XMP and Adobe's notification API. Version 1 work logs retain the legacy boolean for compatibility with older readers. The timer applies automatic resume to both legacy boolean values. The adapter temporarily requests the session threshold and restores the previous value on stop, document close or disconnect if the value still matches its request. Losing foreground clears the Photoshop idle signal. Photoshop only reports idle while it is the foreground application. [Adobe idle event](https://developer.adobe.com/photoshop/uxp/ps_reference/changelog/#core-event-useridle)
- The adapter closes an active interval on a sleep signal and excludes time until wake. Wake requires fresh foreground evidence in the restricted modes. The adapter also stops when the tracked document closes or the host adapter disconnects.
- The adapter subscribes to Photoshop application and document events and reconciles missed document events when the caller next refreshes. In that case the observation time sets the stop boundary. Timer state is in memory. Persistence and crash recovery belong to v0.4.


## Storage
The storage controller accepts a guarded document adapter and a plugin-local key/value cache. Open tracking only after opt-in. Its 15-second scheduler takes a fresh snapshot (use the session tracker's checkpoint while timing), stores recovery data locally, updates one XMP property in an explicit modal document scope, and checks readback. On stop, stop the scheduler and checkpoint the final snapshot. A regular Photoshop save makes embedded history portable. Only a clean document with matching XMP is reported as saved.

The workLog property accepts JSON schema versions 1 through 4. The product namespace is https://pstimetracker.org/ns/worklog/1.0/ and synthetic integration uses the isolated test namespace. Both use the same adapter. The schema rejects unknown fields and versions, invalid references, conflicting IDs and inputs above 1,048,576 UTF-16 code units. Unrelated XMP is carried through each edit.

## Manual time corrections

The first manual addition upgrades the log to schema version 4. Each append-only entry contains a durable ID, artist ID, stage ID, millisecond adjustment and reason. Older logs open with their original version until a manual entry is added. The writer accepts positive durations. The reader preserves valid negative entries from v0.8.0 and rejects a negative adjusted total for any artist and stage. Stages with manual entries remain available for audit, including when archived.

The v0.8.2 UI omits the reason input and writes a fixed audit label for a manual addition, which keeps older schema-v4 readers compatible. The document total and project cost use the sum of timed sessions and corrections. The existing checkpoint and recovery paths save the complete log, including the list of audit entries. All correction data lives in the tracker namespace and is covered by privacy cleanup and the delivery copy workflow.

## Panel views and import

The dial derives session, stage and document time from the existing tracker and work log. Completed time remains in integer milliseconds, and the active duration is added exactly once. Budget fields store the same project settings used before the panel redesign. The title bar belongs to Photoshop. The panel uses Adobe Clean when available, with Segoe UI as fallback.

The import adapter uses the read-only file entry returned by UXP's picker. That API reads the full file, so the adapter checks the file size against a 128 MiB limit before reading. The parser extracts only the XMP image resource and discards the buffer. The work-log validator handles the resulting metadata before it reaches the panel. An empty destination gets the imported time, artists and stages under its own identity. Financial settings, legacy rate snapshots and free-text reasons are excluded. The usual storage checkpoint and Photoshop save apply to the destination.

## Legacy stage presets

Older builds stored stage names and tracking policies in a separate local library. The v0.8.3 interface does not open that library. Previously applied stages remain ordinary work-log entries.

## Project budget and estimated cost

The project budget settings use schema version 3. The document stores an hourly rate and a budget as nonnegative integer cents, with null for an unset value. The panel formats both to two decimal places. The same monetary unit applies to both entries. Logs that used the schema version 2 model keep their existing session and artist rates on upgrade. The user supplies the new project rate and budget. Builds that only support earlier schemas need updating to read a v3 log.

The panel sums the recorded active milliseconds for every artist and stage and includes the current session once. It multiplies that duration by the current project rate, divides by 3,600,000 and rounds to the nearest cent with ties up. The budget minus the rounded cost determines the amount available or exceeded. The comparison appears once both values are set. Disabling the feature hides the estimate and keeps the stored values available for the selective removal workflow in v0.7.

A journal contains the exact saved baseline last observed and a candidate snapshot keyed by portable document ID. Recovery offers the candidate only against the matching baseline. When the file already contains the candidate, confirming a save retires the journal. Reapplication uses complete validated snapshots, retaining IDs and preventing repeated sessions. Concurrent cache writers, changed or absent embedded history and corrupt data stop recovery. If the first identifying metadata was never saved, automatic reassociation is unavailable. The v0.5 panel offers explicit acceptance or discard. Cross-copy merging is deferred. A journal may survive a conflict and needs a future privacy-management workflow.

## Privacy cleanup

The privacy command binds the choice to a Photoshop document ID and keeps the document open when erasing. The panel stops timing, drains queued checkpoints and detaches the work log. Inside a guarded modal operation, it removes the matching recovery key and deletes the dedicated tracker namespace. The adapter can erase an opaque payload from that namespace even when the work-log schema cannot be decoded. It only derives a recovery identity from a validated work log or a known in-memory entry. Readback must confirm the namespace is absent. The panel confirms persistence after Photoshop reports a clean save and another read finds no tracker data. [Adobe XMP namespace removal](https://developer.adobe.com/photoshop/uxp/2022/uxp-api/reference-js/modules/uxp/xmp/xmp-classes/xmp-utils#removepropertiesxmpobj-schemans-propname-options)

The startup observer records presence by host document ID and coalesces native close notices. On the measured Photoshop host, close notifications arrived after the document had left the open list. The resulting modal can prompt the user to reopen a file for explicit privacy review. The panel's own privacy command is the pre-close choice. [Adobe event codes](https://developer.adobe.com/photoshop/uxp/2022/ps-reference/media/eventcodes)

Clean copy duplicates the source with its layers in one Photoshop modal operation. The adapter verifies the new document ID, registers that copy for automatic cleanup on failure or cancellation, and releases it after successful XMP readback. The duplicate stays open for an explicit save to a new path. The original's XMP, timer and recovery entry stay intact. [Adobe document duplication](https://developer.adobe.com/photoshop/uxp/ps_reference/classes/document/#duplicate) · [Adobe modal document cleanup](https://developer.adobe.com/photoshop/uxp/2022/ps-reference/media/executeasmodal#automatic-document-closing)

The reopen choice uses Photoshop's native Open command via BatchPlay with its dialog displayed. It captures document IDs on both sides of the command and opens the privacy confirmation for a single newly opened document. [Adobe BatchPlay dialog options](https://developer.adobe.com/photoshop/uxp/2022/ps-reference/media/batchplay/)

UXP localStorage is best-effort storage and may be cleared or reach a quota. A failed cache write prevents the corresponding XMP update. A failed XMP write leaves the candidate available for retry. A crash may lose time since the last successful checkpoint. [Adobe localStorage reference](https://developer.adobe.com/photoshop/uxp/2022/uxp/reference-js/Global%20Members/Data%20Storage/LocalStorage/) · [Adobe XMPMeta reference](https://developer.adobe.com/photoshop/uxp/2022/uxp-api/reference-js/modules/uxp/xmp/xmp-classes/xmp-meta)

## Interactive panel

The Portuguese development panel mounts on first show and polls the active Photoshop document while loaded. It performs a read-only check for existing history when a document becomes active. Opening setup alone does not write metadata. Starting a session pins the host document, artist, stage and policy. Switching tabs preserves that attribution. The financial monitor writes through the current work log when a value is committed. A pending local recovery opens its choice dialog when the user attempts an action that would edit the affected record.

Stopping takes a final checkpoint. A separate queued read confirms a normal Photoshop save against the exact expected metadata. Recovery choices show the session counts in both copies. The guarded demo uses the same markup, stylesheet and panel controller with a test-only XMP namespace and fixture identity checks. Development-load tests and an ordinary Photoshop cold start are separate checks. [Adobe UXP panel entrypoints](https://developer.adobe.com/uxp/guides/explanation/concepts/entrypoints/) · [Adobe UXP native control notes](https://developer.adobe.com/photoshop/uxp/2022/uxp-api/known-issues)

## Risks and first proof of concept
- Can the target host version load the plugin automatically and observe document open/close events with panel hidden?
- Can it distinguish foreground, active document and idle state? Free mode must not assume cross-application observation.
- Can it modify XMP safely and persist on normal Save? Can it remove only its own namespace?
- Can it warn before every close? If not, implement a documented safe-close/share command and persistent indicator; never claim complete interception.
- Does metadata survive supported formats and transfers? Initially target PSD; PSB and other formats need separate tests.
- Determine minimum Photoshop/UXP version from testing. No runtime compatibility claims yet.

Development tooling: GitHub Desktop, VS Code and Adobe UXP Developer Tool; no external server needed. See the [Adobe Photoshop UXP documentation](https://developer.adobe.com/photoshop/uxp/) for the official API reference.

## Minimization and input activity follow-up

Active window and Active document also observe the native UI/minimizeAppWindow event, independently of OS activationChanged. A minimization pauses restricted modes until foreground is confirmed again. Late idle-end signals cannot override minimization. Continuous keeps its existing foreground-independent behavior.

Native Photoshop userIdle notifications remain the inactivity source for the application. Trusted mousemove, pointermove, mousedown and keydown events inside the plugin panel complement that source by postponing an idle pause until the configured interval since the latest panel input expires. The adapter retains a monotonic timestamp only. Input content and cursor coordinates are discarded. Manual pause remains in effect.

Panel DOM events cover the plugin panel. Direct pointer and key observation over the canvas and native Photoshop panels requires further host validation. A panel-only inactivity timeout would falsely pause while the user paints, so expiration uses native idle evidence as well. [Adobe events](https://developer.adobe.com/photoshop/uxp/2022/ps-reference/media/eventcodes) · [Adobe keyboard scope](https://developer.adobe.com/uxp/migration-center/uxp-for-cep-devs/technical-migration-guide/)

### Restore evidence

OS activationChanged updates foreground state. A positive UI activationChanged is an additional restore signal while the minimization latch is set. A positive activation clears the minimization latch. Trusted input in the plugin panel also confirms that it is interactive again. Manual pause and the original-document constraint remain independent gates. Native idle-end notifications alone cannot release the latch.

### Native minimize/restore descriptor

A live Photoshop 27.11.2 observation showed that UI/minimizeAppWindow carries didMinimizeWindow. True means minimized, and false means restored. The adapter now updates both its minimization latch and foreground state from that boolean. This handles restoration even without an OS activation notification. A missing field retains the conservative minimization fallback. The descriptor shape was observed on the installed host and requires checking on other supported versions.

The visible Tracker digits use a separate 100 ms presentation-only sample of the same monotonic timer. The host adapter's `peekElapsed()` does not reconcile host documents or complete sessions; the 750 ms full panel refresh continues to do so. The numeric path neither redraws plots nor writes metadata and never estimates or increments elapsed time independently.

## Schema v5 record dates

Optional validated YYYY-MM-DD local calendar dates on sessions and manual additions represent session start or inclusion date, not exact timestamps. Schema 5 accepts mixed dated and undated records, optional financial data and corrections. Readers accept versions 1–5; older builds cannot read v5. Checkpoints promote the version only when a dated session is present. No historical dates are inferred; dates never change elapsed duration or billing.

## Experimental Pomodoro audio

The monotonic JavaScript timer supplies completion and lateness to the panel. The panel sends an on-time cue to a local WebView through a numbered message with an expiry. Web Audio decodes the packaged WAVs and starts each cue through its own buffer source. The view lives outside the tab layout. Manual actions and session teardown cancel pending playback. The audio page holds decoded samples in memory and has no access to the work log. See the [validation and release gates](POMODORO_AUDIO.md).
