# Tests

Run `node --test` from the repository root using Node.js 22 or newer. No dependency install is required. The unit tests check the development panel configuration and diagnostic output with a simulated Photoshop/UXP runtime. A passing unit test gives no evidence of host integration.

Follow the [Windows test protocol](../docs/LOCAL_TESTING.md) for actual Photoshop runs. Use disposable documents and synthetic metadata only. Record results and versions in the [handoff](../docs/HANDOFF.md).

Future test coverage includes timer transitions, reports, optional billing, schema validation, reconciliation, metadata round-trips, Save As, recovery, focus, inactivity and privacy cleanup.
