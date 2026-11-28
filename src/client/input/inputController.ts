import * as Phaser from 'phaser';
import type { MovementInputState } from '../core/movement.ts';
import type { VirtualControlsOverlay } from './virtualJoystick.ts';
import { isTextInputFocused } from './inputIsolation.ts';

type DirectionKeySet = {
  readonly up: Phaser.Input.Keyboard.Key[];
  readonly down: Phaser.Input.Keyboard.Key[];
  readonly left: Phaser.Input.Keyboard.Key[];
  readonly right: Phaser.Input.Keyboard.Key[];
};

type ActionKeySet = {
  readonly interact: Phaser.Input.Keyboard.Key[];
  readonly report: Phaser.Input.Keyboard.Key;
  readonly readNote: Phaser.Input.Keyboard.Key;
  readonly escape: Phaser.Input.Keyboard.Key;
  readonly notebook: Phaser.Input.Keyboard.Key;
};

/**
 * Unified input adapter supporting WASD, Arrow keys, interaction keys (E/Space/Esc/N),
 * and the mobile virtual joystick. Automatically clears held input state on focus loss.
 */
export class PlayerInputController {
  private readonly scene: Phaser.Scene;
  private readonly virtualControls: VirtualControlsOverlay | null;
  private readonly keys: DirectionKeySet | null;
  private readonly actionKeys: ActionKeySet | null;
  private readonly onWindowBlur: () => void;
  private readonly onVisibilityChange: () => void;
  private readonly onGameOut: () => void;

  constructor(
    scene: Phaser.Scene,
    virtualControls: VirtualControlsOverlay | null
  ) {
    this.scene = scene;
    this.virtualControls = virtualControls;

    const keyboard = scene.input.keyboard;
    if (keyboard !== null) {
      this.keys = {
        up: [
          keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
          keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
        ],
        down: [
          keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
          keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
        ],
        left: [
          keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
          keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
        ],
        right: [
          keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
          keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
        ],
      };
      this.actionKeys = {
        interact: [
          keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E),
          keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
        ],
        report: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.F),
        readNote: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.V),
        escape: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC),
        notebook: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.N),
      };
    } else {
      this.keys = null;
      this.actionKeys = null;
    }

    this.onWindowBlur = () => this.resetAll();
    this.onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        this.resetAll();
      }
    };
    this.onGameOut = () => this.resetAll();

    if (typeof window !== 'undefined') {
      window.addEventListener('blur', this.onWindowBlur);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
    scene.input.on('gameout', this.onGameOut);
  }

  readMovementInput(): MovementInputState {
    if (isTextInputFocused()) {
      return {
        left: false,
        right: false,
        up: false,
        down: false,
        analogX: 0,
        analogY: 0,
      };
    }

    const anyDown = (
      list: readonly Phaser.Input.Keyboard.Key[] | undefined
    ): boolean => list !== undefined && list.some((key) => key.isDown);

    const stick = this.virtualControls?.getState();

    return {
      left: anyDown(this.keys?.left),
      right: anyDown(this.keys?.right),
      up: anyDown(this.keys?.up),
      down: anyDown(this.keys?.down),
      analogX: stick?.analogX ?? 0,
      analogY: stick?.analogY ?? 0,
    };
  }

  consumeInteractPressed(): boolean {
    if (this.actionKeys === null || isTextInputFocused()) return false;
    return this.actionKeys.interact.some((k) =>
      Phaser.Input.Keyboard.JustDown(k)
    );
  }

  consumeReportPressed(): boolean {
    if (this.actionKeys === null || isTextInputFocused()) return false;
    return Phaser.Input.Keyboard.JustDown(this.actionKeys.report);
  }

  consumeReadNotePressed(): boolean {
    if (this.actionKeys === null || isTextInputFocused()) return false;
    return Phaser.Input.Keyboard.JustDown(this.actionKeys.readNote);
  }

  consumeEscapePressed(): boolean {
    if (this.actionKeys === null) return false;
    return Phaser.Input.Keyboard.JustDown(this.actionKeys.escape);
  }

  consumeNotebookPressed(): boolean {
    if (this.actionKeys === null || isTextInputFocused()) return false;
    return Phaser.Input.Keyboard.JustDown(this.actionKeys.notebook);
  }

  resetMovement(): void {
    if (this.keys !== null) {
      for (const group of [
        this.keys.up,
        this.keys.down,
        this.keys.left,
        this.keys.right,
      ]) {
        for (const key of group) {
          key.reset();
        }
      }
    }
    this.virtualControls?.reset();
  }

  resetAll(): void {
    this.resetMovement();
    if (this.actionKeys !== null) {
      for (const k of this.actionKeys.interact) {
        k.reset();
      }
      this.actionKeys.report.reset();
      this.actionKeys.readNote.reset();
      this.actionKeys.escape.reset();
      this.actionKeys.notebook.reset();
    }
  }

  destroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('blur', this.onWindowBlur);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    this.scene.input.off('gameout', this.onGameOut);
  }
}
