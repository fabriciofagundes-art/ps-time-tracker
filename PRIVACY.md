# Privacy design (planned)

PS Time Tracker is intended to operate locally, without mandatory accounts, telemetry, image collection or sending work history to any external service. This document describes design requirements, not an audit of implemented software.

Embedded metadata can travel with a PSD and be read by recipients without the plugin. Depending on the user's choices, it may contain artist names/IDs, stage names, session times and optional hourly rates. Local recovery caches and exported reports may also contain private data.

Before sharing, users must be able to review embedded data, remove selected categories or all plugin-owned data, or create a separate cleaned copy. Warn whenever a tracked document is closed where the host permits pre-close interception; otherwise offer an explicit safe-close/share workflow and a persistent reminder. Verify on-disk cleanup, preserve unrelated metadata, and prevent stale caches from restoring deliberately removed data. Disabling billing alone does not guarantee previously embedded rates are deleted.

Never publish real client PSDs, personal work logs, names, rates, credentials or private recovery data in this public repository. Use synthetic fixtures. No security or privacy guarantees are made until implementation and testing are complete.

The v0.4 prototype stores a saved baseline and pending snapshot in plugin-local storage while recovery is needed. Both can contain artist names and timing data. A matching confirmed save or explicit discard of a recovery retires its entry. Removed or divergent embedded history blocks automatic recovery. An orphaned cache can remain locally, including when a document is never saved. The privacy controls for reviewing and clearing such data are planned for v0.7.

The v0.5 panel checks the active document for plugin history after the panel is opened. Opting out leaves the document intact. Starting tracking embeds artist identifiers, an optional display name, stages and elapsed time. The optional remembered artist and the default mode are plugin-local settings. Forgetting that artist clears the local preference. Removing data from an existing PSD requires the separate privacy workflow planned for v0.7.

The v0.6 billing option stores document and artist rates and per-session rate snapshots in XMP. Pending billing changes can also appear in the local recovery journal. Turning billing off hides the totals and excludes rates from new sessions. The stored financial history remains in the file until it is explicitly removed.
