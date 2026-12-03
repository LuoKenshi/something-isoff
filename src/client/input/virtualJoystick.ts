import * as Phaser from 'phaser';
import { getDisplayDensity } from '../render/displayDensity.ts';
import { computeRenderDepth } from '../core/depthSorting.ts';
import { normalizeAnalogInput } from '../core/movement.ts';
import { PALETTE } from '../core/palette.ts';

export type VirtualJoystickState = {
  readonly analogX: number;
  readonly analogY: number;
  readonly isActive: boolean;
  readonly actionPressed: boolean;
};

export type VirtualControlsConfig = {
  readonly baseRadius: number;
  readonly thumbRadius: number;
  readonly deadZone: number;
};

const DEFAULT_JOYSTICK_CONFIG: VirtualControlsConfig = {
  baseRadius: 46,
  thumbRadius: 20,
  deadZone: 0.16,
};

/**
 * Lightweight touch virtual joystick (lower-left) and placeholder contextual
 * action button (lower-right), rendered in screen/UI space.
 */
export class VirtualControlsOverlay {
  readonly objects: Phaser.GameObjects.GameObject[] = [];

  private readonly scene: Phaser.Scene;
  private readonly config: VirtualControlsConfig;
  private readonly container: Phaser.GameObjects.Container;
  private readonly baseGraphic: Phaser.GameObjects.Arc;
  private readonly innerRing: Phaser.GameObjects.Arc;
  private readonly thumbGraphic: Phaser.GameObjects.Arc;
  private readonly actionContainer: Phaser.GameObjects.Container;
  private readonly actionCircle: Phaser.GameObjects.Arc;
  private readonly actionLabel: Phaser.GameObjects.Text;
  private readonly reportBg: Phaser.GameObjects.Rectangle;
  private readonly reportText: Phaser.GameObjects.Text;

  private activePointerId: number | null = null;
  private baseCenterX = 96;
  private baseCenterY = 300;
  private analogX = 0;
  private analogY = 0;
  private actionEnabled = false;
  private actionHeld = false;
  private onActionCallback: (() => void) | null = null;
  private onReportCallback: (() => void) | null = null;
  private forceVisible = false;
  private suppressed = false;
  private reportEnabled = true;
  private isTouchEnvironment: boolean;

  private readonly onPointerDown: (pointer: Phaser.Input.Pointer) => void;
  private readonly onPointerMove: (pointer: Phaser.Input.Pointer) => void;
  private readonly onPointerUp: (pointer: Phaser.Input.Pointer) => void;

  constructor(
    scene: Phaser.Scene,
    config: VirtualControlsConfig = DEFAULT_JOYSTICK_CONFIG
  ) {
    this.scene = scene;
    this.config = config;
    this.isTouchEnvironment = detectTouchDevice();

    const hudDepth = computeRenderDepth('hud', 0, 20);
    this.container = scene.add.container(0, 0).setDepth(hudDepth);

    this.baseGraphic = scene.add
      .circle(0, 0, config.baseRadius, PALETTE.hudPanel, 0.45)
      .setStrokeStyle(2, PALETTE.hudBorder, 0.7);
    this.innerRing = scene.add.circle(
      0,
      0,
      config.baseRadius * config.deadZone,
      PALETTE.hudBorder,
      0.25
    );
    this.thumbGraphic = scene.add
      .circle(0, 0, config.thumbRadius, PALETTE.playerAccent, 0.85)
      .setStrokeStyle(2, PALETTE.pillow, 0.65);

    this.container.add([this.baseGraphic, this.innerRing, this.thumbGraphic]);

    // Contextual lower-right interaction button
    this.actionContainer = scene.add.container(0, 0).setDepth(hudDepth);
    this.actionCircle = scene.add
      .circle(0, 0, 32, PALETTE.hudPanel, 0.45)
      .setStrokeStyle(2, PALETTE.hudBorder, 0.5)
      .setInteractive({ useHandCursor: true });
    this.actionLabel = scene.add
      .text(0, 0, '—', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: PALETTE.hudMuted,
        align: 'center',
      })
      .setOrigin(0.5);

    this.reportBg = scene.add
      .rectangle(0, -52, 64, 24, PALETTE.hudPanel, 0.85)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.playerAccent, 0.8)
      .setInteractive({ useHandCursor: true })
      .setVisible(false);

    this.reportText = scene.add
      .text(0, -52, 'REPORT', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#e6cfa0',
      })
      .setOrigin(0.5, 0.5)
      .setVisible(false);

    this.reportBg.on('pointerdown', () => {
      if (
        !this.isVisible() ||
        this.suppressed ||
        !this.actionEnabled ||
        !this.reportEnabled
      ) {
        return;
      }
      this.onReportCallback?.();
    });

    this.actionContainer.add([
      this.actionCircle,
      this.actionLabel,
      this.reportBg,
      this.reportText,
    ]);
    this.objects.push(this.container, this.actionContainer);

    this.actionCircle.on('pointerdown', () => {
      if (!this.isVisible() || this.suppressed || !this.actionEnabled) return;
      if (this.actionHeld) return;
      this.actionHeld = true;
      this.actionCircle.setFillStyle(PALETTE.playerAccent, 0.42);
      this.onActionCallback?.();
    });
    this.actionCircle.on('pointerup', () => {
      this.actionHeld = false;
      this.syncActionStyle();
    });
    this.actionCircle.on('pointerout', () => {
      this.actionHeld = false;
      this.syncActionStyle();
    });

    this.onPointerDown = (pointer: Phaser.Input.Pointer) => {
      if (!this.isVisible() || this.suppressed) return;
      if (this.activePointerId !== null) return;

      // Never intercept touches in the upper HUD/zoom strip or far right action zone
      if (pointer.y < this.scene.scale.height * 0.42) return;

      // Capture touches in the lower-left interaction zone around the joystick base
      const dist = Math.hypot(
        pointer.x / getDisplayDensity(this.scene) - this.baseCenterX,
        pointer.y / getDisplayDensity(this.scene) - this.baseCenterY
      );
      const hitRadius = this.config.baseRadius * 1.8;
      if (dist <= hitRadius) {
        this.activePointerId = pointer.id;
        this.updateStickFromPointer(
          pointer.x / getDisplayDensity(this.scene),
          pointer.y / getDisplayDensity(this.scene)
        );
      }
    };

    this.onPointerMove = (pointer: Phaser.Input.Pointer) => {
      if (this.activePointerId === pointer.id && pointer.isDown) {
        this.updateStickFromPointer(
          pointer.x / getDisplayDensity(this.scene),
          pointer.y / getDisplayDensity(this.scene)
        );
      }
    };

    this.onPointerUp = (pointer: Phaser.Input.Pointer) => {
      if (this.activePointerId === pointer.id) {
        this.reset();
      }
    };

    scene.input.on('pointerdown', this.onPointerDown);
    scene.input.on('pointermove', this.onPointerMove);
    scene.input.on('pointerup', this.onPointerUp);
    scene.input.on('pointerupoutside', this.onPointerUp);
    scene.input.on('pointercancel', this.onPointerUp);

    this.layout(scene.scale.width, scene.scale.height);
    this.syncVisibility();
  }

  setOnAction(callback: () => void): void {
    this.onActionCallback = callback;
  }

  setOnReport(callback: () => void): void {
    this.onReportCallback = callback;
  }

  setReportEnabled(enabled: boolean): void {
    this.reportEnabled = enabled;
    const show = this.actionEnabled && enabled;
    this.reportBg.setVisible(show);
    this.reportText.setVisible(show);
  }

  setContextualAction(shortLabel: string | null): void {
    this.actionEnabled = shortLabel !== null;
    this.actionLabel.setText(shortLabel === null ? '—' : 'Interact');
    const showReport = this.actionEnabled && this.reportEnabled;
    this.reportBg.setVisible(showReport);
    this.reportText.setVisible(showReport);
    this.syncActionStyle();
  }

  setSuppressed(suppressed: boolean): void {
    this.suppressed = suppressed;
    if (suppressed) {
      this.reset();
    }
    this.syncVisibility();
  }

  isVisible(): boolean {
    return (this.isTouchEnvironment || this.forceVisible) && !this.suppressed;
  }

  isTouchModeEnabled(): boolean {
    return this.isTouchEnvironment || this.forceVisible;
  }

  setForceVisible(force: boolean): void {
    this.forceVisible = force;
    if (!this.isVisible()) {
      this.reset();
    }
    this.syncVisibility();
  }

  toggleForceVisible(): boolean {
    this.setForceVisible(!this.forceVisible);
    return this.forceVisible;
  }

  layout(viewportWidth: number, viewportHeight: number): void {
    const compact = Math.min(viewportWidth, viewportHeight) < 520;
    const compactLandscape =
      viewportWidth >= viewportHeight && viewportHeight < 520;
    const scale = compact ? 0.9 : 1;

    const marginX = compactLandscape
      ? 62
      : Math.max(64, Math.min(viewportWidth * 0.16, 92));
    const marginY = compactLandscape
      ? 64
      : Math.max(68, Math.min(viewportHeight * 0.13, 88));

    this.baseCenterX = marginX;
    this.baseCenterY = viewportHeight - marginY;

    this.container.setPosition(this.baseCenterX, this.baseCenterY);
    this.container.setScale(scale);

    this.actionContainer.setPosition(
      viewportWidth - marginX,
      viewportHeight - marginY
    );
    this.actionContainer.setScale(scale);
  }

  getState(): VirtualJoystickState {
    return {
      analogX: this.analogX,
      analogY: this.analogY,
      isActive: this.activePointerId !== null,
      actionPressed: this.actionHeld,
    };
  }

  reset(): void {
    this.activePointerId = null;
    this.analogX = 0;
    this.analogY = 0;
    this.actionHeld = false;
    this.thumbGraphic.setPosition(0, 0);
    this.syncActionStyle();
  }

  destroy(): void {
    this.scene.input.off('pointerdown', this.onPointerDown);
    this.scene.input.off('pointermove', this.onPointerMove);
    this.scene.input.off('pointerup', this.onPointerUp);
    this.scene.input.off('pointerupoutside', this.onPointerUp);
    this.scene.input.off('pointercancel', this.onPointerUp);
    this.container.destroy();
    this.actionContainer.destroy();
  }

  private syncActionStyle(): void {
    if (this.actionEnabled) {
      this.actionCircle.setFillStyle(PALETTE.hudPanel, 0.78);
      this.actionCircle.setStrokeStyle(2, PALETTE.playerAccent, 0.9);
      this.actionCircle.setAlpha(1);
      this.actionLabel.setColor(PALETTE.hudText);
      this.actionLabel.setAlpha(1);
    } else {
      this.actionCircle.setFillStyle(PALETTE.hudPanel, 0.35);
      this.actionCircle.setStrokeStyle(2, PALETTE.hudBorder, 0.45);
      this.actionCircle.setAlpha(0.45);
      this.actionLabel.setColor(PALETTE.hudMuted);
      this.actionLabel.setAlpha(0.45);
    }
  }

  private syncVisibility(): void {
    const visible = this.isVisible();
    this.container.setVisible(visible);
    this.actionContainer.setVisible(visible);
  }

  private updateStickFromPointer(pointerX: number, pointerY: number): void {
    const dx = pointerX - this.baseCenterX;
    const dy = pointerY - this.baseCenterY;
    const maxOffset = this.config.baseRadius;
    const dist = Math.hypot(dx, dy);

    const clampedDist = Math.min(dist, maxOffset);
    const angle = dist > 0 ? Math.atan2(dy, dx) : 0;
    const thumbX = Math.cos(angle) * clampedDist;
    const thumbY = Math.sin(angle) * clampedDist;

    this.thumbGraphic.setPosition(thumbX, thumbY);

    const rawX = maxOffset > 0 ? thumbX / maxOffset : 0;
    const rawY = maxOffset > 0 ? thumbY / maxOffset : 0;
    const normalized = normalizeAnalogInput(rawX, rawY, this.config.deadZone);
    this.analogX = normalized.x;
    this.analogY = normalized.y;
  }
}

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const hasCoarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const hasTouchPoints =
    typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
  return hasCoarsePointer || hasTouchPoints;
}
