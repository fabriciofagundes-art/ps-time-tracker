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

The v0.3 objects live in memory. Their versioned snapshots contain the portable document ID and exclude transient Photoshop IDs. The caller supplies a collision-resistant ID generator for real records. Generating durable IDs, loading and validating data from disk, and recovery are v0.4 integration work.

## Timing

`plugin/core/timer.js` tracks a single document at a time and accumulates intervals in integer milliseconds. It receives a clock, so tests can control time precisely. The Photoshop adapter uses the runtime's monotonic `performance.now()`. Paused intervals accrue zero time, independent of refresh frequency. A backward sample from an injected clock is bounded by the last observation.

- Free runs across Photoshop focus and document changes. Photoshop-only requires confirmed application foreground. Document-only also requires that the selected document match the one that started the timer.
- Manual pause persists across focus, idle and sleep events. Resume clears the manual pause and respects every remaining constraint.
- An enabled inactivity policy counts through the configured grace period, then pauses on the host's idle-start event. Without idle auto-resume, it remains paused after idle ends until the user resumes. Free mode ignores Photoshop-only idle signals. The adapter checks the host's threshold when starting an opt-in timer.
- The adapter closes an active interval on a sleep signal and excludes time until wake. Wake requires fresh foreground evidence in the restricted modes. The adapter also stops when the tracked document closes or the host adapter disconnects.
- The adapter subscribes to Photoshop application and document events and reconciles missed document events when the caller next refreshes. In that case the observation time sets the stop boundary. Timer state is in memory. Persistence and crash recovery belong to v0.4.


## Storage
Experiment with UXP XMP and Photoshop batchPlay in a disposable document. Use an isolated namespace; preserve existing XMP and avoid unnecessary dirty states/undo entries. Verify readback and on-disk persistence after save, handle Save As / duplicates, reject malformed/unsupported schemas without destroying data. Cache with a stable document association, revision information and session IDs. Reconcile carefully and protect privacy deletion from resurrection by stale cache. Do not auto-save the user's artwork without authorization.

## Risks and first proof of concept
- Can the target host version load the plugin automatically and observe document open/close events with panel hidden?
- Can it distinguish foreground, active document and idle state? Free mode must not assume cross-application observation.
- Can it modify XMP safely and persist on normal Save? Can it remove only its own namespace?
- Can it warn before every close? If not, implement a documented safe-close/share command and persistent indicator; never claim complete interception.
- Does metadata survive supported formats and transfers? Initially target PSD; PSB and other formats need separate tests.
- Determine minimum Photoshop/UXP version from testing. No runtime compatibility claims yet.

Development tooling: GitHub Desktop, VS Code and Adobe UXP Developer Tool; no external server needed. See the [Adobe Photoshop UXP documentation](https://developer.adobe.com/photoshop/uxp/) for the official API reference.
