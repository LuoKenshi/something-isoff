import * as Phaser from 'phaser';
import { getReportableObjectLabel } from '../core/deduction.ts';
import { computeRenderDepth } from '../core/depthSorting.ts';
import { PALETTE } from '../core/palette.ts';
import type { SessionEvaluationSummary } from '../core/sessionTypes.ts';

export type ResultsModalCallbacks = {
  readonly onReviewLog: () => void;
  readonly onPlayPractice: () => void;
  readonly onMainMenu: () => void;
};

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${String(rem).padStart(2, '0')}s`;
}

/**
 * End-of-investigation results & full reality-by-reality truth reveal modal.
 * Only displayed after a standard investigation finishes or is abandoned.
 */
export class ResultsModal {
  readonly objects: Phaser.GameObjects.GameObject[] = [];

  private readonly backdrop: Phaser.GameObjects.Rectangle;
  private readonly panel: Phaser.GameObjects.Container;
  private readonly titleText: Phaser.GameObjects.Text;
  private readonly accuracyText: Phaser.GameObjects.Text;
  private readonly summaryText: Phaser.GameObjects.Text;
  private readonly realityTitleText: Phaser.GameObjects.Text;
  private readonly breakdownText: Phaser.GameObjects.Text;

  private summary: SessionEvaluationSummary | null = null;
  private realityCursor = 0;
  private openFlag = false;

  constructor(scene: Phaser.Scene, callbacks: ResultsModalCallbacks) {
    const depth = computeRenderDepth('hud', 0, 90);

    this.backdrop = scene.add
      .rectangle(0, 0, scene.scale.width, scene.scale.height, 0x0b0e13, 0.72)
      .setOrigin(0, 0)
      .setDepth(depth)
      .setInteractive();

    this.panel = scene.add.container(0, 0).setDepth(depth + 1);
    const panelBg = scene.add
      .rectangle(0, 0, 368, 438, PALETTE.hudPanel, 0.97)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.85)
      .setInteractive();

    this.titleText = scene.add
      .text(-164, -196, 'INVESTIGATION REPORT', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: PALETTE.hudText,
      })
      .setOrigin(0, 0.5);

    this.accuracyText = scene.add
      .text(164, -196, '0% ACCURACY', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '11.5px',
        fontStyle: 'bold',
        color: '#e6cfa0',
      })
      .setOrigin(1, 0.5);

    const summaryBox = scene.add
      .rectangle(0, -126, 336, 108, 0x20252d, 0.94)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.5);

    this.summaryText = scene.add
      .text(-156, -172, '', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '10.5px',
        color: '#e0e1dc',
        lineSpacing: 3,
      })
      .setOrigin(0, 0);

    // Reality selector bar
    const prevBg = scene.add
      .rectangle(-148, -50, 34, 26, PALETTE.darkDetail, 0.9)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.65)
      .setInteractive({ useHandCursor: true });
    const prevText = scene.add
      .text(-148, -50, '◀', { fontSize: '11px', color: PALETTE.hudText })
      .setOrigin(0.5, 0.5);
    prevBg.on('pointerdown', () => this.stepReality(-1));

    this.realityTitleText = scene.add
      .text(0, -50, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#e6cfa0',
      })
      .setOrigin(0.5, 0.5);

    const nextBg = scene.add
      .rectangle(148, -50, 34, 26, PALETTE.darkDetail, 0.9)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.65)
      .setInteractive({ useHandCursor: true });
    const nextText = scene.add
      .text(148, -50, '▶', { fontSize: '11px', color: PALETTE.hudText })
      .setOrigin(0.5, 0.5);
    nextBg.on('pointerdown', () => this.stepReality(1));

    const detailBox = scene.add
      .rectangle(0, 66, 336, 196, 0x1e232a, 0.95)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.5);

    this.breakdownText = scene.add
      .text(-156, -24, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '10.5px',
        color: '#d8dad5',
        wordWrap: { width: 312 },
        lineSpacing: 3,
      })
      .setOrigin(0, 0);

    const makeFooterBtn = (
      x: number,
      w: number,
      label: string,
      onClick: () => void,
      primary = false
    ): void => {
      const bg = scene.add
        .rectangle(x, 190, w, 34, primary ? 0x333b47 : PALETTE.darkDetail, 0.95)
        .setOrigin(0.5, 0.5)
        .setStrokeStyle(
          1,
          primary ? PALETTE.playerAccent : PALETTE.hudBorder,
          primary ? 0.9 : 0.65
        )
        .setInteractive({ useHandCursor: true });
      const text = scene.add
        .text(x, 190, label, {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '11.5px',
          fontStyle: primary ? 'bold' : 'normal',
          color: primary ? '#e6cfa0' : PALETTE.hudText,
        })
        .setOrigin(0.5, 0.5);
      bg.on('pointerdown', onClick);
      this.panel.add([bg, text]);
    };

    this.panel.add([
      panelBg,
      this.titleText,
      this.accuracyText,
      summaryBox,
      this.summaryText,
      prevBg,
      prevText,
      this.realityTitleText,
      nextBg,
      nextText,
      detailBox,
      this.breakdownText,
    ]);

    makeFooterBtn(-112, 102, 'Review Log', () => callbacks.onReviewLog());
    makeFooterBtn(0, 106, 'Practice Mode', () => callbacks.onPlayPractice());
    makeFooterBtn(112, 102, 'Main Menu', () => callbacks.onMainMenu(), true);

    this.objects.push(this.backdrop, this.panel);
    this.close();
    this.layout(scene.scale.width, scene.scale.height);
  }

  isOpen(): boolean {
    return this.openFlag;
  }

  open(summary: SessionEvaluationSummary): void {
    this.openFlag = true;
    this.summary = summary;
    this.realityCursor = 0;
    this.backdrop.setVisible(true);
    this.panel.setVisible(true);
    this.renderSummary();
  }

  close(): void {
    this.openFlag = false;
    this.backdrop.setVisible(false);
    this.panel.setVisible(false);
  }

  layout(viewportWidth: number, viewportHeight: number): void {
    this.backdrop.setSize(viewportWidth, viewportHeight);
    const scale = Math.min(
      1,
      (viewportWidth - 16) / 368,
      (viewportHeight - 16) / 438
    );
    this.panel
      .setPosition(viewportWidth / 2, viewportHeight / 2)
      .setScale(scale);
  }

  destroy(): void {
    this.backdrop.destroy();
    this.panel.destroy();
  }

  private stepReality(delta: number): void {
    if (this.summary === null || this.summary.realityResults.length === 0)
      return;
    const len = this.summary.realityResults.length;
    this.realityCursor = (this.realityCursor + delta + len) % len;
    this.renderRealityBreakdown();
  }

  private renderSummary(): void {
    const s = this.summary;
    if (s === null) return;

    this.titleText.setText(
      s.status === 'abandoned' ? 'SESSION ABANDONED' : 'INVESTIGATION COMPLETE'
    );
    this.accuracyText.setText(`${s.accuracyPercent}% ACCURACY`);

    this.summaryText.setText([
      `Realities Completed: ${s.realitiesCompleted}/${s.totalRealities}   Time: ${formatDuration(s.totalInvestigationSeconds)}`,
      `Identified Anomalies: ${s.correctDiscoveries}   Missed: ${s.missedAnomalies}`,
      `Incorrect: ${s.incorrectDeductions}   Insufficient Evidence: ${s.insufficientEvidenceDeductions}`,
      `Compound: ${s.confirmedCompounds} confirmed, ${s.partialCompounds} partial`,
      `Stable Claims: ${s.correctStableDeclarations} right, ${s.incorrectStableDeclarations} wrong (${s.noAssessmentCount} unassessed)`,
    ]);

    this.renderRealityBreakdown();
  }

  private renderRealityBreakdown(): void {
    const s = this.summary;
    if (s === null || s.realityResults.length === 0) {
      this.realityTitleText.setText('No Realities Submitted');
      this.breakdownText.setText('No realities were locked before exit.');
      return;
    }

    const r = s.realityResults[this.realityCursor];
    if (r === undefined) return;

    this.realityTitleText.setText(
      `Reality ${r.realityNumber} of ${s.realityResults.length}${r.timedOut ? ' (Timed Out)' : ''}`
    );

    const lines: string[] = [];

    if (r.wasActuallyStable) {
      lines.push('Actual Reality: Stable (no anomalies existed).');
    } else {
      lines.push('Actual Anomalies:');
      for (const a of r.anomalyBreakdown) {
        let statusTag = 'MISSED';
        if (a.discovered) statusTag = 'FOUND';
        else if (a.partialCompoundOnly) statusTag = 'PARTIAL';
        else if (a.rejectedForInsufficientEvidence) statusTag = 'NO EVIDENCE';
        lines.push(`• [${statusTag}] ${a.internalName}: ${a.symptomSummary}`);
      }
    }

    lines.push('');
    lines.push('Your Assessment:');
    if (r.declaredStable) {
      lines.push(
        r.stableOutcome === 'correct-stable'
          ? '• Declared: Reality appears stable. (CORRECT)'
          : '• Declared: Reality appears stable. (INCORRECT)'
      );
    } else if (r.lockedDeductions.length === 0) {
      lines.push('• No deductions or stable declaration submitted.');
    } else {
      for (const d of r.lockedDeductions) {
        const link =
          d.linkedObjectId !== undefined
            ? ` + ${getReportableObjectLabel(d.linkedObjectId)}`
            : '';
        lines.push(`• [${d.status.toUpperCase()}] ${d.objectLabel}${link}`);
      }
    }

    this.breakdownText.setText(lines);
  }
}
