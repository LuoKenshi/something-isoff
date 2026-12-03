import * as Phaser from 'phaser';
import {
  REPORTABLE_OBJECTS,
  type DeductionSubmission,
  type DeductionValidationResult,
} from '../core/deduction.ts';
import { MAX_REPORT_LENGTH } from '../core/naturalLanguageTypes.ts';
import type { DraftDeduction } from '../core/sessionTypes.ts';

export type ReportModalMode = 'draft' | 'immediate';

export type ReportModalSubmitOutcome = {
  readonly accepted: boolean;
  readonly feedbackMessage: string;
  readonly tone?: 'neutral' | 'success' | 'warning' | 'error';
  readonly validation?: DeductionValidationResult;
};

export type ReportModalCallbacks = {
  readonly onSubmit: (
    submission: DeductionSubmission,
    editingDraftId: string | null
  ) => ReportModalSubmitOutcome;
  readonly onOpenReview?: () => void;
  readonly onClose: () => void;
};

const RELATED_OBJECT_OPTIONS = REPORTABLE_OBJECTS.filter(
  (item) => item.objectId !== 'room'
);

/**
 * Natural-language anomaly reporting overlay built on native DOM controls over
 * the Phaser canvas so mobile/desktop keyboards, paste, selection, and backspace
 * work smoothly without triggering gameplay hotkeys or leaking behavior hints.
 */
export class ReportModal {
  readonly objects: Phaser.GameObjects.GameObject[] = [];

  private readonly callbacks: ReportModalCallbacks;
  private readonly backdropEl: HTMLDivElement;
  private readonly panelEl: HTMLDivElement;
  private readonly titleEl: HTMLHeadingElement;
  private readonly objectSelectEl: HTMLSelectElement;
  private readonly chipsContainerEl: HTMLDivElement;
  private readonly chipButtons = new Map<string, HTMLButtonElement>();
  private readonly textareaEl: HTMLTextAreaElement;
  private readonly noteHintEl: HTMLSpanElement;
  private readonly charCountEl: HTMLSpanElement;
  private readonly feedbackEl: HTMLDivElement;
  private readonly reviewBtnEl: HTMLButtonElement;
  private readonly submitBtnEl: HTMLButtonElement;

  private openFlag = false;
  private mode: ReportModalMode = 'draft';
  private editingDraftId: string | null = null;
  private selectedAdditional = new Set<string>();
  private readonly unfinished = new Map<
    string,
    { objectId: string; text: string; additional: string[] }
  >();
  private readonly onVisualViewportResize: () => void;

  constructor(_scene: Phaser.Scene, callbacks: ReportModalCallbacks) {
    this.callbacks = callbacks;

    const mountRoot = document.getElementById('app') ?? document.body;

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'nl-report-backdrop';
    this.backdropEl.hidden = true;
    this.backdropEl.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      if (ev.target === this.backdropEl) {
        this.callbacks.onClose();
      }
    });
    for (const event of [
      'mousedown',
      'mouseup',
      'click',
      'touchstart',
      'touchend',
    ]) {
      this.backdropEl.addEventListener(event, (ev) => ev.stopPropagation());
    }

    this.panelEl = document.createElement('div');
    this.panelEl.className = 'nl-report-panel';
    this.panelEl.setAttribute('role', 'dialog');
    this.panelEl.setAttribute('aria-modal', 'true');
    this.panelEl.setAttribute('aria-label', 'Report');

    const headerEl = document.createElement('div');
    headerEl.className = 'nl-report-header';

    this.titleEl = document.createElement('h2');
    this.titleEl.className = 'nl-report-title';
    this.titleEl.textContent = 'What did you notice?';

    const closeTopBtn = document.createElement('button');
    closeTopBtn.type = 'button';
    closeTopBtn.className = 'nl-icon-btn';
    closeTopBtn.textContent = '✕';
    closeTopBtn.setAttribute('aria-label', 'Close report');
    closeTopBtn.addEventListener('click', () => this.callbacks.onClose());

    headerEl.append(this.titleEl, closeTopBtn);

    const objectLabel = document.createElement('label');
    objectLabel.className = 'nl-field-label';
    objectLabel.textContent = 'Object:';

    this.objectSelectEl = document.createElement('select');
    this.objectSelectEl.className = 'nl-select';
    for (const optionDef of REPORTABLE_OBJECTS) {
      const opt = document.createElement('option');
      opt.value = optionDef.objectId;
      opt.textContent = optionDef.label;
      this.objectSelectEl.appendChild(opt);
    }
    this.objectSelectEl.addEventListener('change', () => {
      // Avoid duplicating primary selection inside optional related chips
      this.selectedAdditional.delete(this.objectSelectEl.value);
      this.syncChipStates();
    });
    objectLabel.appendChild(this.objectSelectEl);

    const relatedWrapper = document.createElement('div');
    relatedWrapper.className = 'nl-field-label';
    const relatedCaption = document.createElement('span');
    relatedCaption.textContent = 'Other objects (optional)';
    this.chipsContainerEl = document.createElement('div');
    this.chipsContainerEl.className = 'nl-chips';

    for (const item of RELATED_OBJECT_OPTIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'nl-chip';
      btn.textContent = item.label.replace(
        /^Wall |^Tall |^Bedroom |^Table |^Desk /,
        ''
      );
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', () => {
        if (this.objectSelectEl.value === item.objectId) {
          return;
        }
        if (this.selectedAdditional.has(item.objectId)) {
          this.selectedAdditional.delete(item.objectId);
        } else {
          this.selectedAdditional.add(item.objectId);
        }
        this.syncChipStates();
      });
      this.chipButtons.set(item.objectId, btn);
      this.chipsContainerEl.appendChild(btn);
    }
    relatedWrapper.append(relatedCaption, this.chipsContainerEl);

    const textLabel = document.createElement('label');
    textLabel.className = 'nl-field-label';
    textLabel.textContent = 'What did you notice?';

    this.textareaEl = document.createElement('textarea');
    this.textareaEl.className = 'nl-textarea';
    this.textareaEl.maxLength = MAX_REPORT_LENGTH;
    this.textareaEl.rows = 4;
    this.textareaEl.placeholder = 'Write what you noticed in your own words...';
    this.textareaEl.setAttribute(
      'aria-description',
      'Describe the room only. Do not include personal information.'
    );
    this.textareaEl.setAttribute('autocomplete', 'off');
    this.textareaEl.setAttribute('spellcheck', 'true');
    this.textareaEl.addEventListener('input', () => this.updateCharCounter());
    this.textareaEl.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Escape') {
        ev.preventDefault();
        this.callbacks.onClose();
        return;
      }
      if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
        ev.preventDefault();
        this.submitCurrent();
      }
    });
    textLabel.appendChild(this.textareaEl);

    const metaRow = document.createElement('div');
    metaRow.className = 'nl-meta-row';
    this.noteHintEl = document.createElement('span');
    this.noteHintEl.textContent = 'Short answers are fine.';
    this.charCountEl = document.createElement('span');
    this.charCountEl.textContent = `0 / ${MAX_REPORT_LENGTH}`;
    metaRow.append(this.noteHintEl, this.charCountEl);
    const privacy = document.createElement('p');
    privacy.className = 'nl-review-note';
    privacy.textContent =
      'Describe the room only. Keep personal details out. Approved AI tests send unclear reports to OpenAI after the session.';
    textLabel.appendChild(privacy);

    this.feedbackEl = document.createElement('div');
    this.feedbackEl.className = 'nl-feedback';

    const actionsEl = document.createElement('div');
    actionsEl.className = 'nl-actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'nl-btn';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => this.callbacks.onClose());

    this.reviewBtnEl = document.createElement('button');
    this.reviewBtnEl.type = 'button';
    this.reviewBtnEl.className = 'nl-btn';
    this.reviewBtnEl.textContent = 'Review All';
    this.reviewBtnEl.addEventListener('click', () => {
      this.callbacks.onOpenReview?.();
    });

    this.submitBtnEl = document.createElement('button');
    this.submitBtnEl.type = 'button';
    this.submitBtnEl.className = 'nl-btn nl-btn-primary';
    this.submitBtnEl.textContent = 'Save report';
    this.submitBtnEl.addEventListener('click', () => this.submitCurrent());

    actionsEl.append(cancelBtn, this.reviewBtnEl, this.submitBtnEl);

    this.panelEl.append(
      headerEl,
      objectLabel,
      relatedWrapper,
      textLabel,
      metaRow,
      this.feedbackEl,
      actionsEl
    );

    this.panelEl.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Tab') {
        const controls = [
          ...this.panelEl.querySelectorAll<HTMLElement>(
            'button:not(:disabled):not([hidden]), select, textarea'
          ),
        ];
        const first = controls[0];
        const last = controls.at(-1);
        if (ev.shiftKey && document.activeElement === first) {
          ev.preventDefault();
          last?.focus();
        } else if (!ev.shiftKey && document.activeElement === last) {
          ev.preventDefault();
          first?.focus();
        }
      }
      if (ev.key === 'Escape') {
        ev.preventDefault();
        this.callbacks.onClose();
      }
    });

    this.backdropEl.appendChild(this.panelEl);
    mountRoot.appendChild(this.backdropEl);

    this.onVisualViewportResize = () => this.updateViewportConstraints();
    if (typeof window !== 'undefined' && window.visualViewport !== null) {
      window.visualViewport.addEventListener(
        'resize',
        this.onVisualViewportResize
      );
    }
  }

  isOpen(): boolean {
    return this.openFlag;
  }

  open(options?: {
    readonly mode?: ReportModalMode;
    readonly initialObjectId?: string;
    readonly editingDraft?: DraftDeduction;
  }): void {
    this.openFlag = true;
    this.mode = options?.mode ?? 'draft';
    this.editingDraftId = options?.editingDraft?.id ?? null;
    const unfinished = this.unfinished.get(this.editingDraftId ?? 'new');

    const initialObj =
      unfinished?.objectId ??
      options?.editingDraft?.objectId ??
      options?.initialObjectId ??
      REPORTABLE_OBJECTS[0]?.objectId ??
      'mirror';

    const validPrimary = REPORTABLE_OBJECTS.some(
      (item) => item.objectId === initialObj
    )
      ? initialObj
      : (REPORTABLE_OBJECTS[0]?.objectId ?? 'mirror');
    this.objectSelectEl.value = validPrimary;

    this.selectedAdditional.clear();
    for (const id of unfinished?.additional ??
      options?.editingDraft?.additionalObjectIds ??
      []) {
      if (id !== validPrimary) {
        this.selectedAdditional.add(id);
      }
    }
    if (
      options?.editingDraft?.linkedObjectId !== undefined &&
      options.editingDraft.linkedObjectId !== validPrimary
    ) {
      this.selectedAdditional.add(options.editingDraft.linkedObjectId);
    }

    this.textareaEl.value =
      unfinished?.text ?? options?.editingDraft?.reportText ?? '';
    this.updateCharCounter();
    this.syncChipStates();

    this.titleEl.textContent =
      this.editingDraftId !== null
        ? 'Edit Report'
        : this.mode === 'immediate'
          ? 'Practice Report'
          : 'Report';

    this.submitBtnEl.textContent =
      this.mode === 'immediate'
        ? 'Check'
        : this.editingDraftId !== null
          ? 'Update report'
          : 'Save report';

    this.reviewBtnEl.hidden = this.mode !== 'draft';
    this.setPhaseNotice(null);
    this.setFeedback('', 'neutral');

    this.backdropEl.hidden = false;
    this.updateViewportConstraints();

    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        if (this.openFlag) {
          this.textareaEl.focus();
        }
      });
    }
  }

  close(): void {
    if (!this.openFlag && this.backdropEl.hidden) {
      return;
    }
    if (this.textareaEl.value.length > 0)
      this.unfinished.set(this.editingDraftId ?? 'new', {
        objectId: this.objectSelectEl.value,
        text: this.textareaEl.value,
        additional: [...this.selectedAdditional],
      });
    this.openFlag = false;
    this.setPhaseNotice(null);
    this.textareaEl.blur();
    this.backdropEl.hidden = true;
  }

  resetUnfinished(): void {
    this.unfinished.clear();
  }

  setPhaseNotice(notice: string | null): void {
    if (notice !== null && notice.length > 0) {
      this.noteHintEl.textContent = notice;
      this.noteHintEl.style.color = '#ff8213';
    } else {
      this.noteHintEl.textContent = 'Keep notes factual and specific.';
      this.noteHintEl.style.color = '';
    }
  }

  layout(_viewportWidth: number, _viewportHeight: number): void {
    if (!this.openFlag) return;
    this.updateViewportConstraints();
  }

  destroy(): void {
    if (typeof window !== 'undefined' && window.visualViewport !== null) {
      window.visualViewport.removeEventListener(
        'resize',
        this.onVisualViewportResize
      );
    }
    this.backdropEl.remove();
  }

  private submitCurrent(): void {
    const rawText = this.textareaEl.value.trim();
    if (rawText.length === 0) {
      this.setFeedback(
        'Please describe what you observed before saving.',
        'warning'
      );
      this.textareaEl.focus();
      return;
    }

    const additionalObjectIds = [...this.selectedAdditional];
    const submission: DeductionSubmission = {
      objectId: this.objectSelectEl.value,
      reportText: rawText,
      deductionId: '',
      ...(additionalObjectIds.length > 0 ? { additionalObjectIds } : {}),
    };

    const outcome = this.callbacks.onSubmit(submission, this.editingDraftId);
    this.setFeedback(outcome.feedbackMessage, outcome.tone ?? 'neutral');

    if (this.mode === 'draft' && outcome.accepted) {
      this.unfinished.delete(this.editingDraftId ?? 'new');
      this.textareaEl.value = '';
      this.callbacks.onClose();
    }
  }

  private syncChipStates(): void {
    const primaryId = this.objectSelectEl.value;
    for (const [objectId, btn] of this.chipButtons.entries()) {
      const isPrimary = objectId === primaryId;
      btn.disabled = isPrimary;
      btn.style.opacity = isPrimary ? '0.4' : '1';
      btn.setAttribute(
        'aria-pressed',
        !isPrimary && this.selectedAdditional.has(objectId) ? 'true' : 'false'
      );
    }
  }

  private updateCharCounter(): void {
    this.charCountEl.textContent = `${this.textareaEl.value.length} / ${MAX_REPORT_LENGTH}`;
  }

  private setFeedback(
    message: string,
    tone: 'neutral' | 'success' | 'warning' | 'error'
  ): void {
    this.feedbackEl.textContent = message;
    this.feedbackEl.dataset['tone'] = tone;
  }

  private updateViewportConstraints(): void {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;
    if (vv !== null) {
      const maxH = Math.max(220, Math.floor(vv.height - 20));
      this.panelEl.style.maxHeight = `${maxH}px`;
    } else {
      this.panelEl.style.maxHeight = 'calc(100dvh - 24px)';
    }
  }
}
