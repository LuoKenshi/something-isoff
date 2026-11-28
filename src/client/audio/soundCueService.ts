import type {
  AudioCueType,
  GameplayEventMap,
  TypedEventBus,
} from '../core/events.ts';

/**
 * Lightweight Web Audio synthesizer for subtle Phase 2 interaction feedback.
 * Lazily initializes on user gesture, tolerates muted/restricted environments,
 * and requires zero external audio files.
 */
export class SoundCueService {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private readonly unsubscribe: () => void;

  constructor(bus: TypedEventBus<GameplayEventMap>) {
    this.unsubscribe = bus.on('audioCue', ({ cue }) => {
      if (this.enabled) {
        this.playCue(cue);
      }
    });
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  playCue(cue: AudioCueType): void {
    const ctx = this.ensureContext();
    if (ctx === null) return;

    const now = ctx.currentTime;
    switch (cue) {
      case 'lamp-switch':
        this.tone(ctx, now, 620, 420, 0.045, 0.06, 'triangle');
        break;
      case 'tv-power':
        this.tone(ctx, now, 180, 95, 0.09, 0.05, 'sine');
        break;
      case 'tv-channel':
        this.tone(ctx, now, 520, 760, 0.035, 0.04, 'square');
        break;
      case 'door-move':
        this.tone(ctx, now, 145, 110, 0.11, 0.05, 'triangle');
        break;
      case 'wardrobe-move':
        this.tone(ctx, now, 165, 130, 0.09, 0.05, 'triangle');
        break;
      case 'pillow-move':
        this.tone(ctx, now, 260, 210, 0.05, 0.03, 'sine');
        break;
      case 'desk-inspect':
        this.tone(ctx, now, 340, 390, 0.04, 0.03, 'sine');
        break;
      case 'notebook-open':
        this.tone(ctx, now, 390, 480, 0.045, 0.035, 'triangle');
        break;
      case 'report-logged':
        this.tone(ctx, now, 440, 560, 0.07, 0.045, 'sine');
        break;
    }
  }

  destroy(): void {
    this.unsubscribe();
    if (this.ctx !== null) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx === null) {
      const AudioCtor = window.AudioContext;
      if (typeof AudioCtor !== 'function') return null;
      try {
        this.ctx = new AudioCtor();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  private tone(
    ctx: AudioContext,
    startTime: number,
    startFreq: number,
    endFreq: number,
    duration: number,
    volume: number,
    type: OscillatorType
  ): void {
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(startFreq, startTime);
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(endFreq, 20),
        startTime + duration
      );

      gain.gain.setValueAtTime(volume, startTime);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.01);
    } catch {
      // Ignore audio errors in restricted WebViews
    }
  }
}
