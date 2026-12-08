import type * as Phaser from 'phaser';
import type { CameraMode } from '../core/cameraLayout.ts';
import { computeRenderDepth } from '../core/depthSorting.ts';
import { panelSurface, panelType, hudLayout } from './panelSurface.ts';

export type ZoomControlCallbacks = {
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onReset: () => void;
};

export class ZoomControlsOverlay {
  readonly objects: Phaser.GameObjects.GameObject[];
  private readonly container: Phaser.GameObjects.Container;
  private readonly zoomOutText: Phaser.GameObjects.Text;
  private readonly resetText: Phaser.GameObjects.Text;
  private readonly zoomInText: Phaser.GameObjects.Text;
  private canZoomOut = false;
  private canZoomIn = true;

  constructor(scene: Phaser.Scene, callbacks: ZoomControlCallbacks) {
    this.container = scene.add
      .container(0, 0)
      .setDepth(computeRenderDepth('hud', 0, 15));
    this.objects = [this.container];
    this.container.add(panelSurface(scene, 0, 0, 140, 44, 'navy').setOrigin(0));
    const segment = (
      x: number,
      width: number,
      label: string,
      fontSize: number,
      onPress: () => void
    ) => {
      const hit = scene.add
        .rectangle(x, 22, width, 44, 0, 0)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', onPress);
      const text = scene.add
        .text(x, 22, label, { ...panelType, fontSize })
        .setOrigin(0.5);
      this.container.add([hit, text]);
      return text;
    };
    this.zoomOutText = segment(22, 44, '−', 22, () => {
      if (this.canZoomOut) callbacks.onZoomOut();
    });
    this.resetText = segment(70, 52, 'FIT', 13, callbacks.onReset);
    this.zoomInText = segment(118, 44, '+', 22, () => {
      if (this.canZoomIn) callbacks.onZoomIn();
    });
    for (const x of [44, 96])
      this.container.add(scene.add.rectangle(x, 22, 1, 20, 0x52677f));
    this.layout(scene.scale.width);
  }

  setVisible(visible: boolean): void {
    this.container.setVisible(visible);
  }

  layout(width: number, height = 0, touch = false): void {
    const { zoomX, zoomY } = hudLayout(width);
    const safe =
      typeof document === 'undefined'
        ? 0
        : parseFloat(
            getComputedStyle(
              document.getElementById('app') ?? document.documentElement
            ).getPropertyValue('--sio-safe-bottom')
          ) || 0;
    this.container.setPosition(
      touch ? (width - 140) / 2 : zoomX,
      touch ? height - 44 - 8 - safe : zoomY
    );
  }

  updateState(
    mode: CameraMode,
    currentZoom: number,
    overviewZoom: number,
    maxZoom: number
  ): void {
    this.canZoomOut = mode === 'inspection';
    this.canZoomIn = currentZoom < maxZoom * 0.98;
    this.zoomOutText.setColor(this.canZoomOut ? '#ffffff' : '#8999ad');
    this.zoomInText.setColor(this.canZoomIn ? '#ffffff' : '#8999ad');
    this.resetText.setText(
      this.canZoomOut
        ? `${(currentZoom / Math.max(overviewZoom, 0.01)).toFixed(1)}×`
        : 'FIT'
    );
    this.resetText.setColor('#ffbc66');
  }

  destroy(): void {
    this.container.destroy();
  }
}
