import * as Phaser from 'phaser';
import { computeRenderDepth } from '../core/depthSorting.ts';
import { PALETTE } from '../core/palette.ts';
import type { TutorialStepInfo } from '../core/tutorial.ts';

/**
 * Concise contextual instruction banner rendered during the optional tutorial.
 * Positioned in screen space so it supports desktop and mobile layouts cleanly.
 */
export class TutorialOverlay {
  readonly objects: Phaser.GameObjects.GameObject[] = [];

  private readonly container: Phaser.GameObjects.Container;
  private readonly bg: Phaser.GameObjects.Rectangle;
  private readonly stepText: Phaser.GameObjects.Text;
  private readonly bodyText: Phaser.GameObjects.Text;
  private readonly skipBg: Phaser.GameObjects.Rectangle;
  private readonly skipText: Phaser.GameObjects.Text;

  private active = false;

  constructor(scene: Phaser.Scene, onSkip: () => void) {
    const depth = computeRenderDepth('hud', 0, 26);

    this.container = scene.add.container(0, 0).setDepth(depth);
    this.bg = scene.add
      .rectangle(0, 0, 344, 58, 0x191d24, 0.92)
      .setOrigin(0.5, 1)
      .setStrokeStyle(1, PALETTE.playerAccent, 0.85)
      .setInteractive();

    this.stepText = scene.add
      .text(-160, -48, '', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#e6cfa0',
      })
      .setOrigin(0, 0);

    this.bodyText = scene.add
      .text(-160, -34, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        color: PALETTE.hudText,
        wordWrap: { width: 256 },
        lineSpacing: 2,
      })
      .setOrigin(0, 0);

    this.skipBg = scene.add
      .rectangle(132, -29, 60, 26, PALETTE.darkDetail, 0.9)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.7)
      .setInteractive({ useHandCursor: true });
    this.skipText = scene.add
      .text(132, -29, 'Skip', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        color: PALETTE.hudMuted,
      })
      .setOrigin(0.5, 0.5);
    this.skipBg.on('pointerdown', onSkip);

    this.container.add([
      this.bg,
      this.stepText,
      this.bodyText,
      this.skipBg,
      this.skipText,
    ]);
    this.objects.push(this.container);
    this.setStep(null, false);
    this.layout(scene.scale.width, scene.scale.height, false);
  }

  setStep(step: TutorialStepInfo | null, touchMode: boolean): void {
    this.active = step !== null;
    this.container.setVisible(this.active);
    if (step === null) return;

    this.stepText.setText(
      `TUTORIAL ${step.index}/${step.totalSteps} · ${step.title.toUpperCase()}`
    );
    this.bodyText.setText(
      touchMode ? step.touchInstruction : step.desktopInstruction
    );
  }

  layout(
    viewportWidth: number,
    viewportHeight: number,
    virtualControlsVisible: boolean
  ): void {
    const compact = viewportWidth < 520;
    const scale = Math.min(1, (viewportWidth - 20) / 344);
    const bottomY = virtualControlsVisible
      ? viewportHeight - (compact ? 136 : 118)
      : viewportHeight - 40;
    this.container.setPosition(viewportWidth / 2, bottomY).setScale(scale);
  }

  destroy(): void {
    this.container.destroy();
  }
}
