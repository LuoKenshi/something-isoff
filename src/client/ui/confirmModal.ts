import * as Phaser from 'phaser';
import { computeRenderDepth } from '../core/depthSorting.ts';
import { PALETTE } from '../core/palette.ts';

export type ConfirmModalCallbacks = {
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
};

/**
 * Minimal confirmation prompt used before abandoning an active investigation.
 */
export class ConfirmModal {
  readonly objects: Phaser.GameObjects.GameObject[] = [];

  private readonly backdrop: Phaser.GameObjects.Rectangle;
  private readonly panel: Phaser.GameObjects.Container;
  private readonly titleText: Phaser.GameObjects.Text;
  private readonly bodyText: Phaser.GameObjects.Text;
  private readonly confirmText: Phaser.GameObjects.Text;

  private openFlag = false;

  constructor(scene: Phaser.Scene, callbacks: ConfirmModalCallbacks) {
    const depth = computeRenderDepth('hud', 0, 94);

    this.backdrop = scene.add
      .rectangle(0, 0, scene.scale.width, scene.scale.height, 0x0c0f14, 0.65)
      .setOrigin(0, 0)
      .setDepth(depth)
      .setInteractive();
    this.backdrop.on('pointerdown', () => callbacks.onCancel());

    this.panel = scene.add.container(0, 0).setDepth(depth + 1);
    const panelBg = scene.add
      .rectangle(0, 0, 300, 168, PALETTE.hudPanel, 0.97)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.85)
      .setInteractive();

    this.titleText = scene.add
      .text(0, -52, 'Abandon Investigation?', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: PALETTE.hudText,
      })
      .setOrigin(0.5, 0.5);

    this.bodyText = scene.add
      .text(0, -10, 'Your active progress in this session will be lost.', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11.5px',
        color: PALETTE.hudMuted,
        wordWrap: { width: 260 },
        align: 'center',
      })
      .setOrigin(0.5, 0.5);

    const confirmBg = scene.add
      .rectangle(-66, 46, 118, 34, 0x422b2b, 0.95)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, 0xe8998d, 0.85)
      .setInteractive({ useHandCursor: true });
    this.confirmText = scene.add
      .text(-66, 46, 'Abandon', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#f2b8b0',
      })
      .setOrigin(0.5, 0.5);
    confirmBg.on('pointerdown', () => callbacks.onConfirm());

    const cancelBg = scene.add
      .rectangle(66, 46, 118, 34, PALETTE.darkDetail, 0.9)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.7)
      .setInteractive({ useHandCursor: true });
    const cancelText = scene.add
      .text(66, 46, 'Keep Playing', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12px',
        color: PALETTE.hudText,
      })
      .setOrigin(0.5, 0.5);
    cancelBg.on('pointerdown', () => callbacks.onCancel());

    this.panel.add([
      panelBg,
      this.titleText,
      this.bodyText,
      confirmBg,
      this.confirmText,
      cancelBg,
      cancelText,
    ]);
    this.objects.push(this.backdrop, this.panel);
    this.close();
    this.layout(scene.scale.width, scene.scale.height);
  }

  isOpen(): boolean {
    return this.openFlag;
  }

  open(title?: string, body?: string, confirmLabel?: string): void {
    this.openFlag = true;
    if (title !== undefined) this.titleText.setText(title);
    if (body !== undefined) this.bodyText.setText(body);
    if (confirmLabel !== undefined) this.confirmText.setText(confirmLabel);
    this.backdrop.setVisible(true);
    this.panel.setVisible(true);
  }

  close(): void {
    this.openFlag = false;
    this.backdrop.setVisible(false);
    this.panel.setVisible(false);
  }

  layout(viewportWidth: number, viewportHeight: number): void {
    this.backdrop.setSize(viewportWidth, viewportHeight);
    const scale = Math.min(1, (viewportWidth - 20) / 300);
    this.panel
      .setPosition(viewportWidth / 2, viewportHeight / 2)
      .setScale(scale);
  }

  destroy(): void {
    this.backdrop.destroy();
    this.panel.destroy();
  }
}
