import * as Phaser from 'phaser';

/** Cameras render physical pixels; gameplay and UI layout stay in CSS pixels. */
export function getDisplayDensity(scene: Phaser.Scene): number {
  const density: unknown = scene.registry.get('displayDensity');
  return typeof density === 'number' && density > 0 ? density : 1;
}

export function installSharpText(scene: Phaser.Scene): void {
  const onAdd = (object: Phaser.GameObjects.GameObject): void => {
    if (object instanceof Phaser.GameObjects.Text) object.setResolution(2);
  };
  scene.events.on(Phaser.Scenes.Events.ADDED_TO_SCENE, onAdd);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    scene.events.off(Phaser.Scenes.Events.ADDED_TO_SCENE, onAdd);
  });
}
