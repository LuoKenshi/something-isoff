import type { AnomalyKnowledgeEntry } from './naturalLanguageTypes.ts';

export const ANOMALY_KNOWLEDGE_VERSION = 'kb-v1.0';

/**
 * Authored, versioned semantic knowledge base for all 12 Phase 3/4.1 anomalies.
 * Strictly separates:
 *   1) What the anomaly does (`canonicalBehavior`, `playerExplanation`)
 *   2) How players describe it (`matchRules`, `supportingConcepts`, `disconfirmingConcepts`)
 *   3) What gameplay evidence is required (`observableEvidenceSummary`)
 */
export const ANOMALY_KNOWLEDGE_BASE: readonly AnomalyKnowledgeEntry[] = [
  {
    anomalyId: 'A01',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['mirror'],
    canonicalBehavior:
      'After dwelling near the mirror, the reflection decouples, waves an arm, and continues moving independently of the player.',
    playerExplanation:
      'Your reflection began behaving independently after prolonged observation.',
    observableEvidenceSummary:
      'Player entered the mirror observation zone or inspected the mirror until A01 became observable.',
    matchRules: [
      {
        canonicalDeductionId: 'mirror:independent-reflection',
        matchType: 'full',
        anyOfGroups: [
          ['reflection_subject', 'mirror_subject'],
          ['independent_action', 'not_copying'],
        ],
      },
      {
        canonicalDeductionId: 'mirror:independent-reflection',
        matchType: 'full',
        anyOfGroups: [
          ['reflection_subject'],
          ['player_still'],
          ['independent_action', 'not_copying'],
        ],
      },
    ],
    supportingConcepts: ['player_still', 'not_copying', 'independent_action'],
    disconfirmingConcepts: ['mirror_frame_subject'],
    wrongBehaviorConcepts: ['reflection_missing'],
    positiveExamples: [
      'My reflection kept moving when I stopped.',
      "The mirror wasn't copying me.",
      'The guy in the mirror was waving even though I was still.',
    ],
    negativeExamples: [
      'The mirror frame moved across the wall.',
      'My reflection disappeared completely.',
      'The mirror is weird.',
    ],
  },
  {
    anomalyId: 'A02',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['clock'],
    canonicalBehavior:
      'The wall clock hands rotate steadily in reverse (counterclockwise) after 2.5s.',
    playerExplanation: 'The wall clock began running steadily backwards.',
    observableEvidenceSummary:
      'Clock anomaly reached observable state (elapsed >= 2.5s or inspected).',
    matchRules: [
      {
        canonicalDeductionId: 'clock:running-backwards',
        matchType: 'full',
        anyOfGroups: [['clock_subject'], ['time_backward']],
      },
    ],
    supportingConcepts: ['clock_subject'],
    disconfirmingConcepts: ['time_forward', 'time_frozen', 'time_fast_or_slow'],
    wrongBehaviorConcepts: ['time_frozen', 'time_fast_or_slow'],
    positiveExamples: [
      'The clock is running backwards.',
      'Clock hands are going counterclockwise.',
      'Time on the wall clock goes in reverse.',
    ],
    negativeExamples: [
      'The clock is not running backwards.',
      'The clock hands are completely frozen.',
      'The clock is ticking too fast.',
    ],
  },
  {
    anomalyId: 'A03',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['television'],
    canonicalBehavior:
      'Cycling channels three times unlocks Channel Zero, depicting this same bedroom with an unexplained second figure inside.',
    playerExplanation:
      'An unlisted Channel 0 broadcast showed this bedroom with an unexplained second figure inside.',
    observableEvidenceSummary:
      'Player cycled television channels >= 3 times and viewed Channel Zero.',
    matchRules: [
      {
        canonicalDeductionId: 'television:impossible-room',
        matchType: 'full',
        anyOfGroups: [
          ['tv_subject'],
          ['shows_bedroom', 'channel_zero_ref'],
          ['second_figure'],
        ],
      },
      {
        canonicalDeductionId: 'television:impossible-room',
        matchType: 'full',
        anyOfGroups: [['tv_subject'], ['second_figure']],
      },
    ],
    supportingConcepts: ['channel_zero_ref', 'shows_bedroom', 'second_figure'],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['tv_future_or_power'],
    positiveExamples: [
      'Channel 0 shows this same bedroom with a second person standing there.',
      'The fourth TV channel broadcasts our room with someone else inside.',
      'The TV shows another figure inside my bedroom.',
    ],
    negativeExamples: [
      'The television is showing the future.',
      'The TV turns on by itself.',
      'The television is strange.',
    ],
  },
  {
    anomalyId: 'A04',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['lamp', 'chair'],
    optionalLinkedObjectIds: ['chair', 'lamp'],
    canonicalBehavior:
      'While the table lamp is switched on, the desk chair casts a shadow wedge pointing toward the lamp instead of away from it.',
    playerExplanation:
      'When lit, the lamp caused the chair shadow to fall directly toward the light source.',
    observableEvidenceSummary:
      'Lamp was switched on while A04 was active, casting the inverted shadow.',
    matchRules: [
      {
        canonicalDeductionId: 'lamp:wrong-shadow',
        matchType: 'full',
        anyOfGroups: [['shadow_subject'], ['shadow_toward_light']],
      },
    ],
    supportingConcepts: ['lamp_subject', 'chair_subject'],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['shadow_vague'],
    positiveExamples: [
      'The chair shadow points straight toward the lamp.',
      'Shadow falls the wrong way into the light.',
      'With the lamp on, the shadow faces towards the light source.',
    ],
    negativeExamples: [
      'The room is too dark.',
      'The lamp flickers when switched off.',
      'The shadow looks weird.',
    ],
  },
  {
    anomalyId: 'A05',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['wardrobe'],
    canonicalBehavior:
      'Opening the wardrobe reveals nested smaller miniature wardrobes repeating inside instead of shelves and coats.',
    playerExplanation:
      'Opening the wardrobe revealed smaller copies of itself nested inside.',
    observableEvidenceSummary:
      'Player opened the wardrobe while A05 was active.',
    matchRules: [
      {
        canonicalDeductionId: 'wardrobe:nested-copies',
        matchType: 'full',
        anyOfGroups: [['wardrobe_subject'], ['nested_interior']],
      },
      {
        canonicalDeductionId: 'wardrobe:nested-copies',
        matchType: 'full',
        anyOfGroups: [['nested_interior']],
      },
    ],
    supportingConcepts: ['wardrobe_subject'],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: [
      'wardrobe_void',
      'wardrobe_flooded',
      'wardrobe_floating_clothes',
    ],
    positiveExamples: [
      'There is a smaller wardrobe inside the wardrobe.',
      'Opening the closet reveals nested copies of itself.',
      'Mini wardrobes keep repeating inside when opened.',
    ],
    negativeExamples: [
      'The wardrobe opens into a featureless void.',
      'The wardrobe has coats inside.',
      'The wardrobe doors are shut.',
    ],
  },
  {
    anomalyId: 'A06',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['door'],
    canonicalBehavior:
      'Opening the bedroom door reveals a miniature view looking back into this same bedroom instead of the hallway.',
    playerExplanation:
      'Opening the door looked directly back into this same bedroom instead of a hallway.',
    observableEvidenceSummary:
      'Player opened the bedroom door while A06 was active.',
    matchRules: [
      {
        canonicalDeductionId: 'door:loops-to-room',
        matchType: 'full',
        anyOfGroups: [['door_subject'], ['door_loops_room', 'shows_bedroom']],
      },
    ],
    supportingConcepts: ['door_loops_room', 'shows_bedroom'],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: [
      'door_wrong_behavior',
      'door_altered_bedroom',
      'door_brick_wall',
      'door_other_world',
    ],
    positiveExamples: [
      'Opening the door leads right back into the same bedroom.',
      'Instead of a hallway, the doorway opens onto this room.',
      'The door loops back into the bedroom.',
    ],
    negativeExamples: [
      'The door handle disappeared.',
      'The door is fused shut into the wall.',
      'I opened the door.',
    ],
  },
  {
    anomalyId: 'A07',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['window'],
    canonicalBehavior:
      'Through the window panes, the exterior sky sits beneath upside-down hills and rooftops.',
    playerExplanation:
      'The outside hills, buildings, and sky beyond the window were completely upside down.',
    observableEvidenceSummary:
      'Player approached or inspected the window while A07 was active.',
    matchRules: [
      {
        canonicalDeductionId: 'window:upside-down',
        matchType: 'full',
        anyOfGroups: [['window_subject'], ['upside_down']],
      },
      {
        canonicalDeductionId: 'window:upside-down',
        matchType: 'full',
        anyOfGroups: [['upside_down']],
      },
    ],
    supportingConcepts: ['window_subject'],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['window_wrong_behavior'],
    positiveExamples: [
      'The world outside the window is upside down.',
      'Hills and rooftops are hanging from the top of the window.',
      'Outside scenery is flipped vertically.',
    ],
    negativeExamples: [
      'Outside the window turned pitch-black night.',
      'Shapes outside mimic the player.',
      'The blinds are closed.',
    ],
  },
  {
    anomalyId: 'A08',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['bed'],
    canonicalBehavior:
      'Lifting and replacing the bed pillow reveals a handwritten note whose text changes in response to repeated lifts.',
    playerExplanation:
      'A folded note hidden beneath the pillow rewrote itself across repeated inspections.',
    observableEvidenceSummary:
      'Player lifted the pillow multiple times (cycleCount >= 2) to observe the changing note sequence.',
    matchRules: [
      {
        canonicalDeductionId: 'bed:changing-pillow-note',
        matchType: 'full',
        anyOfGroups: [['note_subject'], ['note_changes']],
      },
    ],
    supportingConcepts: ['pillow_subject', 'note_subject'],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: [
      'moved_position',
      'wrong_bed_length',
      'bed_floating_pillow',
      'bed_underneath_bump',
      'desk_rewriting_book',
    ],
    positiveExamples: [
      'The note under the pillow keeps changing each time I lift it.',
      'There is a different message under the pillow every time.',
      'Text on the paper under the bed pillow updates when replaced and lifted.',
    ],
    negativeExamples: [
      'There is a note under the pillow.',
      'The bed unmakes itself.',
      'The pillow is white.',
    ],
  },
  {
    anomalyId: 'A09',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['desk'],
    canonicalBehavior:
      'The notebook and ceramic mug on the desk silently rearrange or swap positions whenever the player stops looking at the desk.',
    playerExplanation:
      'Objects on the desk silently rearranged themselves whenever you looked away.',
    observableEvidenceSummary:
      'Player stopped facing the desk long enough for items to shift arrangement.',
    matchRules: [
      {
        canonicalDeductionId: 'desk:rearranges-unobserved',
        matchType: 'full',
        anyOfGroups: [
          ['desk_items_subject'],
          ['moved_position'],
          ['unobserved'],
        ],
      },
      {
        canonicalDeductionId: 'desk:rearranges-unobserved',
        matchType: 'full',
        anyOfGroups: [['desk_items_subject'], ['moved_position']],
      },
    ],
    supportingConcepts: ['unobserved'],
    disconfirmingConcepts: ['desk_whole_moved'],
    wrongBehaviorConcepts: ['duplicate_or_disappear', 'desk_whole_moved'],
    positiveExamples: [
      'The notebook and mug on the desk swapped places when I looked away.',
      'Items on the desk changed positions on their own.',
      'Desk objects rearranged while my back was turned.',
    ],
    negativeExamples: [
      'Extra mugs appeared on the desk.',
      'Everything on the desk disappeared.',
      'The desk is wooden.',
    ],
  },
  {
    anomalyId: 'A10',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['chair'],
    canonicalBehavior:
      'The desk chair silently relocates to different positions around the bedroom when the player moves away and looks elsewhere.',
    playerExplanation:
      'The desk chair moved across the room on its own while unobserved.',
    observableEvidenceSummary:
      'Chair relocated at least once after player looked away.',
    matchRules: [
      {
        canonicalDeductionId: 'chair:relocates-unobserved',
        matchType: 'full',
        anyOfGroups: [['chair_subject'], ['moved_position']],
      },
    ],
    supportingConcepts: ['unobserved'],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: [
      'shadow_toward_light',
      'chair_watches_player',
      'chair_floating',
      'chair_empty_seat',
    ],
    positiveExamples: [
      'The chair moved to another part of the room on its own.',
      'The desk chair keeps relocating when I look away.',
      'Chair is in a completely different spot than before.',
    ],
    negativeExamples: [
      'The chair shadow points toward the lamp.',
      'The chair vanished from the room.',
    ],
  },
  {
    anomalyId: 'A11',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['notebook'],
    canonicalBehavior:
      'An unexplained entry tagged ??? appears inside the Investigation Log claiming to have checked behind the wardrobe.',
    playerExplanation:
      'An unexplained entry written by someone else appeared inside your Investigation Log.',
    observableEvidenceSummary:
      'Fictional entry emitted into the notebook during the reality.',
    matchRules: [
      {
        canonicalDeductionId: 'notebook:unexplained-entry',
        matchType: 'full',
        anyOfGroups: [['notebook_subject'], ['unexplained_entry']],
      },
      {
        canonicalDeductionId: 'notebook:unexplained-entry',
        matchType: 'full',
        anyOfGroups: [['unexplained_entry']],
      },
    ],
    supportingConcepts: ['notebook_subject'],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: [
      'moved_position',
      'notebook_repeating_entry',
      'notebook_changing_date',
      'notebook_predicts_action',
    ],
    positiveExamples: [
      'There is an entry in the notebook I did not write.',
      'My investigation log has a ??? note added by someone else.',
      'A strange entry appeared in my log about checking behind the wardrobe.',
    ],
    negativeExamples: [
      'The notebook erased all my previous notes.',
      'The notebook is on the desk.',
    ],
  },
  {
    anomalyId: 'A12',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['clock', 'lamp', 'wardrobe'],
    optionalLinkedObjectIds: ['clock', 'lamp', 'wardrobe'],
    isCompound: true,
    canonicalBehavior:
      'Clock runs backwards while linked causal time infection reverts player lamp and wardrobe actions 3 seconds later.',
    playerExplanation:
      'Reversed time was connected to the lamp and wardrobe undoing your recent actions.',
    observableEvidenceSummary:
      'Both reversed time and at least one delayed object action revert occurred.',
    matchRules: [
      {
        canonicalDeductionId: 'compound:time-infection',
        matchType: 'full',
        symptomTag: 'causal-infection',
        anyOfGroups: [['time_backward'], ['action_reverted']],
      },
      {
        canonicalDeductionId: 'compound:time-infection',
        matchType: 'full',
        symptomTag: 'causal-infection',
        anyOfGroups: [['action_reverted'], ['causal_link']],
      },
      {
        canonicalDeductionId: 'clock:running-backwards',
        matchType: 'partial',
        symptomTag: 'clock-backward',
        partialReason:
          'You identified the reversed clock behaviour. Reversed time was also causing other objects to undo your actions.',
        anyOfGroups: [['clock_subject'], ['time_backward']],
      },
      {
        canonicalDeductionId: 'compound:time-infection',
        matchType: 'partial',
        symptomTag: 'auto-revert',
        partialReason:
          'You noticed this object reverting on its own. Reversed time was causing your actions on the lamp and wardrobe to undo themselves.',
        anyOfGroups: [
          ['lamp_subject', 'wardrobe_subject'],
          ['action_reverted', 'autonomous_state_revert'],
        ],
      },
    ],
    supportingConcepts: [
      'causal_link',
      'clock_subject',
      'lamp_subject',
      'wardrobe_subject',
    ],
    disconfirmingConcepts: ['time_frozen', 'time_forward'],
    wrongBehaviorConcepts: [],
    positiveExamples: [
      'The clock runs backwards and undoes my actions like turning the lamp off or closing the wardrobe.',
      'Reversed time is reverting things I just changed on the lamp and wardrobe.',
      'The clock is running backwards.',
    ],
    negativeExamples: [
      'The clock is frozen and not moving.',
      'Nothing seems wrong with the lamp.',
    ],
  },
  {
    anomalyId: 'A13',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['mirror'],
    canonicalBehavior:
      'The reflection repeats player movement several seconds after it occurs.',
    playerExplanation:
      'Your reflection was replaying your movements after a delay.',
    observableEvidenceSummary:
      'Player stood in mirror zone while delayed replay diverged noticeably.',
    matchRules: [
      {
        canonicalDeductionId: 'mirror:delayed-reflection',
        matchType: 'full',
        anyOfGroups: [
          ['mirror_subject', 'reflection_subject'],
          ['delayed_reflection'],
        ],
      },
    ],
    supportingConcepts: ['player_still'],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['reflection_missing'],
    positiveExamples: [
      'It copies me after a while.',
      'My reflection moves a few seconds late.',
      'The reflection lags behind my movement.',
    ],
    negativeExamples: [
      'The mirror is empty.',
      'The reflection stopped moving forever.',
    ],
  },
  {
    anomalyId: 'A14',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['mirror'],
    canonicalBehavior:
      'The mirror reflects the bedroom without displaying the character.',
    playerExplanation: 'The mirror reflected the room without showing you.',
    observableEvidenceSummary:
      'Player observed the mirror while no reflection rendered.',
    matchRules: [
      {
        canonicalDeductionId: 'mirror:missing-reflection',
        matchType: 'full',
        anyOfGroups: [
          ['mirror_subject', 'reflection_subject'],
          ['reflection_missing'],
        ],
      },
    ],
    supportingConcepts: ['mirror_subject'],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['delayed_reflection'],
    positiveExamples: [
      'I have no reflection in the mirror.',
      'The mirror is empty and does not show me.',
      'My reflection disappeared completely.',
    ],
    negativeExamples: [
      'My reflection waved at me.',
      'Someone else is behind me.',
    ],
  },
  {
    anomalyId: 'A15',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['mirror'],
    canonicalBehavior:
      'The reflection shows an altered silhouette or outfit differing from the player.',
    playerExplanation:
      'Your reflection showed an altered appearance and silhouette.',
    observableEvidenceSummary:
      'Player observed altered reflection silhouette in mirror zone or inspection.',
    matchRules: [
      {
        canonicalDeductionId: 'mirror:wrong-appearance',
        matchType: 'full',
        anyOfGroups: [
          ['mirror_subject', 'reflection_subject'],
          ['wrong_appearance'],
        ],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['reflection_missing'],
    positiveExamples: [
      'My reflection is wearing a hat and different coat.',
      'The reflection has a different outfit and head shape.',
      'My mirror image looks like it changed clothes.',
    ],
    negativeExamples: [
      'There is no reflection.',
      'The reflection waves alone.',
    ],
  },
  {
    anomalyId: 'A16',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['mirror'],
    canonicalBehavior:
      'A dark second figure stands behind the character inside the mirror reflection.',
    playerExplanation:
      'Another figure was standing behind you inside the mirror.',
    observableEvidenceSummary:
      'Player stood near mirror or inspected while extra figure was visible.',
    matchRules: [
      {
        canonicalDeductionId: 'mirror:figure-behind',
        matchType: 'full',
        anyOfGroups: [
          ['mirror_subject', 'reflection_subject'],
          ['figure_behind'],
        ],
      },
    ],
    supportingConcepts: ['second_figure'],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['reflection_missing', 'wrong_appearance'],
    positiveExamples: [
      'Someone is standing behind me in the mirror.',
      'There is another figure behind me in the reflection.',
      'A dark person appears behind me when I look in the mirror.',
    ],
    negativeExamples: [
      'The mirror is completely empty.',
      'The mirror fell off.',
    ],
  },
  {
    anomalyId: 'A17',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['television'],
    canonicalBehavior:
      'The television displays a frozen picture of an earlier room and character state.',
    playerExplanation:
      'The television was stuck showing a frozen snapshot of the room from earlier.',
    observableEvidenceSummary:
      'Player turned TV on and saw frozen feed while room state/position differed.',
    matchRules: [
      {
        canonicalDeductionId: 'television:frozen-room',
        matchType: 'full',
        anyOfGroups: [['tv_subject'], ['tv_frozen_room']],
      },
    ],
    supportingConcepts: ['shows_bedroom'],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['tv_still_on_when_off'],
    positiveExamples: [
      'The TV shows a frozen picture of an earlier moment in the room.',
      'Television screen stays stuck on where I stood earlier and does not update.',
      'The room broadcast on the TV is frozen.',
    ],
    negativeExamples: ['The TV shows weather.', 'The screen is black.'],
  },
  {
    anomalyId: 'A18',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['television'],
    canonicalBehavior:
      'The television displays the room with one recognisable piece of furniture missing.',
    playerExplanation:
      'The room shown on the television was missing furniture still present in the room.',
    observableEvidenceSummary:
      'Player powered TV on to view alternate room missing seeded furniture.',
    matchRules: [
      {
        canonicalDeductionId: 'television:missing-furniture',
        matchType: 'full',
        anyOfGroups: [['tv_subject'], ['tv_missing_furniture']],
      },
    ],
    supportingConcepts: [
      'shows_bedroom',
      'pillow_subject',
      'wardrobe_subject',
      'desk_items_subject',
    ],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: [],
    positiveExamples: [
      "The bed isn't on the screen.",
      'The wardrobe is missing in the TV broadcast.',
      'The desk is not shown on the television.',
    ],
    negativeExamples: [
      'The TV shows normal test bars.',
      'Two figures are on TV.',
    ],
  },
  {
    anomalyId: 'A19',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['television'],
    canonicalBehavior:
      'The television keeps displaying a broadcast picture even after being switched off.',
    playerExplanation:
      'The television continued displaying a broadcast picture after you switched it off.',
    observableEvidenceSummary:
      'Player turned TV on then switched it off while image persisted.',
    matchRules: [
      {
        canonicalDeductionId: 'television:still-broadcasting',
        matchType: 'full',
        anyOfGroups: [['tv_subject'], ['tv_still_on_when_off']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: [],
    positiveExamples: [
      'The TV is turned off but it is still showing a picture.',
      'After I switched the television off, it stayed broadcasting.',
      'Television keeps playing while powered off.',
    ],
    negativeExamples: [
      'TV screen goes dark normally.',
      'The TV shows a bed missing.',
    ],
  },
  {
    anomalyId: 'A20',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['clock'],
    canonicalBehavior:
      'The wall clock periodically skips ahead by several minutes at once.',
    playerExplanation:
      'The wall clock suddenly jumped ahead several minutes at intervals.',
    observableEvidenceSummary:
      'Clock jumped forward at least once during observation.',
    matchRules: [
      {
        canonicalDeductionId: 'clock:skips-minutes',
        matchType: 'full',
        anyOfGroups: [['clock_subject'], ['clock_skips_minutes']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: ['time_backward'],
    wrongBehaviorConcepts: [],
    positiveExamples: [
      'The clock skips ahead several minutes at a time.',
      'Clock hands suddenly jump forward minutes.',
      'Time on the clock keeps jumping ahead.',
    ],
    negativeExamples: ['Clock runs backwards.', 'Clock hands stay frozen.'],
  },
  {
    anomalyId: 'A21',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['clock'],
    canonicalBehavior:
      'The wall clock displays two incompatible sets of hands simultaneously.',
    playerExplanation:
      'The wall clock showed two conflicting sets of hands at the same time.',
    observableEvidenceSummary:
      'Two sets of hands rendered visibly during elapsed observation or inspection.',
    matchRules: [
      {
        canonicalDeductionId: 'clock:two-times',
        matchType: 'full',
        anyOfGroups: [['clock_subject'], ['clock_two_times']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['time_backward'],
    positiveExamples: [
      'The clock has two sets of hands showing different times.',
      'There are four hands on the clock dial.',
      'Clock displays an extra set of hands with a different time.',
    ],
    negativeExamples: ['Clock runs backwards.', 'Clock skips ahead minutes.'],
  },
  {
    anomalyId: 'A22',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['clock'],
    canonicalBehavior:
      'The wall clock stops ticking while directly observed and resumes when the player looks away.',
    playerExplanation:
      'The wall clock froze whenever you looked directly at it and resumed when you looked away.',
    observableEvidenceSummary:
      'Player observed clock freeze while facing/inspecting it.',
    matchRules: [
      {
        canonicalDeductionId: 'clock:watched-freeze',
        matchType: 'full',
        anyOfGroups: [
          ['clock_subject'],
          ['time_frozen', 'clock_watched_freeze'],
          ['watched_condition', 'unobserved'],
        ],
      },
    ],
    supportingConcepts: ['watched_condition', 'unobserved'],
    disconfirmingConcepts: ['time_backward'],
    wrongBehaviorConcepts: [],
    positiveExamples: [
      'The clock stops ticking whenever I look at it and moves when I look away.',
      'Clock hands freeze while watched.',
      'Time freezes only when I am watching the clock.',
    ],
    negativeExamples: ['Clock runs backwards.', 'Clock has four hands.'],
  },
  // --- Phase 4.2 Batch 4 (A23–A34) ---
  {
    anomalyId: 'A23',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['lamp'],
    canonicalBehavior:
      'The lamp continues glowing warmly even when switched off.',
    playerExplanation:
      'The bedside lamp stayed illuminated even though you switched it off.',
    observableEvidenceSummary:
      'Player switched the lamp off and saw it continue glowing without power.',
    matchRules: [
      {
        canonicalDeductionId: 'lamp:light-without-power',
        matchType: 'full',
        anyOfGroups: [['lamp_subject'], ['lamp_light_without_power']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['shadow_toward_light', 'lamp_opposite_pool'],
    positiveExamples: [
      'The lamp stays lit even after I switch it off.',
      'The bedside light keeps glowing without power.',
      'Turning the lamp off does not stop it from shining.',
    ],
    negativeExamples: [
      'The lamp casts a shadow backwards.',
      'The lamp is weird.',
    ],
  },
  {
    anomalyId: 'A24',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['lamp'],
    canonicalBehavior:
      'A bright pool of lamplight sits on the opposite side of the bedroom away from the lamp.',
    playerExplanation:
      'The lamp cast a pool of light across the opposite side of the room far away from the lamp itself.',
    observableEvidenceSummary:
      'Player observed the displaced opposite-side floor light pool while the lamp was on.',
    matchRules: [
      {
        canonicalDeductionId: 'lamp:opposite-light-pool',
        matchType: 'full',
        anyOfGroups: [['lamp_subject'], ['lamp_opposite_pool']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['lamp_follows_player'],
    positiveExamples: [
      'The lamp light pool sits on the opposite side of the room.',
      'A spotlight shines far away from the lamp on the wrong side.',
      'The glow from the lamp falls on the opposite side of the bedroom.',
    ],
    negativeExamples: [
      'The light follows me around.',
      'The lamp turns itself off.',
    ],
  },
  {
    anomalyId: 'A25',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['lamp'],
    canonicalBehavior:
      'The pool of light moves to follow the player across the floor independently of their shadow.',
    playerExplanation:
      'A bright pool of lamplight followed you across the floor independently of your shadow.',
    observableEvidenceSummary:
      'Player moved across the room while the lit lamp spotlight tracked their position.',
    matchRules: [
      {
        canonicalDeductionId: 'lamp:following-light-pool',
        matchType: 'full',
        anyOfGroups: [['lamp_subject'], ['lamp_follows_player']],
      },
    ],
    supportingConcepts: ['shadow_subject'],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['lamp_opposite_pool'],
    positiveExamples: [
      'The light pool follows me everywhere I walk around the room.',
      'A spotlight from the lamp tracks me across the floor independent of my shadow.',
      'The circle of light moves with my character.',
    ],
    negativeExamples: [
      'The light stays on when turned off.',
      'The lamp is broken.',
    ],
  },
  {
    anomalyId: 'A26',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['wardrobe'],
    canonicalBehavior:
      'Opening the wardrobe reveals standing water flooding the interior.',
    playerExplanation:
      'Inside the open wardrobe, the cabinet was flooded with water.',
    observableEvidenceSummary:
      'Player opened the wardrobe while it contained standing water.',
    matchRules: [
      {
        canonicalDeductionId: 'wardrobe:flooded-interior',
        matchType: 'full',
        anyOfGroups: [['wardrobe_subject'], ['wardrobe_flooded']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['nested_interior', 'wardrobe_floating_clothes'],
    positiveExamples: [
      'The wardrobe is flooded with water inside.',
      'Opening the wardrobe shows water filling the bottom.',
      'The wardrobe is full of water.',
    ],
    negativeExamples: [
      'Mini wardrobes are nested inside.',
      'Clothes are floating inside the wardrobe.',
    ],
  },
  {
    anomalyId: 'A27',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['wardrobe'],
    canonicalBehavior:
      'Each time the wardrobe is opened, its stored contents change completely.',
    playerExplanation:
      'Closing and reopening the wardrobe swapped its stored contents into different objects.',
    observableEvidenceSummary:
      'Player opened and reopened the wardrobe multiple times and saw different interiors.',
    matchRules: [
      {
        canonicalDeductionId: 'wardrobe:changing-contents',
        matchType: 'full',
        anyOfGroups: [['wardrobe_subject'], ['wardrobe_changing_contents']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['wardrobe_flooded', 'nested_interior'],
    positiveExamples: [
      'Every time I open the wardrobe the contents inside are completely different.',
      'Reopening the wardrobe swaps the items stored inside.',
      'The clothes and objects inside change each time I reopen it.',
    ],
    negativeExamples: [
      'The wardrobe is full of water.',
      'There is a small wardrobe inside.',
    ],
  },
  {
    anomalyId: 'A28',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['wardrobe'],
    canonicalBehavior:
      'Coats inside the open wardrobe float in mid-air with no rod or hangers holding them.',
    playerExplanation:
      'Coats inside the open wardrobe floated in mid-air without any bar or hangers.',
    observableEvidenceSummary:
      'Player opened the wardrobe and observed garments suspended in mid-air.',
    matchRules: [
      {
        canonicalDeductionId: 'wardrobe:floating-clothes',
        matchType: 'full',
        anyOfGroups: [['wardrobe_subject'], ['wardrobe_floating_clothes']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['nested_interior', 'wardrobe_flooded'],
    positiveExamples: [
      'The clothes inside the wardrobe are floating in mid air with no rod.',
      'Coats hover inside the closet without any hanger.',
      'Hanging clothes are suspended without a bar holding them.',
    ],
    negativeExamples: ['The wardrobe is flooded.', 'The wardrobe is weird.'],
  },
  {
    anomalyId: 'A29',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['door'],
    canonicalBehavior:
      'Opening the door reveals a starry night ocean or dark cosmos instead of a hallway.',
    playerExplanation:
      'Instead of a hallway, opening the door looked out onto a starry night ocean.',
    observableEvidenceSummary:
      'Player opened the bedroom door and observed an exterior starry sky / ocean world.',
    matchRules: [
      {
        canonicalDeductionId: 'door:other-world',
        matchType: 'full',
        anyOfGroups: [['door_subject'], ['door_other_world']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['door_brick_wall', 'door_loops_room'],
    positiveExamples: [
      'Opening the door shows a starry night sky over an ocean.',
      'The doorway opens to another world with stars and water.',
      'Outside the door there is an ocean under stars instead of a hallway.',
    ],
    negativeExamples: [
      'There is a brick wall behind the door.',
      'Opening the door leads back into the bedroom.',
    ],
  },
  {
    anomalyId: 'A30',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['door'],
    canonicalBehavior:
      'Opening the door reveals a rearranged, wrong version of the bedroom on the other side.',
    playerExplanation:
      'Opening the door revealed a wrong, rearranged version of this bedroom on the other side.',
    observableEvidenceSummary:
      'Player opened the bedroom door and observed the altered bedroom layout.',
    matchRules: [
      {
        canonicalDeductionId: 'door:altered-bedroom',
        matchType: 'full',
        anyOfGroups: [['door_subject'], ['door_altered_bedroom']],
      },
    ],
    supportingConcepts: ['shows_bedroom'],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['door_brick_wall', 'door_other_world'],
    positiveExamples: [
      'Opening the door shows a rearranged version of the bedroom on the other side.',
      'There is a wrong version of this room with moved furniture behind the door.',
      'Behind the doorway lies a mirrored bedroom where the bed and rug are swapped.',
    ],
    negativeExamples: [
      'There is a brick wall behind the door.',
      'The door opens to stars and ocean.',
    ],
  },
  {
    anomalyId: 'A31',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['door'],
    canonicalBehavior:
      'Opening the door reveals a solid brick wall blocking the threshold immediately behind it.',
    playerExplanation:
      'A solid brick wall sat directly behind the open door frame blocking any exit.',
    observableEvidenceSummary:
      'Player opened the door and saw a flush brick wall.',
    matchRules: [
      {
        canonicalDeductionId: 'door:brick-wall',
        matchType: 'full',
        anyOfGroups: [['door_subject'], ['door_brick_wall']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['door_other_world', 'door_loops_room'],
    positiveExamples: [
      'There is a solid brick wall behind the open door.',
      'Opening the door reveals bricks walling off the doorway.',
      'The doorway is blocked by a brick wall behind it.',
    ],
    negativeExamples: [
      'The door opens into a hallway.',
      'The door opens onto a starry ocean.',
    ],
  },
  {
    anomalyId: 'A32',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['window'],
    canonicalBehavior:
      'Left window pane pours storm rain while the right pane shows clear golden sunshine simultaneously.',
    playerExplanation:
      'The left pane showed heavy rain while the right pane showed sunny clear skies at the same time.',
    observableEvidenceSummary:
      'Player observed split storm/sunshine weather through the open window.',
    matchRules: [
      {
        canonicalDeductionId: 'window:split-weather',
        matchType: 'full',
        anyOfGroups: [['window_subject'], ['window_split_weather']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['upside_down', 'window_inside_outside'],
    positiveExamples: [
      'One window pane is raining storm while the other pane is sunny.',
      'It is pouring rain on the left side of the window and clear sunshine on the right.',
      'The window shows two impossible weather conditions at once.',
    ],
    negativeExamples: [
      'The hills are upside down.',
      'The window shows the bedroom inside.',
    ],
  },
  {
    anomalyId: 'A33',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['window'],
    canonicalBehavior:
      'Looking out the window looks directly back inside this same bedroom rather than outdoors.',
    playerExplanation:
      'The window did not look outdoors; looking through it showed the inside of this bedroom.',
    observableEvidenceSummary:
      'Player observed the bedroom interior reflected/framed outside the window panes.',
    matchRules: [
      {
        canonicalDeductionId: 'window:looks-into-room',
        matchType: 'full',
        anyOfGroups: [['window_subject'], ['window_inside_outside']],
      },
    ],
    supportingConcepts: ['shows_bedroom'],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['upside_down', 'window_split_weather'],
    positiveExamples: [
      'The window looks back into this same bedroom.',
      'Looking outside the window shows the inside of the room.',
      'Through the window panes I see the bedroom itself instead of outdoors.',
    ],
    negativeExamples: [
      'Hills outside the window are upside down.',
      'One pane is raining and one is sunny.',
    ],
  },
  {
    anomalyId: 'A34',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['window'],
    canonicalBehavior:
      'A full moon outside the night window slides across panes to follow the player horizontally.',
    playerExplanation:
      'Outside the night window, the moon slid across the panes to follow where you walked.',
    observableEvidenceSummary:
      'Player walked across the room while observing the moon shift across window panes.',
    matchRules: [
      {
        canonicalDeductionId: 'window:following-moon',
        matchType: 'full',
        anyOfGroups: [['window_subject'], ['window_following_moon']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['upside_down', 'window_split_weather'],
    positiveExamples: [
      'The moon outside the window moves to follow me across the room.',
      'Outside the glass a full moon tracks me left and right.',
      'The moon slides across the window panes following where I walk.',
    ],
    negativeExamples: [
      'The hills outside are upside down.',
      'It is raining on one side and sunny on the other.',
    ],
  },
  // --- Phase 4.2 Batch 5 (A35–A48) ---
  {
    anomalyId: 'A35',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['bed'],
    canonicalBehavior:
      'Lifting the pillow causes it to replace itself back onto the bed moments later.',
    playerExplanation:
      'The pillow kept putting itself back into place shortly after you lifted it.',
    observableEvidenceSummary:
      'Player lifted the pillow and saw it automatically return to its original resting state.',
    matchRules: [
      {
        canonicalDeductionId: 'bed:returning-pillow',
        matchType: 'full',
        anyOfGroups: [['pillow_subject', 'bed_subject'], ['pillow_returned']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['bed_floating_pillow'],
    positiveExamples: [
      'The pillow replaced itself back onto the bed.',
      'Every time I lift the pillow it puts itself back.',
      'The pillow returned to where it was on its own.',
    ],
    negativeExamples: [
      'The pillow floats in mid air.',
      'There is something moving under the blanket.',
    ],
  },
  {
    anomalyId: 'A36',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['bed'],
    canonicalBehavior:
      'A shifting shape or bulge presses upward from underneath the bed blanket.',
    playerExplanation:
      'A shifting bulge moved beneath the bed covers as if something were underneath the blanket.',
    observableEvidenceSummary:
      'Player observed the animated mound moving beneath the blanket on the bed.',
    matchRules: [
      {
        canonicalDeductionId: 'bed:something-underneath',
        matchType: 'full',
        anyOfGroups: [['bed_subject'], ['bed_underneath_bump']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['bed_floating_pillow', 'pillow_returned'],
    positiveExamples: [
      'There is something moving underneath the bed blanket.',
      'A bulge is shifting beneath the covers on the bed.',
      'The blanket moves like something is hiding underneath it.',
    ],
    negativeExamples: ['The pillow floats in the air.', 'The bed is giant.'],
  },
  {
    anomalyId: 'A37',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['bed'],
    canonicalBehavior:
      'The pillow floats in mid-air suspended above the mattress with a gap underneath.',
    playerExplanation:
      'The bed pillow floated suspended in mid-air above the mattress.',
    observableEvidenceSummary:
      'Player observed the floating pillow elevated above its shadow on the bed.',
    matchRules: [
      {
        canonicalDeductionId: 'bed:floating-pillow',
        matchType: 'full',
        anyOfGroups: [['bed_subject'], ['bed_floating_pillow']],
      },
    ],
    supportingConcepts: ['pillow_subject'],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['bed_underneath_bump', 'pillow_returned'],
    positiveExamples: [
      'The pillow is floating in mid air above the bed.',
      'The bed pillow hovers off the mattress.',
      'Pillow levitates over its shadow on the bed.',
    ],
    negativeExamples: [
      'The pillow replaced itself.',
      'Something is under the blanket.',
    ],
  },
  {
    anomalyId: 'A38',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['bed'],
    canonicalBehavior:
      'The bed frame and mattress stretch impossibly longer onto the floor.',
    playerExplanation:
      'The bed frame stretched impossibly longer out across the floor.',
    observableEvidenceSummary:
      'Player observed the elongated bed extension stretching southward onto the floor.',
    matchRules: [
      {
        canonicalDeductionId: 'bed:impossible-length',
        matchType: 'full',
        anyOfGroups: [['bed_subject'], ['bed_impossible_length']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['bed_floating_pillow', 'bed_underneath_bump'],
    positiveExamples: [
      'The bed stretched impossibly longer onto the floor.',
      'The bed grew huge and elongated to an impossible length.',
      'The mattress and frame extended way too long across the room.',
    ],
    negativeExamples: [
      'The pillow is floating.',
      'Something is moving under the sheet.',
    ],
  },
  {
    anomalyId: 'A39',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['desk'],
    canonicalBehavior:
      'Turning pages in the desk notebook increments page numbers while showing identical repeating text.',
    playerExplanation:
      'Every time you turned a page in the desk notebook, the page count rose while the exact same words repeated.',
    observableEvidenceSummary:
      'Player turned pages repeatedly inside the desk notebook and saw identical content.',
    matchRules: [
      {
        canonicalDeductionId: 'desk:endless-page',
        matchType: 'full',
        anyOfGroups: [['desk_subject'], ['desk_endless_page']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['desk_impossible_mug', 'desk_duplicating_mug'],
    positiveExamples: [
      'Turning pages in the desk notebook repeats the exact same text every time.',
      'Every next page in the desk book stays identical.',
      'The notebook on the desk has endless pages that never change when flipped.',
    ],
    negativeExamples: [
      'The mug is sideways.',
      'Extra mugs appeared on the desk.',
    ],
  },
  {
    anomalyId: 'A40',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['desk'],
    canonicalBehavior:
      'Words inside the desk notebook rewrite and shift themselves while the player watches.',
    playerExplanation:
      'Words inside the desk notebook actively rewrote themselves right while you were reading.',
    observableEvidenceSummary:
      'Player observed desk notebook phrases changing while inspecting the desk.',
    matchRules: [
      {
        canonicalDeductionId: 'desk:rewriting-book',
        matchType: 'full',
        anyOfGroups: [['desk_subject'], ['desk_rewriting_book']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['pillow_subject', 'desk_impossible_mug'],
    positiveExamples: [
      'The notebook on the desk rewrites its words while I watch.',
      'Text inside the desk book morphs by itself in front of me.',
      'Words in the desk notebook keep rewriting themselves as I read.',
    ],
    negativeExamples: [
      'The mug is tilted sideways.',
      'Turning pages repeats the same text.',
    ],
  },
  {
    anomalyId: 'A41',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['desk'],
    canonicalBehavior:
      'The ceramic mug on the desk tilts onto its side while its coffee stays sideways without spilling.',
    playerExplanation:
      'The desk mug was tilted on its side while the liquid inside defied gravity without spilling.',
    observableEvidenceSummary:
      'Player observed the tilted desk mug holding unspilled sideways liquid.',
    matchRules: [
      {
        canonicalDeductionId: 'desk:impossible-mug',
        matchType: 'full',
        anyOfGroups: [['desk_subject'], ['desk_impossible_mug']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['desk_duplicating_mug', 'desk_endless_page'],
    positiveExamples: [
      'The mug on the desk is tilted on its side but the coffee does not spill.',
      'Liquid inside the tipped ceramic mug stays sideways against gravity.',
      'The cup is tilted sideways without spilling any coffee.',
    ],
    negativeExamples: [
      'Extra mugs are multiplying on the desk.',
      'Notebook pages keep repeating.',
    ],
  },
  {
    anomalyId: 'A42',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['desk'],
    canonicalBehavior:
      'Multiple extra identical ceramic mugs duplicate across the desk surface.',
    playerExplanation:
      'Extra identical ceramic mugs multiplied across the desk surface.',
    observableEvidenceSummary:
      'Player observed multiple duplicated mugs on the desk (>= 2).',
    matchRules: [
      {
        canonicalDeductionId: 'desk:duplicating-mug',
        matchType: 'full',
        anyOfGroups: [['desk_subject'], ['desk_duplicating_mug']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['desk_impossible_mug', 'moved_position'],
    positiveExamples: [
      'Extra mugs keep duplicating on the desk.',
      'Multiple identical coffee mugs multiplied on top of the desk.',
      'There are four ceramic mugs appearing on the desk.',
    ],
    negativeExamples: [
      'The mug is tilted sideways.',
      'The mug and notebook swapped places.',
    ],
  },
  {
    anomalyId: 'A43',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['chair'],
    canonicalBehavior:
      'The desk chair turns and rotates on its own to keep facing wherever the player walks.',
    playerExplanation:
      'The desk chair rotated by itself to stay facing you wherever you moved.',
    observableEvidenceSummary:
      'Player walked around the chair while its orientation tracked them.',
    matchRules: [
      {
        canonicalDeductionId: 'chair:watches-player',
        matchType: 'full',
        anyOfGroups: [['chair_subject'], ['chair_watches_player']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['chair_floating', 'chair_empty_seat'],
    positiveExamples: [
      'The chair rotates to face me wherever I stand.',
      'The desk chair turns by itself to watch me.',
      'Whenever I walk around the room the chair turns to look at me.',
    ],
    negativeExamples: [
      'The chair is floating above the floor.',
      'The chair disappeared when I approached.',
    ],
  },
  {
    anomalyId: 'A44',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['chair'],
    canonicalBehavior:
      'The desk chair floats in mid-air clearly separated above its floor shadow.',
    playerExplanation:
      'The desk chair hovered visibly in mid-air above the wooden floor.',
    observableEvidenceSummary:
      'Player observed the elevated chair suspended above its shadow.',
    matchRules: [
      {
        canonicalDeductionId: 'chair:floating',
        matchType: 'full',
        anyOfGroups: [['chair_subject'], ['chair_floating']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['chair_watches_player', 'chair_empty_seat'],
    positiveExamples: [
      'The chair is floating off the floor above its shadow.',
      'The desk chair hovers in mid air.',
      'The chair levitates above the ground.',
    ],
    negativeExamples: [
      'The chair rotates to watch me.',
      'The chair shadow points toward the lamp.',
    ],
  },
  {
    anomalyId: 'A45',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['chair'],
    canonicalBehavior:
      'The desk chair disappears completely when approached closely and reappears when stepping away.',
    playerExplanation:
      'The chair vanished completely whenever you walked close to it and reappeared from a distance.',
    observableEvidenceSummary:
      'Player entered close range of the chair and observed it vanish.',
    matchRules: [
      {
        canonicalDeductionId: 'chair:disappears-close',
        matchType: 'full',
        anyOfGroups: [['chair_subject'], ['chair_empty_seat']],
      },
    ],
    supportingConcepts: [],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: ['chair_floating', 'chair_watches_player'],
    positiveExamples: [
      'The chair disappears when I get close to it.',
      'Walking near the desk chair makes it vanish until I step back.',
      'The chair vanished as soon as I approached it.',
    ],
    negativeExamples: [
      'The chair floats in mid air.',
      'The chair turns toward me.',
    ],
  },
  {
    anomalyId: 'A46',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['notebook'],
    canonicalBehavior:
      'A fictional log entry repeats verbatim three times inside the Investigation Notebook.',
    playerExplanation:
      'The same unexplained entry repeated three times verbatim inside your Investigation Notebook.',
    observableEvidenceSummary:
      'Repeated fictional entries recorded in InvestigationLog and viewed in notebook.',
    matchRules: [
      {
        canonicalDeductionId: 'notebook:repeating-entry',
        matchType: 'full',
        anyOfGroups: [['notebook_subject'], ['notebook_repeating_entry']],
      },
      {
        canonicalDeductionId: 'notebook:repeating-entry',
        matchType: 'full',
        anyOfGroups: [['notebook_repeating_entry']],
      },
    ],
    supportingConcepts: ['notebook_subject'],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: [
      'notebook_changing_date',
      'notebook_predicts_action',
    ],
    positiveExamples: [
      'The same entry repeats three times inside my notebook.',
      'A log line is duplicated multiple times in the notebook.',
      'My investigation log has identical repeated entries.',
    ],
    negativeExamples: [
      'The entry predicts what I will do next.',
      'The timestamp date changes to 2087.',
    ],
  },
  {
    anomalyId: 'A47',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['notebook'],
    canonicalBehavior:
      'A fictional entry inside the Investigation Notebook changes its date to impossible values.',
    playerExplanation:
      'A log entry in your Investigation Notebook kept changing its timestamp into impossible dates.',
    observableEvidenceSummary:
      'Mutable fictional entry timestamp cycled across impossible dates in InvestigationLog.',
    matchRules: [
      {
        canonicalDeductionId: 'notebook:changing-date',
        matchType: 'full',
        anyOfGroups: [['notebook_subject'], ['notebook_changing_date']],
      },
      {
        canonicalDeductionId: 'notebook:changing-date',
        matchType: 'full',
        anyOfGroups: [['notebook_changing_date']],
      },
    ],
    supportingConcepts: ['notebook_subject'],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: [
      'notebook_repeating_entry',
      'notebook_predicts_action',
    ],
    positiveExamples: [
      'A log entry in the notebook keeps changing its timestamp to impossible dates.',
      'The date on an investigation log entry shifts to 1994 and 2087.',
      'Notebook timestamps are changing to wrong dates.',
    ],
    negativeExamples: [
      'The same note repeats three times.',
      'The notebook predicted my actions.',
    ],
  },
  {
    anomalyId: 'A48',
    knowledgeVersion: ANOMALY_KNOWLEDGE_VERSION,
    primaryObjectIds: ['notebook'],
    canonicalBehavior:
      'A pre-timestamped entry inside the Investigation Notebook predicts an ordinary action before the player performs it.',
    playerExplanation:
      'An entry written before you acted predicted your next investigation move inside the notebook.',
    observableEvidenceSummary:
      'Pre-logged fictional prediction entry observed or matched by player action.',
    matchRules: [
      {
        canonicalDeductionId: 'notebook:predicts-action',
        matchType: 'full',
        anyOfGroups: [['notebook_subject'], ['notebook_predicts_action']],
      },
      {
        canonicalDeductionId: 'notebook:predicts-action',
        matchType: 'full',
        anyOfGroups: [['notebook_predicts_action']],
      },
    ],
    supportingConcepts: ['notebook_subject'],
    disconfirmingConcepts: [],
    wrongBehaviorConcepts: [
      'notebook_repeating_entry',
      'notebook_changing_date',
    ],
    positiveExamples: [
      'The notebook has a prediction entry written before I acted.',
      'My investigation log already logged what I would do before I touched the lamp.',
      'A pre-timestamped note predicted my next action ahead of time.',
    ],
    negativeExamples: [
      'The date changed to 1994.',
      'The same line repeated three times.',
    ],
  },
];

export const KNOWLEDGE_BY_ANOMALY_ID: ReadonlyMap<
  string,
  AnomalyKnowledgeEntry
> = new Map(ANOMALY_KNOWLEDGE_BASE.map((entry) => [entry.anomalyId, entry]));
