import * as Phaser from 'phaser';
import { DEFAULT_ANOMALY_REGISTRY } from '../core/anomalyDefinitions.ts';
import { KNOWLEDGE_BY_ANOMALY_ID } from '../core/anomalyKnowledgeBase.ts';
import { getReportableObjectLabel } from '../core/deduction.ts';
import type {
  LockedDeductionOutcome,
  RealityEvaluationResult,
  SessionEvaluationSummary,
} from '../core/sessionTypes.ts';

export type ResultsModalCallbacks = {
  readonly onReviewLog: () => void;
  readonly onPlayPractice: () => void;
  readonly onMainMenu: () => void;
  readonly onRetryEvaluation?: () => void;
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
 * reality-by-reality Investigation Review overlay.
 *
 * Uses native DOM layout (fixed header, flex scrollable body, fixed footer) so
 * long player reports and multiple explanations wrap and scroll reliably across
 * desktop and mobile WebViews without overflowing footer navigation buttons or
 * using deprecated Phaser masks.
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
  private viewMode: ResultsViewMode = 'summary';
  private realityCursor = 0;
  private openFlag = false;
  private checkingEvaluation = false;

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

    // 1. Fixed Header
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
    this.prevBtnEl.textContent = '◀';
    this.prevBtnEl.setAttribute('aria-label', 'Previous reality');
    this.prevBtnEl.addEventListener('click', () => this.stepReality(-1));

    this.realityLabelEl = document.createElement('span');
    this.realityLabelEl.className = 'nl-reality-label';

    this.nextBtnEl = document.createElement('button');
    this.nextBtnEl.type = 'button';
    this.nextBtnEl.className = 'nl-icon-btn';
    this.nextBtnEl.textContent = '▶';
    this.nextBtnEl.setAttribute('aria-label', 'Next reality');
    this.nextBtnEl.addEventListener('click', () => this.stepReality(1));

    this.realityNavEl.append(
      this.prevBtnEl,
      this.realityLabelEl,
      this.nextBtnEl
    );
    this.headerEl.append(this.titleEl, this.realityNavEl);

    // 2. Scrollable Content Region
    this.scrollEl = document.createElement('div');
    this.scrollEl.className = 'nl-results-scroll';

    // 3. Fixed Footer
    this.footerEl = document.createElement('div');
    this.footerEl.className = 'nl-results-footer';

    this.panelEl.append(this.headerEl, this.scrollEl, this.footerEl);
    this.backdropEl.appendChild(this.panelEl);
    mountRoot.appendChild(this.backdropEl);
  }

  isOpen(): boolean {
    return this.openFlag;
  }

  open(summary: SessionEvaluationSummary): void {
    this.openFlag = true;
    this.summary = summary;
    this.viewMode = 'summary';
    this.realityCursor = 0;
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

  private render(): void {
    const s = this.summary;
    if (s === null) return;

    this.scrollEl.innerHTML = '';
    this.scrollEl.scrollTop = 0;
    this.footerEl.innerHTML = '';

    if (this.viewMode === 'summary') {
      this.renderSummaryView(s);
    } else {
      this.renderReviewView(s);
    }
  }

  private renderSummaryView(s: SessionEvaluationSummary): void {
    this.titleEl.textContent =
      s.status === 'abandoned' ? 'Session Ended' : 'Your results';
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

    const practiceBtn = document.createElement('button');
    practiceBtn.type = 'button';
    practiceBtn.className = 'nl-btn';
    practiceBtn.textContent = 'Practice Mode';
    practiceBtn.addEventListener('click', () =>
      this.callbacks.onPlayPractice()
    );

    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.className = 'nl-btn';
    menuBtn.textContent = 'Main Menu';
    menuBtn.addEventListener('click', () => this.callbacks.onMainMenu());

    this.footerEl.append(practiceBtn, menuBtn, reviewBtn);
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

    const logBtn = document.createElement('button');
    logBtn.type = 'button';
    logBtn.className = 'nl-btn';
    logBtn.textContent = 'Review Log';
    logBtn.addEventListener('click', () => this.callbacks.onReviewLog());

    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.className = 'nl-btn';
    menuBtn.textContent = 'Main Menu';
    menuBtn.addEventListener('click', () => this.callbacks.onMainMenu());

    this.footerEl.append(logBtn, menuBtn, overviewBtn);
  }

  private renderRealityContent(r: RealityEvaluationResult): void {
    // Stable realities: prominent concise confirmation without empty Missed sections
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

    // Anomalous reality: 1. Player deductions first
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
      const noneNote = document.createElement('p');
      noneNote.className = 'nl-review-note';
      noneNote.textContent = 'No reports were submitted for this reality.';
      this.scrollEl.appendChild(noneNote);
    } else {
      this.renderDeductionCards(r.lockedDeductions);
    }

    // 2. Missed anomalies second (genuinely missed only; never partial or discovered)
    const genuinelyMissed = r.anomalyBreakdown.filter(
      (a) => !a.discovered && !a.partialCompoundOnly
    );

    if (genuinelyMissed.length === 0) {
      const allFound = document.createElement('p');
      allFound.className = 'nl-review-note nl-all-found';
      allFound.textContent = '✓ You found everything unusual in this reality.';
      this.scrollEl.appendChild(allFound);
      return;
    }

    const missedHeading = document.createElement('h3');
    missedHeading.className = 'nl-section-heading';
    missedHeading.textContent = 'Things you missed';
    this.scrollEl.appendChild(missedHeading);

    for (const anomaly of genuinelyMissed) {
      const card = document.createElement('div');
      card.className = 'nl-missed-card';

      const def = DEFAULT_ANOMALY_REGISTRY.get(anomaly.anomalyId);
      const kb = KNOWLEDGE_BY_ANOMALY_ID.get(anomaly.anomalyId);

      const title = document.createElement('div');
      title.className = 'nl-missed-title';
      title.textContent = def?.internalName ?? anomaly.internalName;

      const desc = document.createElement('div');
      desc.className = 'nl-card-explanation';
      desc.textContent = kb?.playerExplanation ?? anomaly.symptomSummary;

      card.append(title, desc);
      this.scrollEl.appendChild(card);
    }
  }

  private renderDeductionCards(
    deductions: readonly LockedDeductionOutcome[]
  ): void {
    let compoundFullNoteShown = false;

    for (const d of deductions) {
      const card = document.createElement('div');
      card.className = 'nl-deduction-card';

      const badge = getStatusBadgeLabel(d);
      card.dataset['tone'] = badge.tone;

      const statusRow = document.createElement('div');
      statusRow.className = 'nl-card-status';
      statusRow.textContent = `${badge.icon} ${badge.label} — ${getSubjectDisplay(d)}`;

      const originalText =
        d.reportText.trim().length > 0 ? d.reportText : d.deductionLabel;
      const quote = document.createElement('div');
      quote.className = 'nl-card-quote';
      quote.textContent = `"${originalText}"`;

      let explanationText = d.feedbackMessage;
      if (
        d.status === 'partial-compound' ||
        d.status === 'confirmed-compound'
      ) {
        if (compoundFullNoteShown && d.status === 'partial-compound') {
          explanationText =
            'Contributed an additional verified symptom of the time-infection anomaly.';
        }
        compoundFullNoteShown = true;
      }

      const expl = document.createElement('div');
      expl.className = 'nl-card-explanation';
      expl.textContent = explanationText;

      card.append(statusRow, quote, expl);
      this.scrollEl.appendChild(card);
    }
  }
}
