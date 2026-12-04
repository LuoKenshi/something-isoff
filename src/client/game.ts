import { StartupController } from './core/startupController.ts';

type DestroyableGame = {
  destroy: (removeCanvas: boolean, noReturn?: boolean) => void;
};

const MAIN_MENU_ARTWORK_PATH = '/branding/sio-main-menu.jpg';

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

  const runStartup = async (): Promise<void> => {
    if (starting) {
      return;
    }
    starting = true;
    destroyActiveGame();
    containerEl.replaceChildren();

    const attemptId = controller.beginAttempt();
    if (loadingScreenEl instanceof HTMLElement) {
      loadingScreenEl.hidden = false;
      loadingScreenEl.classList.remove('is-hidden');
    }
    syncUi();

    let rejectOnRuntimeError: ((error: Error) => void) | null = null;
    const onWindowError = (event: ErrorEvent): void => {
      if (event.error instanceof Error) {
        rejectOnRuntimeError?.(event.error);
      } else {
        rejectOnRuntimeError?.(new Error(event.message || 'Startup error'));
      }
    };
    const onUnhandledRejection = (event: PromiseRejectionEvent): void => {
      rejectOnRuntimeError?.(
        event.reason instanceof Error
          ? event.reason
          : new Error('Unhandled startup rejection')
      );
    };

    window.addEventListener('error', onWindowError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);

    try {
      if (loadingImgEl instanceof HTMLImageElement) {
        await decodeElementImage(loadingImgEl);
      }
      if (!controller.isCurrentAttempt(attemptId)) return;

      controller.reportProgress(attemptId, 0.25, 'Loading game engine');
      syncUi();

      const [gameModule, evaluatorModule] = await Promise.all([
        import('./createGame.ts'),
        import('../shared/evaluation/semanticEvaluator.ts'),
        preloadRequiredImage(MAIN_MENU_ARTWORK_PATH),
      ]);
      if (!controller.isCurrentAttempt(attemptId)) return;

      controller.reportProgress(attemptId, 0.55, 'Preparing interpreter');
      syncUi();

      try {
        evaluatorModule.evaluateReportSemantics({
          objectId: 'clock',
          text: 'clock moves backwards',
        });
      } catch (err) {
        console.error('Interpreter warm-up failed:', err);
        throw err;
      }
      if (!controller.isCurrentAttempt(attemptId)) return;

      controller.reportProgress(attemptId, 0.68, 'Initializing renderer');
      syncUi();

      await new Promise<void>((resolve, reject) => {
        rejectOnRuntimeError = reject;
        try {
          activeGame = gameModule.createGame(containerEl, {
            onProgress: (fraction, label) => {
              if (controller.reportProgress(attemptId, fraction, label)) {
                syncUi();
              }
            },
            onReady: () => {
              resolve();
            },
          });
        } catch (err) {
          reject(
            err instanceof Error ? err : new Error('Failed to create game')
          );
        }
      });

      if (!controller.markReady(attemptId)) return;
      syncUi();

      if (loadingScreenEl instanceof HTMLElement) {
        dismissLoadingScreen(loadingScreenEl);
      }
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
      window.removeEventListener('error', onWindowError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
      rejectOnRuntimeError = null;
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
