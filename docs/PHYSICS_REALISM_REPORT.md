# Fixed-room physical realism update

The owner's November 30 follow-up asks for realistic normal behavior, especially reflections that remain visible when approaching or standing far from the mirror, plus an audit of anomaly regressions. The owner chose fixed furniture rather than player-pushable furniture.

## Mirror behavior

- Replaced the 120-unit distance cutoff and distance fade with a fixed-eye perspective projection through the mirror plane. Position, apparent size and height use the same projection. The centered player remains visible across the room; moving sideways leaves the finite aperture naturally, and objects behind the mirror plane are excluded.
- The normal room reflection includes projected floor, rug and furniture geometry, with furniture drawn in front of or behind the reflected character according to distance. Back-wall fixtures share the mirror plane and do not reflect into it. Furniture uses opaque surfaces even when the main view fades an occluder for accessibility. Geometry is cached until relevant object state or anomaly overrides change.
- Normal reflected limbs and idle breathing copy the player's live pose. Independent and delayed mirror anomalies retain their separate animation behavior. The inspection preview now uses the same position, scale, clipping and room surfaces rather than clamping a fixed-size figure to its centre.
- This remains a stylized 2.5D approximation with a fixed virtual eye and simplified furniture surfaces, not a ray-traced 3D scene. The television is seen from its back in the mirror; its screen faces away. The mirror does not show every object from every angle.

## Room physics and interaction

- Animation, movement-based anomaly context and tutorial distance now use actual displacement after collision resolution. Holding a direction against a wall or prop no longer counts as walking. Teleports, paused frames and session resets are excluded.
- All six solid furniture footprints remain fixed during ordinary play: desk, chair, bedside table, bed, wardrobe and TV stand. Rugs and wall fixtures keep their existing physical roles; the room remains bounded and the door remains an investigation object.
- Runtime geometry is derived without mutating the normal room. A10 chair relocation updates its footprint; A45 disappearance disables the invisible barrier; A38 bed extension gains a matching collision edge and reachable front interaction point. Restoring normal preparation restores the original footprints. If new geometry overlaps the player, the nearest valid position is chosen without pushing them into another prop.
- Click selection follows render layers and depth offsets rather than sorting only by ground Y. Bed extension depth uses the same contact-edge constant as its physical footprint.

## Anomaly audit

- Mirror visibility no longer doubles as evidence range. Distant reflections alone do not award close-observation evidence. Off-aperture inspection cannot falsely establish a missing, altered or delayed reflection. A13's test trajectory was moved inside the new aperture, with explicit visibility assertions, while retaining the delayed-movement assertions.
- A01 independent movement, A13 delayed history, A14 disappearance, A15 changed appearance and A16 extra figure retain their authored override precedence and reset cleanly.
- Projected chair state follows relocation, elevation and disappearance. Bed extension/floating pillow and lamp power/unpowered glow remain separate from the normal room state. Mirror previews do not create evidence or score reports automatically.
- The existing report evaluation, seeded generation, three-reality preparation, timers, report limits and optional AI boundaries are unchanged. Additional tests exercise every registered anomaly's mirror geometry and physical-room derivation for finite/clipped output, safe positions and baseline immutability.

## Reproduction and validation

Run the repository type, lint, unit and build checks using Node 24.18.0. Start the local Vite harness with `npx vite --config tools/browser/vite.config.mjs`, then run `node tools/browser/physics-realism.cjs`. Set `PLAYWRIGHT_MODULE` and `PLAYWRIGHT_CHROMIUM_PATH` when using an existing temporary Playwright installation.

The focused browser regression uses keyboard movement against every solid prop, near/far mirror samples, real inspection clicks, high-density desktop/portrait screenshots, and scene-level checks for affected mirror/chair/bed anomalies and resets. [Results](screenshots/physics-realism/results.json), [near reflection](screenshots/physics-realism/mirror-depth-210-1280.png), [distant reflection](screenshots/physics-realism/mirror-depth-500-1280.png), [inspection](screenshots/physics-realism/mirror-inspection-1280.png).

Final local checks passed: all 100 unit tests, TypeScript, ESLint and production build. The focused browser run passed at 1280×800/DPR 1.25 and 390×844/DPR 3 (rendering capped at 2), including collision/idle-pose checks for all six props and A10 visual/collider position agreement. The complete three-reality regression passed at 1280×800, 780×640, 390×844 and 844×390, covering preparation, inspection timers, report pause, five-report limit, editing/deletion, resize persistence, finalization and review ([session results](screenshots/physics-realism/session-results.json)). No page errors or live provider calls occurred. The existing 25ms evaluator timing assertion failed during an early loaded run; the final full unit run passed with its threshold unchanged.

Manual Reddit playtest: reopen the updated game, walk toward/away from the mirror along its centre line, then cross its edges. Compare normal preparation against A01/A13/A14/A15/A16 practice. Hold movement into each furniture piece, approach the disappearing chair, inspect the extended bed from its foot, and start a new normal session to check restoration. Repeat on a physical phone and after rotating it; Chromium software WebGL checks do not establish real-device frame-rate performance.
