import * as Phaser from 'phaser';
import {
  PLAUSIBLE_DEDUCTIONS_BY_OBJECT,
  REPORTABLE_OBJECTS,
  type DeductionChoice,
  type DeductionSubmission,
  type DeductionValidationResult,
} from '../core/deduction.ts';
import { computeRenderDepth } from '../core/depthSorting.ts';
import { PALETTE } from '../core/palette.ts';

export type ReportModalMode = 'draft' | 'immediate';

export type ReportModalSubmitOutcome = {
  readonly accepted: boolean;
  readonly feedbackMessage: string;
  readonly tone?: 'neutral' | 'success' | 'warning' | 'error';
  readonly validation?: DeductionValidationResult;
};

export type ReportModalCallbacks = {
  readonly onSubmit: (
    submission: DeductionSubmission,
    editingDraftId: string | null
  ) => ReportModalSubmitOutcome;
  readonly onOpenReview?: () => void;
  readonly onClose: () => void;
};

type ChoiceRow = {
  readonly bg: Phaser.GameObjects.Rectangle;
  readonly text: Phaser.GameObjects.Text;
  choice: DeductionChoice | null;
};

const LINKABLE_OBJECTS: readonly {
  readonly id: string;
  readonly label: string;
}[] = [
  { id: 'lamp', label: 'Table Lamp' },
  { id: 'wardrobe', label: 'Tall Wardrobe' },
  { id: 'clock', label: 'Wall Clock' },
];

/**
 * Structured anomaly reporting & draft deduction modal.
 * Supports neutral draft saving/editing in standard investigations and immediate
 * validation feedback in explicit practice/developer modes.
 */
export class ReportModal {
  readonly objects: Phaser.GameObjects.GameObject[] = [];

  private readonly backdrop: Phaser.GameObjects.Rectangle;
  private readonly panel: Phaser.GameObjects.Container;
  private readonly panelBg: Phaser.GameObjects.Rectangle;
  private readonly titleText: Phaser.GameObjects.Text;
  private readonly closeTopBg: Phaser.GameObjects.Rectangle;
  private readonly closeTopText: Phaser.GameObjects.Text;

  private readonly objPrevBg: Phaser.GameObjects.Rectangle;
  private readonly objPrevText: Phaser.GameObjects.Text;
  private readonly objLabelText: Phaser.GameObjects.Text;
  private readonly objNextBg: Phaser.GameObjects.Rectangle;
  private readonly objNextText: Phaser.GameObjects.Text;

  private readonly choiceRows: ChoiceRow[] = [];

  private readonly linkPrevBg: Phaser.GameObjects.Rectangle;
  private readonly linkPrevText: Phaser.GameObjects.Text;
  private readonly linkLabelText: Phaser.GameObjects.Text;
  private readonly linkNextBg: Phaser.GameObjects.Rectangle;
  private readonly linkNextText: Phaser.GameObjects.Text;

  private readonly feedbackText: Phaser.GameObjects.Text;
  private readonly submitBg: Phaser.GameObjects.Rectangle;
  private readonly submitText: Phaser.GameObjects.Text;
  private readonly reviewBtnBg: Phaser.GameObjects.Rectangle;
  private readonly reviewBtnText: Phaser.GameObjects.Text;
  private readonly closeBottomBg: Phaser.GameObjects.Rectangle;
  private readonly closeBottomText: Phaser.GameObjects.Text;

  private openFlag = false;
  private mode: ReportModalMode = 'draft';
  private editingDraftId: string | null = null;
  private objectIndex = 0;
  private selectedChoiceIndex = 0;
  private linkIndex = 0;

  constructor(scene: Phaser.Scene, callbacks: ReportModalCallbacks) {
    const depth = computeRenderDepth('hud', 0, 86);

    this.backdrop = scene.add
      .rectangle(0, 0, scene.scale.width, scene.scale.height, 0x101318, 0.48)
      .setOrigin(0, 0)
      .setDepth(depth)
      .setInteractive();
    this.backdrop.on('pointerdown', () => callbacks.onClose());

    this.panel = scene.add.container(0, 0).setDepth(depth + 1);
    this.panelBg = scene.add
      .rectangle(0, 0, 340, 384, PALETTE.hudPanel, 0.97)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.85)
      .setInteractive();

    this.titleText = scene.add
      .text(-152, -170, 'RECORD DEDUCTION', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: PALETTE.hudText,
      })
      .setOrigin(0, 0.5);

    this.closeTopBg = scene.add
      .rectangle(148, -170, 30, 26, PALETTE.darkDetail, 0.7)
      .setOrigin(0.5, 0.5)
      .setInteractive({ useHandCursor: true });
    this.closeTopText = scene.add
      .text(148, -170, '✕', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '13px',
        color: PALETTE.hudText,
      })
      .setOrigin(0.5, 0.5);
    this.closeTopBg.on('pointerdown', () => callbacks.onClose());

    // Object selector row
    this.objPrevBg = scene.add
      .rectangle(-136, -132, 34, 28, PALETTE.darkDetail, 0.85)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.65)
      .setInteractive({ useHandCursor: true });
    this.objPrevText = scene.add
      .text(-136, -132, '◀', { fontSize: '11px', color: PALETTE.hudText })
      .setOrigin(0.5, 0.5);
    this.objPrevBg.on('pointerdown', () => this.cycleObject(-1));

    this.objLabelText = scene.add
      .text(0, -132, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#e6cfa0',
      })
      .setOrigin(0.5, 0.5);

    this.objNextBg = scene.add
      .rectangle(136, -132, 34, 28, PALETTE.darkDetail, 0.85)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.65)
      .setInteractive({ useHandCursor: true });
    this.objNextText = scene.add
      .text(136, -132, '▶', { fontSize: '11px', color: PALETTE.hudText })
      .setOrigin(0.5, 0.5);
    this.objNextBg.on('pointerdown', () => this.cycleObject(1));

    this.panel.add([
      this.panelBg,
      this.titleText,
      this.closeTopBg,
      this.closeTopText,
      this.objPrevBg,
      this.objPrevText,
      this.objLabelText,
      this.objNextBg,
      this.objNextText,
    ]);

    for (let i = 0; i < 3; i += 1) {
      const y = -70 + i * 52;
      const bg = scene.add
        .rectangle(0, y, 306, 44, 0x262b33, 0.92)
        .setOrigin(0.5, 0.5)
        .setStrokeStyle(1, PALETTE.hudBorder, 0.55)
        .setInteractive({ useHandCursor: true });
      const text = scene.add
        .text(-144, y, '', {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '11px',
          color: PALETTE.hudText,
          wordWrap: { width: 286 },
          lineSpacing: 2,
        })
        .setOrigin(0, 0.5);

      const row: ChoiceRow = { bg, text, choice: null };
      bg.on('pointerdown', () => {
        if (row.choice !== null) {
          this.selectedChoiceIndex = i;
          this.feedbackText.setText('');
          this.refreshView();
        }
      });

      this.choiceRows.push(row);
      this.panel.add([bg, text]);
    }

    const linkY = 74;
    this.linkPrevBg = scene.add
      .rectangle(-136, linkY, 34, 26, PALETTE.darkDetail, 0.85)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.65)
      .setInteractive({ useHandCursor: true });
    this.linkPrevText = scene.add
      .text(-136, linkY, '◀', { fontSize: '10px', color: PALETTE.hudText })
      .setOrigin(0.5, 0.5);
    this.linkPrevBg.on('pointerdown', () => this.cycleLinked(-1));

    this.linkLabelText = scene.add
      .text(0, linkY, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        color: PALETTE.hudMuted,
      })
      .setOrigin(0.5, 0.5);

    this.linkNextBg = scene.add
      .rectangle(136, linkY, 34, 26, PALETTE.darkDetail, 0.85)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.65)
      .setInteractive({ useHandCursor: true });
    this.linkNextText = scene.add
      .text(136, linkY, '▶', { fontSize: '10px', color: PALETTE.hudText })
      .setOrigin(0.5, 0.5);
    this.linkNextBg.on('pointerdown', () => this.cycleLinked(1));

    this.feedbackText = scene.add
      .text(0, 108, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        color: '#e6cfa0',
        wordWrap: { width: 304 },
        align: 'center',
      })
      .setOrigin(0.5, 0.5);

    this.submitBg = scene.add
      .rectangle(-90, 154, 128, 34, 0x2c323a, 0.95)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.playerAccent, 0.9)
      .setInteractive({ useHandCursor: true });
    this.submitText = scene.add
      .text(-90, 154, 'Save Draft', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11.5px',
        fontStyle: 'bold',
        color: '#e6cfa0',
      })
      .setOrigin(0.5, 0.5);

    this.submitBg.on('pointerdown', () => {
      const obj = REPORTABLE_OBJECTS[this.objectIndex];
      const choice = this.choiceRows[this.selectedChoiceIndex]?.choice;
      if (obj === undefined || choice === undefined || choice === null) return;

      const linked = choice.supportsLinkedObject
        ? LINKABLE_OBJECTS[this.linkIndex]?.id
        : undefined;

      const outcome = callbacks.onSubmit(
        {
          objectId: obj.objectId,
          deductionId: choice.id,
          ...(linked !== undefined ? { linkedObjectId: linked } : {}),
        },
        this.editingDraftId
      );

      this.feedbackText.setText(outcome.feedbackMessage);
      if (outcome.tone === 'success') {
        this.feedbackText.setColor('#8fd694');
      } else if (outcome.tone === 'error') {
        this.feedbackText.setColor('#e8998d');
      } else {
        this.feedbackText.setColor('#e6cfa0');
      }
    });

    this.reviewBtnBg = scene.add
      .rectangle(28, 154, 96, 34, 0x252b34, 0.92)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.7)
      .setInteractive({ useHandCursor: true });
    this.reviewBtnText = scene.add
      .text(28, 154, 'Submit Reality', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '10.5px',
        color: PALETTE.hudText,
      })
      .setOrigin(0.5, 0.5);
    this.reviewBtnBg.on('pointerdown', () => callbacks.onOpenReview?.());

    this.closeBottomBg = scene.add
      .rectangle(118, 154, 72, 34, PALETTE.darkDetail, 0.85)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.7)
      .setInteractive({ useHandCursor: true });
    this.closeBottomText = scene.add
      .text(118, 154, 'Close', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11.5px',
        color: PALETTE.hudMuted,
      })
      .setOrigin(0.5, 0.5);
    this.closeBottomBg.on('pointerdown', () => callbacks.onClose());

    this.panel.add([
      this.linkPrevBg,
      this.linkPrevText,
      this.linkLabelText,
      this.linkNextBg,
      this.linkNextText,
      this.feedbackText,
      this.submitBg,
      this.submitText,
      this.reviewBtnBg,
      this.reviewBtnText,
      this.closeBottomBg,
      this.closeBottomText,
    ]);

    this.objects.push(this.backdrop, this.panel);
    this.setVisible(false);
    this.layout(scene.scale.width, scene.scale.height);
  }

  isOpen(): boolean {
    return this.openFlag;
  }

  open(options?: {
    readonly initialObjectId?: string;
    readonly mode?: ReportModalMode;
    readonly editingDraft?: {
      readonly id: string;
      readonly objectId: string;
      readonly deductionId: string;
      readonly linkedObjectId?: string;
    };
  }): void {
    this.openFlag = true;
    this.mode = options?.mode ?? 'draft';
    this.editingDraftId = options?.editingDraft?.id ?? null;
    this.selectedChoiceIndex = 0;
    this.linkIndex = 0;
    this.feedbackText.setText('');

    const targetObjId =
      options?.editingDraft?.objectId ?? options?.initialObjectId;
    if (targetObjId !== undefined) {
      const idx = REPORTABLE_OBJECTS.findIndex(
        (o) => o.objectId === targetObjId
      );
      if (idx >= 0) {
        this.objectIndex = idx;
      }
    }

    if (options?.editingDraft !== undefined) {
      const choices = PLAUSIBLE_DEDUCTIONS_BY_OBJECT[targetObjId ?? ''] ?? [];
      const cIdx = choices.findIndex(
        (c) => c.id === options.editingDraft?.deductionId
      );
      if (cIdx >= 0) {
        this.selectedChoiceIndex = cIdx;
      }
      if (options.editingDraft.linkedObjectId !== undefined) {
        const lIdx = LINKABLE_OBJECTS.findIndex(
          (l) => l.id === options.editingDraft?.linkedObjectId
        );
        if (lIdx >= 0) {
          this.linkIndex = lIdx;
        }
      }
    }

    this.titleText.setText(
      this.editingDraftId !== null
        ? 'EDIT DEDUCTION'
        : this.mode === 'immediate'
          ? 'REPORT ANOMALY'
          : 'RECORD DEDUCTION'
    );
    this.submitText.setText(
      this.editingDraftId !== null
        ? 'Update Draft'
        : this.mode === 'immediate'
          ? 'Submit Deduction'
          : 'Save Deduction'
    );

    const showReview = this.mode === 'draft';
    this.reviewBtnBg.setVisible(showReview);
    this.reviewBtnText.setVisible(showReview);

    this.setVisible(true);
    this.refreshView();
  }

  close(): void {
    this.openFlag = false;
    this.editingDraftId = null;
    this.setVisible(false);
  }

  layout(viewportWidth: number, viewportHeight: number): void {
    this.backdrop.setSize(viewportWidth, viewportHeight);
    const scale = Math.min(
      1,
      (viewportWidth - 20) / 340,
      (viewportHeight - 20) / 384
    );
    this.panel.setPosition(viewportWidth / 2, viewportHeight / 2);
    this.panel.setScale(scale);
  }

  destroy(): void {
    this.backdrop.destroy();
    this.panel.destroy();
  }

  private cycleObject(delta: number): void {
    const len = REPORTABLE_OBJECTS.length;
    this.objectIndex = (this.objectIndex + delta + len) % len;
    this.selectedChoiceIndex = 0;
    this.feedbackText.setText('');
    this.refreshView();
  }

  private cycleLinked(delta: number): void {
    const len = LINKABLE_OBJECTS.length;
    this.linkIndex = (this.linkIndex + delta + len) % len;
    this.feedbackText.setText('');
    this.refreshView();
  }

  private refreshView(): void {
    const obj = REPORTABLE_OBJECTS[this.objectIndex] ?? REPORTABLE_OBJECTS[0];
    if (obj === undefined) return;

    this.objLabelText.setText(obj.label);
    const choices = PLAUSIBLE_DEDUCTIONS_BY_OBJECT[obj.objectId] ?? [];

    for (let i = 0; i < this.choiceRows.length; i += 1) {
      const row = this.choiceRows[i];
      const choice = choices[i];
      if (row === undefined) continue;

      if (choice === undefined) {
        row.choice = null;
        row.bg.setVisible(false);
        row.text.setVisible(false);
        continue;
      }

      row.choice = choice;
      const isSelected = i === this.selectedChoiceIndex;
      row.bg.setVisible(true);
      row.text.setVisible(true);
      row.text.setText(choice.label);
      row.bg.setFillStyle(isSelected ? 0x2f3742 : 0x242931, 0.96);
      row.bg.setStrokeStyle(
        isSelected ? 1.5 : 1,
        isSelected ? PALETTE.playerAccent : PALETTE.hudBorder,
        isSelected ? 0.95 : 0.45
      );
    }

    const activeChoice = choices[this.selectedChoiceIndex];
    const showLink = Boolean(activeChoice?.supportsLinkedObject);
    this.linkPrevBg.setVisible(showLink);
    this.linkPrevText.setVisible(showLink);
    this.linkLabelText.setVisible(showLink);
    this.linkNextBg.setVisible(showLink);
    this.linkNextText.setVisible(showLink);

    if (showLink) {
      const linked = LINKABLE_OBJECTS[this.linkIndex] ?? LINKABLE_OBJECTS[0];
      this.linkLabelText.setText(
        `Connected Object: ${linked?.label ?? 'None'}`
      );
    }
  }

  private setVisible(visible: boolean): void {
    this.backdrop.setVisible(visible);
    this.panel.setVisible(visible);
  }
}
