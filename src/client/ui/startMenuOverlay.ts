import type * as Phaser from 'phaser';
import { createRandomStandardSession } from '../core/sessionManifests.ts';
import type { SessionManifest } from '../core/sessionTypes.ts';

export type StartMenuCallbacks = {
  readonly onStartSession: (manifest: SessionManifest) => void;
  readonly onStartTutorial: () => void;
  readonly onToggleReducedMotion: (enabled: boolean) => void;
};
type MenuPage = 'home' | 'how-to-play';

/** Native flow layout keeps instructions and actions separate at any viewport size. */
export class StartMenuOverlay {
  readonly objects: Phaser.GameObjects.GameObject[] = [];
  private readonly root = document.createElement('div');
  private readonly body = document.createElement('div');
  private readonly actions = document.createElement('div');
  private page: MenuPage = 'home';
  private reducedMotion = false;

  constructor(
    _scene: Phaser.Scene,
    private readonly callbacks: StartMenuCallbacks
  ) {
    this.root.className = 'start-menu-backdrop';
    this.root.hidden = true;
    for (const event of [
      'pointerdown',
      'pointerup',
      'wheel',
      'touchstart',
      'keydown',
      'keyup',
    ]) {
      this.root.addEventListener(event, (e) => e.stopPropagation());
    }
    const panel = document.createElement('section');
    panel.className = 'start-menu-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', 'Something isoff');
    const header = document.createElement('header');
    const title = document.createElement('h1');
    title.textContent = 'Something isoff';
    const subtitle = document.createElement('p');
    subtitle.textContent = "Everything seems normal. That doesn't mean it is.";
    header.append(title, subtitle);
    this.body.className = 'start-menu-body';
    this.actions.className = 'start-menu-actions';
    panel.append(header, this.body, this.actions);
    this.root.append(panel);
    (document.getElementById('app') ?? document.body).append(this.root);
    this.setPage('home');
  }

  isVisible(): boolean {
    return !this.root.hidden;
  }
  setVisible(visible: boolean, page: MenuPage = 'home'): void {
    this.root.hidden = !visible;
    if (visible) this.setPage(page);
  }
  getPage(): MenuPage {
    return this.page;
  }
  layout(_width: number, _height: number): void {
    /* CSS responds to the WebView. */
  }
  destroy(): void {
    this.root.remove();
  }

  setPage(page: MenuPage): void {
    this.page = page;
    this.body.replaceChildren();
    this.actions.replaceChildren();
    this.body.scrollTop = 0;
    const play = () =>
      this.callbacks.onStartSession(createRandomStandardSession());
    if (page === 'how-to-play') {
      for (const [title, description] of [
        [
          'Look around',
          "Get familiar with the room and how things normally work. Press Begin when you're ready.",
        ],
        [
          "Find what's wrong",
          'Explore the room and interact with things. Pay attention to anything unusual.',
        ],
        [
          'Write what you saw',
          'Save up to seven reports per reality. Menu and report screens pause investigation. The final 30-second deadline continues. Short answers are fine.',
        ],
        [
          'Explore three realities',
          'Learn the normal room before each Begin. Sometimes, nothing is wrong.',
        ],
        ['See how you did', 'Find out what you got right and what you missed.'],
      ]) {
        const section = document.createElement('section');
        const heading = document.createElement('h2');
        heading.textContent = title ?? '';
        const paragraph = document.createElement('p');
        paragraph.textContent = description ?? '';
        section.append(heading, paragraph);
        this.body.append(section);
      }
      this.button(
        this.actions,
        'Play Tutorial',
        this.callbacks.onStartTutorial,
        true
      );
      this.button(this.actions, 'Play', play);
      this.button(this.actions, 'Back', () => this.setPage('home'));
    } else {
      const intro = document.createElement('p');
      intro.textContent =
        'Explore the bedroom across three realities. Notice how things work, test the room, and report anything unusual in your own words.';
      this.body.append(intro);
      this.button(this.body, 'Play', play, true);
      this.button(this.body, 'How to Play', () => this.setPage('how-to-play'));
      this.button(this.body, 'Tutorial', this.callbacks.onStartTutorial);
      const motion = this.button(this.body, '', () => {
        this.reducedMotion = !this.reducedMotion;
        syncMotion();
        this.callbacks.onToggleReducedMotion(this.reducedMotion);
      });
      const syncMotion = () => {
        motion.textContent = this.reducedMotion
          ? 'Reduced motion: On'
          : 'Reduced motion: Off';
        motion.setAttribute('aria-pressed', String(this.reducedMotion));
      };
      syncMotion();
    }
    this.actions.hidden = this.actions.childElementCount === 0;
  }

  private button(
    parent: HTMLElement,
    label: string,
    action: () => void,
    primary = false
  ): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.className = primary ? 'nl-btn nl-btn-primary' : 'nl-btn';
    button.addEventListener('click', action);
    parent.append(button);
    return button;
  }
}
