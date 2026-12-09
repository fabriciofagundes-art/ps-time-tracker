# Development panel

Add `manifest.json` to Adobe UXP Developer Tool and use **Load & Watch** against the authorized test session. Open **Plugins → PS Time Tracker Dev** in Photoshop. The panel reads the active document's tracking property and offers opt-in. Starting a session writes work history to the explicitly selected document. The connection probe under **Configurações** reports the host/runtime and document count. The guarded hands-on demo uses synthetic PSDs and an isolated XMP namespace.

On reload, the new JavaScript instance produces a different instance ID. Use the panel and the UDT debugger to confirm which instance is running. Manifest changes require **Unload**, followed by **Load & Watch**. See the [Windows test protocol](../docs/LOCAL_TESTING.md) for the safety and evidence requirements.

The manifest's minimum version is a development setting. The results for each tested host are recorded in the [handoff](../docs/HANDOFF.md).

## Timer prototype

`core/timer.js` contains the state machine and `host/photoshop-timer.js` adapts UXP document, foreground, idle and sleep signals. The automated Windows fixture runner exercises it with the actual host. See the [local protocol](../docs/LOCAL_TESTING.md) for commands and the [handoff](../docs/HANDOFF.md) for verified behavior.
