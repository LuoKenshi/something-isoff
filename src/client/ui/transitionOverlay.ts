import * as Phaser from 'phaser';
import { computeRenderDepth } from '../core/depthSorting.ts';
import { PALETTE } from '../core/palette.ts';

/**
 * Lightweight screen-space transition overlay between realities.
 * Uses simple fade + subtle scanline sweep (or pure fade in reduced-motion mode)
 * without heavy full-screen post-processing or flashing effects.
 */
export class TransitionOverlay {
  readonly objects: Phaser.GameObjects.GameObject[] = [];

  private readonly curtain: Phaser.GameObjects.Rectangle;
  private readonly scanLine: Phaser.GameObjects.Rectangle;
  private readonly messageText: Phaser.GameObjects.Text;
  private readonly subText: Phaser.GameObjects.Text;

  private active = false;
  private reducedMotion = false;

  constructor(scene: Phaser.Scene) {
    const depth = computeRenderDepth('hud', 0, 96);

    this.curtain = scene.add
      .rectangle(0, 0, scene.scale.width, scene.scale.height, 0x0b0e13, 1)
      .setOrigin(0, 0)
      .setDepth(depth)
      .setAlpha(0)
      .setInteractive();

    this.scanLine = scene.add
      .rectangle(0, 0, scene.scale.width, 3, PALETTE.playerAccent, 0.22)
      .setOrigin(0, 0.5)
      .setDepth(depth + 1)
      .setVisible(false);

    this.messageText = scene.add
      .text(0, 0, 'Reality has shifted.', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '19px',
        fontStyle: 'bold',
        color: PALETTE.hudText,
        align: 'center',
      })
      .setOrigin(0.5, 0.5)
      .setDepth(depth + 2)
      .setAlpha(0);

    this.subText = scene.add
      .text(0, 0, '', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '11px',
        color: '#c7b899',
        align: 'center',
      })
      .setOrigin(0.5, 0.5)
      .setDepth(depth + 2)
      .setAlpha(0);

    this.objects.push(
      this.curtain,
      this.scanLine,
      this.messageText,
      this.subText
    );

    this.setVisible(false);
    this.layout(scene.scale.width, scene.scale.height);
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) {
      this.scanLine.setVisible(false);
    }
  }

  start(title: string, subtitle = ''): void {
    this.active = true;
    this.messageText.setText(title);
    this.subText.setText(subtitle);
    this.setVisible(true);
    this.updateProgress(1);
  }

  updateProgress(normalizedRemaining: number): void {
    if (!this.active) return;

    // Smooth bell curve peaking near the midpoint of the transition
    const t = Math.max(0, Math.min(1, normalizedRemaining));
    const envelope = Math.sin(t * Math.PI);
    const alpha = Math.max(0.18, Math.min(0.96, 0.35 + envelope * 0.65));

    this.curtain.setAlpha(alpha);
    this.messageText.setAlpha(Math.min(1, alpha + 0.08));
    this.subText.setAlpha(Math.min(1, alpha));

    if (!this.reducedMotion) {
      this.scanLine.setVisible(true);
      this.scanLine.setY((1 - t) * this.curtain.height);
      this.messageText.setX(
        this.curtain.width / 2 + Math.sin(t * Math.PI * 6) * 1.4
      );
    } else {
      this.scanLine.setVisible(false);
      this.messageText.setX(this.curtain.width / 2);
    }
  }

  finish(): void {
    this.active = false;
    this.setVisible(false);
  }

  layout(viewportWidth: number, viewportHeight: number): void {
    this.curtain.setSize(viewportWidth, viewportHeight);
    this.scanLine.setSize(viewportWidth, 3);
    this.messageText.setPosition(viewportWidth / 2, viewportHeight / 2 - 10);
    this.subText.setPosition(viewportWidth / 2, viewportHeight / 2 + 18);
  }

  destroy(): void {
    for (const obj of this.objects) {
      obj.destroy();
    }
  }

  private setVisible(visible: boolean): void {
    this.curtain.setVisible(visible);
    this.messageText.setVisible(visible);
    this.subText.setVisible(visible);
    if (!visible) {
      this.scanLine.setVisible(false);
    }
  }
}
