import * as Phaser from 'phaser';
import { ANOMALY_LIBRARY } from '../core/anomalyDefinitions.ts';
import { computeRenderDepth } from '../core/depthSorting.ts';
import { PALETTE } from '../core/palette.ts';
import {
  createSingleAnomalyScenario,
  SCENARIO_SHOWCASE_THREE,
  SCENARIO_TIME_INFECTION,
} from '../core/scenarios.ts';
import {
  createPracticeSessionManifest,
  createRandomPracticeSession,
  createRandomStandardSession,
  createSeededMixedSession,
  SESSION_COMPOUND_TEST,
  SESSION_NORMAL_TEST,
} from '../core/sessionManifests.ts';
import type { SessionManifest } from '../core/sessionTypes.ts';

export type StartMenuCallbacks = {
  readonly onStartSession: (manifest: SessionManifest) => void;
  readonly onStartTutorial: () => void;
  readonly onToggleReducedMotion: (enabled: boolean) => void;
};

type MenuPage = 'home' | 'how-to-play' | 'practice';

/**
 * Clean, player-facing start experience replacing raw prototype entry.
 * Preserves full-room visibility subtly dimmed behind the minimalist dialog.
 */
export class StartMenuOverlay {
  readonly objects: Phaser.GameObjects.GameObject[] = [];

  private readonly backdrop: Phaser.GameObjects.Rectangle;
  private readonly panel: Phaser.GameObjects.Container;
  private readonly panelBg: Phaser.GameObjects.Rectangle;

  private readonly titleText: Phaser.GameObjects.Text;
  private readonly subtitleText: Phaser.GameObjects.Text;
  private readonly footerNote: Phaser.GameObjects.Text;

  // Home page elements
  private readonly homeGroup: Phaser.GameObjects.Container;
  private readonly reducedMotionText: Phaser.GameObjects.Text;

  // How-to-play page elements
  private readonly howGroup: Phaser.GameObjects.Container;

  // Practice / scenario page elements
  private readonly practiceGroup: Phaser.GameObjects.Container;
  private readonly singleAnomalyText: Phaser.GameObjects.Text;

  private visibleFlag = false;
  private page: MenuPage = 'home';
  private reducedMotion = false;
  private singleAnomalyIdx = 0;

  constructor(scene: Phaser.Scene, callbacks: StartMenuCallbacks) {
    const depth = computeRenderDepth('hud', 0, 92);

    this.backdrop = scene.add
      .rectangle(0, 0, scene.scale.width, scene.scale.height, 0x0e1116, 0.72)
      .setOrigin(0, 0)
      .setDepth(depth)
      .setInteractive();

    this.panel = scene.add.container(0, 0).setDepth(depth + 1);
    this.panelBg = scene.add
      .rectangle(0, 0, 360, 412, PALETTE.hudPanel, 0.96)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.85)
      .setInteractive();

    this.titleText = scene.add
      .text(0, -172, 'Something isoff', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '22px',
        fontStyle: 'bold',
        color: PALETTE.hudText,
      })
      .setOrigin(0.5, 0.5);

    this.subtitleText = scene.add
      .text(0, -142, "Everything seems normal. That doesn't mean it is.", {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12px',
        color: '#c7b899',
        wordWrap: { width: 316 },
        align: 'center',
      })
      .setOrigin(0.5, 0.5);

    this.footerNote = scene.add
      .text(
        0,
        186,
        'Standalone local investigation · Authoritative daily mode coming later',
        {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '10px',
          color: PALETTE.hudMuted,
          align: 'center',
        }
      )
      .setOrigin(0.5, 0.5);

    this.panel.add([
      this.panelBg,
      this.titleText,
      this.subtitleText,
      this.footerNote,
    ]);

    const makeButton = (
      parent: Phaser.GameObjects.Container,
      x: number,
      y: number,
      w: number,
      h: number,
      label: string,
      onClick: () => void,
      primary = false
    ): {
      readonly bg: Phaser.GameObjects.Rectangle;
      readonly text: Phaser.GameObjects.Text;
    } => {
      const bg = scene.add
        .rectangle(x, y, w, h, primary ? 0x333b47 : 0x262b33, 0.95)
        .setOrigin(0.5, 0.5)
        .setStrokeStyle(
          1,
          primary ? PALETTE.playerAccent : PALETTE.hudBorder,
          primary ? 0.95 : 0.65
        )
        .setInteractive({ useHandCursor: true });
      const text = scene.add
        .text(x, y, label, {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: primary ? '13px' : '12px',
          fontStyle: primary ? 'bold' : 'normal',
          color: primary ? '#e6cfa0' : PALETTE.hudText,
        })
        .setOrigin(0.5, 0.5);
      bg.on('pointerdown', onClick);
      parent.add([bg, text]);
      return { bg, text };
    };

    // 1. HOME PAGE
    this.homeGroup = scene.add.container(0, 0);
    const introBody = scene.add
      .text(
        0,
        -88,
        'Explore the bedroom across three realities.\nNotice how things work, test the room,\nand report anything unusual in your own words.',
        {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '11.5px',
          color: '#d4d6d0',
          wordWrap: { width: 308 },
          align: 'center',
          lineSpacing: 4,
        }
      )
      .setOrigin(0.5, 0.5);
    this.homeGroup.add(introBody);

    makeButton(
      this.homeGroup,
      0,
      -18,
      276,
      40,
      'Play',
      () => callbacks.onStartSession(createRandomStandardSession()),
      true
    );
    makeButton(this.homeGroup, 0, 32, 276, 36, 'How to Play', () =>
      this.setPage('how-to-play')
    );
    makeButton(this.homeGroup, -70, 78, 134, 34, 'Practice Mode', () =>
      this.setPage('practice')
    );
    makeButton(this.homeGroup, 70, 78, 134, 34, 'Tutorial', () =>
      callbacks.onStartTutorial()
    );

    const rmBg = scene.add
      .rectangle(0, 128, 276, 30, 0x20252c, 0.9)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.45)
      .setInteractive({ useHandCursor: true });
    this.reducedMotionText = scene.add
      .text(0, 128, 'Transitions: Atmospheric (Tap for Reduced Motion)', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '10.5px',
        color: PALETTE.hudMuted,
      })
      .setOrigin(0.5, 0.5);
    rmBg.on('pointerdown', () => {
      this.reducedMotion = !this.reducedMotion;
      this.reducedMotionText.setText(
        this.reducedMotion
          ? 'Transitions: Reduced Motion (Simple Fade)'
          : 'Transitions: Atmospheric (Tap for Reduced Motion)'
      );
      callbacks.onToggleReducedMotion(this.reducedMotion);
    });
    this.homeGroup.add([rmBg, this.reducedMotionText]);

    // 2. HOW TO PLAY PAGE
    this.howGroup = scene.add.container(0, 0);
    const rulesText = scene.add
      .text(
        -152,
        -118,
        [
          'Look around',
          "Get familiar with the room and how things normally work. Press Begin when you're ready.",
          '',
          "Find what's wrong",
          'Explore the room and interact with things. Pay attention to anything unusual.',
          '',
          'Write what you saw',
          'Save up to five reports per reality. Time pauses while writing. Short answers are fine.',
          '',
          'Explore three realities',
          'Learn the normal room before each Begin. Sometimes, nothing is wrong.',
          '',
          'See how you did',
          'Find out what you got right and what you missed.',
        ],
        {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '10px',
          color: '#e0e1dc',
          wordWrap: { width: 308 },
          lineSpacing: 1.5,
        }
      )
      .setOrigin(0, 0);
    this.howGroup.add(rulesText);

    makeButton(
      this.howGroup,
      -70,
      112,
      134,
      34,
      'Play Tutorial',
      () => callbacks.onStartTutorial(),
      true
    );
    makeButton(this.howGroup, 70, 112, 134, 34, 'Play', () =>
      callbacks.onStartSession(createRandomStandardSession())
    );
    makeButton(this.howGroup, 0, 152, 160, 28, 'Back', () =>
      this.setPage('home')
    );

    // 3. PRACTICE & CONFIGURATIONS PAGE
    this.practiceGroup = scene.add.container(0, 0);
    const pracLabel = scene.add
      .text(0, -104, 'PRACTICE & TEST CONFIGURATIONS', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#e6cfa0',
      })
      .setOrigin(0.5, 0.5);
    const pracHint = scene.add
      .text(
        0,
        -82,
        'Untimed practice gives instant feedback & scenario switching.\nTimed test sessions follow full lock-and-review rules.',
        {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '10.5px',
          color: PALETTE.hudMuted,
          align: 'center',
        }
      )
      .setOrigin(0.5, 0.5);
    this.practiceGroup.add([pracLabel, pracHint]);

    makeButton(
      this.practiceGroup,
      -74,
      -36,
      142,
      34,
      'Random Practice (3x)',
      () => callbacks.onStartSession(createRandomPracticeSession()),
      true
    );
    makeButton(this.practiceGroup, 74, -36, 142, 34, 'Practice: Trio', () =>
      callbacks.onStartSession(
        createPracticeSessionManifest(SCENARIO_SHOWCASE_THREE)
      )
    );
    makeButton(this.practiceGroup, -74, 8, 142, 34, 'Practice: A12', () =>
      callbacks.onStartSession(
        createPracticeSessionManifest(SCENARIO_TIME_INFECTION)
      )
    );
    makeButton(this.practiceGroup, 74, 8, 142, 34, 'Normal Check (Timed)', () =>
      callbacks.onStartSession(SESSION_NORMAL_TEST)
    );
    makeButton(
      this.practiceGroup,
      -74,
      50,
      142,
      32,
      'Compound Test (90s)',
      () => callbacks.onStartSession(SESSION_COMPOUND_TEST)
    );
    makeButton(
      this.practiceGroup,
      74,
      50,
      142,
      32,
      'Mixed Realities (3x)',
      () => callbacks.onStartSession(createSeededMixedSession())
    );

    // Single-anomaly practice picker
    makeButton(this.practiceGroup, -124, 98, 36, 30, '◀', () => {
      const len = ANOMALY_LIBRARY.length;
      this.singleAnomalyIdx = (this.singleAnomalyIdx - 1 + len) % len;
      this.syncSingleLabel();
    });
    const singleBg = scene.add
      .rectangle(0, 98, 200, 30, 0x20252c, 0.9)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.45);
    this.singleAnomalyText = scene.add
      .text(0, 98, '', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '10.5px',
        color: '#e6cfa0',
      })
      .setOrigin(0.5, 0.5);
    makeButton(this.practiceGroup, 124, 98, 36, 30, '▶', () => {
      const len = ANOMALY_LIBRARY.length;
      this.singleAnomalyIdx = (this.singleAnomalyIdx + 1) % len;
      this.syncSingleLabel();
    });
    this.practiceGroup.add([singleBg, this.singleAnomalyText]);
    this.syncSingleLabel();

    makeButton(
      this.practiceGroup,
      -74,
      142,
      142,
      32,
      'Practice Selected',
      () => {
        const def = ANOMALY_LIBRARY[this.singleAnomalyIdx];
        if (def !== undefined) {
          callbacks.onStartSession(
            createPracticeSessionManifest(createSingleAnomalyScenario(def.id))
          );
        }
      },
      true
    );
    makeButton(this.practiceGroup, 74, 142, 142, 32, 'Back', () =>
      this.setPage('home')
    );

    this.panel.add([this.homeGroup, this.howGroup, this.practiceGroup]);
    this.objects.push(this.backdrop, this.panel);
    this.setPage('home');
    this.setVisible(false);
    this.layout(scene.scale.width, scene.scale.height);
  }

  isVisible(): boolean {
    return this.visibleFlag;
  }

  setVisible(visible: boolean, page: MenuPage = 'home'): void {
    this.visibleFlag = visible;
    this.backdrop.setVisible(visible);
    this.panel.setVisible(visible);
    if (visible) {
      this.setPage(page);
    }
  }

  setPage(page: MenuPage): void {
    this.page = page;
    this.homeGroup.setVisible(page === 'home');
    this.howGroup.setVisible(page === 'how-to-play');
    this.practiceGroup.setVisible(page === 'practice');
  }

  getPage(): MenuPage {
    return this.page;
  }

  layout(viewportWidth: number, viewportHeight: number): void {
    this.backdrop.setSize(viewportWidth, viewportHeight);
    const scale = Math.min(
      1,
      (viewportWidth - 20) / 360,
      (viewportHeight - 20) / 412
    );
    this.panel.setPosition(viewportWidth / 2, viewportHeight / 2);
    this.panel.setScale(scale);
  }

  destroy(): void {
    this.backdrop.destroy();
    this.panel.destroy();
  }

  private syncSingleLabel(): void {
    const def = ANOMALY_LIBRARY[this.singleAnomalyIdx];
    if (def !== undefined) {
      this.singleAnomalyText.setText(`${def.id}: ${def.internalName}`);
    }
  }
}
