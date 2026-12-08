import type * as Phaser from 'phaser';

/** Independent circular layers following the supplied navy/orange reference. */
export function controlTexture(scene: Phaser.Scene, thumb: boolean): string {
  const key = thumb ? 'sio-stick-thumb' : 'sio-stick-base';
  if (scene.textures.exists(key)) return key;
  const texture = scene.textures.createCanvas(key, 192, 192);
  if (!texture) throw new Error('Cannot create control texture');
  const ctx = texture.context;
  const ring = ctx.createLinearGradient(20, 0, 150, 192);
  ring.addColorStop(0, '#ffe49c');
  ring.addColorStop(0.3, '#ffb331');
  ring.addColorStop(0.65, '#ff8213');
  ring.addColorStop(1, '#bd4905');
  ctx.fillStyle = ring;
  ctx.beginPath();
  ctx.arc(96, 96, 94, 0, Math.PI * 2);
  ctx.fill();
  const fill = ctx.createLinearGradient(20, 12, 150, 180);
  fill.addColorStop(0, thumb ? '#ffcc57' : '#576b89');
  fill.addColorStop(0.35, thumb ? '#ff9915' : '#273751');
  fill.addColorStop(0.7, thumb ? '#ff8213' : '#142239');
  fill.addColorStop(1, thumb ? '#e45704' : '#34425a');
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(96, 96, thumb ? 84 : 89, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff40';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(96, 96, thumb ? 82 : 85, Math.PI * 1.08, Math.PI * 1.72);
  ctx.stroke();
  texture.refresh();
  return key;
}
