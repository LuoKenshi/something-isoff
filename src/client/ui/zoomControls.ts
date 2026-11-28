import * as Phaser from 'phaser';
import type { CameraMode } from '../core/cameraLayout.ts';
import { computeRenderDepth } from '../core/depthSorting.ts';
import { PALETTE } from '../core/palette.ts';

export type ZoomControlCallbacks = {
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onReset: () => void;
};

/**
 * Minimalist top-right inspection zoom pill (`-` / `FIT|Reset` / `+`) rendered
 * in screen space so desktop and mobile players can toggle between full-room
 * overview and closer inspection without obscuring the environment.
 */
export class ZoomControlsOverlay {
  readonly objects: Phaser.GameObjects.GameObject[] = [];

  private readonly container: Phaser.GameObjects.Container;
  private readonly bg: Phaser.GameObjects.Rectangle;
  private readonly zoomOutBg: Phaser.GameObjects.Rectangle;
  private readonly zoomOutText: Phaser.GameObjects.Text;
  private readonly resetBg: Phaser.GameObjects.Rectangle;
  private readonly resetText: Phaser.GameObjects.Text;
  private readonly zoomInBg: Phaser.GameObjects.Rectangle;
  private readonly zoomInText: Phaser.GameObjects.Text;

  private canZoomOut = false;
  private canZoomIn = true;

  constructor(scene: Phaser.Scene, callbacks: ZoomControlCallbacks) {
    const depth = computeRenderDepth('hud', 0, 15);
    this.container = scene.add.container(0, 0).setDepth(depth);

    const pillW = 128;
    const pillH = 36;

    this.bg = scene.add
      .rectangle(-pillW, 0, pillW, pillH, PALETTE.hudPanel, 0.78)
      .setOrigin(0, 0)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.5);

    this.zoomOutBg = scene.add
      .rectangle(-94, pillH / 2, 34, 30, PALETTE.hudPanel, 0.01)
      .setOrigin(0.5, 0.5)
      .setInteractive({ useHandCursor: true });

    this.zoomOutText = scene.add
      .text(-94, pillH / 2, '−', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '16px',
        fontStyle: 'bold',
        color: PALETTE.hudMuted,
      })
      .setOrigin(0.5, 0.5);

    this.resetBg = scene.add
      .rectangle(-50, pillH / 2, 50, 30, PALETTE.hudPanel, 0.01)
      .setOrigin(0.5, 0.5)
      .setInteractive({ useHandCursor: true });

    this.resetText = scene.add
      .text(-50, pillH / 2, 'FIT', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        color: PALETTE.hudMuted,
      })
      .setOrigin(0.5, 0.5);

    this.zoomInBg = scene.add
      .rectangle(-16, pillH / 2, 32, 30, PALETTE.hudPanel, 0.01)
      .setOrigin(0.5, 0.5)
      .setInteractive({ useHandCursor: true });

    this.zoomInText = scene.add
      .text(-16, pillH / 2, '+', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '16px',
        fontStyle: 'bold',
        color: PALETTE.hudText,
      })
      .setOrigin(0.5, 0.5);

    this.container.add([
      this.bg,
      this.zoomOutBg,
      this.zoomOutText,
      this.resetBg,
      this.resetText,
      this.zoomInBg,
      this.zoomInText,
    ]);
    this.objects.push(this.container);

    this.zoomOutBg.on('pointerdown', () => {
      if (this.canZoomOut) callbacks.onZoomOut();
    });
    this.resetBg.on('pointerdown', () => {
      callbacks.onReset();
    });
    this.zoomInBg.on('pointerdown', () => {
      if (this.canZoomIn) callbacks.onZoomIn();
    });

    this.layout(scene.scale.width);
  }

  setVisible(visible: boolean): void {
    this.container.setVisible(visible);
  }

  layout(viewportWidth: number): void {
    const compact = viewportWidth < 520;
    const margin = compact ? 10 : 14;
    const top = compact ? 10 : 12;
    this.container.setPosition(viewportWidth - margin, top);
    this.container.setScale(compact ? 0.96 : 1);
  }

  updateState(
    mode: CameraMode,
    currentZoom: number,
    overviewZoom: number,
    maxZoom: number
  ): void {
    this.canZoomOut = mode === 'inspection';
    this.canZoomIn = currentZoom < maxZoom * 0.98;

    this.zoomOutText.setAlpha(this.canZoomOut ? 1 : 0.35);
    this.zoomOutText.setColor(
      this.canZoomOut ? PALETTE.hudText : PALETTE.hudMuted
    );

    this.zoomInText.setAlpha(this.canZoomIn ? 1 : 0.35);
    this.zoomInText.setColor(
      this.canZoomIn ? PALETTE.hudText : PALETTE.hudMuted
    );

    if (mode === 'inspection') {
      const ratio = currentZoom / Math.max(overviewZoom, 0.01);
      this.resetText.setText(`${ratio.toFixed(1)}× ↺`);
      this.resetText.setColor('#c79b58');
    } else {
      this.resetText.setText('FIT');
      this.resetText.setColor(PALETTE.hudMuted);
    }
  }

  destroy(): void {
    this.container.destroy();
  }
}
