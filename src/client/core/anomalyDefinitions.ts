import type { AnomalyDefinition } from './anomalyTypes.ts';
import type { Point2D } from './roomTypes.ts';

export const PILLOW_NOTE_SEQUENCE: readonly string[] = [
  'You found it.',
  'You put it back.',
  'Not yet.',
  'Look again.',
];

export const CHAIR_WANDER_SPOTS: readonly Point2D[] = [
  { x: 368, y: 278 },
  { x: 472, y: 332 },
  { x: 298, y: 366 },
];

export const FICTIONAL_NOTEBOOK_TEXT =
  'I already checked behind the wardrobe twice. Stop turning around.';

export const ANOMALY_LIBRARY: readonly AnomalyDefinition[] = [
  {
    id: 'A01',
    internalName: 'The Other You',
    targetObjectIds: ['mirror'],
    primaryObjectId: 'mirror',
    categories: ['reactive', 'behavioural'],
    difficulty: 'intro',
    compatibleEnvironments: ['bedroom-01'],
    activation: {
      type: 'observation_zone',
      objectId: 'mirror',
      mode: 'dwell',
      dwellSeconds: 1.8,
    },
    requiredInteractions: 0,
    acceptableDeductionId: 'mirror:independent-reflection',
    conflictsWith: [],
    exclusiveGroups: ['mirror-reflection'],
    requiredInteractionTypes: ['mirror_dwell'],
    requiredRenderingFeatures: ['mirror-reflection'],
    expectedDiscoverySeconds: 20,
    reportBudgetCost: 1,
    allowedVariations: { activationDelays: [1.4, 1.8, 2.4] },
    symptomSummary: 'Reflection moves and acts independently of the character.',
  },
  {
    id: 'A02',
    internalName: "Yesterday's Seconds",
    targetObjectIds: ['clock'],
    primaryObjectId: 'clock',
    categories: ['temporal'],
    difficulty: 'intro',
    compatibleEnvironments: ['bedroom-01'],
    activation: { type: 'elapsed', seconds: 2.5 },
    requiredInteractions: 0,
    acceptableDeductionId: 'clock:running-backwards',
    conflictsWith: ['A12'],
    exclusiveGroups: ['clock-time'],
    requiredInteractionTypes: [],
    requiredRenderingFeatures: ['clock-hands'],
    expectedDiscoverySeconds: 18,
    reportBudgetCost: 1,
    allowedVariations: { activationDelays: [1.5, 2.5, 4.0] },
    symptomSummary: 'Clock hands run steadily backwards.',
  },
  {
    id: 'A03',
    internalName: 'Channel Zero',
    targetObjectIds: ['television'],
    primaryObjectId: 'television',
    categories: ['spatial', 'behavioural'],
    difficulty: 'standard',
    compatibleEnvironments: ['bedroom-01'],
    activation: {
      type: 'object_action',
      objectId: 'television',
      actionId: 'next_channel',
      minCount: 3,
    },
    requiredInteractions: 3,
    acceptableDeductionId: 'television:impossible-room',
    conflictsWith: [],
    exclusiveGroups: ['tv-feed', 'tv-requires-power'],
    requiredInteractionTypes: ['tv_power', 'tv_channel'],
    requiredRenderingFeatures: ['tv-channel'],
    expectedDiscoverySeconds: 32,
    reportBudgetCost: 1,
    symptomSummary:
      'Hidden fourth channel shows the bedroom with an unexplained second figure.',
  },
  {
    id: 'A04',
    internalName: 'The Wrong Shadow',
    targetObjectIds: ['lamp', 'chair'],
    primaryObjectId: 'lamp',
    categories: ['physical'],
    difficulty: 'intro',
    compatibleEnvironments: ['bedroom-01'],
    activation: { type: 'immediate' },
    requiredInteractions: 0,
    acceptableDeductionId: 'lamp:wrong-shadow',
    conflictsWith: ['A10', 'A12'],
    exclusiveGroups: ['lamp-lighting', 'chair-shadow'],
    requiredInteractionTypes: [],
    requiredRenderingFeatures: ['shadow-overlay'],
    expectedDiscoverySeconds: 16,
    reportBudgetCost: 1,
    symptomSummary:
      'Lit lamp causes a nearby object shadow to point directly toward the light source.',
  },
  {
    id: 'A05',
    internalName: 'Infinite Storage',
    targetObjectIds: ['wardrobe'],
    primaryObjectId: 'wardrobe',
    categories: ['spatial', 'physical'],
    difficulty: 'intro',
    compatibleEnvironments: ['bedroom-01'],
    activation: {
      type: 'object_action',
      objectId: 'wardrobe',
      actionId: 'primary',
      minCount: 1,
    },
    requiredInteractions: 1,
    acceptableDeductionId: 'wardrobe:nested-copies',
    conflictsWith: ['A12'],
    exclusiveGroups: ['wardrobe-interior'],
    requiredInteractionTypes: ['wardrobe_open'],
    requiredRenderingFeatures: ['wardrobe-interior'],
    expectedDiscoverySeconds: 18,
    reportBudgetCost: 1,
    symptomSummary:
      'Opening the wardrobe reveals nested miniature wardrobes inside.',
  },
  {
    id: 'A06',
    internalName: 'Nowhere Else',
    targetObjectIds: ['door'],
    primaryObjectId: 'door',
    categories: ['spatial'],
    difficulty: 'intro',
    compatibleEnvironments: ['bedroom-01'],
    activation: {
      type: 'object_action',
      objectId: 'door',
      actionId: 'primary',
      minCount: 1,
    },
    requiredInteractions: 1,
    acceptableDeductionId: 'door:loops-to-room',
    conflictsWith: [],
    exclusiveGroups: ['door-view'],
    requiredInteractionTypes: ['door_open'],
    requiredRenderingFeatures: ['door-view'],
    expectedDiscoverySeconds: 18,
    reportBudgetCost: 1,
    symptomSummary: 'Opening the doorway reveals the bedroom itself.',
  },
  {
    id: 'A07',
    internalName: 'An Inverted World',
    targetObjectIds: ['window'],
    primaryObjectId: 'window',
    categories: ['spatial', 'physical'],
    difficulty: 'intro',
    compatibleEnvironments: ['bedroom-01'],
    activation: { type: 'immediate' },
    requiredInteractions: 0,
    acceptableDeductionId: 'window:upside-down',
    conflictsWith: [],
    exclusiveGroups: ['window-view'],
    requiredInteractionTypes: [],
    requiredRenderingFeatures: ['window-view'],
    expectedDiscoverySeconds: 14,
    reportBudgetCost: 1,
    symptomSummary: 'Exterior landscape outside the window is upside down.',
  },
  {
    id: 'A08',
    internalName: 'Under the Pillow',
    targetObjectIds: ['bed'],
    primaryObjectId: 'bed',
    categories: ['reactive', 'meta'],
    difficulty: 'standard',
    compatibleEnvironments: ['bedroom-01'],
    activation: {
      type: 'object_action',
      objectId: 'bed',
      actionId: 'primary',
      minCount: 1,
    },
    requiredInteractions: 3,
    acceptableDeductionId: 'bed:changing-pillow-note',
    conflictsWith: [],
    exclusiveGroups: ['bed-pillow-content'],
    requiredInteractionTypes: ['pillow_lift'],
    requiredRenderingFeatures: ['pillow-note'],
    expectedDiscoverySeconds: 30,
    reportBudgetCost: 1,
    symptomSummary:
      'A handwritten note under the pillow alters its text across lift-and-replace cycles.',
  },
  {
    id: 'A09',
    internalName: "Don't Look Away",
    targetObjectIds: ['desk'],
    primaryObjectId: 'desk',
    categories: ['reactive', 'physical'],
    difficulty: 'subtle',
    compatibleEnvironments: ['bedroom-01'],
    activation: {
      type: 'look_away',
      objectId: 'desk',
      durationSeconds: 2.0,
    },
    requiredInteractions: 0,
    acceptableDeductionId: 'desk:rearranges-unobserved',
    conflictsWith: [],
    exclusiveGroups: ['desk-surface'],
    requiredInteractionTypes: [],
    requiredRenderingFeatures: ['desk-arrangement'],
    expectedDiscoverySeconds: 36,
    reportBudgetCost: 1,
    allowedVariations: { activationDelays: [1.8, 2.2, 3.0] },
    symptomSummary: 'Desk notebook and mug rearrange when unobserved.',
  },
  {
    id: 'A10',
    internalName: 'The Wandering Chair',
    targetObjectIds: ['chair'],
    primaryObjectId: 'chair',
    categories: ['reactive', 'physical'],
    difficulty: 'standard',
    compatibleEnvironments: ['bedroom-01'],
    activation: {
      type: 'look_away',
      objectId: 'chair',
      durationSeconds: 2.8,
    },
    requiredInteractions: 0,
    acceptableDeductionId: 'chair:relocates-unobserved',
    conflictsWith: ['A04'],
    exclusiveGroups: ['chair-behavior'],
    requiredInteractionTypes: [],
    requiredRenderingFeatures: ['chair-position'],
    expectedDiscoverySeconds: 32,
    reportBudgetCost: 1,
    allowedVariations: { activationDelays: [2.2, 2.8, 3.5] },
    symptomSummary: 'Desk chair moves to new floor positions when unobserved.',
  },
  {
    id: 'A11',
    internalName: "Someone Else's Notes",
    targetObjectIds: ['notebook'],
    primaryObjectId: 'notebook',
    categories: ['meta', 'reactive'],
    difficulty: 'subtle',
    compatibleEnvironments: ['bedroom-01'],
    activation: { type: 'elapsed', seconds: 8.0 },
    requiredInteractions: 0,
    acceptableDeductionId: 'notebook:unexplained-entry',
    conflictsWith: [],
    exclusiveGroups: ['notebook-fictional-entry'],
    requiredInteractionTypes: ['notebook_open'],
    requiredRenderingFeatures: ['notebook-log'],
    expectedDiscoverySeconds: 38,
    reportBudgetCost: 1,
    allowedVariations: {
      activationDelays: [6.0, 8.0, 12.0],
      variants: [
        'I already checked behind the wardrobe twice. Stop turning around.',
        'The chair was never facing the desk when I came in.',
        'Someone else left the door ajar before 10:10.',
      ],
    },
    symptomSummary:
      'Investigation notebook contains an unexplained fictional entry.',
  },
  {
    id: 'A12',
    internalName: 'Time Infection',
    targetObjectIds: ['clock', 'lamp', 'wardrobe'],
    primaryObjectId: 'clock',
    linkedObjectIds: ['lamp', 'wardrobe'],
    categories: ['compound', 'temporal', 'reactive'],
    difficulty: 'standard',
    compatibleEnvironments: ['bedroom-01'],
    activation: { type: 'elapsed', seconds: 2.0 },
    requiredInteractions: 1,
    acceptableDeductionId: 'compound:time-infection',
    requiresLinkedObject: true,
    conflictsWith: ['A02', 'A04', 'A05'],
    exclusiveGroups: ['clock-time', 'lamp-state', 'wardrobe-state'],
    requiredInteractionTypes: ['lamp_toggle', 'wardrobe_open'],
    requiredRenderingFeatures: ['clock-hands'],
    expectedDiscoverySeconds: 35,
    reportBudgetCost: 1,
    compoundGroup: 'temporal-causal',
    allowedVariations: { activationDelays: [1.5, 2.0, 3.0] },
    symptomSummary:
      'Backwards clock is linked to lamp/wardrobe actions undoing themselves.',
  },
];

/**
 * Registry indexing all anomaly definitions by ID.
 */
export class AnomalyRegistry {
  private readonly byId = new Map<string, AnomalyDefinition>();

  constructor(definitions: readonly AnomalyDefinition[] = ANOMALY_LIBRARY) {
    for (const def of definitions) {
      if (this.byId.has(def.id)) {
        throw new Error(`Duplicate anomaly definition id: ${def.id}`);
      }
      this.byId.set(def.id, def);
    }
  }

  get(id: string): AnomalyDefinition | undefined {
    return this.byId.get(id);
  }

  getAll(): readonly AnomalyDefinition[] {
    return [...this.byId.values()];
  }

  has(id: string): boolean {
    return this.byId.has(id);
  }
}

export const DEFAULT_ANOMALY_REGISTRY = new AnomalyRegistry();
