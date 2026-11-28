import * as Phaser from 'phaser';
import { AUTO, Game } from 'phaser';
import { PALETTE } from './core/palette.ts';
import { BedroomScene } from './scenes/BedroomScene.ts';
import { Boot } from './scenes/Boot.ts';

const config: Phaser.Types.Core.GameConfig = {
  type: AUTO,
  parent: 'game-container',
  backgroundColor: PALETTE.backgroundCss,
  antialias: true,
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: 960,
    height: 720,
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: false,
    },
  },
  scene: [Boot, BedroomScene],
};

const StartGame = (parent: string): Game => {
  return new Game({ ...config, parent });
};

document.addEventListener('DOMContentLoaded', () => {
  StartGame('game-container');
});
