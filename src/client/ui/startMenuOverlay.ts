import type * as Phaser from 'phaser';
import { readBoard } from '../services/daily.ts';

export type StartMenuCallbacks = {
  readonly onStartSession: () => void;
  readonly canContinue: () => boolean;
  readonly primaryLabel?: () => string;
  readonly primaryAction?: () => void;
  readonly onStartTutorial: () => void;
  readonly onToggleReducedMotion?: (enabled: boolean) => void;
};

export type MenuPage = 'home' | 'how-to-play' | 'leaderboard';

type HomeMenuAction = 'today' | 'how-to-play' | 'tutorial' | 'leaderboard';

const MAIN_MENU_ARTWORK_SRC = '/branding/sio-main-menu.png';

const HOW_TO_PLAY_SECTIONS: readonly (readonly [string, string])[] = [
  [
    'Look around',
    "Move with WASD or the joystick. Press Space or tap Interact near an object. Use Menu to write reports. Press Begin when you're ready.",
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
];

/**
 * Custom graphic Main Menu using the finished artwork with accessible native
 * hitbox overlays and dedicated How to Play and temporary Leaderboard dialogs.
 */
export class StartMenuOverlay {
  readonly objects: Phaser.GameObjects.GameObject[] = [];
  private readonly root = document.createElement('div');
  private readonly homeButtons = new Map<HomeMenuAction, HTMLButtonElement>();
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    .matches;
  private page: MenuPage = 'home';
  private lastOpenerAction: HomeMenuAction | null = null;

  constructor(
    _scene: Phaser.Scene | null,
    private callbacks: StartMenuCallbacks
  ) {
    this.root.className = 'start-menu-backdrop start-menu-backdrop--home';
    this.root.hidden = true;

    for (const event of [
      'pointerdown',
      'pointerup',
      'mousedown',
      'mouseup',
      'wheel',
      'touchstart',
      'touchend',
      'keydown',
      'keyup',
    ]) {
      this.root.addEventListener(event, (e) => e.stopPropagation());
    }

    this.root.addEventListener('keydown', (e) => this.handleKeyDown(e));

    (document.getElementById('app') ?? document.body).append(this.root);
    this.setPage('home');
  }

  updateCallbacks(nextCallbacks: StartMenuCallbacks): void {
    this.callbacks = nextCallbacks;
    this.refreshPrimaryAction();
  }

  refreshPrimaryAction(): void {
    const todayBtn = this.homeButtons.get('today');
    if (todayBtn === undefined) return;
    const customLabel = this.callbacks.primaryLabel?.();
    const isContinue = this.callbacks.canContinue();
    const label = customLabel ?? (isContinue ? 'Continue' : "Today's Mystery");
    if (
      isContinue ||
      (customLabel !== undefined && customLabel !== "Today's Mystery")
    ) {
      todayBtn.textContent = label;
      todayBtn.classList.add('daily-continue');
    } else {
      todayBtn.textContent = '';
      todayBtn.classList.remove('daily-continue');
    }
    todayBtn.setAttribute('aria-label', label);
  }

  setBusy(busy: boolean): void {
    for (const btn of this.homeButtons.values()) {
      btn.disabled = busy;
    }
  }

  isVisible(): boolean {
    return !this.root.hidden;
  }

  setVisible(visible: boolean, page: MenuPage = 'home'): void {
    this.root.hidden = !visible;
    if (visible) {
      this.lastOpenerAction = null;
      this.setPage(page);
    }
  }

  getPage(): MenuPage {
    return this.page;
  }

  layout(_width: number, _height: number): void {
    /* Responsive CSS handles viewport scaling and hitbox attachment. */
  }

  destroy(): void {
    this.homeButtons.clear();
    this.root.remove();
  }

  setPage(page: MenuPage, restoreFocus = false): void {
    this.page = page;
    this.homeButtons.clear();
    this.root.replaceChildren();

    if (page === 'home') {
      this.renderHomePage(restoreFocus);
      return;
    }

    if (page === 'how-to-play') {
      this.renderHowToPlayPage();
      return;
    }

    this.renderLeaderboardPage();
  }

  private renderHomePage(restoreFocus: boolean): void {
    this.root.className = 'start-menu-backdrop start-menu-backdrop--home';

    const stage = document.createElement('div');
    stage.className = 'sio-stage';
    stage.setAttribute('role', 'navigation');
    stage.setAttribute('aria-label', 'Main Menu');

    const frame = document.createElement('div');
    frame.className = 'sio-square-frame sio-menu-frame';

    const artwork = document.createElement('img');
    artwork.className = 'sio-square-image sio-menu-image';
    artwork.src = MAIN_MENU_ARTWORK_SRC;
    artwork.width = 1254;
    artwork.height = 1254;
    artwork.alt =
      "Something isoff: Everything seems normal. That doesn't mean it is.";
    artwork.decoding = 'sync';
    artwork.draggable = false;

    const hitboxes: readonly {
      readonly action: HomeMenuAction;
      readonly label: string;
      readonly className: string;
      readonly onActivate: () => void;
    }[] = [
      {
        action: 'today',
        label: "Today's Mystery",
        className: 'sio-menu-hitbox sio-menu-hitbox--today',
        onActivate: () => {
          this.callbacks.onStartSession();
        },
      },
      {
        action: 'how-to-play',
        label: 'How to Play',
        className: 'sio-menu-hitbox sio-menu-hitbox--how-to-play',
        onActivate: () => {
          this.lastOpenerAction = 'how-to-play';
          this.setPage('how-to-play');
        },
      },
      {
        action: 'tutorial',
        label: 'Tutorial',
        className: 'sio-menu-hitbox sio-menu-hitbox--tutorial',
        onActivate: () => {
          this.callbacks.onStartTutorial();
        },
      },
      {
        action: 'leaderboard',
        label: 'Leaderboard',
        className: 'sio-menu-hitbox sio-menu-hitbox--leaderboard',
        onActivate: () => {
          this.lastOpenerAction = 'leaderboard';
          this.setPage('leaderboard');
        },
      },
    ];

    frame.append(artwork);
    for (const item of hitboxes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = item.className;
      btn.dataset['menuAction'] = item.action;
      if (item.action === 'today') {
        const customLabel = this.callbacks.primaryLabel?.();
        const isContinue = this.callbacks.canContinue();
        const resolvedLabel =
          customLabel ?? (isContinue ? 'Continue' : item.label);
        if (
          isContinue ||
          (customLabel !== undefined && customLabel !== "Today's Mystery")
        ) {
          btn.textContent = resolvedLabel;
          btn.classList.add('daily-continue');
        }
        btn.setAttribute('aria-label', resolvedLabel);
      } else {
        btn.setAttribute('aria-label', item.label);
      }
      btn.addEventListener('click', item.onActivate);
      this.homeButtons.set(item.action, btn);
      frame.append(btn);
    }

    stage.append(frame);
    this.root.append(stage);

    if (restoreFocus && this.lastOpenerAction !== null) {
      this.homeButtons
        .get(this.lastOpenerAction)
        ?.focus({ preventScroll: true });
      this.lastOpenerAction = null;
    }
  }

  private renderHowToPlayPage(): void {
    this.root.className = 'start-menu-backdrop start-menu-backdrop--modal';

    const panel = document.createElement('section');
    panel.className = 'start-menu-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', 'How to Play');

    const header = document.createElement('header');
    const title = document.createElement('h1');
    title.textContent = 'How to Play';
    const subtitle = document.createElement('p');
    subtitle.textContent = "Everything seems normal. That doesn't mean it is.";
    header.append(title, subtitle);

    const body = document.createElement('div');
    body.className = 'start-menu-body';
    for (const [headingText, descriptionText] of HOW_TO_PLAY_SECTIONS) {
      const section = document.createElement('section');
      const heading = document.createElement('h2');
      heading.textContent = headingText;
      const paragraph = document.createElement('p');
      paragraph.textContent = descriptionText;
      section.append(heading, paragraph);
      body.append(section);
    }

    const motion = this.createDialogButton(body, 'Reduced motion', () => {
      this.reducedMotion = !this.reducedMotion;
      updateMotion();
      this.callbacks.onToggleReducedMotion?.(this.reducedMotion);
    });
    const updateMotion = () => {
      motion.textContent = this.reducedMotion
        ? 'Reduced motion: On'
        : 'Reduced motion: Off';
      motion.setAttribute('aria-pressed', String(this.reducedMotion));
    };
    updateMotion();

    const actions = document.createElement('div');
    actions.className = 'start-menu-actions';
    const backBtn = this.createDialogButton(actions, 'Back', () =>
      this.setPage('home', true)
    );
    this.createDialogButton(
      actions,
      'Tutorial',
      this.callbacks.onStartTutorial
    );
    this.createDialogButton(
      actions,
      "Today's Mystery",
      () => this.callbacks.onStartSession(),
      true
    );

    panel.append(header, body, actions);
    this.root.append(panel);
    if (this.isVisible()) {
      backBtn.focus({ preventScroll: true });
    }
  }

  private renderLeaderboardPage(): void {
    this.root.className = 'start-menu-backdrop start-menu-backdrop--modal';

    const panel = document.createElement('section');
    panel.className = 'start-menu-panel start-menu-panel--compact';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', 'Leaderboard');

    const header = document.createElement('header');
    const title = document.createElement('h1');
    title.textContent = 'Leaderboard';
    header.append(title);

    const body = document.createElement('div');
    body.className = 'start-menu-body start-menu-body--centered';
    const notice = document.createElement('p');
    notice.textContent = 'Loading daily rankings...';
    void readBoard()
      .then((board) => {
        if (!notice.isConnected) return;
        notice.textContent = board.entries.length
          ? board.challenge.slice(-10) + ' | Daily rankings'
          : 'No verified scores yet for ' + board.challenge.slice(-10) + '.';
        const list = document.createElement('ol');
        for (const entry of board.entries) {
          const row = document.createElement('li');
          row.textContent = entry.name + ' — ' + entry.score;
          list.append(row);
        }
        if (list.childElementCount) body.append(list);
      })
      .catch(() => {
        notice.textContent =
          'Rankings could not load. Open the board again to retry.';
      });
    body.append(notice);

    const actions = document.createElement('div');
    actions.className = 'start-menu-actions';
    const backBtn = this.createDialogButton(
      actions,
      'Back',
      () => this.setPage('home', true),
      true
    );

    panel.append(header, body, actions);
    this.root.append(panel);
    if (this.isVisible()) {
      backBtn.focus({ preventScroll: true });
    }
  }

  private createDialogButton(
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

  private handleKeyDown(event: KeyboardEvent): void {
    if (this.page === 'home') {
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      this.setPage('home', true);
      return;
    }

    if (event.key !== 'Tab') {
      return;
    }

    const buttons = [
      ...this.root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
    ];
    const first = buttons[0];
    const last = buttons.at(-1);
    if (first === undefined || last === undefined) {
      return;
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
}
