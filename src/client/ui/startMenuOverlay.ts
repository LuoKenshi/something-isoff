import type * as Phaser from 'phaser';
import { ANOMALY_LIBRARY } from '../core/anomalyDefinitions.ts';
import {
  createSingleAnomalyScenario,
  SCENARIO_SHOWCASE_THREE,
  SCENARIO_TIME_INFECTION,
} from '../core/scenarios.ts';
import {
  createPracticeSessionManifest,
  createRandomPracticeSession,
  createRandomStandardSession,
  createSeededMixedSession,
  SESSION_COMPOUND_TEST,
  SESSION_NORMAL_TEST,
} from '../core/sessionManifests.ts';
import type { SessionManifest } from '../core/sessionTypes.ts';

export type StartMenuCallbacks = {
  readonly onStartSession: (manifest: SessionManifest) => void;
  readonly onStartTutorial: () => void;
  readonly onToggleReducedMotion: (enabled: boolean) => void;
};
type MenuPage = 'home' | 'how-to-play' | 'practice';

/** Native flow layout keeps instructions and actions separate at any viewport size. */
export class StartMenuOverlay {
  readonly objects: Phaser.GameObjects.GameObject[] = [];
  private readonly root = document.createElement('div');
  private readonly body = document.createElement('div');
  private readonly actions = document.createElement('div');
  private page: MenuPage = 'home';
  private reducedMotion = false;
  private singleAnomalyIdx = 0;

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
          'Save up to five reports per reality. Time pauses while writing. Short answers are fine.',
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
    } else if (page === 'practice') {
      const hint = document.createElement('p');
      hint.textContent =
        'Practice with instant feedback. Choose a session or explore one anomaly.';
      this.body.append(hint);
      const grid = document.createElement('div');
      grid.className = 'start-menu-grid';
      const practice = (manifest: SessionManifest) =>
        this.callbacks.onStartSession(manifest);
      this.button(
        grid,
        'Random Practice (3x)',
        () => practice(createRandomPracticeSession()),
        true
      );
      this.button(grid, 'Practice: Trio', () =>
        practice(createPracticeSessionManifest(SCENARIO_SHOWCASE_THREE))
      );
      this.button(grid, 'Practice: A12', () =>
        practice(createPracticeSessionManifest(SCENARIO_TIME_INFECTION))
      );
      this.button(grid, 'Normal Check (Timed)', () =>
        practice(SESSION_NORMAL_TEST)
      );
      this.button(grid, 'Compound Test (90s)', () =>
        practice(SESSION_COMPOUND_TEST)
      );
      this.button(grid, 'Mixed Realities (3x)', () =>
        practice(createSeededMixedSession())
      );
      this.body.append(grid);
      const picker = document.createElement('div');
      picker.className = 'start-menu-picker';
      const label = document.createElement('span');
      label.setAttribute('aria-live', 'polite');
      const sync = () => {
        const def = ANOMALY_LIBRARY[this.singleAnomalyIdx];
        label.textContent = def ? `${def.id}: ${def.internalName}` : '';
      };
      const previous = this.button(picker, '‹', () => {
        this.singleAnomalyIdx =
          (this.singleAnomalyIdx - 1 + ANOMALY_LIBRARY.length) %
          ANOMALY_LIBRARY.length;
        sync();
      });
      previous.setAttribute('aria-label', 'Previous anomaly');
      picker.append(label);
      const next = this.button(picker, '›', () => {
        this.singleAnomalyIdx =
          (this.singleAnomalyIdx + 1) % ANOMALY_LIBRARY.length;
        sync();
      });
      next.setAttribute('aria-label', 'Next anomaly');
      sync();
      this.body.append(picker);
      this.button(
        this.actions,
        'Practice Selected',
        () => {
          const def = ANOMALY_LIBRARY[this.singleAnomalyIdx];
          if (def)
            practice(
              createPracticeSessionManifest(createSingleAnomalyScenario(def.id))
            );
        },
        true
      );
      this.button(this.actions, 'Back', () => this.setPage('home'));
    } else {
      const intro = document.createElement('p');
      intro.textContent =
        'Explore the bedroom across three realities. Notice how things work, test the room, and report anything unusual in your own words.';
      this.body.append(intro);
      this.button(this.body, 'Play', play, true);
      this.button(this.body, 'How to Play', () => this.setPage('how-to-play'));
      this.button(this.body, 'Practice Mode', () => this.setPage('practice'));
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
