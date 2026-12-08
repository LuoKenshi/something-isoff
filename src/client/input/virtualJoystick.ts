import * as Phaser from 'phaser';
import { getDisplayDensity } from '../render/displayDensity.ts';
import { computeRenderDepth } from '../core/depthSorting.ts';
import { normalizeAnalogInput } from '../core/movement.ts';
import { PALETTE } from '../core/palette.ts';
import { controlTexture } from './controlTexture.ts';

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
  private readonly baseGraphic: Phaser.GameObjects.Image;
  private readonly innerRing: Phaser.GameObjects.Arc;
  private readonly thumbGraphic: Phaser.GameObjects.Image;
  private readonly actionContainer: Phaser.GameObjects.Container;
  private readonly actionCircle: Phaser.GameObjects.Arc;
  private readonly actionLabel: Phaser.GameObjects.Text;

  private readonly actionArt: Phaser.GameObjects.Image;
  private readonly accessibleAction: HTMLButtonElement;
  private destroyed = false;
  private readonly onBlur = () => this.reset();
  private readonly onVisibility = () => {
    if (document.hidden) this.reset();
  };
  private activePointerId: number | null = null;
  private baseCenterX = 96;
  private baseCenterY = 300;
  private analogX = 0;
  private analogY = 0;
  private actionEnabled = false;
  private actionHeld = false;
  private onActionCallback: (() => void) | null = null;
  private forceVisible = false;
  private suppressed = false;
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
      .image(0, 0, controlTexture(scene, false))
      .setDisplaySize(config.baseRadius * 2, config.baseRadius * 2);
    this.innerRing = scene.add.circle(0, 0, 1, 0, 0);
    this.thumbGraphic = scene.add
      .image(0, 0, controlTexture(scene, true))
      .setDisplaySize(config.thumbRadius * 2, config.thumbRadius * 2);

    this.container.add([this.baseGraphic, this.innerRing, this.thumbGraphic]);

    // Contextual lower-right interaction button
    this.actionContainer = scene.add.container(0, 0).setDepth(hudDepth);
    this.actionCircle = scene.add
      .circle(0, 0, 32, PALETTE.hudPanel, 0.45)
      .setStrokeStyle(2, PALETTE.hudBorder, 0.5)
      .setInteractive({ useHandCursor: true });
    this.actionLabel = scene.add
      .text(0, 0, 'Interact', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: PALETTE.hudMuted,
        align: 'center',
      })
      .setOrigin(0.5);

    this.actionArt = scene.add
      .image(0, 0, controlTexture(scene, false))
      .setDisplaySize(64, 64);
    this.actionLabel.setVisible(false);
    this.actionContainer.add([
      this.actionCircle,
      this.actionArt,
      this.actionLabel,
    ]);
    this.accessibleAction = document.createElement('button');
    this.accessibleAction.type = 'button';
    this.accessibleAction.className = 'sio-interact-accessible';
    this.accessibleAction.setAttribute('aria-label', 'Interact');
    this.accessibleAction.addEventListener('click', () => {
      if (this.isVisible() && this.actionEnabled) this.onActionCallback?.();
    });
    document.getElementById('app')?.append(this.accessibleAction);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibility);
    if (this.isTouchEnvironment) this.loadInteractionArt();
    this.objects.push(this.container, this.actionContainer);

    this.actionCircle.on('pointerdown', () => {
      if (!this.isVisible() || this.suppressed || !this.actionEnabled) return;
      if (this.actionHeld) return;
      this.actionHeld = true;
      this.actionArt.setScale(this.actionArt.scaleX * 0.94);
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

  setContextualAction(shortLabel: string | null): void {
    this.actionEnabled = shortLabel !== null;
    this.actionLabel.setText('Interact');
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
    if (force) this.loadInteractionArt();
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
    const safe =
      typeof document === 'undefined'
        ? 0
        : parseFloat(
            getComputedStyle(
              document.getElementById('app') ?? document.documentElement
            ).getPropertyValue('--sio-safe-bottom')
          ) || 0;
    const bottom = Math.max(marginY, 100) + safe;
    this.baseCenterY = viewportHeight - bottom;

    this.container.setPosition(this.baseCenterX, this.baseCenterY);
    this.container.setScale(scale);

    this.actionContainer.setPosition(
      viewportWidth - marginX,
      viewportHeight - bottom
    );
    this.actionContainer.setScale(scale);
    Object.assign(this.accessibleAction.style, {
      left: `${viewportWidth - marginX - 32 * scale}px`,
      top: `${viewportHeight - bottom - 32 * scale}px`,
      width: `${64 * scale}px`,
      height: `${64 * scale}px`,
    });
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
    this.destroyed = true;
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.accessibleAction.remove();
    this.scene.input.off('pointerdown', this.onPointerDown);
    this.scene.input.off('pointermove', this.onPointerMove);
    this.scene.input.off('pointerup', this.onPointerUp);
    this.scene.input.off('pointerupoutside', this.onPointerUp);
    this.scene.input.off('pointercancel', this.onPointerUp);
    this.container.destroy();
    this.actionContainer.destroy();
  }

  private syncActionStyle(): void {
    this.actionArt
      .setDisplaySize(64, 64)
      .setAlpha(this.actionEnabled ? 1 : 0.4);
    this.accessibleAction.disabled = !this.actionEnabled;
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
    this.accessibleAction.hidden = !visible;
  }

  private loadInteractionArt(): void {
    const key = 'sio-hand-art';
    if (this.scene.textures.exists(key)) {
      this.actionArt.setTexture(key).setDisplaySize(64, 64);
      return;
    }
    const image = new Image();
    image.onload = () => {
      if (this.destroyed) return;
      if (!this.scene.textures.exists(key)) {
        const texture = this.scene.textures.createCanvas(key, 192, 192);
        if (!texture) return;
        const ctx = texture.context;
        ctx.beginPath();
        ctx.arc(96, 96, 95, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(image, 82, 108, 1055, 1055, 0, 0, 192, 192);
        texture.refresh();
      }
      this.actionArt.setTexture(key).setDisplaySize(64, 64);
    };
    image.src = '/controls/interact-original.png';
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
  return hasCoarsePointer && hasTouchPoints;
}
