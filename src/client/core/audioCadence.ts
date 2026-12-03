import type { AudioCueType } from './events.ts';

/** Driven by resolved ground travel and the effective clock, never wall timers. */
export class AudioCadence {
  private stride = 0;
  private clockSecond: number | null = null;
  reset(): void {
    this.stride = 0;
    this.clockSecond = null;
  }
  step(distance: number, moving: boolean, onRug: boolean): AudioCueType | null {
    if (!moving) {
      this.stride = 0;
      return null;
    }
    this.stride += Math.max(0, Math.min(distance, 20));
    if (this.stride < 30) return null;
    this.stride %= 30;
    return onRug ? 'footstep-rug' : 'footstep-wood';
  }
  clock(seconds: number, audible: boolean): AudioCueType | null {
    const second = Math.floor(seconds);
    const tick =
      audible && this.clockSecond !== null && this.clockSecond !== second;
    this.clockSecond = second;
    return tick ? 'clock-tick' : null;
  }
}
