# Synthetic fixtures only

`scripts/prepare-xmp-run.ps1` stages a development plugin and a fresh fixture directory under ignored `sandbox/`. The staged plugin generates two 32 × 32 PSDs using Photoshop. It stores only synthetic values in test metadata and closes only owned fixture IDs. The PSDs and raw evidence remain local for inspection.

See the [Windows integration protocol](../../docs/LOCAL_TESTING.md). Keep real documents, metadata and compiled fixtures out of the repository.
