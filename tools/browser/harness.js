import * as Phaser from 'phaser';
import { BedroomScene } from '/src/client/scenes/BedroomScene.ts';
import { Boot } from '/src/client/scenes/Boot.ts';
import '/src/client/game.css';
window.game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game-container',
  backgroundColor: '#20242b',
  scale: { mode: Phaser.Scale.RESIZE, width: 960, height: 720 },
  physics: { default: 'arcade', arcade: { gravity: { x: 0, y: 0 } } },
  scene: [Boot, BedroomScene],
});
