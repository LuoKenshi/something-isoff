import * as Phaser from 'phaser';
import { ANOMALY_LIBRARY } from '../core/anomalyDefinitions.ts';
import type { AnomalyRuntimeSnapshot } from '../core/anomalyTypes.ts';
import { computeRenderDepth } from '../core/depthSorting.ts';
import type { FacingDirection } from '../core/movement.ts';
import {
  resolveOcclusionZoneRect,
  type OcclusionTarget,
} from '../core/occlusion.ts';
import { PALETTE } from '../core/palette.ts';
import type { RoomDefinition } from '../core/roomTypes.ts';
import { resolveFootprintWorldRect } from '../core/roomValidation.ts';
import type { RenderedRoomObject } from '../render/roomObjectFactory.ts';

export type DebugSnapshot = {
  readonly fps: number;
  readonly playerX: number;
  readonly playerY: number;
  readonly vx: number;
  readonly vy: number;
  readonly facing: FacingDirection;
  readonly playerDepth: number;
  readonly playerFootprint: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly occludedIds: readonly string[];
  readonly cameraZoom: number;
  readonly followActive: boolean;
  readonly virtualControlsVisible: boolean;
  readonly targetId: string | null;
  readonly clockFormatted: string;
  readonly scenarioLabel: string;
  readonly scenarioSeed: string;
  readonly sessionMode: string;
  readonly sessionState: string;
  readonly allowScenarioSwitching: boolean;
  readonly anomalies: readonly AnomalyRuntimeSnapshot[];
  readonly lastDeductionStatus: string | null;
};

export type DebugDevCallbacks = {
  readonly onResetInvestigation: () => void;
  readonly onLoadNormal: () => void;
  readonly onLoadShowcase: () => void;
  readonly onLoadTimeInfection: () => void;
  readonly onLoadSingleAnomaly: (anomalyId: string) => void;
};

type DevButton = {
  readonly bg: Phaser.GameObjects.Rectangle;
  readonly text: Phaser.GameObjects.Text;
};

/**
 * Development-only debug & anomaly testing overlay (disabled by default, toggled via F3 or `).
 * Hidden from normal player gameplay.
 */
export class DebugOverlay {
  readonly worldObjects: Phaser.GameObjects.GameObject[] = [];
  readonly uiObjects: Phaser.GameObjects.GameObject[] = [];

  private readonly worldGraphics: Phaser.GameObjects.Graphics;
  private readonly panelBg: Phaser.GameObjects.Rectangle;
  private readonly panelText: Phaser.GameObjects.Text;
  private readonly devButtons: DevButton[] = [];
  private readonly singleAnomalyLabel: Phaser.GameObjects.Text;
  private readonly depthLabels: Phaser.GameObjects.Text[] = [];

  private enabled = false;
  private allowScenarioSwitching = true;
  private selectedAnomalyIndex = 0;

  constructor(
    scene: Phaser.Scene,
    room: RoomDefinition,
    renderedObjects: readonly RenderedRoomObject[],
    callbacks?: DebugDevCallbacks
  ) {
    const worldDebugDepth = computeRenderDepth('foreground', 0, 500);
    const hudDepth = computeRenderDepth('hud', 0, 50);

    this.worldGraphics = scene.add.graphics().setDepth(worldDebugDepth);
    this.worldObjects.push(this.worldGraphics);

    for (const obj of renderedObjects) {
      if (obj.definition.layer === 'entity') {
        const label = scene.add
          .text(
            obj.definition.groundPosition.x,
            obj.definition.groundPosition.y + 4,
            `d:${Math.round(obj.visual.depth)}`,
            {
              fontFamily:
                'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
              fontSize: '10px',
              color: '#d8e2dc',
              backgroundColor: '#20242b',
            }
          )
          .setOrigin(0.5, 0)
          .setDepth(worldDebugDepth + 1);
        this.depthLabels.push(label);
        this.worldObjects.push(label);
      }
    }

    this.panelBg = scene.add
      .rectangle(0, 56, 268, 280, 0x15181d, 0.88)
      .setOrigin(1, 0)
      .setStrokeStyle(1, PALETTE.playerAccent, 0.65)
      .setDepth(hudDepth)
      .setInteractive();

    this.panelText = scene.add
      .text(0, 64, '', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '10.5px',
        lineSpacing: 3,
        color: '#e6e4de',
      })
      .setOrigin(1, 0)
      .setDepth(hudDepth + 1);

    this.uiObjects.push(this.panelBg, this.panelText);

    const addDevButton = (
      label: string,
      width: number,
      onClick: () => void,
      accent = false
    ): DevButton => {
      const bg = scene.add
        .rectangle(0, 0, width, 22, 0x2c323a, 0.95)
        .setOrigin(1, 0)
        .setStrokeStyle(
          1,
          accent ? PALETTE.playerAccent : PALETTE.hudBorder,
          0.85
        )
        .setDepth(hudDepth + 1)
        .setInteractive({ useHandCursor: true });
      const text = scene.add
        .text(0, 0, label, {
          fontFamily:
            'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
          fontSize: '10px',
          color: accent ? '#e6cfa0' : '#d8dad5',
        })
        .setOrigin(0.5, 0.5)
        .setDepth(hudDepth + 2);
      bg.on('pointerdown', onClick);
      const btn = { bg, text };
      this.devButtons.push(btn);
      this.uiObjects.push(bg, text);
      return btn;
    };

    // Buttons order: 0=Normal, 1=Showcase3, 2=TimeInfect, 3=PrevA, 4=NextA, 5=LoadA, 6=Reset
    addDevButton('Normal', 74, () => {
      if (this.allowScenarioSwitching) callbacks?.onLoadNormal();
    });
    addDevButton('Showcase 3', 82, () => {
      if (this.allowScenarioSwitching) callbacks?.onLoadShowcase();
    });
    addDevButton('A12 Infect', 82, () => {
      if (this.allowScenarioSwitching) callbacks?.onLoadTimeInfection();
    });
    addDevButton('◀', 26, () => {
      const len = ANOMALY_LIBRARY.length;
      this.selectedAnomalyIndex = (this.selectedAnomalyIndex - 1 + len) % len;
      this.syncSingleLabel();
    });
    addDevButton('▶', 26, () => {
      const len = ANOMALY_LIBRARY.length;
      this.selectedAnomalyIndex = (this.selectedAnomalyIndex + 1) % len;
      this.syncSingleLabel();
    });
    addDevButton(
      'Load',
      46,
      () => {
        if (!this.allowScenarioSwitching) return;
        const def = ANOMALY_LIBRARY[this.selectedAnomalyIndex];
        if (def !== undefined) {
          callbacks?.onLoadSingleAnomaly(def.id);
        }
      },
      true
    );
    addDevButton(
      'DEV RESET [F9]',
      248,
      () => callbacks?.onResetInvestigation(),
      true
    );

    this.singleAnomalyLabel = scene.add
      .text(0, 0, '', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '10px',
        color: '#e6cfa0',
      })
      .setOrigin(0, 0.5)
      .setDepth(hudDepth + 2);
    this.uiObjects.push(this.singleAnomalyLabel);
    this.syncSingleLabel();

    this.layout(scene.scale.width);
    this.setEnabled(false, room, []);
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  toggle(
    room: RoomDefinition,
    occlusionTargets: readonly OcclusionTarget[]
  ): boolean {
    this.setEnabled(!this.enabled, room, occlusionTargets);
    return this.enabled;
  }

  setEnabled(
    enabled: boolean,
    room: RoomDefinition,
    occlusionTargets: readonly OcclusionTarget[]
  ): void {
    this.enabled = enabled;
    for (const obj of this.worldObjects) {
      if ('setVisible' in obj && typeof obj.setVisible === 'function') {
        obj.setVisible(enabled);
      }
    }
    for (const obj of this.uiObjects) {
      if ('setVisible' in obj && typeof obj.setVisible === 'function') {
        obj.setVisible(enabled);
      }
    }
    if (!enabled) {
      this.worldGraphics.clear();
    } else {
      this.redrawWorld(room, occlusionTargets, null);
    }
  }

  layout(viewportWidth: number): void {
    const rightX = viewportWidth - 14;
    this.panelBg.setPosition(rightX, 56);
    this.panelText.setPosition(rightX - 10, 64);
    this.positionDevButtons(rightX, 56 + this.panelText.height + 12);
  }

  update(
    room: RoomDefinition,
    occlusionTargets: readonly OcclusionTarget[],
    snapshot: DebugSnapshot
  ): void {
    if (!this.enabled) {
      return;
    }

    this.redrawWorld(room, occlusionTargets, snapshot);

    this.allowScenarioSwitching = snapshot.allowScenarioSwitching;
    const anomalyLines =
      snapshot.anomalies.length === 0
        ? ['Anomalies: none (Normal Baseline)']
        : snapshot.anomalies.map(
            (a) => `${a.id}[${a.lifecycle}]: ${a.debugDetail}`
          );

    const lines = [
      `DEBUG [F3/\`]  FPS: ${Math.round(snapshot.fps)}  Clock: ${snapshot.clockFormatted}`,
      `Session: ${snapshot.sessionMode}/${snapshot.sessionState}  Cam: ${snapshot.cameraZoom.toFixed(2)}x`,
      `Pos: (${snapshot.playerX.toFixed(1)}, ${snapshot.playerY.toFixed(1)})  Dir: ${snapshot.facing.toUpperCase()}  Target: ${snapshot.targetId ?? 'none'}`,
      `Scenario: ${snapshot.scenarioLabel} (${snapshot.scenarioSeed})`,
      ...(this.allowScenarioSwitching
        ? anomalyLines
        : ['Scenario switching locked outside Practice Mode']),
      `Last Deduction: ${snapshot.lastDeductionStatus ?? 'none'}`,
      `Touch UI [T]: ${snapshot.virtualControlsVisible ? 'on' : 'off'}`,
    ];

    for (let i = 0; i < this.devButtons.length - 1; i += 1) {
      const btn = this.devButtons[i];
      if (btn !== undefined && i !== 3 && i !== 4) {
        btn.bg.setAlpha(this.allowScenarioSwitching ? 1 : 0.35);
        btn.text.setAlpha(this.allowScenarioSwitching ? 1 : 0.35);
      }
    }

    this.panelText.setText(lines);
    const panelW = Math.max(this.panelText.width + 20, 268);
    const buttonsStartY = 56 + this.panelText.height + 12;
    this.panelBg.setSize(panelW, this.panelText.height + 100);
    this.positionDevButtons(this.panelBg.x, buttonsStartY);
  }

  destroy(): void {
    this.worldGraphics.destroy();
    this.panelBg.destroy();
    this.panelText.destroy();
    this.singleAnomalyLabel.destroy();
    for (const btn of this.devButtons) {
      btn.bg.destroy();
      btn.text.destroy();
    }
    for (const label of this.depthLabels) {
      label.destroy();
    }
  }

  private syncSingleLabel(): void {
    const def = ANOMALY_LIBRARY[this.selectedAnomalyIndex];
    if (def !== undefined) {
      this.singleAnomalyLabel.setText(
        `${def.id} ${def.internalName.slice(0, 14)}`
      );
    }
  }

  private positionDevButtons(rightX: number, startY: number): void {
    const [bNorm, bShow, bInf, bPrev, bNext, bLoad, bReset] = this.devButtons;
    if (!bNorm || !bShow || !bInf || !bPrev || !bNext || !bLoad || !bReset) {
      return;
    }

    const r1Y = startY;
    bInf.bg.setPosition(rightX - 10, r1Y);
    bInf.text.setPosition(rightX - 10 - 41, r1Y + 11);

    bShow.bg.setPosition(rightX - 96, r1Y);
    bShow.text.setPosition(rightX - 96 - 41, r1Y + 11);

    bNorm.bg.setPosition(rightX - 182, r1Y);
    bNorm.text.setPosition(rightX - 182 - 37, r1Y + 11);

    const r2Y = r1Y + 26;
    bLoad.bg.setPosition(rightX - 10, r2Y);
    bLoad.text.setPosition(rightX - 10 - 23, r2Y + 11);

    bNext.bg.setPosition(rightX - 60, r2Y);
    bNext.text.setPosition(rightX - 60 - 13, r2Y + 11);

    bPrev.bg.setPosition(rightX - 90, r2Y);
    bPrev.text.setPosition(rightX - 90 - 13, r2Y + 11);

    this.singleAnomalyLabel.setPosition(rightX - 256, r2Y + 11);

    const r3Y = r2Y + 26;
    bReset.bg.setPosition(rightX - 10, r3Y);
    bReset.text.setPosition(rightX - 10 - 124, r3Y + 11);
  }

  private redrawWorld(
    room: RoomDefinition,
    occlusionTargets: readonly OcclusionTarget[],
    snapshot: DebugSnapshot | null
  ): void {
    const g = this.worldGraphics;
    g.clear();

    const floor = room.dimensions.floorBounds;
    g.lineStyle(1, 0x8ecae6, 0.65);
    g.strokeRect(floor.x, floor.y, floor.width, floor.height);

    g.lineStyle(1.5, 0x52b788, 0.9);
    g.fillStyle(0x52b788, 0.14);
    for (const obj of room.objects) {
      const rect = resolveFootprintWorldRect(obj);
      if (rect !== null) {
        g.fillRect(rect.x, rect.y, rect.width, rect.height);
        g.strokeRect(rect.x, rect.y, rect.width, rect.height);
      }
    }

    const occludedSet = new Set(snapshot?.occludedIds ?? []);
    for (const target of occlusionTargets) {
      const zone = resolveOcclusionZoneRect(target);
      const isActive = occludedSet.has(target.id);
      g.lineStyle(1, isActive ? 0xffb703 : 0xfb8500, isActive ? 0.95 : 0.45);
      g.fillStyle(0xffb703, isActive ? 0.18 : 0.06);
      g.fillRect(zone.x, zone.y, zone.width, zone.height);
      g.strokeRect(zone.x, zone.y, zone.width, zone.height);
    }

    if (snapshot !== null) {
      const fp = snapshot.playerFootprint;
      g.lineStyle(1.5, 0xffd166, 1);
      g.fillStyle(0xffd166, 0.22);
      g.fillRect(fp.x, fp.y, fp.width, fp.height);
      g.strokeRect(fp.x, fp.y, fp.width, fp.height);

      g.fillStyle(0xef476f, 1);
      g.fillCircle(snapshot.playerX, snapshot.playerY, 3);
    }
  }
}
