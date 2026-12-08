import { navigateTo } from '@devvit/web/client';
import * as Phaser from 'phaser';
import type {
  DailyCommunityStats,
  DailyMode,
  DailyPersonalStats,
  DailySharePreviewResponse,
  DailyShareResponse,
} from '../../shared/dailyContract.ts';
import { DEFAULT_ANOMALY_REGISTRY } from '../core/anomalyDefinitions.ts';
import { getReportableObjectLabel } from '../core/deduction.ts';
import type {
  LockedDeductionOutcome,
  RealityEvaluationResult,
  SessionEvaluationSummary,
} from '../core/sessionTypes.ts';
import { copyScorecardText } from '../services/daily.ts';

export type ResultsModalCallbacks = {
  readonly onMainMenu: () => void;
  readonly onRetryEvaluation?: () => void;
};

export type ResultsModalDailyMeta = {
  readonly dailyChallengeNumber?: number;
  readonly dailyAttemptMode?: DailyMode | null;
  readonly rank?: number | null;
  readonly totalParticipants?: number;
  readonly personalStats?: DailyPersonalStats | null;
  readonly communityStats?: DailyCommunityStats | null;
  readonly onRequestSharePreview?: () => Promise<DailySharePreviewResponse>;
  readonly onConfirmShare?: () => Promise<DailyShareResponse>;
};

type ResultsViewMode = 'summary' | 'review';

function isDeductionAccepted(d: LockedDeductionOutcome): boolean {
  return (
    d.status === 'correct' ||
    d.status === 'partial-compound' ||
    d.status === 'confirmed-compound'
  );
}

function getStatusBadgeLabel(d: LockedDeductionOutcome): {
  readonly icon: string;
  readonly label: string;
  readonly tone: 'correct' | 'incorrect' | 'pending';
} {
  if (d.status === 'technical-failure') {
    return {
      icon: '!',
      label: 'Pending Evaluation',
      tone: 'pending',
    };
  }
  if (isDeductionAccepted(d)) {
    return {
      icon: '✓',
      label: 'Correct',
      tone: 'correct',
    };
  }
  return {
    icon: '✕',
    label: 'Incorrect',
    tone: 'incorrect',
  };
}

function getSubjectDisplay(d: LockedDeductionOutcome): string {
  const extra =
    d.additionalObjectIds ??
    (d.linkedObjectId !== undefined ? [d.linkedObjectId] : []);
  if (extra.length === 0) {
    return getReportableObjectLabel(d.objectId);
  }
  return `${getReportableObjectLabel(d.objectId)} + ${extra
    .map(getReportableObjectLabel)
    .join(', ')}`;
}

/**
 * Simplified primary Results screen paired with a dedicated, bounded, scrollable
 * reality-by-reality Investigation Review overlay plus official ranking, streaks,
 * community overview, and spoiler-free Reddit comment scorecard sharing.
 */
export class ResultsModal {
  readonly objects: Phaser.GameObjects.GameObject[] = [];

  private readonly callbacks: ResultsModalCallbacks;
  private readonly backdropEl: HTMLDivElement;
  private readonly panelEl: HTMLDivElement;
  private readonly headerEl: HTMLDivElement;
  private readonly titleEl: HTMLHeadingElement;
  private readonly realityNavEl: HTMLDivElement;
  private readonly prevBtnEl: HTMLButtonElement;
  private readonly realityLabelEl: HTMLSpanElement;
  private readonly nextBtnEl: HTMLButtonElement;
  private readonly scrollEl: HTMLDivElement;
  private readonly footerEl: HTMLDivElement;

  private summary: SessionEvaluationSummary | null = null;
  private dailyMeta: ResultsModalDailyMeta | null = null;
  private viewMode: ResultsViewMode = 'summary';
  private realityCursor = 0;
  private openFlag = false;
  private checkingEvaluation = false;
  private sharePreview: DailySharePreviewResponse | null = null;
  private sharePreviewOpen = false;
  private shareBusy = false;
  private shareResultMessage: string | null = null;

  setCheckingEvaluation(checking: boolean): void {
    this.checkingEvaluation = checking;
    if (this.openFlag) this.render();
  }

  constructor(_scene: Phaser.Scene, callbacks: ResultsModalCallbacks) {
    this.callbacks = callbacks;
    const mountRoot = document.getElementById('app') ?? document.body;

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'nl-results-backdrop';
    this.backdropEl.hidden = true;
    const stopPropagation = (ev: Event): void => {
      ev.stopPropagation();
    };
    this.backdropEl.addEventListener('pointerdown', stopPropagation);
    this.backdropEl.addEventListener('wheel', stopPropagation, {
      passive: true,
    });
    this.backdropEl.addEventListener('touchstart', stopPropagation, {
      passive: true,
    });

    this.panelEl = document.createElement('div');
    this.panelEl.className = 'nl-results-panel';
    this.panelEl.setAttribute('role', 'dialog');
    this.panelEl.setAttribute('aria-modal', 'true');
    this.panelEl.setAttribute('aria-label', 'Investigation Results');

    this.headerEl = document.createElement('div');
    this.headerEl.className = 'nl-results-header';

    this.titleEl = document.createElement('h2');
    this.titleEl.className = 'nl-results-title';
    this.titleEl.textContent = 'Investigation Complete';

    this.realityNavEl = document.createElement('div');
    this.realityNavEl.className = 'nl-reality-nav';

    this.prevBtnEl = document.createElement('button');
    this.prevBtnEl.type = 'button';
    this.prevBtnEl.className = 'nl-icon-btn';
    this.prevBtnEl.classList.add('nl-chevron-prev');
    this.prevBtnEl.setAttribute('aria-label', 'Previous reality');
    this.prevBtnEl.addEventListener('click', () => this.stepReality(-1));

    this.realityLabelEl = document.createElement('span');
    this.realityLabelEl.className = 'nl-reality-label';

    this.nextBtnEl = document.createElement('button');
    this.nextBtnEl.type = 'button';
    this.nextBtnEl.className = 'nl-icon-btn';
    this.nextBtnEl.classList.add('nl-chevron-next');
    this.nextBtnEl.setAttribute('aria-label', 'Next reality');
    this.nextBtnEl.addEventListener('click', () => this.stepReality(1));

    this.realityNavEl.append(
      this.prevBtnEl,
      this.realityLabelEl,
      this.nextBtnEl
    );
    this.headerEl.append(this.titleEl, this.realityNavEl);

    this.scrollEl = document.createElement('div');
    this.scrollEl.className = 'nl-results-scroll';

    this.footerEl = document.createElement('div');
    this.footerEl.className = 'nl-results-footer';

    this.panelEl.append(this.headerEl, this.scrollEl, this.footerEl);
    this.backdropEl.appendChild(this.panelEl);
    mountRoot.appendChild(this.backdropEl);
  }

  isOpen(): boolean {
    return this.openFlag;
  }

  open(
    summary: SessionEvaluationSummary,
    dailyMeta?: ResultsModalDailyMeta | null
  ): void {
    this.openFlag = true;
    this.summary = summary;
    this.dailyMeta = dailyMeta ?? null;
    this.viewMode = 'summary';
    this.realityCursor = 0;
    this.sharePreview = null;
    this.sharePreviewOpen = false;
    this.shareBusy = false;
    this.shareResultMessage = null;
    this.backdropEl.hidden = false;
    this.render();
  }

  close(): void {
    if (!this.openFlag && this.backdropEl.hidden) {
      return;
    }
    this.openFlag = false;
    this.backdropEl.hidden = true;
  }

  layout(_viewportWidth: number, _viewportHeight: number): void {
    // Handled responsively via CSS flex layout and viewport-bounded container
  }

  destroy(): void {
    this.backdropEl.remove();
  }

  getScrollElementForTest(): HTMLDivElement {
    return this.scrollEl;
  }

  setViewForTest(view: ResultsViewMode, realityIndex = 0): void {
    this.viewMode = view;
    this.realityCursor = realityIndex;
    this.render();
  }

  private stepReality(delta: number): void {
    if (this.summary === null || this.summary.realityResults.length <= 1) {
      return;
    }
    const len = this.summary.realityResults.length;
    this.realityCursor = (this.realityCursor + delta + len) % len;
    this.render();
  }

  private async handleOpenSharePreview(): Promise<void> {
    if (!this.dailyMeta?.onRequestSharePreview || this.shareBusy) return;
    this.shareBusy = true;
    this.shareResultMessage = null;
    this.render();
    try {
      this.sharePreview = await this.dailyMeta.onRequestSharePreview();
      this.sharePreviewOpen = true;
    } catch {
      this.shareResultMessage =
        'Unable to prepare scorecard preview right now.';
    } finally {
      this.shareBusy = false;
      this.render();
    }
  }

  private async handleConfirmSharePost(): Promise<void> {
    if (!this.dailyMeta?.onConfirmShare || this.shareBusy) return;
    this.shareBusy = true;
    this.shareResultMessage = null;
    this.render();
    try {
      const response = await this.dailyMeta.onConfirmShare();
      if (response.shared) {
        this.shareResultMessage =
          'Scorecard posted to the Daily Mystery score thread!';
        if (this.sharePreview) {
          this.sharePreview = {
            ...this.sharePreview,
            alreadyShared: true,
            shareBlockedReason: 'Already shared.',
          };
        }
      } else {
        this.shareResultMessage =
          response.fallbackReason ??
          'Unable to post automatically. Use Copy Score below to share manually.';
        if (response.scoreText && !this.sharePreview) {
          this.sharePreview = {
            challengeId: '',
            displayNumber: this.dailyMeta.dailyChallengeNumber ?? 1,
            scoreText: response.scoreText,
            alreadyShared: response.alreadyShared,
            pinnedCommentExists: true,
            shareBlockedReason: response.fallbackReason ?? null,
          };
        }
      }
    } catch {
      this.shareResultMessage =
        'Failed to post scorecard comment. You can still copy your scorecard below.';
    } finally {
      this.shareBusy = false;
      this.render();
    }
  }

  private render(): void {
    const s = this.summary;
    if (s === null) return;

    this.scrollEl.innerHTML = '';
    this.scrollEl.scrollTop = 0;
    this.footerEl.innerHTML = '';

    if (this.viewMode === 'summary') {
      this.renderSummaryView(s);
      if (this.sharePreviewOpen || this.shareResultMessage !== null) {
        const shareTarget =
          this.scrollEl.querySelector('.sio-share-preview') ??
          this.scrollEl.querySelector('.sio-share-feedback');
        if (shareTarget !== null) {
          shareTarget.scrollIntoView({ block: 'end' });
        }
      }
    } else {
      this.renderReviewView(s);
    }
  }

  private renderSummaryView(s: SessionEvaluationSummary): void {
    const meta = this.dailyMeta;
    const dayStr =
      meta?.dailyChallengeNumber !== undefined
        ? `#${String(Math.max(1, meta.dailyChallengeNumber)).padStart(3, '0')}`
        : null;
    this.titleEl.textContent =
      s.status === 'abandoned'
        ? 'Session Ended'
        : dayStr !== null
          ? `Daily Mystery ${dayStr}`
          : 'Your results';
    this.realityNavEl.hidden = true;

    const m = s.provisionalMetrics;
    const pending =
      this.checkingEvaluation || m.pendingTechnicalEvaluations > 0;
    const accuracyText =
      m.accuracyPercent === null ? 'N/A' : `${m.accuracyPercent}%`;

    const heroEl = document.createElement('div');
    heroEl.className = 'nl-score-hero';

    const scoreVal = document.createElement('div');
    scoreVal.className = 'nl-score-value';
    scoreVal.textContent = pending
      ? this.checkingEvaluation
        ? 'Checking reports...'
        : 'Evaluation pending'
      : `${m.provisionalScore} / 1000`;

    heroEl.appendChild(scoreVal);

    if (meta?.dailyAttemptMode === 'official' && !pending) {
      const badge = document.createElement('div');
      badge.className = 'sio-results-badge sio-results-badge--official';
      badge.textContent =
        meta.rank !== null && meta.rank !== undefined
          ? `Official Rank #${meta.rank} of ${meta.totalParticipants ?? meta.rank}`
          : 'Official Ranked Score';
      heroEl.appendChild(badge);
    } else if (meta?.dailyAttemptMode === 'dev-replay') {
      const badge = document.createElement('div');
      badge.className = 'sio-results-badge sio-results-badge--dev';
      badge.textContent = 'Developer Replay (Unranked)';
      heroEl.appendChild(badge);
    }

    const metricsList = document.createElement('div');
    metricsList.className = 'nl-stats-list';

    const rows: readonly [string, string][] = [
      ['Accuracy', accuracyText],
      ['Correct findings', String(m.correctDeductions)],
      ['Incorrect findings', String(m.incorrectDeductions)],
      ['Things you missed', String(m.missedAnomalies)],
    ];

    for (const [label, value] of rows) {
      const rowEl = document.createElement('div');
      rowEl.className = 'nl-stat-row';

      const lbl = document.createElement('span');
      lbl.className = 'nl-stat-label';
      lbl.textContent = label;

      const val = document.createElement('span');
      val.className = 'nl-stat-val';
      val.textContent = value;

      rowEl.append(lbl, val);
      metricsList.appendChild(rowEl);
    }

    this.scrollEl.append(heroEl);
    if (!pending) this.scrollEl.append(metricsList);

    if (
      !pending &&
      meta?.personalStats &&
      meta.personalStats.totalCompleted > 0
    ) {
      const ps = meta.personalStats;
      const streakCard = document.createElement('div');
      streakCard.className = 'sio-meta-card';
      const bestText =
        ps.personalBestScore !== null ? `${ps.personalBestScore} / 1000` : '—';
      streakCard.textContent = `Streak: ${ps.currentStreak} ${ps.currentStreak === 1 ? 'day' : 'days'} (Best ${ps.bestStreak}) · Personal Best: ${bestText} · Completed: ${ps.totalCompleted}`;
      this.scrollEl.append(streakCard);
    }

    if (
      !pending &&
      meta?.communityStats &&
      meta.communityStats.completions > 0
    ) {
      const cs = meta.communityStats;
      const commCard = document.createElement('div');
      commCard.className = 'sio-meta-card';
      const avgScoreText =
        cs.averageScore !== null ? `${cs.averageScore} / 1,000` : '—';
      const avgAccText =
        cs.accuracyAveragePercent !== null
          ? `${cs.accuracyAveragePercent}%`
          : '—';
      commCard.textContent = `Community: ${cs.completions} completed · Avg ${avgScoreText} (${avgAccText} accuracy) · Perfect 1,000s: ${cs.perfectScores}`;
      this.scrollEl.append(commCard);
    }

    if (this.sharePreviewOpen && this.sharePreview !== null) {
      this.renderSharePreviewBox(this.sharePreview);
    }

    if (this.shareResultMessage !== null) {
      const msg = document.createElement('p');
      msg.className = 'sio-share-feedback';
      msg.textContent = this.shareResultMessage;
      this.scrollEl.append(msg);
    }

    if (pending) {
      const notice = document.createElement('p');
      notice.className = 'nl-review-note';
      notice.textContent =
        'Your reports are saved for this session. Unfinished checks do not count as wrong. Keep this screen open to retry.';
      this.scrollEl.append(notice);
      if (!this.checkingEvaluation) {
        const retry = document.createElement('button');
        retry.className = 'nl-btn nl-btn-primary';
        retry.textContent = 'Retry pending reports';
        retry.addEventListener('click', () =>
          this.callbacks.onRetryEvaluation?.()
        );
        this.scrollEl.append(retry);
      }
    }

    const reviewBtn = document.createElement('button');
    reviewBtn.type = 'button';
    reviewBtn.className = 'nl-btn nl-btn-primary';
    reviewBtn.textContent = 'Review Investigation';
    reviewBtn.disabled = pending;
    reviewBtn.addEventListener('click', () => {
      this.viewMode = 'review';
      this.realityCursor = 0;
      this.render();
    });

    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.className = 'nl-btn';
    menuBtn.textContent = 'Main Menu';
    menuBtn.addEventListener('click', () => this.callbacks.onMainMenu());

    this.footerEl.append(menuBtn);

    if (
      !pending &&
      meta?.dailyAttemptMode === 'official' &&
      meta.onRequestSharePreview !== undefined
    ) {
      const shareBtn = document.createElement('button');
      shareBtn.type = 'button';
      shareBtn.className = 'nl-btn';
      shareBtn.textContent = this.shareBusy
        ? 'Loading...'
        : 'Share to Comments';
      shareBtn.disabled = this.shareBusy;
      shareBtn.addEventListener('click', () => {
        void this.handleOpenSharePreview();
      });
      this.footerEl.append(shareBtn);
    }

    this.footerEl.append(reviewBtn);
  }

  private renderSharePreviewBox(preview: DailySharePreviewResponse): void {
    const box = document.createElement('div');
    box.className = 'sio-share-preview';

    const title = document.createElement('div');
    title.className = 'sio-share-preview-title';
    title.textContent = 'Spoiler-Free Scorecard Preview';

    const pre = document.createElement('pre');
    pre.className = 'sio-share-preview-text';
    pre.textContent = preview.scoreText;

    const btnRow = document.createElement('div');
    btnRow.className = 'sio-share-preview-actions';

    if (!preview.alreadyShared && preview.pinnedCommentExists) {
      const postBtn = document.createElement('button');
      postBtn.type = 'button';
      postBtn.className = 'nl-btn nl-btn-primary';
      postBtn.textContent = this.shareBusy
        ? 'Posting...'
        : 'Post to Score Thread';
      postBtn.disabled = this.shareBusy;
      postBtn.addEventListener('click', () => {
        void this.handleConfirmSharePost();
      });
      btnRow.append(postBtn);
    } else if (preview.shareBlockedReason) {
      const reasonEl = document.createElement('p');
      reasonEl.className = 'nl-review-note';
      reasonEl.textContent = preview.shareBlockedReason;
      box.append(reasonEl);
    }

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'nl-btn';
    copyBtn.textContent = 'Copy Score';
    copyBtn.addEventListener('click', () => {
      void copyScorecardText(preview.scoreText).then((copied) => {
        this.shareResultMessage = copied
          ? 'Scorecard copied to clipboard!'
          : 'Clipboard unavailable in this browser context.';
        this.render();
      });
    });

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'nl-btn';
    cancelBtn.textContent = 'Close Preview';
    cancelBtn.addEventListener('click', () => {
      this.sharePreviewOpen = false;
      this.render();
    });

    if (preview.officialPostUrl) {
      const officialBtn = document.createElement('button');
      officialBtn.type = 'button';
      officialBtn.className = 'nl-btn';
      officialBtn.textContent = 'Official Daily Post';
      const url = preview.officialPostUrl;
      officialBtn.addEventListener('click', () => navigateTo(url));
      btnRow.append(officialBtn);
    }
    btnRow.append(copyBtn, cancelBtn);
    box.append(title, pre, btnRow);
    this.scrollEl.append(box);
  }

  private renderReviewView(s: SessionEvaluationSummary): void {
    const total = s.realityResults.length;
    if (total === 0) {
      this.titleEl.textContent = 'Investigation Review';
      this.realityNavEl.hidden = true;
      const empty = document.createElement('p');
      empty.className = 'nl-review-note';
      empty.textContent = 'No realities were completed before exiting.';
      this.scrollEl.appendChild(empty);
    } else {
      const r = s.realityResults[this.realityCursor] ?? s.realityResults[0];
      if (r !== undefined) {
        this.titleEl.textContent = `Reality ${r.realityNumber} of ${total}`;
        this.realityNavEl.hidden = total <= 1;
        this.realityLabelEl.textContent = `${this.realityCursor + 1} / ${total}`;
        this.renderRealityContent(r);
      }
    }

    const overviewBtn = document.createElement('button');
    overviewBtn.type = 'button';
    overviewBtn.className = 'nl-btn nl-btn-primary';
    overviewBtn.textContent = 'Overview';
    overviewBtn.addEventListener('click', () => {
      this.viewMode = 'summary';
      this.render();
    });

    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.className = 'nl-btn';
    menuBtn.textContent = 'Main Menu';
    menuBtn.addEventListener('click', () => this.callbacks.onMainMenu());

    this.footerEl.append(menuBtn, overviewBtn);
  }

  private renderRealityContent(r: RealityEvaluationResult): void {
    if (r.wasActuallyStable) {
      const banner = document.createElement('div');
      banner.className = 'nl-stable-banner';

      const heading = document.createElement('div');
      heading.className = 'nl-stable-heading';
      heading.textContent = 'Nothing was wrong.';

      const sub = document.createElement('div');
      sub.className = 'nl-stable-sub';
      sub.textContent = 'Everything in this reality was normal.';

      banner.append(heading, sub);
      this.scrollEl.appendChild(banner);

      if (r.declaredStable) {
        const badge = document.createElement('div');
        badge.className = 'nl-review-note';
        badge.textContent =
          '✓ You correctly chose "Nothing seems out of place."';
        this.scrollEl.appendChild(badge);
        return;
      }

      if (r.lockedDeductions.length > 0) {
        const secHeading = document.createElement('h3');
        secHeading.className = 'nl-section-heading';
        secHeading.textContent = 'Your reports';
        this.scrollEl.appendChild(secHeading);
        this.renderDeductionCards(r.lockedDeductions);
      }
      return;
    }

    const dedHeading = document.createElement('h3');
    dedHeading.className = 'nl-section-heading';
    dedHeading.textContent = 'Your reports';
    this.scrollEl.appendChild(dedHeading);

    if (r.declaredStable) {
      const card = document.createElement('div');
      card.className = 'nl-deduction-card';
      card.dataset['tone'] = 'incorrect';

      const statusRow = document.createElement('div');
      statusRow.className = 'nl-card-status';
      statusRow.textContent = '✕ Incorrect';

      const quote = document.createElement('div');
      quote.className = 'nl-card-quote';
      quote.textContent = '"Nothing seems out of place."';

      const expl = document.createElement('div');
      expl.className = 'nl-card-explanation';
      expl.textContent = 'Something unusual happened in this reality.';

      card.append(statusRow, quote, expl);
      this.scrollEl.appendChild(card);
    } else if (r.lockedDeductions.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'nl-review-note';
      empty.textContent = 'You did not submit any reports for this reality.';
      this.scrollEl.appendChild(empty);
    } else {
      this.renderDeductionCards(r.lockedDeductions);
    }

    const missed = r.anomalyBreakdown.filter((a) => !a.discovered);
    if (missed.length > 0) {
      const missedHeading = document.createElement('h3');
      missedHeading.className = 'nl-section-heading';
      missedHeading.textContent = 'Things you missed';
      this.scrollEl.appendChild(missedHeading);

      for (const anomaly of missed) {
        const def = DEFAULT_ANOMALY_REGISTRY.get(anomaly.anomalyId);
        const card = document.createElement('div');
        card.className = 'nl-missed-card';

        const titleEl = document.createElement('div');
        titleEl.className = 'nl-missed-title';
        titleEl.textContent = def?.internalName ?? anomaly.internalName;

        card.append(titleEl);
        this.scrollEl.appendChild(card);
      }
    }
  }

  private renderDeductionCards(
    deductions: readonly LockedDeductionOutcome[]
  ): void {
    for (const d of deductions) {
      const status = getStatusBadgeLabel(d);
      const card = document.createElement('div');
      card.className = 'nl-deduction-card';
      card.dataset['tone'] = status.tone;

      const statusRow = document.createElement('div');
      statusRow.className = 'nl-card-status';
      statusRow.textContent = `${status.icon} ${status.label} · ${getSubjectDisplay(d)}`;

      const quote = document.createElement('div');
      quote.className = 'nl-card-quote';
      quote.textContent = d.reportText ? `"${d.reportText}"` : d.deductionLabel;

      const expl = document.createElement('div');
      expl.className = 'nl-card-explanation';
      expl.textContent = d.feedbackMessage;

      card.append(statusRow, quote, expl);
      this.scrollEl.appendChild(card);
    }
  }
}
