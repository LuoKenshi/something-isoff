import * as Phaser from 'phaser';
import { getHudTopInset } from '../core/cameraLayout.ts';
import { computeRenderDepth } from '../core/depthSorting.ts';
import { getObjectVisualRect } from '../core/interaction.ts';
import { PALETTE } from '../core/palette.ts';
import type { RoomObjectDefinition } from '../core/roomTypes.ts';

export type InteractionPromptCallbacks = {
  readonly onPrimary: () => void;
  readonly onReport: () => void;
  readonly onReadNote?: () => void;
};

/**
 * Contextual interaction prompt:
 * - World-space restrained corner brackets around the selected object
 * - Screen-space compact `[E] Action` + `[F] Report` pill floating above the object
 */
export class InteractionPromptOverlay {
  readonly worldObjects: Phaser.GameObjects.GameObject[] = [];
  readonly uiObjects: Phaser.GameObjects.GameObject[] = [];

  private readonly markerGraphics: Phaser.GameObjects.Graphics;
  private readonly pillContainer: Phaser.GameObjects.Container;
  private readonly primaryBg: Phaser.GameObjects.Rectangle;
  private readonly keyBadgeBg: Phaser.GameObjects.Rectangle;
  private readonly keyBadgeText: Phaser.GameObjects.Text;
  private readonly actionText: Phaser.GameObjects.Text;
  private readonly reportBg: Phaser.GameObjects.Rectangle;
  private readonly reportText: Phaser.GameObjects.Text;
  private readonly noteBg: Phaser.GameObjects.Rectangle;
  private readonly noteText: Phaser.GameObjects.Text;

  private activeObject: RoomObjectDefinition | null = null;
  private activeLabel = '';
  private activeNoteVisible = false;
  private activeTouchMode = false;
  private suppressed = false;
  private reportEnabled = true;

  constructor(scene: Phaser.Scene, callbacks?: InteractionPromptCallbacks) {
    this.markerGraphics = scene.add
      .graphics()
      .setDepth(computeRenderDepth('foreground', 0, 120));

    const hudDepth = computeRenderDepth('hud', 0, 12);
    this.pillContainer = scene.add.container(0, 0).setDepth(hudDepth);

    this.primaryBg = scene.add
      .rectangle(0, 0, 140, 26, PALETTE.hudPanel, 0.86)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.playerAccent, 0.68)
      .setInteractive({ useHandCursor: true });

    this.keyBadgeBg = scene.add
      .rectangle(0, 0, 18, 18, PALETTE.playerAccent, 0.92)
      .setOrigin(0.5, 0.5);

    this.keyBadgeText = scene.add
      .text(0, 0, 'E', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#20242b',
      })
      .setOrigin(0.5, 0.5);

    this.actionText = scene.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12px',
        color: PALETTE.hudText,
      })
      .setOrigin(0, 0.5);

    this.reportBg = scene.add
      .rectangle(0, 0, 68, 26, PALETTE.hudPanel, 0.86)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.7)
      .setInteractive({ useHandCursor: true });

    this.reportText = scene.add
      .text(0, 0, 'F Report', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        color: '#e6cfa0',
      })
      .setOrigin(0.5, 0.5);

    this.noteBg = scene.add
      .rectangle(0, 28, 110, 24, PALETTE.hudPanel, 0.86)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.playerAccent, 0.65)
      .setInteractive({ useHandCursor: true });

    this.noteText = scene.add
      .text(0, 28, 'V Read Note', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        color: PALETTE.hudText,
      })
      .setOrigin(0.5, 0.5);

    this.primaryBg.on('pointerdown', () => callbacks?.onPrimary());
    this.reportBg.on('pointerdown', () => {
      if (this.reportEnabled) callbacks?.onReport();
    });
    this.noteBg.on('pointerdown', () => callbacks?.onReadNote?.());

    this.pillContainer.add([
      this.primaryBg,
      this.keyBadgeBg,
      this.keyBadgeText,
      this.actionText,
      this.reportBg,
      this.reportText,
      this.noteBg,
      this.noteText,
    ]);
    this.pillContainer.setVisible(false);

    this.worldObjects.push(this.markerGraphics);
    this.uiObjects.push(this.pillContainer);
  }

  setReportEnabled(enabled: boolean): void {
    if (this.reportEnabled === enabled) return;
    this.reportEnabled = enabled;
    if (this.activeObject !== null && this.activeLabel !== '') {
      this.rebuildPill(
        this.activeLabel,
        this.activeTouchMode,
        this.activeNoteVisible
      );
    }
  }

  setSuppressed(suppressed: boolean): void {
    this.suppressed = suppressed;
    if (suppressed) {
      this.markerGraphics.clear();
      this.pillContainer.setVisible(false);
    }
  }

  update(
    target: RoomObjectDefinition | null,
    actionLabel: string | null,
    mainCam: Phaser.Cameras.Scene2D.Camera,
    viewportWidth: number,
    viewportHeight: number,
    touchMode: boolean,
    showReadNoteChip = false,
    density = 1
  ): void {
    if (this.suppressed || target === null || actionLabel === null) {
      this.activeObject = null;
      this.markerGraphics.clear();
      this.pillContainer.setVisible(false);
      return;
    }

    if (this.activeObject?.id !== target.id) {
      this.activeObject = target;
      this.redrawMarker(target);
    }

    if (
      this.activeLabel !== actionLabel ||
      this.activeTouchMode !== touchMode ||
      this.activeNoteVisible !== showReadNoteChip
    ) {
      this.activeLabel = actionLabel;
      this.activeTouchMode = touchMode;
      this.activeNoteVisible = showReadNoteChip;
      this.rebuildPill(actionLabel, touchMode, showReadNoteChip);
    }

    const rect = getObjectVisualRect(target);
    const anchorWorldX = rect.x + rect.width / 2;
    const anchorWorldY = rect.y;

    const camCenterX = mainCam.scrollX + mainCam.width / 2;
    const camCenterY = mainCam.scrollY + mainCam.height / 2;
    const screenX =
      (mainCam.width / 2 + (anchorWorldX - camCenterX) * mainCam.zoom) /
      density;
    const screenY =
      (mainCam.height / 2 + (anchorWorldY - camCenterY) * mainCam.zoom) /
        density -
      18;

    const halfW = (this.primaryBg.width + this.reportBg.width) / 2 + 12;
    const clampedX = Math.max(
      halfW,
      Math.min(viewportWidth / density - halfW, screenX)
    );
    const clampedY = Math.max(
      getHudTopInset(viewportWidth / density) + 16,
      Math.min(viewportHeight / density - 66, screenY)
    );

    this.pillContainer.setPosition(clampedX, clampedY);
    this.pillContainer.setVisible(true);
  }

  destroy(): void {
    this.markerGraphics.destroy();
    this.pillContainer.destroy();
  }

  private redrawMarker(target: RoomObjectDefinition): void {
    const g = this.markerGraphics;
    g.clear();
    const r = getObjectVisualRect(target);
    const pad = 3;
    const len = 7;
    const left = r.x - pad;
    const right = r.x + r.width + pad;
    const top = r.y - pad;
    const bottom = r.y + r.height + pad;

    g.lineStyle(1.5, PALETTE.playerAccent, 0.52);

    g.beginPath();
    g.moveTo(left, top + len);
    g.lineTo(left, top);
    g.lineTo(left + len, top);

    g.moveTo(right - len, top);
    g.lineTo(right, top);
    g.lineTo(right, top + len);

    g.moveTo(left, bottom - len);
    g.lineTo(left, bottom);
    g.lineTo(left + len, bottom);

    g.moveTo(right - len, bottom);
    g.lineTo(right, bottom);
    g.lineTo(right, bottom - len);
    g.strokePath();
  }

  private rebuildPill(
    label: string,
    touchMode: boolean,
    showReadNoteChip: boolean
  ): void {
    this.actionText.setText(label);
    const showKey = !touchMode;
    this.keyBadgeBg.setVisible(showKey);
    this.keyBadgeText.setVisible(showKey);

    const textW = this.actionText.width;
    const primaryW = showKey ? 10 + 18 + 8 + textW + 12 : textW + 22;
    const reportW = this.reportEnabled ? (showKey ? 68 : 56) : 0;
    const gap = this.reportEnabled ? 6 : 0;
    const totalW = primaryW + gap + reportW;

    const primaryCenterX = -totalW / 2 + primaryW / 2;
    const reportCenterX = totalW / 2 - reportW / 2;

    this.primaryBg.setSize(primaryW, 26).setPosition(primaryCenterX, 0);
    if (showKey) {
      const startX = primaryCenterX - primaryW / 2;
      this.keyBadgeBg.setPosition(startX + 19, 0);
      this.keyBadgeText.setPosition(startX + 19, 0);
      this.actionText.setPosition(startX + 35, 0);
    } else {
      this.actionText.setPosition(primaryCenterX - textW / 2, 0);
    }

    this.reportBg.setVisible(this.reportEnabled);
    this.reportText.setVisible(this.reportEnabled);
    if (this.reportEnabled) {
      this.reportText.setText(showKey ? 'F Report' : 'Report');
      this.reportBg.setSize(reportW, 26).setPosition(reportCenterX, 0);
      this.reportText.setPosition(reportCenterX, 0);
    }

    this.noteBg.setVisible(showReadNoteChip);
    this.noteText.setVisible(showReadNoteChip);
    if (showReadNoteChip) {
      this.noteText.setText(showKey ? 'V Read Note' : 'Read Note');
    }
  }
}
