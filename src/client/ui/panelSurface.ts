import type * as Phaser from 'phaser';

// Draw at the same maximum density as the game's backing buffer. Cache each
// surface in Phaser's texture manager so scene restarts reuse its GPU texture.
const tones = {
  navy: ['#344861', '#1b2a40', '#101a29', '#526984'],
  well: ['#0b1421', '#17263a', '#21324a', '#455d79'],
  blue: ['#394f6c', '#283b55', '#203048', '#6a819e'],
  amber: ['#ffb34d', '#ff9027', '#ee7318', '#ffd08b'],
} satisfies Record<string, [string, string, string, string]>;

export function hudLayout(width: number) {
  const stacked = width < 472;
  const margin = width < 520 ? 8 : 14;
  const zoomX = width - margin - 140;
  return {
    margin,
    zoomX,
    zoomY: stacked ? margin + 54 : margin,
    menuX: stacked ? width - margin - 80 : zoomX - 88,
  };
}

export function panelSurface(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  height: number,
  tone: keyof typeof tones,
  radius = 12
): Phaser.GameObjects.Image {
  const key = ['sio-panel', tone, width, height, radius].join(':');
  if (!scene.textures.exists(key)) {
    const texture = scene.textures.createCanvas(key, width * 2, height * 2);
    if (!texture) throw new Error('Could not create UI panel');
    const ctx = texture.context;
    ctx.scale(2, 2);
    const colors = tones[tone];
    const fill = ctx.createLinearGradient(0, 0, width * 0.22, height);
    fill.addColorStop(0, colors[0]);
    fill.addColorStop(0.48, colors[1]);
    fill.addColorStop(1, colors[2]);
    ctx.beginPath();
    ctx.roundRect(0.5, 0.5, width - 1, height - 1, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = colors[3];
    ctx.stroke();
    texture.refresh();
  }
  return scene.add.image(x, y, key).setDisplaySize(width, height);
}

export const panelType = {
  fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
  fontStyle: 'bold',
  color: '#ffffff',
  resolution: 2,
};
