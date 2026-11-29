import * as Phaser from 'phaser';
import type { AnomalyVisualOverrides } from '../core/anomalyTypes.ts';
import { computeRenderDepth } from '../core/depthSorting.ts';
import {
  computeClockReading,
  describeObjectState,
  getInspectionActions,
  type ClockReading,
  type ObjectActionDefinition,
  type RuntimeObjectState,
} from '../core/objectState.ts';
import { PALETTE } from '../core/palette.ts';
import type { MirrorReflectionState } from '../core/reflection.ts';
import type { RoomObjectDefinition } from '../core/roomTypes.ts';
import { drawTvChannelContent } from '../render/roomObjectFactory.ts';

export type InspectionModalCallbacks = {
  readonly onPerformAction: (objectId: string, actionId: string) => void;
  readonly onReportObservation: (objectId: string) => void;
  readonly onOpenDeductionReport: (objectId: string) => void;
  readonly onClose: () => void;
};

type ButtonItem = {
  readonly bg: Phaser.GameObjects.Rectangle;
  readonly label: Phaser.GameObjects.Text;
  actionId: string;
  enabled: boolean;
};

/**
 * Lightweight, mobile-friendly inspection panel displaying an enlarged procedural
 * preview (consistent with active anomaly overrides), object actions, factual
 * observations, quick note logging, and structured anomaly reporting.
 */
export class InspectionModal {
  readonly objects: Phaser.GameObjects.GameObject[] = [];

  private readonly backdrop: Phaser.GameObjects.Rectangle;
  private readonly panel: Phaser.GameObjects.Container;
  private readonly panelBg: Phaser.GameObjects.Rectangle;
  private readonly titleText: Phaser.GameObjects.Text;
  private readonly closeTopBg: Phaser.GameObjects.Rectangle;
  private readonly closeTopText: Phaser.GameObjects.Text;
  private readonly previewBg: Phaser.GameObjects.Rectangle;
  private readonly previewGraphics: Phaser.GameObjects.Graphics;
  private readonly pillowNoteText: Phaser.GameObjects.Text;
  private readonly summaryText: Phaser.GameObjects.Text;
  private readonly actionButtons: ButtonItem[] = [];
  private readonly logNoteBg: Phaser.GameObjects.Rectangle;
  private readonly logNoteText: Phaser.GameObjects.Text;
  private readonly reportBg: Phaser.GameObjects.Rectangle;
  private readonly reportText: Phaser.GameObjects.Text;
  private readonly closeBottomBg: Phaser.GameObjects.Rectangle;
  private readonly closeBottomText: Phaser.GameObjects.Text;

  private activeDef: RoomObjectDefinition | null = null;
  private activeState: RuntimeObjectState | null = null;
  private activeOverrides: AnomalyVisualOverrides | undefined = undefined;
  private reportFeedbackTimer = 0;
  private reportEnabled = true;

  constructor(scene: Phaser.Scene, callbacks: InspectionModalCallbacks) {
    const depth = computeRenderDepth('hud', 0, 80);

    this.backdrop = scene.add
      .rectangle(0, 0, scene.scale.width, scene.scale.height, 0x101318, 0.42)
      .setOrigin(0, 0)
      .setDepth(depth)
      .setInteractive();

    this.backdrop.on('pointerdown', () => {
      callbacks.onClose();
    });

    this.panel = scene.add.container(0, 0).setDepth(depth + 1);

    this.panelBg = scene.add
      .rectangle(0, 0, 324, 336, PALETTE.hudPanel, 0.96)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.85)
      .setInteractive();

    this.titleText = scene.add
      .text(-144, -148, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: PALETTE.hudText,
      })
      .setOrigin(0, 0.5);

    this.closeTopBg = scene.add
      .rectangle(140, -148, 30, 26, PALETTE.darkDetail, 0.7)
      .setOrigin(0.5, 0.5)
      .setInteractive({ useHandCursor: true });

    this.closeTopText = scene.add
      .text(140, -148, '✕', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '13px',
        color: PALETTE.hudText,
      })
      .setOrigin(0.5, 0.5);

    this.closeTopBg.on('pointerdown', () => callbacks.onClose());

    this.previewBg = scene.add
      .rectangle(0, -72, 288, 114, 0x191d23, 1)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.5);

    this.previewGraphics = scene.add.graphics();

    this.pillowNoteText = scene.add
      .text(0, -72, '', {
        fontFamily: 'Georgia, serif',
        fontSize: '14px',
        fontStyle: 'italic',
        color: '#262a30',
        align: 'center',
        wordWrap: { width: 172 },
      })
      .setOrigin(0.5, 0.5)
      .setVisible(false);

    this.summaryText = scene.add
      .text(-144, -2, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12px',
        color: '#d4d6d2',
        wordWrap: { width: 288 },
        lineSpacing: 3,
      })
      .setOrigin(0, 0);

    for (let i = 0; i < 2; i += 1) {
      const btnX = i === 0 ? -74 : 74;
      const bg = scene.add
        .rectangle(btnX, 74, 140, 34, PALETTE.darkDetail, 0.9)
        .setOrigin(0.5, 0.5)
        .setStrokeStyle(1, PALETTE.hudBorder, 0.8)
        .setInteractive({ useHandCursor: true });
      const label = scene.add
        .text(btnX, 74, '', {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '12px',
          color: PALETTE.hudText,
        })
        .setOrigin(0.5, 0.5);

      const item: ButtonItem = { bg, label, actionId: '', enabled: true };
      bg.on('pointerdown', () => {
        if (this.activeDef !== null && item.enabled && item.actionId !== '') {
          callbacks.onPerformAction(this.activeDef.id, item.actionId);
        }
      });

      this.actionButtons.push(item);
      this.panel.add([bg, label]);
    }

    this.logNoteBg = scene.add
      .rectangle(-98, 128, 92, 34, PALETTE.darkDetail, 0.9)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.75)
      .setInteractive({ useHandCursor: true });

    this.logNoteText = scene.add
      .text(-98, 128, 'Log Note', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        color: PALETTE.hudText,
      })
      .setOrigin(0.5, 0.5);

    this.logNoteBg.on('pointerdown', () => {
      if (this.activeDef !== null) {
        this.reportFeedbackTimer = 1.4;
        this.logNoteText.setText('Logged');
        callbacks.onReportObservation(this.activeDef.id);
      }
    });

    this.reportBg = scene.add
      .rectangle(8, 128, 108, 34, 0x2c323a, 0.95)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.playerAccent, 0.9)
      .setInteractive({ useHandCursor: true });

    this.reportText = scene.add
      .text(8, 128, 'Report', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#e6cfa0',
      })
      .setOrigin(0.5, 0.5);

    this.reportBg.on('pointerdown', () => {
      if (this.activeDef !== null && this.reportEnabled) {
        const id = this.activeDef.id;
        callbacks.onClose();
        callbacks.onOpenDeductionReport(id);
      }
    });

    this.closeBottomBg = scene.add
      .rectangle(106, 128, 76, 34, PALETTE.darkDetail, 0.85)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.7)
      .setInteractive({ useHandCursor: true });

    this.closeBottomText = scene.add
      .text(106, 128, 'Close', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        color: PALETTE.hudMuted,
      })
      .setOrigin(0.5, 0.5);

    this.closeBottomBg.on('pointerdown', () => callbacks.onClose());

    this.panel.add([
      this.panelBg,
      this.titleText,
      this.closeTopBg,
      this.closeTopText,
      this.previewBg,
      this.previewGraphics,
      this.pillowNoteText,
      this.summaryText,
      this.logNoteBg,
      this.logNoteText,
      this.reportBg,
      this.reportText,
      this.closeBottomBg,
      this.closeBottomText,
    ]);

    for (const item of this.actionButtons) {
      this.panel.bringToTop(item.bg);
      this.panel.bringToTop(item.label);
    }

    this.objects.push(this.backdrop, this.panel);
    this.setVisible(false);
    this.layout(scene.scale.width, scene.scale.height);
  }

  setReportEnabled(enabled: boolean): void {
    this.reportEnabled = enabled;
    this.reportBg.setAlpha(enabled ? 1 : 0.35);
    this.reportText.setAlpha(enabled ? 1 : 0.35);
  }

  isOpen(): boolean {
    return this.activeDef !== null;
  }

  getActiveObjectId(): string | null {
    return this.activeDef?.id ?? null;
  }

  open(
    def: RoomObjectDefinition,
    state: RuntimeObjectState,
    clock: ClockReading,
    reflection: MirrorReflectionState,
    overrides?: AnomalyVisualOverrides
  ): void {
    this.activeDef = def;
    this.activeState = state;
    this.activeOverrides = overrides;
    this.reportFeedbackTimer = 0;
    this.logNoteText.setText('Log Note');
    this.setVisible(true);
    this.refresh(def, state, clock, reflection, overrides);
  }

  refresh(
    def: RoomObjectDefinition,
    state: RuntimeObjectState,
    clock: ClockReading,
    reflection: MirrorReflectionState,
    overrides?: AnomalyVisualOverrides
  ): void {
    this.activeDef = def;
    this.activeState = state;
    this.activeOverrides = overrides;
    this.titleText.setText(def.label.toUpperCase());
    this.summaryText.setText(
      describeObjectState(def.kind, state, clock, overrides)
    );

    const actions = getInspectionActions(def.kind, state);
    this.applyActions(actions);
    this.drawPreview(def, state, clock, reflection, overrides);
  }

  updateLive(
    clock: ClockReading,
    reflection: MirrorReflectionState,
    deltaSeconds: number,
    overrides?: AnomalyVisualOverrides
  ): void {
    if (this.activeDef === null || this.activeState === null) return;
    if (overrides !== undefined) {
      this.activeOverrides = overrides;
    }

    if (this.reportFeedbackTimer > 0) {
      this.reportFeedbackTimer -= deltaSeconds;
      if (this.reportFeedbackTimer <= 0) {
        this.logNoteText.setText('Log Note');
      }
    }

    if (
      this.activeDef.kind === 'wall_clock' ||
      this.activeDef.kind === 'mirror' ||
      this.activeDef.kind === 'desk' ||
      this.activeDef.kind === 'television'
    ) {
      this.summaryText.setText(
        describeObjectState(
          this.activeDef.kind,
          this.activeState,
          clock,
          this.activeOverrides
        )
      );
      this.drawPreview(
        this.activeDef,
        this.activeState,
        clock,
        reflection,
        this.activeOverrides
      );
    }
  }

  close(): void {
    this.activeDef = null;
    this.activeState = null;
    this.activeOverrides = undefined;
    this.pillowNoteText.setVisible(false);
    this.setVisible(false);
  }

  layout(viewportWidth: number, viewportHeight: number): void {
    this.backdrop.setSize(viewportWidth, viewportHeight);
    const scale = Math.min(
      1,
      (viewportWidth - 20) / 324,
      (viewportHeight - 20) / 336
    );
    this.panel.setPosition(viewportWidth / 2, viewportHeight / 2);
    this.panel.setScale(scale);
  }

  destroy(): void {
    this.backdrop.destroy();
    this.panel.destroy();
  }

  private setVisible(visible: boolean): void {
    this.backdrop.setVisible(visible);
    this.panel.setVisible(visible);
  }

  private applyActions(actions: readonly ObjectActionDefinition[]): void {
    for (let i = 0; i < this.actionButtons.length; i += 1) {
      const btn = this.actionButtons[i];
      const action = actions[i];
      if (btn === undefined) continue;

      if (action === undefined) {
        btn.actionId = '';
        btn.bg.setVisible(false);
        btn.label.setVisible(false);
        continue;
      }

      btn.actionId = action.id;
      btn.enabled = action.enabled;
      btn.bg.setVisible(true);
      btn.label.setVisible(true);
      btn.label.setText(action.shortLabel);
      btn.bg.setAlpha(action.enabled ? 1 : 0.4);
      btn.label.setAlpha(action.enabled ? 1 : 0.45);

      if (actions.length === 1) {
        btn.bg.setPosition(0, 74).setSize(288, 34);
        btn.label.setPosition(0, 74);
      } else {
        const x = i === 0 ? -74 : 74;
        btn.bg.setPosition(x, 74).setSize(140, 34);
        btn.label.setPosition(x, 74);
      }
    }
  }

  private drawPreview(
    def: RoomObjectDefinition,
    state: RuntimeObjectState,
    clock: ClockReading,
    reflection: MirrorReflectionState,
    overrides?: AnomalyVisualOverrides
  ): void {
    const g = this.previewGraphics;
    g.clear();
    this.pillowNoteText.setVisible(false);

    const cx = 0;
    const cy = -72;

    switch (def.kind) {
      case 'television': {
        g.fillStyle(PALETTE.darkDetail, 1);
        g.fillRoundedRect(cx - 118, cy - 56, 236, 112, 5);
        const showPicture =
          state.isOn || Boolean(overrides?.tvStillBroadcastingActive);
        if (showPicture) {
          drawTvChannelContent(
            g,
            cx - 108,
            cy - 48,
            216,
            96,
            state.channel,
            overrides
          );
        } else {
          g.fillStyle(PALETTE.tvScreen, 1);
          g.fillRect(cx - 108, cy - 48, 216, 96);
          g.fillStyle(PALETTE.tvScreenReflection, 0.55);
          g.beginPath();
          g.moveTo(cx - 108, cy - 48);
          g.lineTo(cx, cy - 48);
          g.lineTo(cx - 108, cy + 28);
          g.closePath();
          g.fillPath();
        }
        break;
      }
      case 'wall_clock': {
        const r = 42;
        g.fillStyle(PALETTE.clockRim, 1);
        g.fillCircle(cx, cy, r);
        g.fillStyle(PALETTE.clockFace, 1);
        g.fillCircle(cx, cy, r - 6);

        g.fillStyle(PALETTE.darkDetail, 0.85);
        for (let i = 0; i < 12; i += 1) {
          const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
          const dist = r - 11;
          g.fillCircle(
            cx + Math.cos(a) * dist,
            cy + Math.sin(a) * dist,
            i % 3 === 0 ? 2 : 1
          );
        }

        const hourA =
          (((clock.hours12 % 12) + clock.minutes / 60) / 12) * Math.PI * 2 -
          Math.PI / 2;
        const minA =
          ((clock.minutes + clock.seconds / 60) / 60) * Math.PI * 2 -
          Math.PI / 2;
        const secA = (clock.seconds / 60) * Math.PI * 2 - Math.PI / 2;

        g.lineStyle(3, PALETTE.darkDetailDeep, 1);
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + Math.cos(hourA) * 20, cy + Math.sin(hourA) * 20);
        g.strokePath();

        g.lineStyle(2, PALETTE.darkDetail, 1);
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + Math.cos(minA) * 29, cy + Math.sin(minA) * 29);
        g.strokePath();

        g.lineStyle(1, PALETTE.playerAccent, 1);
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + Math.cos(secA) * 32, cy + Math.sin(secA) * 32);
        g.strokePath();

        if (overrides?.clockSecondaryOffsetSeconds !== undefined) {
          const alt = computeClockReading(
            clock.totalSeconds + overrides.clockSecondaryOffsetSeconds,
            0
          );
          const altHourA =
            (((alt.hours12 % 12) + alt.minutes / 60) / 12) * Math.PI * 2 -
            Math.PI / 2;
          const altMinA =
            ((alt.minutes + alt.seconds / 60) / 60) * Math.PI * 2 - Math.PI / 2;
          g.lineStyle(3, 0xb85450, 0.95);
          g.beginPath();
          g.moveTo(cx, cy);
          g.lineTo(cx + Math.cos(altHourA) * 19, cy + Math.sin(altHourA) * 19);
          g.strokePath();

          g.lineStyle(2, 0xb85450, 0.95);
          g.beginPath();
          g.moveTo(cx, cy);
          g.lineTo(cx + Math.cos(altMinA) * 28, cy + Math.sin(altMinA) * 28);
          g.strokePath();
        }

        g.fillStyle(PALETTE.playerAccent, 1);
        g.fillCircle(cx, cy, 3);
        break;
      }
      case 'window': {
        const inverted = Boolean(overrides?.windowInverted);
        g.fillStyle(PALETTE.windowFrame, 1);
        g.fillRect(cx - 104, cy - 42, 208, 84);
        for (const px of [cx - 96, cx + 4]) {
          g.fillStyle(PALETTE.windowGlassBright, 1);
          g.fillRect(px, cy - 35, 92, 68);
          if (inverted) {
            g.fillStyle(0x7d8f98, 1);
            g.beginPath();
            g.moveTo(px, cy - 35);
            g.lineTo(px, cy - 8);
            g.lineTo(px + 42, cy + 4);
            g.lineTo(px + 92, cy - 12);
            g.lineTo(px + 92, cy - 35);
            g.closePath();
            g.fillPath();
            g.fillStyle(0x5e6d75, 1);
            g.fillRect(px + 12, cy - 35, 22, 23);
            g.fillRect(px + 58, cy - 35, 18, 27);
          } else {
            g.fillStyle(0x7d8f98, 1);
            g.beginPath();
            g.moveTo(px, cy + 33);
            g.lineTo(px, cy + 8);
            g.lineTo(px + 42, cy - 4);
            g.lineTo(px + 92, cy + 12);
            g.lineTo(px + 92, cy + 33);
            g.closePath();
            g.fillPath();
            g.fillStyle(0x5e6d75, 1);
            g.fillRect(px + 12, cy + 10, 22, 23);
            g.fillRect(px + 58, cy + 6, 18, 27);
          }
        }
        if (!state.curtainsOpen) {
          g.fillStyle(PALETTE.fabricFront, 0.92);
          g.fillRect(cx - 96, cy - 35, 192, 68);
        }
        break;
      }
      case 'mirror': {
        g.fillStyle(PALETTE.woodFront, 1);
        g.fillRect(cx - 40, cy - 48, 80, 96);
        g.fillStyle(PALETTE.mirrorGlass, 1);
        g.fillRect(cx - 32, cy - 40, 64, 80);

        if (reflection.visible) {
          const offsetX = Math.max(
            -18,
            Math.min(18, (reflection.worldX - 576) * 1.4)
          );
          const rx = cx + offsetX;
          const ry = cy + 32;

          if (reflection.extraFigureVisible) {
            const ex = cx + (offsetX > 0 ? -15 : 15);
            g.fillStyle(0x10141c, 0.9);
            g.fillRoundedRect(ex - 9, ry - 44, 18, 28, 3);
            g.fillCircle(ex, ry - 52, 7);
            g.fillStyle(0xd8d4cb, 0.78);
            g.fillCircle(ex - 2, ry - 53, 1.5);
            g.fillCircle(ex + 2, ry - 53, 1.5);
          }

          const torsoColor =
            reflection.appearanceVariant === 'crimson-coat'
              ? 0xb54848
              : reflection.appearanceVariant === 'tall-crest'
                ? 0x3b6369
                : PALETTE.playerCoat;
          g.fillStyle(torsoColor, 0.88);
          g.fillRoundedRect(rx - 12, ry - 42, 24, 28, 3);
          g.fillStyle(PALETTE.playerAccent, 0.85);
          g.fillRect(rx - 8, ry - 44, 16, 6);
          // Show arm raised when A01 independent wave is active
          if (reflection.armWaveAngle !== undefined) {
            g.fillStyle(PALETTE.playerCoatShadow, 0.9);
            g.fillRect(rx + 12, ry - 58, 5, 18);
          }
          g.fillStyle(PALETTE.playerSkin, 0.85);
          g.fillRoundedRect(rx - 9, ry - 64, 18, 20, 5);
          g.fillStyle(PALETTE.playerHair, 0.85);
          if (reflection.facing === 'n') {
            g.fillRoundedRect(rx - 10, ry - 67, 20, 22, 5);
          } else {
            g.fillRoundedRect(rx - 10, ry - 67, 20, 9, 4);
          }

          if (reflection.appearanceVariant === 'hat') {
            g.fillStyle(0x1f242c, 0.96);
            g.fillRect(rx - 15, ry - 67, 30, 4);
            g.fillRoundedRect(rx - 9, ry - 77, 18, 12, 3);
          } else if (reflection.appearanceVariant === 'tall-crest') {
            g.fillStyle(0x28363c, 0.96);
            g.beginPath();
            g.moveTo(rx - 10, ry - 64);
            g.lineTo(rx, ry - 80);
            g.lineTo(rx + 10, ry - 64);
            g.closePath();
            g.fillPath();
          }
        }
        g.fillStyle(PALETTE.mirrorHighlight, 0.28);
        g.beginPath();
        g.moveTo(cx - 32, cy - 40);
        g.lineTo(cx + 12, cy - 40);
        g.lineTo(cx - 32, cy + 8);
        g.closePath();
        g.fillPath();
        break;
      }
      case 'desk': {
        const arr = overrides?.deskArrangement ?? 0;
        g.fillStyle(PALETTE.woodTop, 1);
        g.fillRoundedRect(cx - 110, cy - 38, 220, 76, 4);

        let nbX = cx - 74;
        let nbY = cy - 20;
        let mugX = cx + 52;
        let mugY = cy + 2;
        if (arr === 1) {
          nbX = cx + 26;
          nbY = cy - 18;
          mugX = cx - 56;
          mugY = cy + 4;
        } else if (arr === 2) {
          nbX = cx - 28;
          nbY = cy - 6;
          mugX = cx + 66;
          mugY = cy - 16;
        }

        if (state.deskFocus === 'notebook') {
          g.lineStyle(2, PALETTE.playerAccent, 0.9);
          g.strokeRect(nbX - 4, nbY - 4, 62, 46);
        }
        g.fillStyle(PALETTE.fabricFront, 1);
        g.fillRect(nbX, nbY, 54, 38);
        g.fillStyle(PALETTE.pillow, 0.85);
        g.fillRect(nbX + 4, nbY + 4, 46, 5);

        if (state.deskFocus === 'mug') {
          g.lineStyle(2, PALETTE.playerAccent, 0.9);
          g.strokeCircle(mugX, mugY, 22);
        }
        g.fillStyle(PALETTE.pillow, 1);
        g.fillCircle(mugX, mugY, 16);
        g.fillStyle(PALETTE.darkDetailDeep, 0.45);
        g.fillCircle(mugX, mugY, 10);
        g.lineStyle(3, PALETTE.pillow, 1);
        g.strokeCircle(mugX + 16, mugY, 5);
        break;
      }
      case 'bed': {
        g.fillStyle(PALETTE.pillow, 1);
        g.fillRoundedRect(cx - 110, cy - 42, 220, 84, 4);
        if (state.pillowLifted && overrides?.pillowNote?.visible) {
          g.fillStyle(PALETTE.clockFace, 1);
          g.fillRect(cx - 94, cy - 32, 188, 64);
          g.lineStyle(1.5, PALETTE.darkDetail, 0.85);
          g.strokeRect(cx - 94, cy - 32, 188, 64);
          this.pillowNoteText.setText(`"${overrides.pillowNote.text}"`);
          this.pillowNoteText.setVisible(true);
        } else {
          g.fillStyle(PALETTE.fabricFront, 0.8);
          g.fillRect(cx - 110, cy + 16, 220, 26);
        }
        break;
      }
      default:
        break;
    }
  }
}
