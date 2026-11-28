import * as Phaser from 'phaser';
import {
  getDeductionChoiceLabel,
  getReportableObjectLabel,
} from '../core/deduction.ts';
import { computeRenderDepth } from '../core/depthSorting.ts';
import { PALETTE } from '../core/palette.ts';
import type { DraftDeduction } from '../core/sessionTypes.ts';

export type SubmitRealityCallbacks = {
  readonly onEditDraft: (draft: DraftDeduction) => void;
  readonly onRemoveDraft: (draftId: string) => void;
  readonly onToggleStable: (declared: boolean, clearDrafts: boolean) => void;
  readonly onOpenAddDeduction: () => void;
  readonly onConfirmSubmit: () => void;
  readonly onClose: () => void;
};

type DraftRowView = {
  readonly bg: Phaser.GameObjects.Rectangle;
  readonly labelText: Phaser.GameObjects.Text;
  readonly editBg: Phaser.GameObjects.Rectangle;
  readonly editText: Phaser.GameObjects.Text;
  readonly delBg: Phaser.GameObjects.Rectangle;
  readonly delText: Phaser.GameObjects.Text;
  draft: DraftDeduction | null;
};

function formatCountdown(seconds: number | null): string {
  if (seconds === null) return 'UNTIMED';
  const clamped = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Compact mobile-friendly review & submission interface for the current reality.
 * Displays saved drafts, Edit/Remove controls, explicit mutually-exclusive
 * "Reality appears stable." toggle, and live remaining time.
 */
export class SubmitRealityModal {
  readonly objects: Phaser.GameObjects.GameObject[] = [];

  private readonly backdrop: Phaser.GameObjects.Rectangle;
  private readonly panel: Phaser.GameObjects.Container;
  private readonly titleText: Phaser.GameObjects.Text;
  private readonly timerText: Phaser.GameObjects.Text;
  private readonly closeTopBg: Phaser.GameObjects.Rectangle;
  private readonly closeTopText: Phaser.GameObjects.Text;
  private readonly emptyText: Phaser.GameObjects.Text;
  private readonly draftRows: DraftRowView[] = [];
  private readonly stableBg: Phaser.GameObjects.Rectangle;
  private readonly stableText: Phaser.GameObjects.Text;
  private readonly addBtnBg: Phaser.GameObjects.Rectangle;
  private readonly addBtnText: Phaser.GameObjects.Text;
  private readonly noteText: Phaser.GameObjects.Text;
  private readonly confirmText: Phaser.GameObjects.Text;
  private readonly backBg: Phaser.GameObjects.Rectangle;
  private readonly backText: Phaser.GameObjects.Text;

  private openFlag = false;
  private finalizingLocked = false;
  private currentDrafts: readonly DraftDeduction[] = [];
  private currentMaxDrafts = 3;
  private currentDeclaredStable = false;
  private pendingClearConfirm = false;

  constructor(scene: Phaser.Scene, callbacks: SubmitRealityCallbacks) {
    const depth = computeRenderDepth('hud', 0, 88);

    this.backdrop = scene.add
      .rectangle(0, 0, scene.scale.width, scene.scale.height, 0x0e1116, 0.56)
      .setOrigin(0, 0)
      .setDepth(depth)
      .setInteractive();
    this.backdrop.on('pointerdown', () => {
      if (!this.finalizingLocked) {
        callbacks.onClose();
      }
    });

    this.panel = scene.add.container(0, 0).setDepth(depth + 1);
    const panelBg = scene.add
      .rectangle(0, 0, 348, 392, PALETTE.hudPanel, 0.97)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.85)
      .setInteractive();

    this.titleText = scene.add
      .text(-156, -172, 'FINALISE DEDUCTIONS', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: PALETTE.hudText,
      })
      .setOrigin(0, 0.5);

    this.timerText = scene.add
      .text(120, -172, '01:30', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#e6cfa0',
      })
      .setOrigin(1, 0.5);

    this.closeTopBg = scene.add
      .rectangle(150, -172, 28, 24, PALETTE.darkDetail, 0.75)
      .setOrigin(0.5, 0.5)
      .setInteractive({ useHandCursor: true });
    this.closeTopText = scene.add
      .text(150, -172, '✕', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '13px',
        color: PALETTE.hudText,
      })
      .setOrigin(0.5, 0.5);
    this.closeTopBg.on('pointerdown', () => {
      if (!this.finalizingLocked) {
        callbacks.onClose();
      }
    });

    this.emptyText = scene.add
      .text(
        0,
        -64,
        'No deductions recorded yet.\nRecord an observation or declare the room stable below.',
        {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '11.5px',
          color: PALETTE.hudMuted,
          align: 'center',
          lineSpacing: 4,
        }
      )
      .setOrigin(0.5, 0.5);

    this.panel.add([
      panelBg,
      this.titleText,
      this.timerText,
      this.closeTopBg,
      this.closeTopText,
      this.emptyText,
    ]);

    for (let i = 0; i < 3; i += 1) {
      const y = -114 + i * 52;
      const bg = scene.add
        .rectangle(-28, y, 256, 44, 0x242931, 0.94)
        .setOrigin(0.5, 0.5)
        .setStrokeStyle(1, PALETTE.hudBorder, 0.55);
      const labelText = scene.add
        .text(-148, y, '', {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '10.5px',
          color: '#e6e4de',
          wordWrap: { width: 242 },
          lineSpacing: 2,
        })
        .setOrigin(0, 0.5);

      const editBg = scene.add
        .rectangle(118, y, 30, 44, 0x2c323a, 0.92)
        .setOrigin(0.5, 0.5)
        .setStrokeStyle(1, PALETTE.playerAccent, 0.65)
        .setInteractive({ useHandCursor: true });
      const editText = scene.add
        .text(118, y, '✎', {
          fontSize: '12px',
          color: '#e6cfa0',
        })
        .setOrigin(0.5, 0.5);

      const delBg = scene.add
        .rectangle(150, y, 28, 44, 0x2c323a, 0.92)
        .setOrigin(0.5, 0.5)
        .setStrokeStyle(1, PALETTE.hudBorder, 0.55)
        .setInteractive({ useHandCursor: true });
      const delText = scene.add
        .text(150, y, '×', {
          fontSize: '14px',
          color: PALETTE.hudMuted,
        })
        .setOrigin(0.5, 0.5);

      const row: DraftRowView = {
        bg,
        labelText,
        editBg,
        editText,
        delBg,
        delText,
        draft: null,
      };
      editBg.on('pointerdown', () => {
        if (row.draft !== null) {
          this.pendingClearConfirm = false;
          callbacks.onEditDraft(row.draft);
        }
      });
      delBg.on('pointerdown', () => {
        if (row.draft !== null) {
          this.pendingClearConfirm = false;
          callbacks.onRemoveDraft(row.draft.id);
        }
      });

      this.draftRows.push(row);
      this.panel.add([bg, labelText, editBg, editText, delBg, delText]);
    }

    // Add Deduction row
    this.addBtnBg = scene.add
      .rectangle(0, 44, 312, 30, 0x262c35, 0.92)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.65)
      .setInteractive({ useHandCursor: true });
    this.addBtnText = scene.add
      .text(0, 44, '+ Record Anomaly Deduction', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11.5px',
        color: PALETTE.hudText,
      })
      .setOrigin(0.5, 0.5);
    this.addBtnBg.on('pointerdown', () => {
      if (this.currentDrafts.length < this.currentMaxDrafts) {
        this.pendingClearConfirm = false;
        callbacks.onOpenAddDeduction();
      }
    });

    // Explicit mutually-exclusive stable reality toggle
    this.stableBg = scene.add
      .rectangle(0, 86, 312, 38, 0x212730, 0.94)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.6)
      .setInteractive({ useHandCursor: true });
    this.stableText = scene.add
      .text(0, 86, '☐  Nothing seems out of place.', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12px',
        color: PALETTE.hudText,
      })
      .setOrigin(0.5, 0.5);
    this.stableBg.on('pointerdown', () => {
      if (this.currentDeclaredStable) {
        this.pendingClearConfirm = false;
        callbacks.onToggleStable(false, false);
        return;
      }

      if (this.currentDrafts.length > 0 && !this.pendingClearConfirm) {
        this.pendingClearConfirm = true;
        this.refreshState();
        return;
      }

      this.pendingClearConfirm = false;
      callbacks.onToggleStable(true, true);
    });

    this.noteText = scene.add
      .text(0, 122, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '10.5px',
        color: PALETTE.hudMuted,
        wordWrap: { width: 308 },
        align: 'center',
      })
      .setOrigin(0.5, 0.5);

    const confirmBg = scene.add
      .rectangle(-58, 162, 196, 36, 0x333b47, 0.96)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.playerAccent, 0.95)
      .setInteractive({ useHandCursor: true });
    this.confirmText = scene.add
      .text(-58, 162, 'Submit & Continue', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#e6cfa0',
      })
      .setOrigin(0.5, 0.5);
    confirmBg.on('pointerdown', () => {
      this.pendingClearConfirm = false;
      callbacks.onConfirmSubmit();
    });

    this.backBg = scene.add
      .rectangle(104, 162, 104, 36, PALETTE.darkDetail, 0.9)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.65)
      .setInteractive({ useHandCursor: true });
    this.backText = scene.add
      .text(104, 162, 'Keep Looking', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11.5px',
        color: PALETTE.hudMuted,
      })
      .setOrigin(0.5, 0.5);
    this.backBg.on('pointerdown', () => {
      if (!this.finalizingLocked) {
        callbacks.onClose();
      }
    });

    this.panel.add([
      this.addBtnBg,
      this.addBtnText,
      this.stableBg,
      this.stableText,
      this.noteText,
      confirmBg,
      this.confirmText,
      this.backBg,
      this.backText,
    ]);

    this.objects.push(this.backdrop, this.panel);
    this.close();
    this.layout(scene.scale.width, scene.scale.height);
  }

  isOpen(): boolean {
    return this.openFlag;
  }

  open(params: {
    readonly title: string;
    readonly remainingSeconds: number | null;
    readonly drafts: readonly DraftDeduction[];
    readonly maxDrafts: number;
    readonly declaredStable: boolean;
    readonly finalizingLocked?: boolean;
  }): void {
    this.openFlag = true;
    this.pendingClearConfirm = false;
    this.backdrop.setVisible(true);
    this.panel.setVisible(true);
    this.update(params);
  }

  update(params: {
    readonly title: string;
    readonly remainingSeconds: number | null;
    readonly drafts: readonly DraftDeduction[];
    readonly maxDrafts: number;
    readonly declaredStable: boolean;
    readonly finalizingLocked?: boolean;
  }): void {
    this.finalizingLocked = params.finalizingLocked ?? false;
    this.titleText.setText(params.title);
    this.currentDrafts = params.drafts;
    this.currentMaxDrafts = params.maxDrafts;
    this.currentDeclaredStable = params.declaredStable;
    this.closeTopBg.setVisible(!this.finalizingLocked);
    this.closeTopText.setVisible(!this.finalizingLocked);
    this.backBg.setVisible(!this.finalizingLocked);
    this.backText.setVisible(!this.finalizingLocked);
    this.updateTimer(params.remainingSeconds);
    this.refreshState();
  }

  updateTimer(remainingSeconds: number | null): void {
    if (!this.openFlag) return;
    this.timerText.setText(formatCountdown(remainingSeconds));
    if (remainingSeconds !== null && remainingSeconds <= 10) {
      this.timerText.setColor('#e8998d');
    } else if (remainingSeconds !== null && remainingSeconds <= 20) {
      this.timerText.setColor('#e6cfa0');
    } else {
      this.timerText.setColor(PALETTE.hudText);
    }
  }

  close(): void {
    this.openFlag = false;
    this.pendingClearConfirm = false;
    this.backdrop.setVisible(false);
    this.panel.setVisible(false);
  }

  layout(viewportWidth: number, viewportHeight: number): void {
    this.backdrop.setSize(viewportWidth, viewportHeight);
    const scale = Math.min(
      1,
      (viewportWidth - 20) / 348,
      (viewportHeight - 20) / 392
    );
    this.panel
      .setPosition(viewportWidth / 2, viewportHeight / 2)
      .setScale(scale);
  }

  destroy(): void {
    this.backdrop.destroy();
    this.panel.destroy();
  }

  private refreshState(): void {
    const showEmpty =
      this.currentDrafts.length === 0 && !this.currentDeclaredStable;
    this.emptyText.setVisible(showEmpty);

    for (let i = 0; i < this.draftRows.length; i += 1) {
      const row = this.draftRows[i];
      const draft = this.currentDrafts[i];
      if (row === undefined) continue;

      if (draft === undefined) {
        row.draft = null;
        row.bg.setVisible(false);
        row.labelText.setVisible(false);
        row.editBg.setVisible(false);
        row.editText.setVisible(false);
        row.delBg.setVisible(false);
        row.delText.setVisible(false);
        continue;
      }

      row.draft = draft;
      const objLabel = getReportableObjectLabel(draft.objectId);
      const relatedList =
        draft.additionalObjectIds ??
        (draft.linkedObjectId !== undefined ? [draft.linkedObjectId] : []);
      const linkSuffix =
        relatedList.length > 0
          ? ` (+ ${relatedList.map(getReportableObjectLabel).join(', ')})`
          : '';
      const rawNote =
        draft.reportText.trim().length > 0
          ? draft.reportText.trim()
          : getDeductionChoiceLabel(draft.objectId, draft.deductionId);
      const preview =
        rawNote.length > 68 ? `${rawNote.slice(0, 65)}...` : rawNote;
      row.labelText.setText(`${objLabel}${linkSuffix}: "${preview}"`);
      row.bg.setVisible(true);
      row.labelText.setVisible(true);
      row.editBg.setVisible(true);
      row.editText.setVisible(true);
      row.delBg.setVisible(true);
      row.delText.setVisible(true);
    }

    const canAdd =
      !this.currentDeclaredStable &&
      this.currentDrafts.length < this.currentMaxDrafts;
    this.addBtnBg.setAlpha(canAdd ? 1 : 0.45);
    this.addBtnText.setAlpha(canAdd ? 1 : 0.45);
    this.addBtnText.setText(
      this.currentDrafts.length >= this.currentMaxDrafts
        ? `Draft limit reached (${this.currentMaxDrafts}/${this.currentMaxDrafts})`
        : `+ Record Deduction (${this.currentDrafts.length}/${this.currentMaxDrafts})`
    );

    if (this.currentDeclaredStable) {
      this.stableBg.setFillStyle(0x27352e, 0.96);
      this.stableBg.setStrokeStyle(1.5, 0x8fd694, 0.9);
      this.stableText.setText('☑  Nothing seems out of place.');
      this.stableText.setColor('#8fd694');
      this.noteText.setText(
        'Submitted as a stable reality with zero anomalies.'
      );
      this.noteText.setColor('#8fd694');
    } else if (this.pendingClearConfirm) {
      this.stableBg.setFillStyle(0x3a2f26, 0.96);
      this.stableBg.setStrokeStyle(1.5, PALETTE.playerAccent, 0.95);
      this.stableText.setText(
        'Tap again to confirm: Clear drafts & mark stable'
      );
      this.stableText.setColor('#e6cfa0');
      this.noteText.setText(
        'Stability claims and anomaly deductions cannot be combined.'
      );
      this.noteText.setColor('#e6cfa0');
    } else {
      this.stableBg.setFillStyle(0x212730, 0.94);
      this.stableBg.setStrokeStyle(1, PALETTE.hudBorder, 0.6);
      this.stableText.setText('☐  Nothing seems out of place.');
      this.stableText.setColor(PALETTE.hudText);
      this.noteText.setText(
        this.finalizingLocked
          ? 'Exploration ended. Finalise your deductions before the countdown expires.'
          : this.currentDrafts.length > 0
            ? 'Locking this reality saves your observations for evaluation.'
            : 'Submitting with nothing selected leaves this reality unassessed.'
      );
      this.noteText.setColor(
        this.finalizingLocked ? '#e6cfa0' : PALETTE.hudMuted
      );
    }
  }
}
