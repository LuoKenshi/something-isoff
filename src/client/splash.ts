import { requestExpandedMode, showToast } from '@devvit/web/client';

const LAUNCH_COOLDOWN_MS = 2200;

const startButtonEl = document.getElementById('start-button');
const statusEl = document.getElementById('launch-status');

if (startButtonEl instanceof HTMLButtonElement) {
  let launching = false;
  let resetTimerId: number | null = null;

  const setStatusMessage = (message: string | null): void => {
    if (!(statusEl instanceof HTMLElement)) {
      return;
    }
    if (message === null || message.length === 0) {
      statusEl.textContent = '';
      statusEl.hidden = true;
    } else {
      statusEl.textContent = message;
      statusEl.hidden = false;
    }
  };

  const resetLaunchState = (): void => {
    launching = false;
    if (resetTimerId !== null) {
      window.clearTimeout(resetTimerId);
      resetTimerId = null;
    }
    startButtonEl.classList.remove('is-launching');
    startButtonEl.removeAttribute('aria-busy');
  };

  // Restore launch responsiveness when returning from expanded mode
  window.addEventListener('focus', resetLaunchState);
  window.addEventListener('pageshow', resetLaunchState);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      resetLaunchState();
    }
  });

  startButtonEl.addEventListener('click', (event: MouseEvent) => {
    if (launching) {
      return;
    }

    launching = true;
    startButtonEl.classList.add('is-launching');
    startButtonEl.setAttribute('aria-busy', 'true');
    setStatusMessage(null);

    if (resetTimerId !== null) {
      window.clearTimeout(resetTimerId);
    }
    resetTimerId = window.setTimeout(resetLaunchState, LAUNCH_COOLDOWN_MS);

    try {
      requestExpandedMode(event, 'game');
    } catch (error) {
      resetLaunchState();
      const fallbackText = 'Unable to open the game view. Please try again.';
      setStatusMessage(fallbackText);
      try {
        showToast(fallbackText);
      } catch {
        // Standalone non-Reddit previews lack Devvit toast host
      }
      if (error instanceof Error) {
        console.error('Failed to request expanded mode:', error.message);
      }
    }
  });
}
