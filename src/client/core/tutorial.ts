import { evaluateReportSemantics } from './semanticEvaluator.ts';

export type TutorialStepId =
  | 'move'
  | 'interact'
  | 'inspect'
  | 'camera'
  | 'notebook'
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
    desktopInstruction: 'Use WASD or Arrow keys to walk around.',
    touchInstruction: 'Drag the bottom-left joystick to walk around.',
  },
  {
    id: 'interact',
    index: 2,
    totalSteps: 7,
    title: 'Interact',
    desktopInstruction:
      'Walk up to something (Lamp, Wardrobe, Door, Bed) and press E or click it.',
    touchInstruction: 'Walk up to something and tap it or tap ACT.',
  },
  {
    id: 'inspect',
    index: 3,
    totalSteps: 7,
    title: 'Look Closely',
    desktopInstruction:
      'Walk to the Window, Clock, or Desk and press E to take a closer look.',
    touchInstruction:
      'Walk to the Window, Clock, or Desk and tap ACT for a closer look.',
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
    id: 'notebook',
    index: 5,
    totalSteps: 7,
    title: 'Notebook',
    desktopInstruction:
      'Press N or click NOTEBOOK (top-right) to view your saved notes.',
    touchInstruction: 'Tap NOTEBOOK (top-right) to view your saved notes.',
  },
  {
    id: 'report',
    index: 6,
    totalSteps: 7,
    title: 'Report',
    desktopInstruction:
      'Check the Window, press F or click REPORT, and write what looks wrong in your own words.',
    touchInstruction:
      'Check the Window, tap REPORT, and write what looks wrong in your own words.',
  },
  {
    id: 'submit',
    index: 7,
    totalSteps: 7,
    title: 'Finish',
    desktopInstruction:
      'Click SUBMIT (top-right) to finish the room and see how reports work.',
    touchInstruction:
      'Tap SUBMIT (top-right) to finish the room and see how reports work.',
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

  onNotebookOpened(): void {
    if (this.currentId() === 'notebook') {
      this.advance();
    }
  }

  onDraftRecorded(
    objectId: string,
    deductionId: string,
    reportText = ''
  ): void {
    if (this.currentId() !== 'report') return;
    if (objectId === 'window' && deductionId === 'window:upside-down') {
      this.advance();
      return;
    }
    if (
      (objectId === 'window' || objectId === 'room') &&
      reportText.trim().length > 0
    ) {
      const sem = evaluateReportSemantics({
        objectId,
        text: reportText,
      });
      if (sem.result.canonicalDeductionId === 'window:upside-down') {
        this.advance();
      }
    }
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
