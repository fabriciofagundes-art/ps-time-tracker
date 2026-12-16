# Privacy design (planned)

PS Time Tracker is intended to operate locally, without mandatory accounts, telemetry, image collection or sending work history to any external service. This document describes design requirements, not an audit of implemented software.

Embedded metadata can travel with a PSD and be read by recipients without the plugin. Depending on the user's choices, it may contain artist names/IDs, stage names, session times and optional hourly rates. Local recovery caches and exported reports may also contain private data.

Correction durations, attribution and reasons are stored in the same tracker metadata and can be included in recovery. Both full cleanup and the delivery copy remove this correction history from the document being prepared for sharing.

Import asks the artist to select one saved PSD. The reader opens the selected file in read-only mode and reads its XMP resource locally. It copies time, artist labels and stages, leaves budget, rates and free-text reasons out, and writes only to the selected destination document through the normal checkpoint. The plugin uses UXP's file selection permission for this operation.

Older plugin versions may have left local presets, artist preferences and default recording modes on the computer. The v0.8.3 panel stops reading those preferences. Applied stages remain part of each PSD and follow its privacy cleanup.

Before sharing a PSD, end the session, hold **Apagar registro** in the summary, then save the PSD. This removes the tracker namespace containing elapsed time, artists, stages, sessions, rates and the budget. It also removes that history's matching local recovery entry when its identity can be validated. Other XMP remains in place. The v0.8.3 fixture verifies that a quick click leaves the record intact and that a held confirmation removes the namespace while preserving an unrelated label on disk.

Photoshop's native Close event provides a post-close notice for known tracked documents while the plugin is loaded. **Reabrir para apagar…** invokes Photoshop's native Open command and presents the deletion choice for the single newly opened PSD. Application shutdown can end the plugin runtime before the alert can appear.

Never publish real client PSDs, personal work logs, names, rates, credentials or private recovery data in this public repository. Use synthetic fixtures. No security or privacy guarantees are made until implementation and testing are complete.

The v0.4 prototype stores a saved baseline and pending snapshot in plugin-local storage while recovery is needed. Both can contain artist names and timing data. A matching confirmed save or explicit discard of a recovery retires its entry. Removed or divergent embedded history blocks automatic recovery. An orphaned cache can remain locally, including when a document is never saved. The privacy controls for reviewing and clearing such data are planned for v0.7.

The panel checks the active document for plugin history. Opening the setup before registration leaves the document intact. Starting tracking embeds artist identifiers, an optional display name, stages and elapsed time.

The v0.6.1 project budget option stores the project hourly rate and quoted price in XMP. Pending changes can also appear in the local recovery journal. Turning the feature off hides the comparison. Previously recorded document, artist and session rates from schema version 2 and stored project budget values remain in the file until explicitly removed.

Schema v5 supports a local calendar date for new sessions and manual inclusions, which travels with the PSD and recovery data. No exact clock timestamp is added. Existing tracker namespace cleanup also removes these dates.

Pomodoro preferences (durations, round count and sound enablement) are stored locally under a separate plugin key. Countdown state is in memory only; no Pomodoro details are written to PSD metadata or sent externally.

The experimental Pomodoro WebView renders packaged content and receives local playback commands only. Messages carry the cue, its request number and deadline. The WebView has an empty domain allowlist and loads its scripts and WAVs from the plugin package.
