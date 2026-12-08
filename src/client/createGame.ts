import * as Phaser from 'phaser';
import { PALETTE } from './core/palette.ts';
import { BedroomScene } from './scenes/BedroomScene.ts';
import { Boot } from './scenes/Boot.ts';
import type { StartMenuOverlay } from './ui/startMenuOverlay.ts';

export type GameStartupOptions = {
  readonly onProgress?: (fraction: number, label: string) => void;
  readonly onReady?: () => void;
  readonly externalMenuOverlay?: StartMenuOverlay;
};

/** Phaser 4 has no game-config resolution option. Size its buffer explicitly. */
export function createGame(
  parent: HTMLElement,
  options?: GameStartupOptions
): Phaser.Game {
  const density = () => Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: PALETTE.backgroundCss,
    antialias: true,
    input: { activePointers: 3 },
    scale: {
      mode: Phaser.Scale.NONE,
      width: Math.max(1, Math.round(parent.clientWidth * density())),
      height: Math.max(1, Math.round(parent.clientHeight * density())),
      zoom: 1 / density(),
    },
    physics: {
      default: 'arcade',
      arcade: { gravity: { x: 0, y: 0 }, debug: false },
    },
    scene: [Boot, BedroomScene],
    callbacks: {
      preBoot: (bootingGame) => {
        bootingGame.registry.set('displayDensity', density());
        if (options !== undefined) {
          bootingGame.registry.set('startupOptions', options);
        }
      },
      postBoot: (bootedGame) => {
        const resize = () => {
          const ratio = density();
          const width = Math.max(1, Math.round(parent.clientWidth * ratio));
          const height = Math.max(1, Math.round(parent.clientHeight * ratio));
          if (
            bootedGame.scale.width === width &&
            bootedGame.scale.height === height &&
            bootedGame.registry.get('displayDensity') === ratio
          )
            return;
          bootedGame.registry.set('displayDensity', ratio);
          bootedGame.scale.zoom = 1 / ratio;
          // resize() only writes CSS dimensions when zoom != 1. Clear the
          // previous high-DPI CSS size when browser zoom returns to 1x, too.
          bootedGame.canvas.style.width = `${width / ratio}px`;
          bootedGame.canvas.style.height = `${height / ratio}px`;
          bootedGame.scale.resize(width, height);
        };
        const observer = new ResizeObserver(resize);
        observer.observe(parent);
        window.addEventListener('resize', resize);
        bootedGame.events.once(Phaser.Core.Events.DESTROY, () => {
          observer.disconnect();
          window.removeEventListener('resize', resize);
        });
      },
    },
  });
  return game;
}
