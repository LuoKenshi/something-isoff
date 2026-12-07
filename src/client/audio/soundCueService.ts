import type {
  AudioCueType,
  GameplayEventMap,
  TypedEventBus,
} from '../core/events.ts';

const CLIPS: Record<AudioCueType, { file: string; volume: number }> = {
  'lamp-switch': { file: 'lamp-switch', volume: 0.22 },
  'tv-power': { file: 'tv-power', volume: 0.18 },
  'tv-channel': { file: 'tv-channel', volume: 0.13 },
  'door-move': { file: 'door-open', volume: 0.2 },
  'door-open': { file: 'door-open', volume: 0.2 },
  'door-close': { file: 'door-close', volume: 0.17 },
  'wardrobe-move': { file: 'wardrobe-open', volume: 0.15 },
  'wardrobe-open': { file: 'wardrobe-open', volume: 0.15 },
  'wardrobe-close': { file: 'wardrobe-close', volume: 0.15 },
  'pillow-move': { file: 'pillow', volume: 0.2 },
  'curtains': { file: 'curtains', volume: 0.18 },
  'book-open': { file: 'book-open', volume: 0.2 },
  'book-close': { file: 'book-close', volume: 0.16 },
  'page-turn': { file: 'page-turn', volume: 0.2 },
  'desk-inspect': { file: 'inspect', volume: 0.09 },
  'report-logged': { file: 'report-save', volume: 0.12 },
  'footstep-wood': { file: 'footstep-wood', volume: 0.11 },
  'footstep-rug': { file: 'footstep-rug', volume: 0.06 },
  'clock-tick': { file: 'clock-tick', volume: 0.06 },
};

/** Gesture-unlocked local CC0 foley. No provider, remote requests or audio timers. */
export class SoundCueService {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private paused = false;
  private destroyed = false;
  private generation = 0;
  private readonly buffers = new Map<string, Promise<AudioBuffer | null>>();
  private readonly voices = new Set<AudioBufferSourceNode>();
  private readonly unsubscribe: () => void;
  private readonly unlock = () => {
    if (this.destroyed || !this.enabled || this.ctx) return;
    try {
      this.ctx = new AudioContext();
      void this.ctx.resume().catch(() => undefined);
    } catch {
      /* Audio is optional in restricted WebViews. */
    }
  };
  preloadAll(): void {
    if (this.destroyed || !this.enabled || !this.ctx) return;
    for (const { file } of Object.values(CLIPS)) void this.load(file);
  }
  private readonly visibility = () => {
    if (document.hidden) this.stopVoices();
  };
  constructor(bus: TypedEventBus<GameplayEventMap>) {
    this.unsubscribe = bus.on('audioCue', ({ cue }) => this.playCue(cue));
    window.addEventListener('pointerdown', this.unlock, true);
    window.addEventListener('keydown', this.unlock, true);
    document.addEventListener('visibilitychange', this.visibility);
  }
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.stopVoices();
    else this.unlock();
  }
  isEnabled(): boolean {
    return this.enabled;
  }
  setPaused(paused: boolean): void {
    if (paused && !this.paused) this.stopVoices();
    this.paused = paused;
  }
  playCue(cue: AudioCueType): void {
    const ctx = this.ctx;
    const allowed = () =>
      !this.destroyed &&
      this.enabled &&
      !document.hidden &&
      (!this.paused || cue === 'report-logged');
    if (!ctx || !allowed()) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    const clip = CLIPS[cue],
      generation = this.generation,
      requested = performance.now();
    void this.load(clip.file)
      .then((buffer) => {
        if (
          !buffer ||
          !allowed() ||
          generation !== this.generation ||
          performance.now() - requested > 300 ||
          ctx.state !== 'running'
        )
          return;
        if (this.voices.size >= 6) return;
        const source = ctx.createBufferSource(),
          gain = ctx.createGain();
        source.buffer = buffer;
        gain.gain.value = clip.volume;
        source.connect(gain);
        gain.connect(ctx.destination);
        this.voices.add(source);
        source.onended = () => {
          this.voices.delete(source);
          source.disconnect();
          gain.disconnect();
        };
        source.start();
      })
      .catch(() => undefined);
  }
  private load(file: string): Promise<AudioBuffer | null> {
    const existing = this.buffers.get(file);
    if (existing) return existing;
    const ctx = this.ctx;
    if (!ctx) return Promise.resolve(null);
    const pending = fetch(`/audio/${file}.mp3`)
      .then(async (response) => {
        if (!response.ok) return null;
        return ctx.decodeAudioData(await response.arrayBuffer());
      })
      .catch(() => null);
    this.buffers.set(file, pending);
    return pending;
  }
  private stopVoices(): void {
    this.generation++;
    for (const voice of this.voices) {
      try {
        voice.stop();
      } catch {
        /* Already stopped. */
      }
    }
    this.voices.clear();
  }
  destroy(): void {
    this.destroyed = true;
    this.unsubscribe();
    this.stopVoices();
    window.removeEventListener('pointerdown', this.unlock, true);
    window.removeEventListener('keydown', this.unlock, true);
    document.removeEventListener('visibilitychange', this.visibility);
    if (this.ctx) void this.ctx.close().catch(() => undefined);
    this.ctx = null;
    this.buffers.clear();
  }
}
