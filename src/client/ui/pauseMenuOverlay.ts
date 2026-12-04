import { FlowPanel } from './flowPanel.ts';

export class PauseMenuOverlay {
  private readonly view: FlowPanel;
  private canAssess = false;
  private finalizing = false;
  constructor(
    private readonly actions: {
      resume: () => void;
      reports: () => void;
      submit: () => void;
      abandon: () => void;
      soundEnabled: () => boolean;
      toggleSound: () => void;
    }
  ) {
    this.view = new FlowPanel('Investigation menu', () =>
      this.open(this.canAssess, this.finalizing)
    );
  }
  isOpen(): boolean {
    return this.view.isOpen();
  }
  close(): void {
    this.view.hide();
  }
  destroy(): void {
    this.view.destroy();
  }
  open(canAssess: boolean, finalizing: boolean): void {
    this.canAssess = canAssess;
    this.finalizing = finalizing;
    this.view.panel.classList.add('pause-panel');
    this.view.title.textContent = finalizing ? 'Finish your reports' : 'Paused';
    this.view.body.textContent = finalizing
      ? 'Exploration has ended. The final report deadline continues in this menu.'
      : canAssess
        ? 'Your investigation is paused.'
        : 'Look around first. Reports unlock after Begin.';
    this.view.actions.replaceChildren();
    this.view.button(
      this.view.actions,
      finalizing ? 'Back to reports' : 'Resume',
      this.actions.resume,
      'primary'
    );
    this.view.button(
      this.view.actions,
      'Reports',
      this.actions.reports
    ).disabled = !canAssess;
    this.view.button(this.view.actions, 'Submit', () =>
      this.confirm('submit')
    ).disabled = !canAssess;
    this.view.button(
      this.view.actions,
      this.actions.soundEnabled() ? 'Sound: On' : 'Sound: Off',
      () => {
        this.actions.toggleSound();
        this.open(this.canAssess, this.finalizing);
      }
    );
    this.view.button(
      this.view.actions,
      'Abandon',
      () => this.confirm('abandon'),
      'danger'
    );
    this.view.show();
  }
  confirm(action: 'submit' | 'abandon'): void {
    this.view.title.textContent =
      action === 'submit' ? 'Submit this reality?' : 'Abandon investigation?';
    this.view.body.textContent =
      action === 'abandon'
        ? 'Your investigation will end without evaluation.'
        : this.finalizing
          ? 'Save the current assessment and continue now?'
          : 'This ends exploration. You will have 30 seconds to finish reports, or you can finish immediately.';
    this.view.actions.replaceChildren();
    this.view.button(this.view.actions, 'Back', () =>
      this.open(this.canAssess, this.finalizing)
    );
    this.view.button(
      this.view.actions,
      action === 'submit' ? 'Submit reality' : 'Abandon investigation',
      action === 'submit' ? this.actions.submit : this.actions.abandon,
      action === 'submit' ? 'primary' : 'danger'
    );
    this.view.show();
  }
}
