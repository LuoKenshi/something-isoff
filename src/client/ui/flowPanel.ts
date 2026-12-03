/** Native responsive layout for pause and report navigation. */
export class FlowPanel {
  readonly root = document.createElement('div');
  readonly panel = document.createElement('section');
  readonly title = document.createElement('h2');
  readonly body = document.createElement('div');
  readonly actions = document.createElement('div');
  constructor(label: string, onBack: () => void) {
    this.root.className = 'flow-backdrop';
    this.root.hidden = true;
    this.panel.className = 'flow-panel';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.panel.setAttribute('aria-label', label);
    this.body.className = 'flow-body';
    this.actions.className = 'flow-actions';
    this.panel.append(this.title, this.body, this.actions);
    this.root.append(this.panel);
    (document.getElementById('app') ?? document.body).append(this.root);
    for (const event of [
      'pointerdown',
      'pointerup',
      'mousedown',
      'mouseup',
      'click',
      'wheel',
      'touchstart',
      'touchend',
      'keydown',
      'keyup',
    ])
      this.root.addEventListener(event, (e) => e.stopPropagation());
    this.root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onBack();
      }
      if (e.key !== 'Tab') return;
      const buttons = [
        ...this.root.querySelectorAll<HTMLButtonElement>(
          'button:not(:disabled)'
        ),
      ];
      const first = buttons[0];
      const last = buttons.at(-1);
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    });
  }
  button(
    parent: HTMLElement,
    text: string,
    action: () => void,
    tone = ''
  ): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.className = tone;
    button.addEventListener('click', action);
    parent.append(button);
    return button;
  }
  show(): void {
    this.root.hidden = false;
    this.root
      .querySelector<HTMLButtonElement>('button:not(:disabled)')
      ?.focus();
  }
  hide(): void {
    this.root.hidden = true;
  }
  isOpen(): boolean {
    return !this.root.hidden;
  }
  destroy(): void {
    this.root.remove();
  }
}
