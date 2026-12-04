export type StartupPhase = 'idle' | 'loading' | 'ready' | 'error';

export type StartupSnapshot = {
  readonly attemptId: number;
  readonly phase: StartupPhase;
  readonly progress: number;
  readonly message: string;
  readonly errorMessage: string | null;
};

/**
 * Pure state tracker for expanded-view initialization, monotonic progress
 * reporting, and failure/retry recovery without hardcoded timer delays.
 */
export class StartupController {
  private attemptId = 0;
  private phase: StartupPhase = 'idle';
  private progress = 0;
  private message = 'Loading...';
  private errorMessage: string | null = null;

  getSnapshot(): StartupSnapshot {
    return {
      attemptId: this.attemptId,
      phase: this.phase,
      progress: this.progress,
      message: this.message,
      errorMessage: this.errorMessage,
    };
  }

  beginAttempt(): number {
    this.attemptId += 1;
    this.phase = 'loading';
    this.progress = 0.1;
    this.message = 'Loading...';
    this.errorMessage = null;
    return this.attemptId;
  }

  isCurrentAttempt(attemptId: number): boolean {
    return attemptId === this.attemptId && this.phase === 'loading';
  }

  reportProgress(
    attemptId: number,
    fraction: number,
    message?: string
  ): boolean {
    if (!this.isCurrentAttempt(attemptId)) {
      return false;
    }
    const clamped = Math.max(
      0,
      Math.min(1, Number.isFinite(fraction) ? fraction : 0)
    );
    this.progress = Math.max(this.progress, clamped);
    if (message !== undefined && message.trim().length > 0) {
      this.message = message;
    }
    return true;
  }

  markReady(attemptId: number): boolean {
    if (!this.isCurrentAttempt(attemptId)) {
      return false;
    }
    this.phase = 'ready';
    this.progress = 1;
    this.message = 'Ready';
    this.errorMessage = null;
    return true;
  }

  markFailed(attemptId: number, errorMessage: string): boolean {
    if (attemptId !== this.attemptId || this.phase === 'ready') {
      return false;
    }
    this.phase = 'error';
    this.errorMessage =
      errorMessage.trim().length > 0
        ? errorMessage
        : 'Unable to initialize the game. Please try again.';
    return true;
  }
}
