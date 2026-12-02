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

## Timing
Keep explicit states (not tracking, active, manually paused, auto-paused, stopped) and pause reasons. Accumulate actual active intervals rather than counting timer ticks; handle clock changes, sleep/wake and host throttling. Confirm how to detect application focus, active document, idle and closure. Avoid simultaneous accidental timers. Cache regularly and flush on supported lifecycle events; do not assume an unload callback always runs.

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
