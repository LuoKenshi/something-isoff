import type * as Phaser from 'phaser';
import type {
  DailyMode,
  DailyPersonalStats,
  DailyStatusResponse,
} from '../../shared/dailyContract.ts';
import { readBoard } from '../services/daily.ts';

export type StartMenuCallbacks = {
  readonly onStartSession: (mode?: DailyMode) => void;
  readonly onViewResults?: () => void;
  readonly canContinue: () => boolean;
  readonly primaryLabel?: () => string;
  readonly primaryAction?: () => void;
  readonly onStartTutorial: () => void;
  readonly onToggleReducedMotion?: (enabled: boolean) => void;
};

export type MenuPage = 'home' | 'how-to-play' | 'leaderboard';

type HomeMenuAction = 'today' | 'how-to-play' | 'tutorial' | 'leaderboard';

const MAIN_MENU_ARTWORK_SRC = '/branding/sio-main-menu.lossless.webp';

const HOW_TO_PLAY_SECTIONS: readonly (readonly [string, string])[] = [
  [
    'Look around',
    "Move with WASD or the joystick. Press Space or tap the hand icon near an object. Use Menu to write reports. Press Begin when you're ready.",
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

function formatPersonalSummaryText(stats: DailyPersonalStats): string {
  const bestScore =
    stats.personalBestScore !== null
      ? `${stats.personalBestScore} / 1,000`
      : '—';
  return `Streak: ${stats.currentStreak}d (Best ${stats.bestStreak}d) · Best: ${bestScore} · Completed: ${stats.totalCompleted}`;
}

/**
 * Custom graphic Main Menu using the finished artwork with accessible native
 * hitbox overlays, server daily status integration, How to Play, and Leaderboard dialogs.
 */
export class StartMenuOverlay {
  readonly objects: Phaser.GameObjects.GameObject[] = [];
  private readonly root = document.createElement('div');
  private readonly homeButtons = new Map<HomeMenuAction, HTMLButtonElement>();
  private homeNoticeEl: HTMLDivElement | null = null;
  private homeSecondaryBarEl: HTMLDivElement | null = null;
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    .matches;
  private page: MenuPage = 'home';
  private lastOpenerAction: HomeMenuAction | null = null;
  private dailyStatus: DailyStatusResponse | null = null;
  private transientNotice: string | null = null;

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

  private checkingDailyStatus = false;

  setCheckingDailyStatus(checking: boolean): void {
    this.checkingDailyStatus = checking;
    this.refreshPrimaryAction();
  }

  setDailyStatus(status: DailyStatusResponse | null): void {
    this.dailyStatus = status;
    this.refreshPrimaryAction();
  }

  setNoticeMessage(message: string | null): void {
    this.transientNotice = message;
    this.refreshPrimaryAction();
  }

  private resolvePrimaryDescriptor(): {
    readonly label: string;
    readonly usePillStyle: boolean;
    readonly disabled: boolean;
    readonly activate: () => void;
    readonly notice: string | null;
    readonly showViewResultsSecondary: boolean;
    readonly showDevReplaySecondary: boolean;
  } {
    const customLabel = this.callbacks.primaryLabel?.();
    if (
      customLabel !== undefined &&
      this.callbacks.primaryAction !== undefined
    ) {
      return {
        label: customLabel,
        usePillStyle: customLabel !== "Today's Mystery",
        disabled: false,
        activate: this.callbacks.primaryAction,
        notice: this.transientNotice,
        showViewResultsSecondary: false,
        showDevReplaySecondary: false,
      };
    }

    if (this.checkingDailyStatus && this.dailyStatus === null) {
      return {
        label: 'Checking session...',
        usePillStyle: true,
        disabled: true,
        activate: () => {},
        notice: null,
        showViewResultsSecondary: false,
        showDevReplaySecondary: false,
      };
    }
    const s = this.dailyStatus;
    if (s !== null) {
      if (s.hasActiveAttempt) {
        return {
          label: 'Continue',
          usePillStyle: true,
          disabled: false,
          activate: () => this.callbacks.onStartSession(),
          notice: this.transientNotice,
          showViewResultsSecondary: false,
          showDevReplaySecondary: false,
        };
      }
      if (s.isPostExpired) {
        if (s.completedSummary !== null && this.callbacks.onViewResults) {
          return {
            label: 'View Results',
            usePillStyle: true,
            disabled: false,
            activate: () => this.callbacks.onViewResults?.(),
            notice: this.transientNotice ?? s.nextMysteryMessage,
            showViewResultsSecondary: false,
            showDevReplaySecondary: false,
          };
        }
        return {
          label: 'Mystery Ended',
          usePillStyle: true,
          disabled: false,
          activate: () => {
            this.setNoticeMessage(
              s.nextMysteryMessage ??
                'This Daily Mystery has ended. Open today’s post for the latest mystery.'
            );
          },
          notice: this.transientNotice ?? s.nextMysteryMessage,
          showViewResultsSecondary: false,
          showDevReplaySecondary: false,
        };
      }
      if (!s.canPlayOfficial && !s.canPlayDevReplay) {
        if (s.completedSummary !== null && this.callbacks.onViewResults) {
          return {
            label: 'View Results',
            usePillStyle: true,
            disabled: false,
            activate: () => this.callbacks.onViewResults?.(),
            notice:
              this.transientNotice ??
              s.nextMysteryMessage ??
              'Next mystery arrives tomorrow.',
            showViewResultsSecondary: false,
            showDevReplaySecondary: false,
          };
        }
        return {
          label: 'Daily Locked',
          usePillStyle: true,
          disabled: false,
          activate: () => {
            this.setNoticeMessage(
              s.nextMysteryMessage ?? 'Next mystery arrives tomorrow.'
            );
          },
          notice:
            this.transientNotice ??
            s.nextMysteryMessage ??
            'Next mystery arrives tomorrow.',
          showViewResultsSecondary: false,
          showDevReplaySecondary: false,
        };
      }
      if (!s.canPlayOfficial && s.canPlayDevReplay) {
        return {
          label: "Today's Mystery",
          usePillStyle: false,
          disabled: false,
          activate: () => this.callbacks.onStartSession('dev-replay'),
          notice: this.transientNotice,
          showViewResultsSecondary:
            s.completedSummary !== null &&
            Boolean(this.callbacks.onViewResults),
          showDevReplaySecondary: true,
        };
      }
    }

    const isContinue = this.callbacks.canContinue();
    return {
      label: isContinue ? 'Continue' : "Today's Mystery",
      usePillStyle: isContinue,
      disabled: false,
      activate: () => this.callbacks.onStartSession(),
      notice: this.transientNotice,
      showViewResultsSecondary: false,
      showDevReplaySecondary: false,
    };
  }

  refreshPrimaryAction(): void {
    const todayBtn = this.homeButtons.get('today');
    if (todayBtn === undefined) return;
    const desc = this.resolvePrimaryDescriptor();
    if (desc.usePillStyle) {
      todayBtn.textContent = desc.label;
      todayBtn.classList.add('daily-continue');
    } else {
      todayBtn.textContent = '';
      todayBtn.classList.remove('daily-continue');
    }
    todayBtn.disabled = desc.disabled;
    todayBtn.setAttribute('aria-label', desc.label);

    if (this.homeNoticeEl !== null) {
      if (desc.notice) {
        this.homeNoticeEl.textContent = desc.notice;
        this.homeNoticeEl.hidden = false;
      } else {
        this.homeNoticeEl.textContent = '';
        this.homeNoticeEl.hidden = true;
      }
    }

    if (this.homeSecondaryBarEl !== null) {
      this.homeSecondaryBarEl.replaceChildren();
      if (desc.showViewResultsSecondary) {
        const viewBtn = document.createElement('button');
        viewBtn.type = 'button';
        viewBtn.className = 'sio-home-secondary-btn';
        viewBtn.dataset['secondaryAction'] = 'view-results';
        viewBtn.textContent = 'View Official Results & Share';
        viewBtn.addEventListener('click', () =>
          this.callbacks.onViewResults?.()
        );
        this.homeSecondaryBarEl.append(viewBtn);
      }
      if (desc.showDevReplaySecondary) {
        const tag = document.createElement('span');
        tag.className = 'sio-home-dev-tag';
        tag.textContent = 'Dev Replay Ready (Unranked)';
        this.homeSecondaryBarEl.append(tag);
      }
      this.homeSecondaryBarEl.hidden =
        this.homeSecondaryBarEl.childElementCount === 0;
    }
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
    this.homeNoticeEl = null;
    this.homeSecondaryBarEl = null;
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
    stage.className = 'sio-stage sio-stage--home-column';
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
          this.resolvePrimaryDescriptor().activate();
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
      btn.setAttribute('aria-label', item.label);
      btn.addEventListener('click', item.onActivate);
      this.homeButtons.set(item.action, btn);
      frame.append(btn);
    }

    this.homeNoticeEl = document.createElement('div');
    this.homeNoticeEl.className = 'sio-home-notice';
    this.homeNoticeEl.hidden = true;
    this.homeNoticeEl.setAttribute('role', 'status');

    this.homeSecondaryBarEl = document.createElement('div');
    this.homeSecondaryBarEl.className = 'sio-home-secondary';
    this.homeSecondaryBarEl.hidden = true;

    stage.append(frame, this.homeSecondaryBarEl, this.homeNoticeEl);
    this.root.append(stage);
    this.refreshPrimaryAction();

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
      () => this.resolvePrimaryDescriptor().activate(),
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
    panel.className = 'start-menu-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', 'Leaderboard');

    const header = document.createElement('header');
    const title = document.createElement('h1');
    title.textContent = 'Daily Leaderboard';
    const subtitle = document.createElement('p');
    subtitle.textContent = 'Loading verified investigator rankings...';
    header.append(title, subtitle);

    const body = document.createElement('div');
    body.className = 'start-menu-body';
    const statusBox = document.createElement('div');
    statusBox.className = 'sio-leaderboard-status';
    statusBox.textContent = 'Fetching server leaderboard...';
    body.append(statusBox);

    const targetId = this.dailyStatus?.targetChallengeId;
    void readBoard(targetId)
      .then((board) => {
        if (!statusBox.isConnected) return;
        const dayStr = String(Math.max(1, board.displayNumber)).padStart(
          3,
          '0'
        );
        const countLabel =
          board.totalParticipants === 1
            ? '1 investigator'
            : `${board.totalParticipants} investigators`;
        subtitle.textContent = `Daily Mystery #${dayStr} · ${countLabel}`;

        body.replaceChildren();

        if (board.personalStats && board.personalStats.totalCompleted > 0) {
          const statsStrip = document.createElement('div');
          statsStrip.className = 'sio-leaderboard-personal';
          statsStrip.textContent = formatPersonalSummaryText(
            board.personalStats
          );
          body.append(statsStrip);
        }

        if (board.entries.length === 0) {
          const empty = document.createElement('p');
          empty.className = 'sio-leaderboard-empty';
          empty.textContent = `No verified scores yet for Daily Mystery #${dayStr}. Complete today's official investigation to set the first benchmark.`;
          body.append(empty);
          return;
        }

        const list = document.createElement('ol');
        list.className = 'sio-leaderboard-list';
        for (const entry of board.entries) {
          list.append(this.createLeaderboardRow(entry));
        }
        body.append(list);

        if (
          board.callerEntry !== null &&
          !board.entries.some((row) => row.isCurrentUser)
        ) {
          const callerSection = document.createElement('div');
          callerSection.className = 'sio-leaderboard-caller-box';
          const callerLabel = document.createElement('div');
          callerLabel.className = 'sio-leaderboard-caller-heading';
          callerLabel.textContent = 'Your Rank';
          const callerList = document.createElement('ol');
          callerList.className = 'sio-leaderboard-list';
          callerList.append(this.createLeaderboardRow(board.callerEntry));
          callerSection.append(callerLabel, callerList);
          body.append(callerSection);
        }
      })
      .catch(() => {
        if (!statusBox.isConnected) return;
        subtitle.textContent = 'Daily Rankings Unavailable';
        statusBox.textContent =
          'Rankings could not load right now. Reopen Leaderboard to retry.';
      });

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

  private createLeaderboardRow(entry: {
    readonly rank: number;
    readonly username: string;
    readonly score: number;
    readonly accuracyPercent: number | null;
    readonly isCurrentUser: boolean;
  }): HTMLLIElement {
    const li = document.createElement('li');
    li.className = entry.isCurrentUser
      ? 'sio-leaderboard-row sio-leaderboard-row--self'
      : 'sio-leaderboard-row';

    const rankEl = document.createElement('span');
    rankEl.className = 'sio-lb-rank';
    rankEl.textContent = `#${entry.rank}`;

    const nameEl = document.createElement('span');
    nameEl.className = 'sio-lb-name';
    nameEl.textContent = entry.isCurrentUser
      ? `${entry.username} (You)`
      : entry.username;

    const accEl = document.createElement('span');
    accEl.className = 'sio-lb-acc';
    accEl.textContent =
      entry.accuracyPercent !== null ? `${entry.accuracyPercent}%` : '—';

    const scoreEl = document.createElement('span');
    scoreEl.className = 'sio-lb-score';
    scoreEl.textContent = `${entry.score}`;

    li.append(rankEl, nameEl, accEl, scoreEl);
    return li;
  }

  private createDialogButton(
    parent: HTMLElement,
    label: string,
    action: () => void,
    primary = false
  ): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = primary ? 'nl-btn nl-btn-primary' : 'nl-btn';
    button.textContent = label;
    button.addEventListener('click', action);
    parent.append(button);
    return button;
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (!this.isVisible()) return;
    if (event.key === 'Escape' && this.page !== 'home') {
      event.preventDefault();
      this.setPage('home', true);
    }
  }
}
