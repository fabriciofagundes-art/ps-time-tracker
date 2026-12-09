# Tests

Run `node --test` from the repository root using Node.js 22 or newer. No dependency install is required. The unit tests cover diagnostic markers, the test document guard and the PSD XMP resource reader. They use synthetic or simulated inputs.

Follow the [Windows integration protocol](../docs/LOCAL_TESTING.md) for actual Photoshop runs. The real-host evidence is summarized in the [handoff](../docs/HANDOFF.md).

Future coverage includes timer transitions, reports, optional billing, schema validation, reconciliation, Save As, recovery, inactivity and privacy cleanup.
