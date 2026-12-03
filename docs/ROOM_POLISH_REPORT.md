# Room polish and tutorial audit — 2026-12-03

The room now has a consistent slatted wooden chair, more detailed night scenery, aligned desk notebook and mug, material seams and wood grain, and richer television broadcasts. The room channel reuses authored furniture drawings; Channel Zero uses detailed figures and the same room vocabulary. TV recursion is prevented by drawing the inner television powered off.

Mirror inspection uses the live reflection pose, optical projection and clipped room surfaces. Reflected chair slats and desk objects follow the ordinary state and authored overrides. Clock inspection has twelve numerals and sixty minute ticks. Front/back walking uses restrained arm rotation and depth movement; side walking retains its existing swing. Animation and footsteps follow resolved travel, including collision stops.

Nearby actions occupy a bottom dock with space reserved in overview camera framing. Touch movement and Interact controls remain separate. Dialog mouse events are stopped as well as pointer events: browser testing caught Save report clicking through to the tutorial Skip button. Skip now also rejects input while a gameplay overlay is open. Action-dock suppression is refreshed from current overlay state, preventing it from staying hidden after leaving Reports or restarting a session.

## Tutorial

The seven steps are movement, physical interaction, inspection, zoom/reset, Menu, practice report, and submission. Instructions use Interact on touch devices. The tutorial manifest contains no anomalies and validation rejects an anomalous tutorial. Any nonempty saved practice observation advances the report step; language interpretation does not decide tutorial progression. The final instruction asks the player to clear that practice report, explicitly mark the room stable, and submit. This does not change standard investigation evaluation.

## Sound

Seventeen Kenney CC0 clips are bundled locally, approximately 51 KB including source metadata. Door and wardrobe opening/closing, lamp switching, TV power/channel, curtains, pillow, notebook opening/closing/page turning, wood/rug footsteps, clock ticks, inspection and report saving have distinct cues. Source attribution and original filenames are in [the notices](../THIRD_PARTY_NOTICES.md) and [asset manifest](../public/audio/sources.json).

Audio unlocks on a player gesture, loads once, limits simultaneous voices, drops stale requests and stops gameplay sounds during menus, writing or backgrounding. The clock ticks only while inspected and follows effective anomaly time. Menu has a Sound toggle. No external audio service or runtime dependency was added. Physical sounds describe player actions; they do not independently reveal an anomaly.

## Regression boundaries

- Fixed furniture, collision footprints, movement reach, anomaly generation, shared language interpretation and score-v2 are unchanged.
- Mirror missing/delayed/independent/extra-reflection overrides retain their own behavior; ordinary visibility still uses projection and clipping, with no distance cutoff.
- TV frozen and missing-furniture feeds retain their snapshots and omissions; A48 retains its rotated rendering. Channel Zero remains gated by its authored trigger.
- Window inversion, two moons, following moon and impossible weather remain distinct overrides. Chair direction, movement, disappearance and lift retain their authored controls.
- Normal preparation, three realities, seven reports, five-anomaly ceiling, evidence gates, draft preservation and finalization deadlines remain in force. Optional external AI remains disabled by default.

## Verification

- Type checking, ESLint and production build pass; all 108 unit tests pass, including all 48 anomaly state/reset fixtures, optical geometry and collision/evidence checks.
- Tutorial progression, report controls, the visible action dock and 17 decoded audio clips pass at 780×640, 390×844 and 844×390. Playback stops on pause; Sound toggles through the actual Menu controls.
- The standard three-reality browser flow passes at 1280×800, 780×640, 390×844 (DPR 2) and 844×390 (DPR 2), with no page errors or horizontal overflow. It exercises seven report slots, editing, stable declarations, pause behavior, restart and expiration after a simulated background gap.

See the browser harnesses [room-polish.cjs](../tools/browser/room-polish.cjs) and [polish-flow.cjs](../tools/browser/polish-flow.cjs). The latter exercises actual keyboard movement/interactions and DOM report controls; development fixtures select scenarios, place the player and operate the camera/menu. The standard flow harness checks all three realities, seven reports, preparation, nested menus, editing, finalization and restart.

Screenshots are in [screenshots/polish](screenshots/polish/). Headless Chromium/SwiftShader checks are local browser checks, not physical Reddit iOS/Android testing or a human listening evaluation. Small TV figures remain proportionate to the room rather than enlarged across normal furniture. The existing large game-bundle build warning remains.
