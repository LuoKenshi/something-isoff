import { drawMug, drawDeskNotebook } from '../render/deskProps.ts';
import type { CharacterPose } from '../core/characterPose.ts';
import { getDeskNotebookSpread } from '../core/deskNotebook.ts';
import { drawWardrobeClothing } from '../render/wardrobeClothing.ts';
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
import type { MirrorSurface } from '../core/mirrorRoom.ts';
import { drawMirrorPreview } from '../render/mirrorRoomDrawing.ts';
import type { RoomObjectDefinition } from '../core/roomTypes.ts';
import {
  drawTvChannelContent,
  drawRoomObjectGraphics,
} from '../render/roomObjectFactory.ts';

export type InspectionModalCallbacks = {
  readonly onPerformAction: (objectId: string, actionId: string) => void;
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
  private readonly notebookTexts: readonly Phaser.GameObjects.Text[];
  private readonly clockNumbers: readonly Phaser.GameObjects.Text[];
  private mirrorPose: CharacterPose | undefined;
  setMirrorPose(pose: CharacterPose | undefined): void {
    this.mirrorPose = pose;
  }
  private pageTurnRemaining = 0;
  private reducedMotion = false;
  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) this.pageTurnRemaining = 0;
  }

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
  private readonly reportBg: Phaser.GameObjects.Rectangle;
  private readonly reportText: Phaser.GameObjects.Text;
  private readonly closeBottomBg: Phaser.GameObjects.Rectangle;
  private readonly closeBottomText: Phaser.GameObjects.Text;

  private activeDef: RoomObjectDefinition | null = null;
  private activeState: RuntimeObjectState | null = null;
  private activeOverrides: AnomalyVisualOverrides | undefined = undefined;
  private reportEnabled = true;
  private mirrorSurfaces: readonly MirrorSurface[] = [];

  setMirrorSurfaces(surfaces: readonly MirrorSurface[]): void {
    this.mirrorSurfaces = surfaces;
  }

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
    this.clockNumbers = Array.from({ length: 12 }, (_, i) => {
      const angle = ((i + 1) / 12) * Math.PI * 2 - Math.PI / 2;
      return scene.add
        .text(Math.cos(angle) * 35, -72 + Math.sin(angle) * 35, String(i + 1), {
          fontFamily: 'Georgia, serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#242831',
        })
        .setOrigin(0.5)
        .setVisible(false);
    });
    this.notebookTexts = [0, 1].map((side) =>
      scene.add
        .text(-99 + side * 110, -112, '', {
          fontFamily: 'Georgia, serif',
          fontSize: '10px',
          color: '#302c28',
          wordWrap: { width: 88 },
          lineSpacing: 2,
        })
        .setVisible(false)
    );
    this.panel.add([...this.notebookTexts]);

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

    this.reportBg = scene.add
      .rectangle(8, 128, 108, 34, 0x151719, 0.98)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.playerAccent, 0.9)
      .setInteractive({ useHandCursor: true });

    this.reportText = scene.add
      .text(8, 128, 'Report', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#ff8213',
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
      ...this.clockNumbers,
      this.pillowNoteText,
      this.summaryText,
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
    if (
      def.kind === 'desk' &&
      state.deskFocus === 'notebook' &&
      this.activeState?.deskFocus === 'notebook' &&
      this.activeState.interactionCount !== state.interactionCount &&
      !this.reducedMotion
    )
      this.pageTurnRemaining = 0.24;
    this.activeDef = def;
    this.activeState = state;
    this.activeOverrides = overrides;
    this.titleText.setText(def.label.toUpperCase());
    this.summaryText.setText(
      describeObjectState(def.kind, state, clock, overrides)
    );

    const actions = getInspectionActions(
      def.kind,
      state,
      overrides?.deskEndlessPageActive
    );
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
    this.pageTurnRemaining = Math.max(0, this.pageTurnRemaining - deltaSeconds);
    if (overrides !== undefined) {
      this.activeOverrides = overrides;
    }

    if (
      this.activeDef.kind === 'wall_clock' ||
      this.activeDef.kind === 'mirror' ||
      this.activeDef.kind === 'desk' ||
      this.activeDef.kind === 'bed' ||
      this.activeDef.kind === 'wardrobe' ||
      this.activeDef.kind === 'window' ||
      this.activeDef.kind === 'lamp' ||
      this.activeDef.kind === 'door' ||
      this.activeDef.kind === 'chair' ||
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
    for (const text of this.notebookTexts) text.setVisible(false);
    for (const text of this.clockNumbers)
      text.setVisible(def.kind === 'wall_clock');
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
        const r = 52;
        g.fillStyle(PALETTE.clockRim, 1);
        g.fillCircle(cx, cy, r);
        g.fillStyle(PALETTE.clockFace, 1);
        g.fillCircle(cx, cy, r - 6);

        g.fillStyle(PALETTE.darkDetail, 0.85);
        for (let i = 0; i < 60; i += 1) {
          const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
          g.lineStyle(i % 5 === 0 ? 1.2 : 0.6, PALETTE.darkDetail, 0.85);
          g.beginPath();
          g.moveTo(cx + Math.cos(a) * 44, cy + Math.sin(a) * 44);
          g.lineTo(
            cx + Math.cos(a) * (i % 5 === 0 ? 40 : 42),
            cy + Math.sin(a) * (i % 5 === 0 ? 40 : 42)
          );
          g.strokePath();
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
        const scale = Math.min(
          220 / def.visualSize.width,
          108 / def.visualSize.height
        );
        g.save();
        g.translateCanvas(
          cx - (def.visualSize.width * scale) / 2,
          cy - (def.visualSize.height * scale) / 2
        );
        g.scaleCanvas(scale, scale);
        drawRoomObjectGraphics(g, def, state, overrides);
        g.restore();
        break;
      }
      case 'mirror': {
        drawMirrorPreview(
          g,
          reflection,
          this.mirrorSurfaces,
          {
            x: cx - 42,
            y: cy - 48,
            width: 84,
            height: 96,
          },
          this.mirrorPose
        );
        break;
      }
      case 'desk': {
        g.fillStyle(PALETTE.woodTop, 1);
        g.fillRoundedRect(cx - 120, cy - 52, 240, 104, 4);
        if (state.deskFocus === 'notebook') {
          const spread = getDeskNotebookSpread(
            state.deskNotebookPage ?? 1,
            overrides
          );
          drawDeskNotebook(
            g,
            -110,
            cy - 48,
            220,
            96,
            true,
            state.deskNotebookPage ?? 1,
            1 - this.pageTurnRemaining / 0.24
          );
          this.notebookTexts[0]
            ?.setText(`${spread.left}\n\n${spread.leftNumber}`)
            .setVisible(true);
          this.notebookTexts[1]
            ?.setText(`${spread.right}\n\n${spread.rightNumber}`)
            .setVisible(true);
          for (const text of this.notebookTexts) this.panel.bringToTop(text);
        } else {
          const count = Math.max(1, Math.min(4, overrides?.deskMugCount ?? 1));
          const focused = state.deskFocus === 'mug';
          if (!focused)
            drawDeskNotebook(
              g,
              (overrides?.deskArrangement ?? 0) === 1 ? 25 : -100,
              cy - 22,
              64,
              44,
              false
            );
          const mugX = focused
            ? 0
            : (overrides?.deskArrangement ?? 0) === 1
              ? -62
              : 60;
          for (let i = count - 1; i >= 0; i--) {
            const mx = mugX + (count > 1 ? (i % 2 === 0 ? -22 : 22) : 0);
            const my = cy + 24 - Math.floor(i / 2) * 35;
            drawMug(
              g,
              mx,
              my,
              focused && count === 1 ? 3 : 1.6,
              Boolean(overrides?.deskMugTilted)
            );
          }
        }
        break;
      }
      case 'bed': {
        const isExtended = Boolean(overrides?.bedImpossibleExtended);
        const frameW = isExtended ? 250 : 220;
        const leftX = cx - frameW / 2;
        g.fillStyle(PALETTE.pillow, 1);
        g.fillRoundedRect(leftX, cy - 42, frameW, 84, 4);
        if (isExtended) {
          g.lineStyle(2, PALETTE.woodFront, 1);
          g.strokeRoundedRect(leftX, cy - 42, frameW, 84, 4);
        }
        if (state.pillowLifted && overrides?.pillowNote?.visible) {
          g.fillStyle(PALETTE.clockFace, 1);
          g.fillRect(cx - 94, cy - 32, 188, 64);
          g.lineStyle(1.5, PALETTE.darkDetail, 0.85);
          g.strokeRect(cx - 94, cy - 32, 188, 64);
          this.pillowNoteText.setText(`"${overrides.pillowNote.text}"`);
          this.pillowNoteText.setVisible(true);
        } else {
          g.fillStyle(PALETTE.fabricFront, 0.8);
          g.fillRect(leftX, cy + 16, frameW, 26);
          g.fillStyle(0x9aafd6, 0.9);
          for (let i = 0; i < 9; i += 1) {
            const px = leftX + 14 + (i * (frameW - 28)) / 8;
            if (overrides?.bedPattern === 'circles')
              g.fillCircle(px, cy + 29, 4);
            else {
              g.beginPath();
              g.moveTo(px, cy + 23);
              g.lineTo(px + 4, cy + 29);
              g.lineTo(px, cy + 35);
              g.lineTo(px - 4, cy + 29);
              g.closePath();
              g.fillPath();
            }
          }
          if (overrides?.bedUnderneathBumpActive) {
            const phase = overrides.bedBumpPhase ?? 0;
            const bx = cx + Math.sin(phase * 1.8) * 14;
            g.fillStyle(PALETTE.fabricSide, 0.95);
            g.fillEllipse(bx, cy + 20, 56, 34);
          }
          if (overrides?.bedPillowFloating && !state.pillowLifted) {
            g.fillStyle(PALETTE.contactShadow, 0.36);
            g.fillEllipse(cx - 56, cy - 8, 56, 18);
            g.fillStyle(PALETTE.pillow, 1);
            g.fillRoundedRect(cx - 84, cy - 38, 56, 22, 4);
            g.lineStyle(1.5, PALETTE.pillowShadow, 0.9);
            g.strokeRoundedRect(cx - 84, cy - 38, 56, 22, 4);
          }
        }
        break;
      }
      case 'chair': {
        g.fillStyle(PALETTE.contactShadow, 0.45);
        g.fillEllipse(cx, cy + 42, 60, 12);
        if (!overrides?.chairEmptyHidden) {
          const lift = (overrides?.chairElevationOffset ?? 0) * 0.65;
          const scale = Math.min(1.25, 75 / def.visualSize.height);
          g.save();
          g.translateCanvas(
            cx - (def.visualSize.width * scale) / 2,
            cy + 38 - lift - def.visualSize.height * scale
          );
          g.scaleCanvas(scale, scale);
          drawRoomObjectGraphics(g, def, state, overrides);
          g.restore();
        }
        break;
      }
      case 'lamp': {
        const lit = state.isOn || Boolean(overrides?.lampUnpoweredGlow);
        if (lit && !overrides?.lampLightPoolOpposite) {
          g.fillStyle(PALETTE.lampGlow, 0.25);
          g.fillCircle(cx, cy - 8, 42);
        }
        if (overrides?.lampLightPoolOpposite) {
          g.fillStyle(PALETTE.lampGlow, 0.24);
          g.fillEllipse(cx - 86, cy + 28, 56, 22);
        }
        g.fillStyle(PALETTE.darkDetail, 1);
        g.fillRect(cx - 4, cy - 8, 8, 36);
        g.fillEllipse(cx, cy + 30, 32, 10);
        g.fillStyle(lit ? PALETTE.lampGlow : PALETTE.lampShade, 1);
        g.beginPath();
        g.moveTo(cx - 18, cy - 34);
        g.lineTo(cx + 18, cy - 34);
        g.lineTo(cx + 28, cy - 4);
        g.lineTo(cx - 28, cy - 4);
        g.closePath();
        g.fillPath();
        break;
      }
      case 'wardrobe': {
        g.fillStyle(PALETTE.woodFront, 1);
        g.fillRect(cx - 56, cy - 46, 112, 92);
        if (state.isOpen) {
          g.fillStyle(PALETTE.darkDetailDeep, 1);
          g.fillRect(cx - 48, cy - 40, 96, 80);
          const mode = overrides?.wardrobeInteriorMode;
          if (mode === 'nested' || (overrides?.wardrobeNestedDepth ?? 0) > 0) {
            g.fillStyle(PALETTE.woodFront, 1);
            g.fillRect(cx - 34, cy - 28, 68, 58);
            g.fillStyle(PALETTE.darkDetailDeep, 1);
            g.fillRect(cx - 26, cy - 20, 52, 42);
            g.fillStyle(PALETTE.woodTop, 1);
            g.fillRect(cx - 16, cy - 12, 32, 26);
          } else if (mode === 'flooded') {
            g.fillStyle(0x28567a, 0.92);
            g.fillRect(cx - 48, cy + 2, 96, 38);
            g.fillStyle(0x6bb0de, 0.85);
            g.fillRect(cx - 48, cy + 2, 96, 3);
          } else {
            drawWardrobeClothing(
              g,
              cx - 46,
              cy - 38,
              92,
              76,
              mode === 'floating-clothes',
              mode === 'changing'
                ? (overrides?.wardrobeContentVariant ?? 0)
                : 0,
              overrides?.wardrobeFloatFrame ?? 0
            );
          }
        } else {
          g.fillStyle(PALETTE.woodTop, 0.5);
          g.fillRect(cx - 48, cy - 40, 44, 80);
          g.fillRect(cx + 4, cy - 40, 44, 80);
        }
        break;
      }
      case 'door': {
        const scale = Math.min(
          220 / def.visualSize.width,
          108 / def.visualSize.height
        );
        g.save();
        g.translateCanvas(
          cx - (def.visualSize.width * scale) / 2,
          cy - (def.visualSize.height * scale) / 2
        );
        g.scaleCanvas(scale, scale);
        drawRoomObjectGraphics(g, def, state, overrides);
        g.restore();
        break;
      }
      default:
        break;
    }
  }
}
