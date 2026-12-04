export type TutorialStepId =
  | 'move'
  | 'interact'
  | 'inspect'
  | 'camera'
  | 'menu'
  | 'report'
  | 'submit'
  | 'done';

export type TutorialStepInfo = {
  readonly id: TutorialStepId;
  readonly index: number;
  readonly totalSteps: number;
  readonly title: string;
  readonly desktopInstruction: string;
  readonly touchInstruction: string;
};

const STEPS: readonly TutorialStepInfo[] = [
  {
    id: 'move',
    index: 1,
    totalSteps: 7,
    title: 'Move',
    desktopInstruction:
      'Walk with WASD or the arrow keys. In a daily room, Begin starts the clock.',
    touchInstruction:
      'Walk with the bottom-left joystick. In a daily room, Begin starts the clock.',
  },
  {
    id: 'interact',
    index: 2,
    totalSteps: 7,
    title: 'Interact',
    desktopInstruction:
      'Walk to the lamp, door or wardrobe. Press Space to use it.',
    touchInstruction: 'Walk to the lamp, door or wardrobe, then tap Interact.',
  },
  {
    id: 'inspect',
    index: 3,
    totalSteps: 7,
    title: 'Look Closely',
    desktopInstruction:
      'Walk to the window, clock or desk. Press Space to inspect it, then close the view.',
    touchInstruction:
      'Walk to the window, clock or desk. Tap Interact to inspect it, then close the view.',
  },
  {
    id: 'camera',
    index: 4,
    totalSteps: 7,
    title: 'Zoom',
    desktopInstruction:
      'Zoom in with the Mouse Wheel or + (top-right), then reset with 0, R, or FIT.',
    touchInstruction: 'Tap + (top-right) to zoom in, then tap FIT to reset.',
  },
  {
    id: 'menu',
    index: 5,
    totalSteps: 7,
    title: 'Menu',
    desktopInstruction: 'Open Menu to pause and review your reports.',
    touchInstruction: 'Tap Menu to pause and review your reports.',
  },
  {
    id: 'report',
    index: 6,
    totalSteps: 7,
    title: 'Report',
    desktopInstruction:
      'This room is normal. Open Menu > Reports > New report and write what you saw.',
    touchInstruction:
      'This room is normal. Tap Menu > Reports > New report and write what you saw.',
  },
  {
    id: 'submit',
    index: 7,
    totalSteps: 7,
    title: 'Finish',
    desktopInstruction:
      'In Menu > Reports, choose Nothing seems out of place, clear the practice report, then Submit reality.',
    touchInstruction:
      'In Menu > Reports, choose Nothing seems out of place, clear the practice report, then Submit reality.',
  },
];

/**
 * Pure step progression tracker for the optional interactive tutorial.
 * Kept strictly in session memory without persistence.
 */
export class TutorialController {
  private stepIndex = 0;
  private active = false;
  private zoomedInSeen = false;

  start(): void {
    this.active = true;
    this.stepIndex = 0;
    this.zoomedInSeen = false;
  }

  stop(): void {
    this.active = false;
  }

  isActive(): boolean {
    return this.active;
  }

  getCurrentStep(): TutorialStepInfo | null {
    if (!this.active) return null;
    return STEPS[this.stepIndex] ?? null;
  }

  isComplete(): boolean {
    return !this.active || this.stepIndex >= STEPS.length;
  }

  onPlayerMoved(distanceMoved: number): void {
    if (this.currentId() === 'move' && distanceMoved >= 36) {
      this.advance();
    }
  }

  onObjectInteracted(): void {
    if (this.currentId() === 'interact') {
      this.advance();
    }
  }

  onObjectInspected(): void {
    if (this.currentId() === 'inspect') {
      this.advance();
    }
  }

  onCameraZoomed(isInspectionZoom: boolean): void {
    if (this.currentId() !== 'camera') return;
    if (isInspectionZoom) {
      this.zoomedInSeen = true;
    } else if (this.zoomedInSeen) {
      this.advance();
    }
  }

  onMenuOpened(): void {
    if (this.currentId() === 'menu') {
      this.advance();
    }
  }

  onDraftRecorded(
    _objectId: string,
    _deductionId: string,
    reportText = ''
  ): void {
    if (this.currentId() !== 'report') return;
    if (reportText.trim().length > 0) this.advance();
  }

  onRealitySubmitted(): void {
    if (this.currentId() === 'submit') {
      this.stepIndex = STEPS.length;
      this.active = false;
    }
  }

  private currentId(): TutorialStepId | null {
    if (!this.active) return null;
    return STEPS[this.stepIndex]?.id ?? null;
  }

  private advance(): void {
    this.stepIndex = Math.min(STEPS.length, this.stepIndex + 1);
  }
}
