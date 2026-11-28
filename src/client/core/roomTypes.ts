/**
 * Depth layers ordered back-to-front.
 * Entities on the `entity` layer add their ground-contact Y coordinate
 * so lower-Y (further back) entities render behind higher-Y (closer) entities.
 */
export type RenderLayer =
  'floor' | 'rug' | 'wall' | 'shadow' | 'entity' | 'foreground' | 'hud';

export type Rect = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type Point2D = {
  readonly x: number;
  readonly y: number;
};

export type Size2D = {
  readonly width: number;
  readonly height: number;
};

/**
 * Physical collision footprint on the ground plane, expressed relative to
 * the object's ground anchor `(groundPosition.x, groundPosition.y)`.
 */
export type PhysicalFootprint = {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly width: number;
  readonly height: number;
  readonly blocksLineOfSight?: boolean;
};

/**
 * Visual occlusion configuration for taller objects that can obscure the character.
 * `zone` is relative to the object's ground anchor `(groundPosition.x, groundPosition.y)`.
 */
export type OcclusionConfig = {
  readonly enabled: boolean;
  readonly fadedAlpha: number;
  readonly zone: {
    readonly offsetX: number;
    readonly offsetY: number;
    readonly width: number;
    readonly height: number;
  };
};

export type InteractionMetadata = {
  readonly interactable: boolean;
  readonly promptLabel: string;
  readonly inspectRange: number;
  readonly interactionPoints?: readonly Point2D[];
};

export type AnomalyCompatibility = {
  readonly compatible: boolean;
  readonly tags: readonly string[];
};

export type RoomObjectKind =
  | 'door'
  | 'window'
  | 'wall_clock'
  | 'mirror'
  | 'wardrobe'
  | 'bed'
  | 'bedside_table'
  | 'lamp'
  | 'desk'
  | 'chair'
  | 'television'
  | 'rug';

export type RoomObjectBaseState = {
  readonly variant?: string;
  readonly isOn?: boolean;
  readonly isOpen?: boolean;
  readonly tintOverride?: number;
  readonly extra?: Readonly<Record<string, string | number | boolean>>;
};

/**
 * Data-driven definition for any room prop, fixture, or furniture piece.
 * Visuals are anchored at bottom-center (`groundPosition`), separating visual
 * height from floor-plane collision footprints.
 */
export type RoomObjectDefinition = {
  readonly id: string;
  readonly kind: RoomObjectKind;
  readonly label: string;
  readonly layer: RenderLayer;
  readonly groundPosition: Point2D;
  readonly visualSize: {
    readonly width: number;
    readonly height: number;
    readonly elevation?: number;
  };
  readonly footprint: PhysicalFootprint | null;
  readonly depthOffset: number;
  readonly occlusion: OcclusionConfig | null;
  readonly baseState: RoomObjectBaseState;
  readonly interaction?: InteractionMetadata;
  readonly anomaly?: AnomalyCompatibility;
};

export type RoomDimensions = {
  readonly worldWidth: number;
  readonly worldHeight: number;
  readonly floorBounds: Rect;
  readonly backWallHeight: number;
  readonly wallThickness: number;
};

export type RoomDefinition = {
  readonly id: string;
  readonly name: string;
  readonly dimensions: RoomDimensions;
  readonly playerSpawn: Point2D;
  readonly objects: readonly RoomObjectDefinition[];
};
