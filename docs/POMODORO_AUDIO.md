# Pomodoro background audio experiment

The experiment starts from `feature/pomodoro` at `9e12bb1`. The release gate is reliable audio while Photoshop is minimized, behind another application, and in the foreground on either tab. Panel hide/collapse, cancellation and shutdown need separate coverage.

## Observed behavior

Windows, Photoshop 28.0.1, UXP 9.4.1, UXP Developer Tools 2.4.0.2. The dedicated session contained a generated PSD. The isolated probe and the integrated panel used focus, short break and long break of one minute each, with a long break after every two focus rounds.

| Scenario | Expected | Observed |
| --- | --- | --- |
| Native player, Photoshop behind another window | One cue | PASS for the sampled break. The timer completed 94 ms after its deadline and the output meter registered activity about 173 ms after the deadline. |
| Native player, Photoshop minimized | One cue | FAIL for the sampled focus. Timer callback at +102 ms, then `loadeddata`, then UXP media error `E5` during `play()`. The output meter stayed idle at this deadline. |
| Local WebView, isolated probe, minimized | One cue per natural phase | PASS for three measured outputs. Estimated deadline-to-output delays were about 0.49 s, 0.14 s and 0.09 s. AudioContext entered `running` without a WebView click. |
| Local WebView, integrated panel, minimized | One cue per natural phase | PASS for four measured outputs before the initial run was interrupted. The matched first transition reached the meter at about +296 ms. These samples cover focus, the short break and completion of the long break. |
| Local WebView, integrated panel, foreground / Pomodoro tab | One cue per natural phase | PASS at the output meter for 10 consecutive transitions with delays of 66–418 ms. Focus, short break and long break were covered. |
| Local WebView, integrated panel, foreground / Tracker tab | One cue per natural phase | PASS at the output meter for 10 consecutive transitions with delays of 55–169 ms. |
| Local WebView, integrated panel, Photoshop behind another window | One cue per natural phase | PASS at the output meter for 10 consecutive transitions with delays of 70–174 ms. Two earlier setup attempts changed window focus and were superseded. |
| Local WebView, integrated panel, minimized rerun | One cue per natural phase | PASS at the output meter for 10 consecutive transitions with delays of 60–173 ms. |
| Repeated previews and manual restart/skip | Output for each preview, silence for manual timer actions | PASS for four alternating previews. The meter detected one output for each preview and stayed idle during restart and skip. |
| Sounds disabled | Phase advances silently | PASS for one complete focus phase. The host logged the transition with no playback start or output peak. |
| Manual pause and resume | Silence at the original deadline, one cue at the restored deadline | PASS at the output meter with sounds enabled. The old deadline passed while paused. On resume, the focus phase completed after the remaining 55.3 s, with output at +220 ms. |
| Finish Tracker and unload the synthetic panel | Cancel the next round and release the audio session | PASS on Windows with sounds enabled. The canceled break deadline passed with no phase transition or output. The lab fixture closed without saving and the audio meter session disappeared after disposal. |
| Hidden panel, repeated app switching, Photoshop shutdown, sleep and macOS | One cue per valid natural phase and release on shutdown | NOT RUN. Ordinary focus loss and minimization were verified separately in the matrix. |

The failing native sample narrows the issue to the media start path under minimization on this host. It establishes that the callback and media loading both ran before restore. Adobe's published audio support and API docs describe native video-element playback and error events. The precise internal meaning of `E5` in this case is unresolved.
[Photoshop API changelog](https://developer.adobe.com/photoshop/uxp/ps_reference/changelog/) · [UXP media element API](https://developer.adobe.com/premiere-pro/uxp/uxp-api/reference-js/global-members/html-elements/html-video-element)

The Windows probe reads peaks for the Photoshop process tree from the default audio endpoint. It never records samples or changes system volume. The measurement includes meter sampling delay and measures signal at the endpoint. Listening checks for audibility, perceived level and the distinction between the two cues.

The Windows matrix covered 40 natural transitions, ten per condition. Every deadline had one Web Audio start and one corresponding signal onset within one second. The integrated harness included a synthetic Tracker session. The unit suite passed 124 tests, including late cue suppression, cancellation and cleanup of the WebView adapter.

The host matrix used the experimental WebView audio path. The follow-up pause, resume and Tracker finish test loaded the committed code with the deadline-race fix for manual pause. Hold-to-reset and settings changes across different durations were exercised in the Node suite and still need their dedicated host checks.

A three-second idle spot check counted 13 WebView2 descendants during the experiment and six after closing the fixture and unloading the lab. Summed process working sets were about 689 MiB and 375 MiB respectively. They include shared pages and Adobe's own WebViews. This comparison cannot assign a private-memory cost to the audio view. Summed idle CPU samples were about 0.5% of one core and 0% respectively. A controlled process-memory and CPU comparison remains pending.

## Implementation and alternatives

| Option | Evidence and cost |
| --- | --- |
| Native UXP player | No additional runtime in the panel. Reproduced a start error under minimization. Kept as a fallback where the WebView message method is unavailable. |
| Local WebView with Web Audio | Selected for the experimental branch. It uses the existing two WAV assets and the UXP local message bridge. A single view is mounted outside the tabs. The view decodes each cue locally and caches the decoded buffers in memory. It adds the Adobe-hosted WebView runtime and its resource cost. CPU and memory overhead have yet to be quantified in an isolated A/B test. |
| UXP Hybrid Plugin | A C++ addon could play audio and, if needed, schedule it outside UXP timers. It needs Adobe's SDK and separate Windows x64, macOS x64 and macOS arm64 builds for Marketplace distribution. macOS addons need signing and notarization. Adobe also documents admin authentication for hybrid installation and updates. Reserve this option for a reproduced failure the local WebView cannot address. |
| Companion application | A separate process could schedule and play cues independently of the host runtime. It requires installation, IPC, lifecycle and cancellation ownership on both platforms. Evaluated as a contingency. |

The WebView uses a local-only bridge with an empty domain allowlist and a Content Security Policy scoped to packaged scripts and WAVs. Messages carry cue name, request number and expiry, with no PSD information or work-log data. Photoshop still owns the countdown and Tracker availability.
[Adobe local WebView and messaging](https://developer.adobe.com/photoshop/uxp/2022/uxp-api/reference-js/global-members/html-elements/html-web-view-element) · [Hybrid SDK](https://developer.adobe.com/uxp/guides/how-to/hybrid-plugins/) · [Hybrid distribution](https://developer.adobe.com/photoshop/uxp/2022/guides/hybrid-plugins/distribute/) · [Marketplace review guidelines](https://developer.adobe.com/uxp/guides/how-to/distribution/review-guidelines/)

Every new request supersedes older requests. Pause, skip, restart, reset, settings changes and Tracker completion cancel the current request. The WebView checks its deadline after asynchronous decoding. A natural phase that is already one second overdue still transitions visually and skips its stale cue. This cutoff is an experimental decision. If a host suspends the entire panel runtime, the local WebView has no independent schedule. Windows foreground, background and minimized evidence cannot establish what happens after macOS sleep or hidden-panel teardown.

## Reproduce the instrumented Windows tests

Run from the repository root in the authorized, empty host session. The isolated lab uses `prepare-audio-run.ps1` without switches and supports `--audio-native` and `--audio-web`. For the actual-panel integration use PowerShell 7 and the connected host version from `scripts/uxp.ps1 Apps`.

```powershell
$version = '28.0.1'
$run = .\scripts\prepare-audio-run.ps1 -Integrated | ConvertFrom-Json
.\scripts\uxp.ps1 Load -PhotoshopVersion $version -HostRun $run.runId
node scripts/read-uxp-logs.cjs $version $run.runId --watch
.\scripts\open-xmp-fixture.ps1 -HostRun $run.runId -PhotoshopVersion $version -Fixture a
node scripts/read-uxp-logs.cjs $version $run.runId --status
```

Proceed when the last status reads `safe:true`, `active:"a"`, and count 1. In a second terminal start the meter with the same run ID. The probe requires Python with `psutil`. Then start the timer and matrix in the first terminal. The COM ProgID is specific to the installed Photoshop version. Verify its Windows registration first.

```powershell
$photoshopPid = (Get-Process Photoshop).Id
python experiments/background-audio/windows-meter.py $photoshopPid 2550 |
    Tee-Object -FilePath "logs/$($run.runId)/matrix-meter.jsonl"
```

```powershell
node scripts/read-uxp-logs.cjs $version $run.runId --audio-begin
pwsh -NoProfile -STA -File experiments/background-audio/windows-matrix.ps1 `
    -RunId $run.runId -Version $version -ProgId Photoshop.Application.210
node experiments/background-audio/summarize.cjs $run.runId
```

The four main conditions take about 40 minutes. Use the observed window flags and output correlation in the summary. An `audio-command` PASS is an acknowledgement of the command. End the session via `--audio-close` and unload the synthetic plugin with the same run ID. Raw evidence stays in ignored `logs/`.

## Listening check

In the experimental panel, open a synthetic PSD, register a Tracker session, then open **Pomodoro → Configurações**. Set all durations to 1 minute and rounds to 2. Play the two previews repeatedly and verify that each plays the bundled bell at a comfortable level. The original Windows matrix used two distinct synthetic cues. The owner's replacement recording is used for both phases and previews in the local follow-up. Apply the settings and start the cycle.

| Test | Expected |
| --- | --- |
| Pomodoro visible, Tracker visible, another app foreground, Photoshop minimized | Ten consecutive natural transitions per condition with one prompt cue each. Listen for both cues through short and long breaks. |
| Collapse the panel and alternate between applications | The cue continues while the plugin runtime survives. Record the exact way the panel was hidden or closed. |
| Pause before zero, wait past the old deadline, resume | Silence at the old deadline, one cue at the new deadline. |
| Skip, restart, hold-to-reset, apply different durations | Silence on the manual action and at the canceled deadline. |
| Sounds disabled | Natural phases still advance silently. Preview buttons remain available. |
| End the Tracker or close Photoshop | No subsequent cue from the discontinued session. |

Record pass/fail, any late or missing bell and how the window or panel was hidden. Keep ordinary volume and output-device settings for the whole run. A successful headphone or speaker check is still required before release.
