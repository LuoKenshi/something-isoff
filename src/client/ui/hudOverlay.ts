import * as Phaser from 'phaser';
import type { CameraMode } from '../core/cameraLayout.ts';
import { computeRenderDepth } from '../core/depthSorting.ts';
import { PALETTE } from '../core/palette.ts';
import type { SessionState } from '../core/sessionTypes.ts';

export type HudActionCallbacks = {
  readonly onReport: () => void;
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

function formatTimer(seconds: number | null, state: SessionState): string {
  if (state === 'tutorial') return 'TUTORIAL';
  if (state === 'orientation') return '';
  if (seconds === null) return 'UNTIMED';
  const clamped = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Clean player-facing HUD rendered in screen space.
 * Never reveals active anomaly counts, IDs, trigger hints, or deduction correctness.
 */
export class HudOverlay {
  readonly objects: Phaser.GameObjects.GameObject[] = [];

  private readonly headerBg: Phaser.GameObjects.Rectangle;
  private readonly titleText: Phaser.GameObjects.Text;
  private readonly phaseText: Phaser.GameObjects.Text;
  private readonly timerText: Phaser.GameObjects.Text;

  private readonly reportBg: Phaser.GameObjects.Rectangle;
  private readonly reportText: Phaser.GameObjects.Text;
  private readonly submitBg: Phaser.GameObjects.Rectangle;
  private readonly submitText: Phaser.GameObjects.Text;
  private readonly menuBg: Phaser.GameObjects.Rectangle;
  private readonly menuText: Phaser.GameObjects.Text;

  private readonly hintBg: Phaser.GameObjects.Rectangle;
  private readonly hintText: Phaser.GameObjects.Text;
  private readonly prepContainer: Phaser.GameObjects.Container;
  private readonly prepBg: Phaser.GameObjects.Rectangle;
  private readonly prepText: Phaser.GameObjects.Text;
  private readonly prepBeginBg: Phaser.GameObjects.Rectangle;
  private readonly prepBeginText: Phaser.GameObjects.Text;

  private canReportFlag = false;
  private canSubmitFlag = false;
  private prepVisibleFlag = false;

  constructor(scene: Phaser.Scene, callbacks: HudActionCallbacks) {
    const depth = computeRenderDepth('hud', 0, 14);

    this.headerBg = scene.add
      .rectangle(12, 10, 212, 36, PALETTE.hudPanel, 0.8)
      .setOrigin(0, 0)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.45)
      .setDepth(depth);

    this.titleText = scene.add
      .text(22, 15, 'Something isoff', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12.5px',
        fontStyle: 'bold',
        color: PALETTE.hudText,
      })
      .setOrigin(0, 0)
      .setDepth(depth + 1);

    this.phaseText = scene.add
      .text(22, 31, 'READY', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '10px',
        color: PALETTE.hudMuted,
      })
      .setOrigin(0, 0)
      .setDepth(depth + 1);

    this.timerText = scene.add
      .text(214, 24, '', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '12.5px',
        fontStyle: 'bold',
        color: '#e6cfa0',
      })
      .setOrigin(1, 0.5)
      .setDepth(depth + 1);

    const makePill = (
      width: number,
      label: string,
      accent: boolean,
      onClick: () => void
    ): {
      readonly bg: Phaser.GameObjects.Rectangle;
      readonly text: Phaser.GameObjects.Text;
    } => {
      const bg = scene.add
        .rectangle(0, 0, width, 32, accent ? 0x2f3640 : PALETTE.hudPanel, 0.86)
        .setOrigin(0, 0)
        .setStrokeStyle(
          1,
          accent ? PALETTE.playerAccent : PALETTE.hudBorder,
          accent ? 0.85 : 0.5
        )
        .setDepth(depth)
        .setInteractive({ useHandCursor: true });
      const text = scene.add
        .text(0, 0, label, {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '10.5px',
          fontStyle: 'bold',
          color: accent ? '#e6cfa0' : PALETTE.hudText,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(depth + 1);
      bg.on('pointerdown', onClick);
      return { bg, text };
    };

    const reportPill = makePill(68, 'REPORT', false, () => {
      if (this.canReportFlag) callbacks.onReport();
    });
    this.reportBg = reportPill.bg;
    this.reportText = reportPill.text;

    const submitPill = makePill(78, 'SUBMIT', true, () => {
      if (this.canSubmitFlag) callbacks.onSubmitAction();
    });
    this.submitBg = submitPill.bg;
    this.submitText = submitPill.text;

    const menuPill = makePill(54, 'MENU', false, () => callbacks.onMenu());
    this.menuBg = menuPill.bg;
    this.menuText = menuPill.text;

    this.hintBg = scene.add
      .rectangle(0, 0, 220, 22, PALETTE.hudPanel, 0.62)
      .setOrigin(0.5, 1)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.35)
      .setDepth(depth);

    this.hintText = scene.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        color: PALETTE.hudMuted,
      })
      .setOrigin(0.5, 1)
      .setDepth(depth + 1);

    // Compact bottom-center prompt during unlimited "Look around" preparation
    this.prepContainer = scene.add.container(0, 0).setDepth(depth + 2);
    this.prepBg = scene.add
      .rectangle(0, 0, 348, 38, PALETTE.hudPanel, 0.92)
      .setOrigin(0.5, 1)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.75)
      .setInteractive();
    this.prepText = scene.add
      .text(
        -162,
        -19,
        "Get familiar with the room. Press Begin when you're ready.",
        {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '10.5px',
          color: PALETTE.hudText,
          wordWrap: { width: 244 },
        }
      )
      .setOrigin(0, 0.5);
    this.prepBeginBg = scene.add
      .rectangle(130, -19, 68, 26, 0x333b47, 0.96)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.playerAccent, 0.9)
      .setInteractive({ useHandCursor: true });
    this.prepBeginText = scene.add
      .text(130, -19, 'Begin', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11.5px',
        fontStyle: 'bold',
        color: '#e6cfa0',
      })
      .setOrigin(0.5, 0.5);
    this.prepBeginBg.on('pointerdown', () => {
      if (this.prepVisibleFlag && this.canSubmitFlag) {
        callbacks.onSubmitAction();
      }
    });
    this.prepContainer.add([
      this.prepBg,
      this.prepText,
      this.prepBeginBg,
      this.prepBeginText,
    ]);
    this.prepContainer.setVisible(false);

    this.objects.push(
      this.headerBg,
      this.titleText,
      this.phaseText,
      this.timerText,
      this.reportBg,
      this.reportText,
      this.submitBg,
      this.submitText,
      this.menuBg,
      this.menuText,
      this.hintBg,
      this.hintText,
      this.prepContainer
    );

    this.layout(scene.scale.width, scene.scale.height, false, 'overview');
  }

  setGameplayVisible(visible: boolean): void {
    for (const obj of this.objects) {
      if ('setVisible' in obj && typeof obj.setVisible === 'function') {
        obj.setVisible(visible);
      }
    }
  }

  updateStatus(status: HudStatusView): void {
    this.canReportFlag = status.canReport;
    this.canSubmitFlag = status.canSubmit;

    let draftSuffix = '';
    if (status.state === 'finalizing_deductions') {
      draftSuffix = ' · TIME UP';
    } else if (status.declaredStable) {
      draftSuffix = ' · NOTHING WRONG';
    }

    this.phaseText.setText(`${status.phaseLabel}${draftSuffix}`);
    const timerStr = formatTimer(status.remainingSeconds, status.state);
    this.timerText.setText(timerStr);

    if (
      status.remainingSeconds !== null &&
      status.remainingSeconds <= 10 &&
      status.state !== 'ready' &&
      status.state !== 'orientation'
    ) {
      this.timerText.setColor('#e8998d');
    } else if (
      status.remainingSeconds !== null &&
      status.remainingSeconds <= 20 &&
      status.state !== 'ready' &&
      status.state !== 'orientation'
    ) {
      this.timerText.setColor('#e6cfa0');
    } else {
      this.timerText.setColor(PALETTE.hudText);
    }

    const hideReportInPrep = status.state === 'orientation';
    this.reportBg.setVisible(status.state !== 'ready' && !hideReportInPrep);
    this.reportText.setVisible(status.state !== 'ready' && !hideReportInPrep);
    this.reportBg.setAlpha(status.canReport ? 1 : 0.35);
    this.reportText.setAlpha(status.canReport ? 1 : 0.35);

    this.submitText.setText(status.submitLabel);
    this.submitBg.setAlpha(status.canSubmit ? 1 : 0.35);
    this.submitText.setAlpha(status.canSubmit ? 1 : 0.35);

    const showBar = status.state !== 'ready';
    this.setGameplayVisible(showBar);
    this.prepVisibleFlag = status.state === 'orientation';
    this.prepContainer.setVisible(this.prepVisibleFlag);
    this.reportBg.setVisible(showBar && !hideReportInPrep);
    this.reportText.setVisible(showBar && !hideReportInPrep);
    // Keep bottom shortcut bar suppressed during standard gameplay to reduce clutter
    const showHint = status.state === 'tutorial';
    this.hintBg.setVisible(showHint);
    this.hintText.setVisible(showHint);
  }

  layout(
    viewportWidth: number,
    viewportHeight: number,
    virtualControlsVisible: boolean,
    cameraMode: CameraMode = 'overview'
  ): void {
    const compact = viewportWidth < 520;
    const twoRow = viewportWidth < 760;
    const compactLandscape =
      viewportWidth >= viewportHeight && viewportHeight < 520;

    let hintLabel: string;
    if (virtualControlsVisible) {
      hintLabel =
        cameraMode === 'inspection'
          ? 'Stick move · Tap FIT to reset'
          : 'Stick move · Tap object/ACT · + zoom';
    } else {
      hintLabel =
        cameraMode === 'inspection'
          ? 'WASD move · E interact · F report · N log · 0 reset'
          : 'WASD move · E interact · F report · N log · Wheel zoom';
    }

    this.hintText.setText(hintLabel);
    const hintWidth = this.hintText.width + 20;
    this.hintBg.setSize(hintWidth, 22);

    const bottomOffset = virtualControlsVisible && !compactLandscape ? 16 : 10;
    const hintX = viewportWidth / 2;
    const hintY = viewportHeight - bottomOffset;

    this.hintBg.setPosition(hintX, hintY);
    this.hintText.setPosition(hintX, hintY - 4);

    this.hintBg.setVisible(false);
    this.hintText.setVisible(false);

    const prepScale = Math.min(1, (viewportWidth - 20) / 348);
    const prepBottomY =
      virtualControlsVisible && compact && !compactLandscape
        ? viewportHeight - 130
        : viewportHeight - 12;
    this.prepContainer
      .setPosition(viewportWidth / 2, prepBottomY)
      .setScale(prepScale)
      .setVisible(this.prepVisibleFlag);

    const leftMargin = compact ? 10 : 14;
    const topMargin = compact ? 10 : 12;
    const hScale = compact ? 0.92 : 1;
    const headerW = twoRow ? 204 : 238;
    const headerH = 36;

    this.headerBg
      .setPosition(leftMargin, topMargin)
      .setSize(headerW, headerH)
      .setScale(hScale);
    this.titleText
      .setPosition(leftMargin + 10 * hScale, topMargin + 5 * hScale)
      .setScale(hScale);
    this.phaseText
      .setPosition(leftMargin + 10 * hScale, topMargin + 21 * hScale)
      .setScale(hScale);
    this.timerText
      .setPosition(leftMargin + (headerW - 8) * hScale, topMargin + 12 * hScale)
      .setScale(hScale);

    // Position REPORT, SUBMIT, MENU action pills cleanly without colliding with Zoom (- FIT +) or LOG
    const marginRight = compact ? 10 : 14;
    const pScale = compact ? 0.96 : 1;
    if (twoRow) {
      // Second compact row sits cleanly inside the 84px top safe inset below header & zoom pill
      const row2Y = topMargin + 38;
      let cursorX = viewportWidth - marginRight;
      this.menuBg
        .setPosition(cursorX - 54 * pScale, row2Y)
        .setSize(54, 28)
        .setScale(pScale);
      this.menuText
        .setPosition(cursorX - 27 * pScale, row2Y + 14 * pScale)
        .setScale(pScale);
      cursorX -= 58 * pScale;

      this.submitBg
        .setPosition(cursorX - 78 * pScale, row2Y)
        .setSize(78, 28)
        .setScale(pScale);
      this.submitText
        .setPosition(cursorX - 39 * pScale, row2Y + 14 * pScale)
        .setScale(pScale);
      cursorX -= 82 * pScale;

      this.reportBg
        .setPosition(cursorX - 68 * pScale, row2Y)
        .setSize(68, 28)
        .setScale(pScale);
      this.reportText
        .setPosition(cursorX - 34 * pScale, row2Y + 14 * pScale)
        .setScale(pScale);
    } else {
      // Single row aligned immediately left of LOG (148 + 66 = 214px from right)
      let cursorX = viewportWidth - marginRight - 202;
      const rowY = topMargin;
      this.menuBg
        .setPosition(cursorX - 56, rowY)
        .setSize(56, 36)
        .setScale(1);
      this.menuText.setPosition(cursorX - 28, rowY + 18).setScale(1);
      cursorX -= 62;

      this.submitBg
        .setPosition(cursorX - 82, rowY)
        .setSize(82, 36)
        .setScale(1);
      this.submitText.setPosition(cursorX - 41, rowY + 18).setScale(1);
      cursorX -= 88;

      this.reportBg
        .setPosition(cursorX - 70, rowY)
        .setSize(70, 36)
        .setScale(1);
      this.reportText.setPosition(cursorX - 35, rowY + 18).setScale(1);
    }
  }

  destroy(): void {
    for (const obj of this.objects) {
      obj.destroy();
    }
  }
}
