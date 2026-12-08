import { panelSurface, panelType, hudLayout } from './panelSurface.ts';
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
  private readonly status: Phaser.GameObjects.Container;
  private readonly phase: Phaser.GameObjects.Text;
  private readonly divider: Phaser.GameObjects.Rectangle;
  private readonly menu: Phaser.GameObjects.Container;
  private readonly prep: Phaser.GameObjects.Container;
  private prepVisible = false;
  constructor(scene: Phaser.Scene, callbacks: HudActionCallbacks) {
    const depth = computeRenderDepth('hud', 0, 14);
    const style = {
      fontFamily: 'Barlow, system-ui, sans-serif',
      fontSize: '13px',
      color: '#f3eee8',
    };
    this.status = scene.add.container(0, 0).setDepth(depth);
    const plate = panelSurface(scene, 0, 0, 206, 48, 'navy').setOrigin(0);
    const accent = scene.add.rectangle(10, 24, 3, 24, 0xffa542);
    this.label = scene.add
      .text(20, 15, '', { ...panelType, fontSize: '14px' })
      .setOrigin(0, 0.5);
    this.phase = scene.add
      .text(20, 33, '', {
        ...panelType,
        fontStyle: 'normal',
        fontSize: '12px',
        color: '#c6d7ed',
      })
      .setOrigin(0, 0.5);
    this.divider = scene.add.rectangle(131, 24, 1, 26, 0x536880);
    this.timer = scene.add
      .text(193, 24, '', {
        ...panelType,
        fontFamily: 'Barlow, system-ui, sans-serif',
        fontSize: '22px',
        color: '#ffb659',
      })
      .setOrigin(1, 0.5);
    this.status.add([
      plate,
      accent,
      this.label,
      this.phase,
      this.divider,
      this.timer,
    ]);

    this.menu = scene.add.container(0, 0).setDepth(depth + 1);
    const menuPlate = panelSurface(scene, 0, 0, 80, 44, 'blue')
      .setOrigin(0)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', callbacks.onMenu);
    const menuIcon = scene.add.graphics().fillStyle(0xffb15a);
    for (const y of [16, 21, 26]) menuIcon.fillRoundedRect(11, y, 14, 2, 1);
    const menuText = scene.add
      .text(32, 22, 'Menu', { ...panelType, fontSize: '14px' })
      .setOrigin(0, 0.5);
    this.menu.add([menuPlate, menuIcon, menuText]);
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
        color: '#ffffff',
        backgroundColor: '#ff8213',
        padding: { x: 12, y: 10 },
      })
      .setOrigin(0, 0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', callbacks.onSubmitAction);
    this.prep.add([panel, hint, begin]);
    this.prep.setVisible(false);
    this.objects.push(this.status, this.menu, this.prep);
    this.layout(scene.scale.width, scene.scale.height, false);
  }
  setGameplayVisible(visible: boolean): void {
    this.status.setVisible(visible);
    this.menu.setVisible(visible);
    this.prep.setVisible(visible && this.prepVisible);
  }
  updateStatus(status: HudStatusView): void {
    this.prepVisible = status.state === 'orientation';
    this.label.setText(status.phaseLabel);
    const subtitle = this.prepVisible
      ? 'Exploration'
      : status.state === 'investigating'
        ? 'Investigation'
        : '';
    this.label.setY(subtitle ? 15 : 24);
    this.phase.setText(subtitle);
    const seconds = status.remainingSeconds;
    const whole = Math.max(0, Math.ceil(seconds ?? 0));
    this.timer.setText(
      this.prepVisible || seconds === null
        ? ''
        : `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
    );
    this.divider.setVisible(this.timer.text !== '');
    this.timer.setColor(whole <= 10 ? '#ff9c8c' : '#ffbc66');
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
    const { margin, menuX } = hudLayout(width);
    this.status
      .setPosition(margin, margin)
      .setScale(Math.min(1, (width - 2 * margin - 88) / 206));
    this.menu.setPosition(menuX, margin);
    this.prep
      .setPosition(width / 2, height - (virtual ? 174 : 38))
      .setScale(Math.min(1, (width - 20) / 340));
  }
  destroy(): void {
    for (const object of this.objects) object.destroy();
  }
}
