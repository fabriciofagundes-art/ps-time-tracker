# Tests

Run `node --test` from the repository root using Node.js 22 or newer. No dependency install is required. The unit tests cover diagnostic markers, the test document guard, the PSD XMP resource reader, the timer policy, the Photoshop timer adapter, local artist profiles, stage operations, session attribution, schema validation, recovery retries and privacy conflicts. They use synthetic or simulated inputs.

Follow the [Windows integration protocol](../docs/LOCAL_TESTING.md) for actual Photoshop runs. The real-host evidence is summarized in the [handoff](../docs/HANDOFF.md).

Future coverage includes reports, optional billing, Save As, hard-crash recovery, real-host inactivity and privacy cleanup.
