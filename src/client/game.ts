import { StartupController } from './core/startupController.ts';
import { StartMenuOverlay } from './ui/startMenuOverlay.ts';
import { dailySaveKey, fetchDailyStatus } from './services/daily.ts';
import { readCheckpoint } from './services/dailyCheckpoint.ts';
import { dailyId } from '../shared/daily.ts';
import type {
  DailyMode,
  DailyStatusResponse,
} from '../shared/dailyContract.ts';
import './game.css';

type DestroyableGame = {
  destroy: (removeCanvas: boolean, noReturn?: boolean) => void;
};

const MAIN_MENU_ARTWORK_PATH = '/branding/sio-main-menu.lossless.webp';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

async function decodeElementImage(img: HTMLImageElement): Promise<void> {
  if (!img.complete) {
    await new Promise<void>((resolve) => {
      const finish = () => {
        img.removeEventListener('load', finish);
        img.removeEventListener('error', finish);
        resolve();
      };
      img.addEventListener('load', finish);
      img.addEventListener('error', finish);
    });
  }
  if (img.naturalWidth > 0 && typeof img.decode === 'function') {
    await img.decode().catch(() => undefined);
  }
}

async function preloadRequiredImage(src: string): Promise<void> {
  const img = new Image();
  img.decoding = 'sync';
  await new Promise<void>((resolve, reject) => {
    img.addEventListener(
      'load',
      () => {
        if (typeof img.decode === 'function') {
          void img.decode().then(resolve, resolve);
        } else {
          resolve();
        }
      },
      { once: true }
    );
    img.addEventListener(
      'error',
      () => reject(new Error(`Failed to load required asset: ${src}`)),
      { once: true }
    );
    img.src = src;
  });
}

function dismissLoadingScreen(loadingScreen: HTMLElement): void {
  if (prefersReducedMotion()) {
    loadingScreen.hidden = true;
    return;
  }

  let finished = false;
  const finalize = () => {
    if (finished) return;
    finished = true;
    loadingScreen.removeEventListener('transitionend', onTransitionEnd);
    loadingScreen.hidden = true;
  };

  const onTransitionEnd = (event: TransitionEvent) => {
    if (event.target === loadingScreen && event.propertyName === 'opacity')
      finalize();
  };
  loadingScreen.addEventListener('transitionend', onTransitionEnd);
  window.setTimeout(finalize, 280);
  window.requestAnimationFrame(() => {
    loadingScreen.classList.add('is-hidden');
  });
}

function bootstrapGame(): void {
  const containerEl = document.getElementById('game-container');
  const loadingScreenEl = document.getElementById('loading-screen');
  const loadingImgEl = document.getElementById('loading-artwork');
  const progressSlotEl = document.getElementById('loading-progress-slot');
  const progressBarEl = document.getElementById('loading-progress-bar');
  const errorBoxEl = document.getElementById('loading-error');
  const errorMsgEl = document.getElementById('loading-error-message');
  const retryBtnEl = document.getElementById('loading-retry-button');

  if (!(containerEl instanceof HTMLElement)) {
    return;
  }

  const controller = new StartupController();
  let activeGame: DestroyableGame | null = null;
  let starting = false;
  let menuOverlay: StartMenuOverlay | null = null;
  let enginePromise: Promise<boolean> | null = null;
  let warmupTimerId: number | null = null;
  let queuedAction: (() => void) | null = null;

  const destroyActiveGame = (): void => {
    const current = activeGame;
    if (current === null) {
      return;
    }
    activeGame = null;
    try {
      current.destroy(true);
    } catch {
      // ignore secondary cleanup errors after failed boot
    }
  };

  const syncUi = (): void => {
    const snap = controller.getSnapshot();
    const pct = Math.max(8, Math.round(snap.progress * 100));

    if (progressBarEl instanceof HTMLElement) {
      progressBarEl.style.width = `${pct}%`;
      progressBarEl.classList.toggle('is-active', snap.phase === 'loading');
    }
    if (progressSlotEl instanceof HTMLElement) {
      progressSlotEl.setAttribute('aria-valuenow', String(pct));
      progressSlotEl.hidden = snap.phase === 'error';
    }
    if (errorBoxEl instanceof HTMLElement) {
      errorBoxEl.hidden = snap.phase !== 'error';
    }
    if (errorMsgEl instanceof HTMLElement && snap.errorMessage !== null) {
      errorMsgEl.textContent = snap.errorMessage;
    }
    if (retryBtnEl instanceof HTMLButtonElement) {
      retryBtnEl.disabled = snap.phase === 'loading';
    }
  };

  const isAttemptActive = (attemptId: number): boolean => {
    const snap = controller.getSnapshot();
    return snap.attemptId === attemptId && snap.phase !== 'error';
  };

  const startEngineInBackground = (attemptId: number): Promise<boolean> => {
    if (enginePromise !== null) return enginePromise;

    enginePromise = (async () => {
      try {
        const [gameModule] = await Promise.all([
          import('./createGame.ts'),
          document.fonts.load('400 16px Barlow'),
          document.fonts.load('700 16px Barlow'),
        ]);
        if (!isAttemptActive(attemptId)) return false;

        await new Promise<void>((resolve, reject) => {
          const onWindowError = (event: ErrorEvent): void => {
            reject(
              event.error instanceof Error
                ? event.error
                : new Error(event.message || 'Startup error')
            );
          };
          const onUnhandledRejection = (event: PromiseRejectionEvent): void => {
            reject(
              event.reason instanceof Error
                ? event.reason
                : new Error('Unhandled startup rejection')
            );
          };
          window.addEventListener('error', onWindowError);
          window.addEventListener('unhandledrejection', onUnhandledRejection);

          const cleanupListeners = () => {
            window.removeEventListener('error', onWindowError);
            window.removeEventListener(
              'unhandledrejection',
              onUnhandledRejection
            );
          };

          try {
            activeGame = gameModule.createGame(containerEl, {
              ...(menuOverlay !== null
                ? { externalMenuOverlay: menuOverlay }
                : {}),
              onReady: () => {
                cleanupListeners();
                resolve();
              },
            });
          } catch (err) {
            cleanupListeners();
            reject(
              err instanceof Error ? err : new Error('Failed to create game')
            );
          }
        });
        return true;
      } catch (error) {
        console.error('Background engine initialization failed:', error);
        destroyActiveGame();
        containerEl.replaceChildren();
        enginePromise = null;
        return false;
      }
    })();

    return enginePromise;
  };

  const handlePendingMenuActivation = (
    attemptId: number,
    deferredAction: () => void
  ): void => {
    if (warmupTimerId !== null) {
      window.clearTimeout(warmupTimerId);
      warmupTimerId = null;
    }
    queuedAction = deferredAction;
    menuOverlay?.setBusy(true);
    if (loadingScreenEl instanceof HTMLElement) {
      loadingScreenEl.hidden = false;
      loadingScreenEl.classList.remove('is-hidden');
    }
    void startEngineInBackground(attemptId).then((ok) => {
      menuOverlay?.setBusy(false);
      if (loadingScreenEl instanceof HTMLElement) {
        dismissLoadingScreen(loadingScreenEl);
      }
      if (!ok) {
        queuedAction = null;
        return;
      }
      const action = queuedAction;
      queuedAction = null;
      action?.();
    });
  };

  const runStartup = async (): Promise<void> => {
    if (starting) {
      return;
    }
    starting = true;
    enginePromise = null;
    if (warmupTimerId !== null) {
      window.clearTimeout(warmupTimerId);
      warmupTimerId = null;
    }
    queuedAction = null;
    destroyActiveGame();
    menuOverlay?.destroy();
    menuOverlay = null;
    containerEl.replaceChildren();

    const attemptId = controller.beginAttempt();
    if (loadingScreenEl instanceof HTMLElement) {
      loadingScreenEl.hidden = false;
      loadingScreenEl.classList.remove('is-hidden');
    }
    syncUi();

    try {
      const dailyStatus = fetchDailyStatus().catch(() => null);
      if (loadingImgEl instanceof HTMLImageElement) {
        await decodeElementImage(loadingImgEl);
      }
      if (!controller.isCurrentAttempt(attemptId)) return;

      controller.reportProgress(attemptId, 0.45, 'Loading main menu');
      syncUi();

      await preloadRequiredImage(MAIN_MENU_ARTWORK_PATH);
      if (!controller.isCurrentAttempt(attemptId)) return;

      controller.reportProgress(attemptId, 0.9, 'Opening menu');
      syncUi();

      let pendingDailyMode: DailyMode | undefined;
      let pendingAction: 'today' | 'tutorial' | 'results' | null = null;
      let cachedDailyStatus: DailyStatusResponse | null = null;

      menuOverlay = new StartMenuOverlay(null, {
        canContinue: () => !!readCheckpoint(dailySaveKey(dailyId()), dailyId()),
        onStartSession: (mode) => {
          pendingAction = 'today';
          pendingDailyMode = mode;
          handlePendingMenuActivation(attemptId, () => {
            if (pendingAction === 'today') {
              pendingAction = null;
              const target =
                pendingDailyMode !== undefined
                  ? document.querySelector<HTMLButtonElement>(
                      '[data-menu-action="today"]'
                    )
                  : document.querySelector<HTMLButtonElement>(
                      '[data-menu-action="today"]'
                    );
              target?.click();
            }
          });
        },
        onViewResults: () => {
          pendingAction = 'results';
          handlePendingMenuActivation(attemptId, () => {
            if (pendingAction === 'results') {
              pendingAction = null;
              const secBtn = document.querySelector<HTMLButtonElement>(
                '[data-secondary-action="view-results"]'
              );
              const todayBtn = document.querySelector<HTMLButtonElement>(
                '[data-menu-action="today"]'
              );
              (secBtn ?? todayBtn)?.click();
            }
          });
        },
        onStartTutorial: () => {
          pendingAction = 'tutorial';
          handlePendingMenuActivation(attemptId, () => {
            if (pendingAction === 'tutorial') {
              pendingAction = null;
              const tutBtn = document.querySelector<HTMLButtonElement>(
                '[data-menu-action="tutorial"]'
              );
              tutBtn?.click();
            }
          });
        },
      });
      menuOverlay.setCheckingDailyStatus(true);
      menuOverlay.setVisible(true, 'home');

      void dailyStatus
        .then((status) => {
          cachedDailyStatus = status;
          if (isAttemptActive(attemptId)) {
            menuOverlay?.setDailyStatus(cachedDailyStatus);
            menuOverlay?.setCheckingDailyStatus(false);
          }
        })
        .catch(() => undefined);

      if (!controller.markReady(attemptId)) return;
      syncUi();

      if (loadingScreenEl instanceof HTMLElement) {
        dismissLoadingScreen(loadingScreenEl);
      }

      // Progressively warm up Phaser + BedroomScene shortly after Main Menu paints
      // so the initial menu frame stays responsive on slower mobile CPUs.
      window.requestAnimationFrame(() => {
        warmupTimerId = window.setTimeout(() => {
          warmupTimerId = null;
          if (isAttemptActive(attemptId)) {
            void startEngineInBackground(attemptId);
          }
        }, 180);
      });
    } catch (error) {
      console.error('Game initialization failed:', error);
      destroyActiveGame();
      containerEl.replaceChildren();
      controller.markFailed(
        attemptId,
        'Unable to start the game. Please check your connection and try again.'
      );
      syncUi();
    } finally {
      starting = false;
    }
  };

  if (retryBtnEl instanceof HTMLButtonElement) {
    retryBtnEl.addEventListener('click', () => {
      void runStartup();
    });
  }

  void runStartup();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrapGame, { once: true });
} else {
  bootstrapGame();
}
