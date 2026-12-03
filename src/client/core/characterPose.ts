export type PosePart = {
  readonly y: number;
  readonly rotation: number;
  readonly scaleY: number;
};
export type CharacterPose = {
  readonly leftLeg: PosePart;
  readonly rightLeg: PosePart;
  readonly leftArm: PosePart;
  readonly rightArm: PosePart;
  readonly torso: PosePart;
  readonly head: PosePart;
};
