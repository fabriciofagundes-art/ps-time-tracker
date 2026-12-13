# Owner UI reference — 2026-12-12

This is a transcription of eight owner-supplied 342 × 672 px mockups, not a new design. Images remain outside the public repository because some contain a personal name. The Miro flow was supplied but could not be opened in this review; transitions below are limited to what the screens show and the existing implementation documents. No new product decisions are implied.

## Screen inventory

| Reference filename | State | Visible content |
| --- | --- | --- |
| Home-A.webp | No recorded history | Document heading; artist, stage, recording mode selectors; optional idle limit and financial monitor; Register, Import record; metadata warning. No tabs. |
| Home-B.webp | Existing history, not recording | Document heading; total segmented thin ring; last session details; Continue stage, New stage, Add time, Delete record. No tabs. |
| Adicionar-tempo.webp | Manual time entry | Document heading; artist, stage, hh:mm; confirmation and Back. No tabs. |
| Tracking-screen-A.webp | Active, current session view | Four tabs; document and artist; gray thin ring; current-session time; Pause active and Finish disabled; session policy and financial status. |
| Tracking-screen-B.webp | Active, stage view | Same controls; thick stage-colored ring; stage name above time. |
| 05---Tracking-screen-C1.webp | Active, total view | Segmented total ring with current stage thick, others thin; Pause active and Finish disabled. |
| 07---Tracking-screen-C2.webp | Paused, total view | Same total ring; Resume and Finish active. |
| Monitor-financeiro.webp | Budget tab | Four tabs, Budget selected; finance checkbox; hourly rate and budget fields; two bars, horizontal value guides, red hatched over-budget zone and legend. |

History and Pomodoro content is not specified by these eight images. Keep the existing placeholders until designs are supplied. Do not infer behavior for unavailable screens from the appearance alone.

## Geometry at reference width

Coordinates below are approximate readings of the supplied raster, in full screenshot pixels. Exclude the native Photoshop title/chrome (about 41 px at top and 9 px at bottom); the content reference is approximately 342 × 622 px. These values are not a prescription to hard-code all dimensions at other panel widths.

| Element | Reference geometry |
| --- | --- |
| Main content left/right inset | ~19 px / ~19 px |
| Untabbed document heading | x=20, y=64; subtitle y=84 |
| Tabbed document heading | x=20, y=114; subtitle y=134 |
| Tab strip | y=58–86; four evenly spaced tabs |
| Setup/manual first three fields | x=19, y=129, 181, 232; width ~304, height 26 |
| Large action buttons | width ~180, height 32; centered; 10 px vertical gap |
| Manual confirmation / Back | y=289 / 331 |
| Setup Register / Import | y=430 / 472 |
| Active dial | center ~(171,265); thin outer diameter ~195; thick outer diameter ~205 |
| Active transport | y=388; two buttons ~85 × 32, gap ~9 px |
| Active session info | x=20, y=460 |
| Summary dial | center ~(171,215); thin outer diameter ~195 |
| Summary session info | x=20, y=336 |
| Summary action stack | y=488, 530, 572, 614 |
| Budget fields | x=19, y=130, 165; width ~304, height 26 |
| Budget chart | hatched region starts y~246; baseline y~438; legend y~460 |

## Visual system observed in references

The dominant raster colors include #535353 (panel), #424242 (dark surfaces), #1473e7 (primary blue), #b3b3b3 (secondary/neutral), #458dd9 (budget blue). The current CSS uses #1473e6 for primary blue, a negligible one-channel difference in the supplied compressed reference; do not change solely on that basis. Current code also defines #ffbb4d, #0abfbc, #ff4d85 and #a5d945 for stage/finance accents; the references visually show those color families. Adobe Clean is the existing intended font stack, but exact font metrics cannot be established from the raster alone. The 48 px bold hour/minute numerals and smaller unit suffixes, 24 px seconds and 11 px labels are the existing code targets, not independently extracted Illustrator font metadata.

The ring is an attribution visualization, not a progress-to-deadline meter. Session view is a neutral full circle; stage view is a full colored circle; total view is proportional to recorded time by stage, with current stage emphasis while tracking and uniform thin segments in the home summary. Preserve the numeric time and underlying precision. The budget hatch indicates cost above the quoted budget, and should remain tied to the budget threshold rather than a static decorative block.

## Visual review checklist

- Compare all eight states on the actual Photoshop host at the reference panel size. Match hierarchy, typography, baseline alignment, tab contours (including selected-tab connection), field borders/placeholders, icon shapes, button states, dial weights and chart guides.
- Check hover/focus/disabled states, long names, large time values, narrow/docked/floating/short panels, scrolling and keyboard navigation. Do not change functional behavior simply to match a static image.
- Keep the host chrome outside the plugin layout. Preserve native selector behavior and the existing UXP rendering fixes. Confirm support before using new CSS or browser APIs.
- Review actual screenshots against the references; a geometry-only check or a passing local unit suite does not establish visual acceptance. Record visual differences with synthetic document/artist names only.

## Open items

1. Obtain a viewable export of the Miro flow to confirm transitions and exceptions.
2. Obtain current Photoshop screenshots showing any remaining defects; the supplied images are design targets, not evidence of the latest implementation's actual appearance.
3. Confirm owner approval before publishing any reference imagery or changing the product design.

Reviewed remote baseline `2097f1d` (v0.8.4). No runtime or host tests executed during this documentation-only review.

## Privacy warning alignment

Match the owner Home A reference: red warning triangle in a separate 10 px column, 4 px gap, and a left-aligned text block with a red bold inline `Atenção:`. All wrapped lines align with the first word of the text block, not with the icon. Keep the default notice wording and the post-erasure status presentation unchanged. At reference width, the text begins around x=44 px in full screenshot coordinates. Host visual verification pending.

## Active tab and budget details

Owner requested the curved lower joins visible in the updated reference, financial check/cross emoji, and a red title above the hatch. Active SVG outlines now flare outward to meet the bottom baseline, without drawing a bottom edge. To avoid changing the tab layout, the vertical sides are inset by five viewBox units; the full hit area stays unchanged. Financial status uses ✔️ for within/exactly at budget and ❌ above budget, with no icon when comparison is unavailable. The original textual status remains authoritative. The red zone title is always shown when the comparable budget chart is shown, even below budget, since it labels the region, not the current status. Its 16 px band occupies existing whitespace; x and width follow the hatch's 40..262 / 304 coordinates. No financial arithmetic, persisted data or SVG plot update mechanism changes. Host emoji font appearance and tab/heading geometry pending validation.

## Budget warning window and stage palette

Owner requested an inclusive ±5% financial-status band and the seven swatches from the supplied WebP reference. Dominant interior RGB samples, top to bottom: #ffba4d, #0abfbb, #fe4d84, #a6d946, #29231e, #fdf7c5, #8b41e7. These are sampled raster values, not original vector color metadata. Stage colors cycle by original stage index (including archived/zero-time stages), so stage 8 reuses stage 1's color. Existing stages adopt the updated palette automatically; timing and metadata stay unchanged. The status is ✔️ below 95%, ⚠️ from 95% through 105%, ❌ above 105%. Zero budget: zero cost warns; any positive cost exceeds. Missing comparison has no icon. The graph's actual budget threshold, bars and red hatch still represent 100% of the budget; the tolerance only changes the status. No Photoshop runtime validation in this pass.
