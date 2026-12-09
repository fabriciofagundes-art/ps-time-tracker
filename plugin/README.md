# Development probe

Add `manifest.json` to Adobe UXP Developer Tool and use **Load & Watch** against the authorized test session. Open **Plugins → PS Time Tracker Dev** in Photoshop. The panel reports a diagnostic marker, Photoshop and UXP versions, the number of open documents and whether the XMP API is present. It does not access document names, document content, files or the network.

On reload, the new JavaScript instance produces a different instance ID. Use the panel and the UDT debugger to confirm which instance is running. Manifest changes require **Unload**, followed by **Load & Watch**. See the [Windows test protocol](../docs/LOCAL_TESTING.md) for the safety and evidence requirements.

The manifest's minimum version is a development setting. The results for each tested host are recorded in the [handoff](../docs/HANDOFF.md).

## Timer prototype

`core/timer.js` contains the state machine and `host/photoshop-timer.js` adapts UXP document, foreground, idle and sleep signals. The automated Windows fixture runner exercises it with the actual host. See the [local protocol](../docs/LOCAL_TESTING.md) for commands and the [handoff](../docs/HANDOFF.md) for verified behavior.