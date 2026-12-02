# Anomaly Catalogue (`A01`–`A48`)

Central developer reference for all **48 anomalies** registered in `src/client/core/anomalyDefinitions.ts` (`ANOMALY_REGISTRY_VERSION = 'reg-v3.0'`, `ANOMALY_KNOWLEDGE_VERSION = 'kb-v2.0'`).

Every anomaly uses a data-driven `AnomalyDefinition` with explicit compatibility metadata (`conflictsWith`, `exclusiveGroups`), pure runtime simulation inside `AnomalyEngine`, clean teardown on `reset()`, procedural world + `InspectionModal` rendering, and spoiler-free semantic evaluation rules in `src/client/core/anomalyKnowledgeBase.ts`.

---

## Mirror (`A01`, `A13`–`A16`) — Exclusive group: `mirror-reflection`

| ID    | Name                 | Categories                | Trigger / Activation                     | Observable Behaviour & Visuals                                                                         | Deduction ID                    |
| ----- | -------------------- | ------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------- |
| `A01` | The Other You        | `reactive`, `behavioural` | Dwell in mirror zone (`1.8s`) or inspect | Reflection acts independently (raises arm waving / steps sideways out of sync)                         | `mirror:independent-reflection` |
| `A13` | The Delayed You      | `behavioural`, `temporal` | Immediate                                | Reflection replays player movement after seeded `2.2–3.2s` delay via pre-allocated 90-slot ring buffer | `mirror:delayed-reflection`     |
| `A14` | The Empty Mirror     | `spatial`, `reactive`     | Dwell in mirror zone (`0.6s`) or inspect | Mirror reflects the room backdrop cleanly without rendering the character reflection                   | `mirror:missing-reflection`     |
| `A15` | The Wrong Appearance | `behavioural`, `meta`     | Dwell in mirror zone (`0.5s`) or inspect | Reflection renders altered outfit/silhouette variant (`hat`, `crimson-coat`, `tall-crest`)             | `mirror:wrong-appearance`       |
| `A16` | Someone Behind You   | `spatial`, `reactive`     | Dwell in mirror zone (`0.7s`) or inspect | Dark second figure with pale eyes renders behind the player inside the mirror glass                    | `mirror:figure-behind`          |

---

## Clock (`A02`, `A12`, `A20`–`A22`) — Exclusive group: `clock-time`

| ID    | Name             | Categories                         | Trigger / Activation                      | Observable Behaviour & Visuals                                                                        | Deduction ID              |
| ----- | ---------------- | ---------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------- |
| `A02` | Backwards Clock  | `temporal`                         | Elapsed `2.0–3.5s` or inspect             | Wall clock hands tick continuously backwards (`-1x`); never jumps on activation                       | `clock:running-backwards` |
| `A12` | Time Infection   | `compound`, `temporal`, `reactive` | Elapsed `1.5–3.0s` + lamp/wardrobe action | Clock runs backwards (`-1x`) and player toggles on lamp or wardrobe revert autonomously `3.0s` later  | `compound:time-infection` |
| `A20` | Skipping Minutes | `temporal`                         | Elapsed `2.0s`                            | Effective clock periodically leaps forward (`+7/9/11/15` minutes) without smooth intermediate sweep   | `clock:skips-minutes`     |
| `A21` | Two Times        | `temporal`, `meta`                 | Elapsed `1.5s` or inspect                 | Secondary crimson hour/minute hand set displays an incompatible time simultaneously on the dial       | `clock:two-times`         |
| `A22` | Watched Time     | `reactive`, `temporal`             | Immediate                                 | Clock hands freeze (`0x`) whenever faced closely or inspected, and resume advancing when looking away | `clock:watched-freeze`    |

---

## Television (`A03`, `A17`–`A19`) — Exclusive group: `tv-feed`

| ID    | Name               | Categories             | Trigger / Activation        | Observable Behaviour & Visuals                                                                   | Deduction ID                    |
| ----- | ------------------ | ---------------------- | --------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------- |
| `A03` | Channel Zero       | `reactive`, `meta`     | Cycle TV channel `3x`       | Unlocks hidden Channel `0` showing a miniature bedroom feed with two figures                     | `television:impossible-room`    |
| `A17` | Yesterday's Feed   | `temporal`, `spatial`  | Immediate (view TV on)      | Screen freezes on an initial room snapshot and stops updating after player moves or alters state | `television:frozen-room`        |
| `A18` | Missing Furniture  | `spatial`, `meta`      | Immediate (turn TV on)      | Live room feed omits a seeded major piece of furniture (`bed`, `wardrobe`, or `desk`)            | `television:missing-furniture`  |
| `A19` | Still Broadcasting | `temporal`, `reactive` | Turn TV on, then switch off | Screen picture and rolling scanbar persist actively even after power is turned off               | `television:still-broadcasting` |

---

## Lamp (`A04`, `A23`–`A25`) — Exclusive group: `lamp-lighting`

| ID    | Name                | Categories             | Trigger / Activation                   | Observable Behaviour & Visuals                                                                             | Deduction ID                |
| ----- | ------------------- | ---------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------- |
| `A04` | The Wrong Shadow    | `physical`             | Immediate (lamp ON)                    | Lit lamp casts the desk chair shadow backwards directly toward the lamp                                    | `lamp:wrong-shadow`         |
| `A23` | Light Without Power | `temporal`, `physical` | Toggle lamp OFF or immediate off-state | Switched-off lamp continues emitting full shade illumination and warm ambient halo                         | `lamp:light-without-power`  |
| `A24` | Unnatural Light     | `spatial`, `physical`  | Immediate (lamp ON)                    | Warm light pool lands on the opposite left side of the floor (`268, 404`), far from the bedside lamp       | `lamp:opposite-light-pool`  |
| `A25` | The Following Light | `reactive`, `spatial`  | Immediate (lamp ON)                    | Warm spotlight pool drifts across the floor tracking the player independently of their dark contact shadow | `lamp:following-light-pool` |

---

## Wardrobe (`A05`, `A26`–`A28`) — Exclusive group: `wardrobe-interior`

| ID    | Name              | Categories             | Trigger / Activation  | Observable Behaviour & Visuals                                                                   | Deduction ID                 |
| ----- | ----------------- | ---------------------- | --------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------- |
| `A05` | Infinite Storage  | `spatial`, `physical`  | Open wardrobe         | Reveals bounded nested miniature wardrobes repeating recursively inside                          | `wardrobe:nested-copies`     |
| `A26` | Flooded Interior  | `physical`, `spatial`  | Open wardrobe         | Rippling dark blue water fills the lower wardrobe interior inside the frame and close-up         | `wardrobe:flooded-interior`  |
| `A27` | Changing Contents | `temporal`, `reactive` | Open wardrobe `>= 2x` | Closing and reopening swaps stored contents cleanly across three distinct item layouts (`0/1/2`) | `wardrobe:changing-contents` |
| `A28` | Floating Clothes  | `physical`             | Open wardrobe         | Crossbar vanishes while hanging garments suspend upright in mid-air above shadows                | `wardrobe:floating-clothes`  |

---

## Door (`A06`, `A29`–`A31`) — Exclusive group: `door-view`

| ID    | Name               | Categories            | Trigger / Activation | Observable Behaviour & Visuals                                                                       | Deduction ID           |
| ----- | ------------------ | --------------------- | -------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------- |
| `A06` | Nowhere Else       | `spatial`             | Open door            | Opening the bedroom door looks back into this exact same bedroom                                     | `door:loops-to-room`   |
| `A29` | Other World        | `spatial`             | Open door            | Door threshold opens onto a starry night sky over a dark ocean (`ocean` or `void` variant)           | `door:other-world`     |
| `A30` | The Other Side     | `spatial`, `meta`     | Open door            | Door opens into a wrong, rearranged mirror layout of the bedroom (swapped bed/wardrobe, crimson rug) | `door:altered-bedroom` |
| `A31` | An Impossible Wall | `spatial`, `physical` | Open door            | Solid mortared brick wall stands flush behind the opened door frame blocking exit                    | `door:brick-wall`      |

---

## Window (`A07`, `A32`–`A34`) — Exclusive group: `window-view`

| ID    | Name               | Categories            | Trigger / Activation                             | Observable Behaviour & Visuals                                                                        | Deduction ID             |
| ----- | ------------------ | --------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------- | ------------------------ |
| `A07` | An Inverted World  | `spatial`, `physical` | Immediate (approach or inspect with blinds open) | Exterior hills and rooftops hang upside down from the top edge of both panes                          | `window:upside-down`     |
| `A32` | Impossible Weather | `physical`, `spatial` | Immediate (approach or inspect)                  | Left pane pours heavy rain beneath storm clouds while right pane shows bright sunshine simultaneously | `window:split-weather`   |
| `A33` | The Inside Outside | `spatial`             | Immediate (approach or inspect)                  | Both panes look directly back inside this same bedroom instead of outdoors                            | `window:looks-into-room` |
| `A34` | Following Moon     | `reactive`, `spatial` | Immediate (move horizontally or inspect)         | Night-sky full moon slides laterally across both panes matching the player's horizontal position      | `window:following-moon`  |

---

## Bed & Pillow (`A08`, `A35`–`A38`) — Exclusive groups: `bed-pillow`, `bed-frame`

| ID    | Name                 | Categories             | Trigger / Activation     | Observable Behaviour & Visuals                                                                      | Deduction ID               |
| ----- | -------------------- | ---------------------- | ------------------------ | --------------------------------------------------------------------------------------------------- | -------------------------- |
| `A08` | Under the Pillow     | `reactive`, `meta`     | Lift/replace pillow      | Folded note underneath rewrites its text (`"You found it."` -> `"Look again."`) across lift cycles  | `bed:changing-pillow-note` |
| `A35` | Returning Pillow     | `reactive`, `temporal` | Lift pillow              | Pillow automatically replaces itself back down ~`1.6s` after lifting via non-recursive state revert | `bed:returning-pillow`     |
| `A36` | Something Underneath | `physical`, `reactive` | Immediate (near/inspect) | Shifting mound silhouette presses upward under the blanket across world and modal views             | `bed:something-underneath` |
| `A37` | Floating Pillow      | `physical`             | Immediate (near/inspect) | Pillow hovers suspended above the mattress over a detached elliptical shadow                        | `bed:floating-pillow`      |
| `A38` | Impossible Bed       | `spatial`, `physical`  | Immediate (near/inspect) | Bed frame and sheet extend anomalously 34px further south via safe floor graphic                    | `bed:impossible-length`    |

---

## Desk, Notebook & Mug (`A09`, `A39`–`A42`) — Exclusive groups: `desk-surface`, `desk-notebook`, `desk-mug`

| ID    | Name            | Categories             | Trigger / Activation              | Observable Behaviour & Visuals                                                                | Deduction ID                 |
| ----- | --------------- | ---------------------- | --------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------- |
| `A09` | Don't Look Away | `reactive`, `physical` | Look away `2.0s`                  | Notebook and mug silently rearrange positions when unobserved                                 | `desk:rearranges-unobserved` |
| `A39` | Endless Page    | `meta`, `temporal`     | Desk `Turn Page` action (`>= 2x`) | Page number climbs (`Page 2 -> Page 3...`) while displaying identical text on every page      | `desk:endless-page`          |
| `A40` | Rewriting Book  | `meta`, `reactive`     | Immediate / Desk inspect          | Open notebook words rewrite themselves live every `~2.2s` during inspection                   | `desk:rewriting-book`        |
| `A41` | Impossible Mug  | `physical`             | Immediate / near / inspect        | Ceramic mug tilts ~68 degrees on its side while coffee liquid stays sideways without spilling | `desk:impossible-mug`        |
| `A42` | Duplicating Mug | `spatial`, `temporal`  | Elapsed `3.0s`                    | Extra identical mugs multiply on the desk surface (bounded `1..4`)                            | `desk:duplicating-mug`       |

---

## Desk Chair (`A10`, `A43`–`A45`) — Exclusive group: `chair-behavior`

| ID    | Name                | Categories                | Trigger / Activation        | Observable Behaviour & Visuals                                                                          | Deduction ID                 |
| ----- | ------------------- | ------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `A10` | The Wandering Chair | `reactive`, `physical`    | Look away `2.8s`            | Chair silently relocates between valid floor coordinates across visual, shadow, collider, and occlusion | `chair:relocates-unobserved` |
| `A43` | Watching Chair      | `reactive`, `behavioural` | Immediate                   | Chair backrest and orientation turn dynamically (`n/s/e/w`) to face player coordinates                  | `chair:watches-player`       |
| `A44` | Floating Chair      | `physical`                | Immediate                   | Chair body hovers `34px` above the wooden floor separated cleanly from its grounded shadow              | `chair:floating`             |
| `A45` | Empty Seat          | `reactive`, `spatial`     | Immediate (distance toggle) | Chair disappears cleanly inside `130px` proximity and reappears when player steps away                  | `chair:disappears-close`     |

---

## Replacement room clues (`A11`, `A46`-`A48`)

The Investigation Log is retired. These IDs now belong to ordinary physical room objects; the library still has exactly 48 entries.

| ID  | Name                | Object / exclusive group | Activation and observation                                     | Visible behavior                           | Deduction ID                |
| --- | ------------------- | ------------------------ | -------------------------------------------------------------- | ------------------------------------------ | --------------------------- |
| A11 | The Other Handle    | Door / door-handle       | Default elapsed 6s, then 0.5s near/inspection with door closed | Right-side handle changes to the left      | `door:handle-changes-sides` |
| A46 | Unwoven             | Bed / bed-cover          | Default elapsed 5s, then 0.5s near/inspection                  | Diamond blanket pattern changes to circles | `bed:changing-pattern`      |
| A47 | A Second Moon       | Window / window-view     | Immediate; 0.5s near/inspection with curtains open             | Two moons replace the ordinary single moon | `window:two-moons`          |
| A48 | Turned Transmission | TV / tv-feed             | Immediate; 0.5s near/inspection on powered Room Camera channel | Same bedroom feed rotated 180 degrees      | `television:rotated-room`   |

A40 now requires observing a rewrite while the physical desk notebook is open. A44 requires observing the visible floating chair near it or in inspection; elapsed time alone is insufficient. A39 physical page turns and A40 stationary-page rewriting remain distinct. See [visual and evidence audit](BASELINE_AUDIT.md).

## Phase 4.2.1 normal counterparts

See the [48-row baseline audit](BASELINE_AUDIT.md) for normal behavior, anomalies, comparisons and evidence gates. Every standard reality exposes its own normal counterpart before Begin.

The ordinary television has a Room Camera channel after the three regular channels. It shows all furniture, a moving player marker, lamp state and wardrobe state. A17 freezes that feed; A18 uses the same framing and omits only the configured bed, desk or wardrobe while the real room stays intact. Other channels remain ordinary. The room marker is quantized to bound procedural texture caching.

Wardrobes share shirt sleeves/necklines, trousers with distinct legs, hangers, a rail and folded fabric across world and inspection rendering. A27 changes recognizable contents; A28 removes supports and adds separated shadows. The ordinary pillow has a fixed note; A08 changes its message. Ordinary notebook pages contain different entries; A39 repeats its text.
