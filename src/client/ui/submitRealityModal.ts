import type * as Phaser from 'phaser';
import { getReportableObjectLabel } from '../core/deduction.ts';
import type { DraftDeduction } from '../core/sessionTypes.ts';
import { FlowPanel } from './flowPanel.ts';

export type SubmitRealityCallbacks = {
  readonly onEditDraft: (draft: DraftDeduction) => void;
  readonly onRemoveDraft: (draftId: string) => void;
  readonly onToggleStable: (declared: boolean, clearDrafts: boolean) => void;
  readonly onOpenAddDeduction: () => void;
  readonly onConfirmSubmit: () => void;
  readonly onClose: () => void;
};
type ReviewView = {
  title: string;
  remainingSeconds: number | null;
  drafts: readonly DraftDeduction[];
  maxDrafts: number;
  declaredStable: boolean;
  finalizingLocked: boolean;
};
export class SubmitRealityModal {
  readonly objects: Phaser.GameObjects.GameObject[] = [];
  private readonly view: FlowPanel;
  private readonly timer = document.createElement('p');
  private signature = '';
  private clearConfirmation = false;
  private finalizing = false;
  constructor(
    _scene: Phaser.Scene,
    private readonly callbacks: SubmitRealityCallbacks
  ) {
    this.view = new FlowPanel('Reports', callbacks.onClose);
    this.view.panel.insertBefore(this.timer, this.view.body);
  }
  isOpen(): boolean {
    return this.view.isOpen();
  }
  open(state: ReviewView): void {
    this.signature = '';
    this.clearConfirmation = false;
    this.update(state);
    this.view.show();
  }
  close(): void {
    this.view.hide();
  }
  layout(_width: number, _height: number): void {
    /* native responsive flow */
  }
  destroy(): void {
    this.view.destroy();
  }
  updateTimer(seconds: number | null): void {
    this.timer.textContent = this.finalizing
      ? `${Math.ceil(seconds ?? 0)} seconds remaining — deadline continues`
      : 'Investigation paused';
  }
  update(state: ReviewView): void {
    this.finalizing = state.finalizingLocked;
    this.view.title.textContent = state.finalizingLocked
      ? 'Finish your reports'
      : 'Reports';
    this.timer.textContent = state.finalizingLocked
      ? `${Math.ceil(state.remainingSeconds ?? 0)} seconds remaining — deadline continues`
      : 'Investigation paused';
    const signature = JSON.stringify([
      state.drafts,
      state.declaredStable,
      state.maxDrafts,
      state.finalizingLocked,
      this.clearConfirmation,
    ]);
    if (signature === this.signature) return;
    this.signature = signature;
    this.view.body.replaceChildren();
    this.view.actions.replaceChildren();
    const count = document.createElement('p');
    count.textContent = `${state.drafts.length} / ${state.maxDrafts} reports`;
    this.view.body.append(count);
    for (const draft of state.drafts) {
      const row = document.createElement('article');
      row.className = 'report-review-row';
      const subject = document.createElement('h3');
      subject.textContent = getReportableObjectLabel(draft.objectId);
      const text = document.createElement('p');
      text.textContent = draft.reportText;
      const controls = document.createElement('div');
      controls.className = 'flow-actions';
      this.view.button(controls, 'Edit', () =>
        this.callbacks.onEditDraft(draft)
      );
      this.view.button(
        controls,
        'Delete',
        () => this.callbacks.onRemoveDraft(draft.id),
        'danger'
      );
      row.append(subject, text, controls);
      this.view.body.append(row);
    }
    this.view.button(
      this.view.body,
      'New report',
      this.callbacks.onOpenAddDeduction,
      'primary'
    ).disabled = state.drafts.length >= state.maxDrafts || state.declaredStable;
    this.view.button(
      this.view.body,
      this.clearConfirmation
        ? 'Confirm: clear reports and mark stable'
        : state.declaredStable
          ? '✓ Nothing seems out of place'
          : 'Nothing seems out of place',
      () => {
        if (state.drafts.length > 0 && !this.clearConfirmation) {
          this.clearConfirmation = true;
          this.update(state);
          return;
        }
        this.clearConfirmation = false;
        this.callbacks.onToggleStable(
          !state.declaredStable,
          state.drafts.length > 0
        );
      }
    );
    const note = document.createElement('p');
    note.className = 'flow-muted';
    note.textContent = state.declaredStable
      ? 'You have explicitly marked this reality stable.'
      : state.drafts.length === 0
        ? 'No assessment saved. Leaving this empty does not declare the room stable.'
        : 'Reports are saved until you edit or delete them.';
    this.view.body.append(note);
    this.view.button(this.view.actions, 'Back to menu', this.callbacks.onClose);
    this.view.button(
      this.view.actions,
      state.finalizingLocked ? 'Finish now' : 'Submit reality',
      this.callbacks.onConfirmSubmit,
      'primary'
    );
  }
}
