import type * as Phaser from 'phaser';
import type { CameraMode } from '../core/cameraLayout.ts';
import { computeRenderDepth } from '../core/depthSorting.ts';
import type { SessionState } from '../core/sessionTypes.ts';

export type HudActionCallbacks = {
  readonly onSubmitAction: () => void;
  readonly onMenu: () => void;
};
export type HudStatusView = {
  readonly state: SessionState;
  readonly phaseLabel: string;
  readonly remainingSeconds: number | null;
  readonly draftCount: number;
  readonly maxDrafts: number;
  readonly declaredStable: boolean;
  readonly canReport: boolean;
  readonly submitLabel: string;
  readonly canSubmit: boolean;
};

/** Reality, time, Menu and preparation Begin only. Zoom has its own controls. */
export class HudOverlay {
  readonly objects: Phaser.GameObjects.GameObject[] = [];
  private readonly label: Phaser.GameObjects.Text;
  private readonly timer: Phaser.GameObjects.Text;
  private readonly background: Phaser.GameObjects.Rectangle;
  private readonly menu: Phaser.GameObjects.Text;
  private readonly prep: Phaser.GameObjects.Container;
  private prepVisible = false;
  constructor(scene: Phaser.Scene, callbacks: HudActionCallbacks) {
    const depth = computeRenderDepth('hud', 0, 14);
    const style = {
      fontFamily: 'system-ui, sans-serif',
      fontSize: '13px',
      color: '#f3eee8',
    };
    this.background = scene.add
      .rectangle(10, 10, 210, 38, 0x111c2e, 0.96)
      .setOrigin(0)
      .setDepth(depth);
    this.label = scene.add
      .text(20, 29, 'Look around', style)
      .setOrigin(0, 0.5)
      .setDepth(depth + 1);
    this.timer = scene.add
      .text(210, 29, '', { ...style, color: '#9aafd6' })
      .setOrigin(1, 0.5)
      .setDepth(depth + 1);
    this.menu = scene.add
      .text(0, 0, 'Menu', {
        ...style,
        backgroundColor: '#111c2e',
        padding: { x: 14, y: 11 },
      })
      .setDepth(depth + 1)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', callbacks.onMenu);
    this.prep = scene.add.container(0, 0).setDepth(depth + 1);
    const panel = scene.add
      .rectangle(0, 0, 340, 50, 0x111c2e, 0.98)
      .setStrokeStyle(1, 0xff9836);
    const hint = scene.add
      .text(
        -158,
        0,
        'Explore first. Take your time.\nBegin starts the clock.',
        {
          ...style,
          fontSize: '12px',
        }
      )
      .setOrigin(0, 0.5);
    const begin = scene.add
      .text(88, 0, 'Begin', {
        ...style,
        color: '#111c2e',
        backgroundColor: '#ff8213',
        padding: { x: 12, y: 10 },
      })
      .setOrigin(0, 0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', callbacks.onSubmitAction);
    this.prep.add([panel, hint, begin]);
    this.prep.setVisible(false);
    this.objects.push(
      this.background,
      this.label,
      this.timer,
      this.menu,
      this.prep
    );
    this.layout(scene.scale.width, scene.scale.height, false);
  }
  setGameplayVisible(visible: boolean): void {
    this.background.setVisible(visible && !this.prepVisible);
    this.label.setVisible(visible && !this.prepVisible);
    this.timer.setVisible(visible && !this.prepVisible);
    this.menu.setVisible(visible);
    this.prep.setVisible(visible && this.prepVisible);
  }
  updateStatus(status: HudStatusView): void {
    this.prepVisible = status.state === 'orientation';
    this.label.setText(status.phaseLabel);
    const seconds = status.remainingSeconds;
    const whole = Math.max(0, Math.ceil(seconds ?? 0));
    this.timer.setText(
      this.prepVisible || seconds === null
        ? ''
        : `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
    );
    this.timer.setColor(whole <= 10 ? '#d8493f' : '#9aafd6');
    this.setGameplayVisible(
      !['ready', 'completed', 'abandoned'].includes(status.state)
    );
  }
  layout(
    width: number,
    height: number,
    virtual: boolean,
    _camera: CameraMode = 'overview'
  ): void {
    this.menu.setPosition(
      width < 520 ? 10 : width - 218,
      width < 520 ? 54 : 10
    );
    this.prep
      .setPosition(width / 2, height - (virtual && width < 520 ? 150 : 38))
      .setScale(Math.min(1, (width - 20) / 340));
  }
  destroy(): void {
    for (const object of this.objects) object.destroy();
  }
}
