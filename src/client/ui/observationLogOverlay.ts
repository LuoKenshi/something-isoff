import * as Phaser from 'phaser';
import { computeRenderDepth } from '../core/depthSorting.ts';
import type {
  ObservationLogFilter,
  ObservationRecord,
} from '../core/investigationLog.ts';
import { PALETTE } from '../core/palette.ts';

export type ObservationLogCallbacks = {
  readonly onToggle: () => void;
  readonly onRemoveRecord: (recordId: string) => void;
  readonly onOpenReport: () => void;
  readonly onClose: () => void;
};

type LogRowView = {
  readonly bg: Phaser.GameObjects.Rectangle;
  readonly text: Phaser.GameObjects.Text;
  readonly removeBg: Phaser.GameObjects.Rectangle;
  readonly removeText: Phaser.GameObjects.Text;
  recordId: string;
};

type FilterTab = {
  readonly id: ObservationLogFilter;
  readonly label: string;
  readonly bg: Phaser.GameObjects.Rectangle;
  readonly text: Phaser.GameObjects.Text;
};

const PAGE_SIZE = 4;

/**
 * Unobtrusive top-bar notebook button + session-aware, paginated, filterable
 * Investigation Log drawer. Preserves records across realities, displays
 * locked assessments as read-only without leaking correctness, and isolates
 * fictional entries (A11).
 */
export class ObservationLogOverlay {
  readonly objects: Phaser.GameObjects.GameObject[] = [];

  private readonly buttonContainer: Phaser.GameObjects.Container;
  private readonly buttonBg: Phaser.GameObjects.Rectangle;
  private readonly buttonText: Phaser.GameObjects.Text;

  private readonly backdrop: Phaser.GameObjects.Rectangle;
  private readonly drawer: Phaser.GameObjects.Container;
  private readonly drawerBg: Phaser.GameObjects.Rectangle;
  private readonly headerText: Phaser.GameObjects.Text;
  private readonly reportBtnBg: Phaser.GameObjects.Rectangle;
  private readonly reportBtnText: Phaser.GameObjects.Text;
  private readonly closeBg: Phaser.GameObjects.Rectangle;
  private readonly closeText: Phaser.GameObjects.Text;
  private readonly realityFilterBg: Phaser.GameObjects.Rectangle;
  private readonly realityFilterText: Phaser.GameObjects.Text;
  private readonly filterTabs: FilterTab[] = [];
  private readonly emptyText: Phaser.GameObjects.Text;
  private readonly rows: LogRowView[] = [];
  private readonly prevBg: Phaser.GameObjects.Rectangle;
  private readonly prevText: Phaser.GameObjects.Text;
  private readonly pageText: Phaser.GameObjects.Text;
  private readonly nextBg: Phaser.GameObjects.Rectangle;
  private readonly nextText: Phaser.GameObjects.Text;

  private open = false;
  private buttonVisible = false;
  private reportEnabled = true;
  private activeFilter: ObservationLogFilter = 'notes';
  private realityFilterOptions: readonly (number | null)[] = [null];
  private realityFilterIdx = 0;
  private page = 0;
  private allRecords: readonly ObservationRecord[] = [];

  constructor(scene: Phaser.Scene, callbacks: ObservationLogCallbacks) {
    const hudDepth = computeRenderDepth('hud', 0, 16);
    const modalDepth = computeRenderDepth('hud', 0, 82);

    this.buttonContainer = scene.add.container(0, 0).setDepth(hudDepth);
    this.buttonBg = scene.add
      .rectangle(-62, 0, 62, 32, PALETTE.hudPanel, 0.84)
      .setOrigin(0, 0)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.5)
      .setInteractive({ useHandCursor: true });
    this.buttonText = scene.add
      .text(-31, 16, 'LOG 0', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        color: PALETTE.hudText,
      })
      .setOrigin(0.5, 0.5);

    this.buttonBg.on('pointerdown', () => callbacks.onToggle());
    this.buttonContainer.add([this.buttonBg, this.buttonText]);

    this.backdrop = scene.add
      .rectangle(0, 0, scene.scale.width, scene.scale.height, 0x101318, 0.44)
      .setOrigin(0, 0)
      .setDepth(modalDepth)
      .setInteractive();
    this.backdrop.on('pointerdown', () => callbacks.onClose());

    this.drawer = scene.add.container(0, 0).setDepth(modalDepth + 1);
    this.drawerBg = scene.add
      .rectangle(0, 0, 344, 392, PALETTE.hudPanel, 0.96)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.85)
      .setInteractive();

    this.headerText = scene.add
      .text(-156, -174, 'INVESTIGATION LOG', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: PALETTE.hudText,
      })
      .setOrigin(0, 0.5);

    this.reportBtnBg = scene.add
      .rectangle(86, -174, 68, 24, 0x2c323a, 0.95)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.playerAccent, 0.85)
      .setInteractive({ useHandCursor: true });
    this.reportBtnText = scene.add
      .text(86, -174, 'Report', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        color: '#e6cfa0',
      })
      .setOrigin(0.5, 0.5);
    this.reportBtnBg.on('pointerdown', () => {
      if (this.reportEnabled) callbacks.onOpenReport();
    });

    this.closeBg = scene.add
      .rectangle(148, -174, 30, 26, PALETTE.darkDetail, 0.7)
      .setOrigin(0.5, 0.5)
      .setInteractive({ useHandCursor: true });
    this.closeText = scene.add
      .text(148, -174, '✕', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '13px',
        color: PALETTE.hudText,
      })
      .setOrigin(0.5, 0.5);
    this.closeBg.on('pointerdown', () => callbacks.onClose());

    this.realityFilterBg = scene.add
      .rectangle(0, -146, 312, 22, 0x20252c, 0.9)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.5)
      .setInteractive({ useHandCursor: true });
    this.realityFilterText = scene.add
      .text(0, -146, 'Scope: All Realities (Tap to switch)', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '10px',
        color: '#e6cfa0',
      })
      .setOrigin(0.5, 0.5);
    this.realityFilterBg.on('pointerdown', () => {
      if (this.realityFilterOptions.length <= 1) return;
      this.realityFilterIdx =
        (this.realityFilterIdx + 1) % this.realityFilterOptions.length;
      this.page = 0;
      this.renderCurrentPage();
    });

    this.drawer.add([
      this.drawerBg,
      this.headerText,
      this.reportBtnBg,
      this.reportBtnText,
      this.closeBg,
      this.closeText,
      this.realityFilterBg,
      this.realityFilterText,
    ]);

    const filterDefs: readonly { id: ObservationLogFilter; label: string }[] = [
      { id: 'all', label: 'All' },
      { id: 'notes', label: 'Notes' },
      { id: 'deductions', label: 'Deductions' },
      { id: 'interactions', label: 'Actions' },
    ];
    filterDefs.forEach((f, idx) => {
      const x = -114 + idx * 76;
      const bg = scene.add
        .rectangle(x, -118, 70, 22, 0x262b33, 0.9)
        .setOrigin(0.5, 0.5)
        .setStrokeStyle(1, PALETTE.hudBorder, 0.5)
        .setInteractive({ useHandCursor: true });
      const text = scene.add
        .text(x, -118, f.label, {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '10px',
          color: PALETTE.hudMuted,
        })
        .setOrigin(0.5, 0.5);
      bg.on('pointerdown', () => {
        this.activeFilter = f.id;
        this.page = 0;
        this.renderCurrentPage();
      });
      this.filterTabs.push({ id: f.id, label: f.label, bg, text });
      this.drawer.add([bg, text]);
    });

    this.emptyText = scene.add
      .text(0, 14, 'No entries in this view.', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12px',
        color: PALETTE.hudMuted,
        align: 'center',
      })
      .setOrigin(0.5, 0.5);
    this.drawer.add(this.emptyText);

    for (let i = 0; i < PAGE_SIZE; i += 1) {
      const y = -66 + i * 54;
      const bg = scene.add
        .rectangle(-14, y, 276, 46, 0x262b33, 0.9)
        .setOrigin(0.5, 0.5)
        .setStrokeStyle(1, PALETTE.hudBorder, 0.45);
      const text = scene.add
        .text(-144, y, '', {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '10.5px',
          color: '#d8dad5',
          wordWrap: { width: 260 },
          lineSpacing: 2,
        })
        .setOrigin(0, 0.5);
      const removeBg = scene.add
        .rectangle(142, y, 26, 46, 0x2c323a, 0.9)
        .setOrigin(0.5, 0.5)
        .setStrokeStyle(1, PALETTE.hudBorder, 0.45)
        .setInteractive({ useHandCursor: true });
      const removeText = scene.add
        .text(142, y, '×', {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '14px',
          color: PALETTE.hudMuted,
        })
        .setOrigin(0.5, 0.5);

      const row: LogRowView = { bg, text, removeBg, removeText, recordId: '' };
      removeBg.on('pointerdown', () => {
        if (row.recordId !== '') {
          callbacks.onRemoveRecord(row.recordId);
        }
      });

      this.rows.push(row);
      this.drawer.add([bg, text, removeBg, removeText]);
    }

    const footY = 164;
    this.prevBg = scene.add
      .rectangle(-96, footY, 72, 28, PALETTE.darkDetail, 0.85)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.6)
      .setInteractive({ useHandCursor: true });
    this.prevText = scene.add
      .text(-96, footY, '◀ Prev', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        color: PALETTE.hudText,
      })
      .setOrigin(0.5, 0.5);
    this.prevBg.on('pointerdown', () => {
      if (this.page > 0) {
        this.page -= 1;
        this.renderCurrentPage();
      }
    });

    this.pageText = scene.add
      .text(0, footY, '1 / 1', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '11px',
        color: PALETTE.hudMuted,
      })
      .setOrigin(0.5, 0.5);

    this.nextBg = scene.add
      .rectangle(96, footY, 72, 28, PALETTE.darkDetail, 0.85)
      .setOrigin(0.5, 0.5)
      .setStrokeStyle(1, PALETTE.hudBorder, 0.6)
      .setInteractive({ useHandCursor: true });
    this.nextText = scene.add
      .text(96, footY, 'Next ▶', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        color: PALETTE.hudText,
      })
      .setOrigin(0.5, 0.5);
    this.nextBg.on('pointerdown', () => {
      const totalPages = Math.max(
        1,
        Math.ceil(this.getFilteredRecords().length / PAGE_SIZE)
      );
      if (this.page < totalPages - 1) {
        this.page += 1;
        this.renderCurrentPage();
      }
    });

    this.drawer.add([
      this.prevBg,
      this.prevText,
      this.pageText,
      this.nextBg,
      this.nextText,
    ]);

    this.objects.push(this.buttonContainer, this.backdrop, this.drawer);
    this.setButtonVisible(false);
    this.setOpen(false, []);
    this.layout(scene.scale.width, scene.scale.height);
  }

  setButtonVisible(visible: boolean): void {
    this.buttonVisible = visible;
    this.buttonContainer.setVisible(visible);
  }

  setReportEnabled(enabled: boolean): void {
    this.reportEnabled = enabled;
    this.reportBtnBg.setAlpha(enabled ? 1 : 0.35);
    this.reportBtnText.setAlpha(enabled ? 1 : 0.35);
  }

  isOpen(): boolean {
    return this.open;
  }

  setOpen(open: boolean, records: readonly ObservationRecord[]): void {
    this.open = open;
    if (open) {
      this.page = 0;
    }
    this.backdrop.setVisible(open);
    this.drawer.setVisible(open);
    this.updateRecords(records);
  }

  updateRecords(records: readonly ObservationRecord[]): void {
    this.allRecords = records;
    this.buttonText.setText(`LOG ${records.length}`);

    const seenNumbers = new Set<number>();
    for (const r of records) {
      if (r.realityNumber !== undefined) {
        seenNumbers.add(r.realityNumber);
      }
    }
    const sorted = [...seenNumbers].sort((a, b) => a - b);
    this.realityFilterOptions = [null, ...sorted];
    if (this.realityFilterIdx >= this.realityFilterOptions.length) {
      this.realityFilterIdx = 0;
    }

    if (!this.open) return;
    this.renderCurrentPage();
  }

  layout(viewportWidth: number, viewportHeight: number): void {
    const compact = viewportWidth < 520;
    const twoRow = viewportWidth < 760;
    const margin = compact ? 10 : 14;
    const top = compact ? 10 : 12;
    const btnScale = compact ? 0.96 : 1;

    if (twoRow) {
      // Sits cleanly on row 2 directly left of REPORT (54+4+78+4+68+4 = 212)
      const x = viewportWidth - margin - 212 * btnScale;
      this.buttonContainer.setPosition(x, top + 38).setScale(btnScale);
    } else {
      const x = viewportWidth - margin - 134;
      this.buttonContainer.setPosition(x, top + 2).setScale(1);
    }
    this.buttonContainer.setVisible(this.buttonVisible);

    this.backdrop.setSize(viewportWidth, viewportHeight);
    const modalScale = Math.min(
      1,
      (viewportWidth - 20) / 344,
      (viewportHeight - 20) / 392
    );
    this.drawer.setPosition(viewportWidth / 2, viewportHeight / 2);
    this.drawer.setScale(modalScale);
  }

  destroy(): void {
    this.buttonContainer.destroy();
    this.backdrop.destroy();
    this.drawer.destroy();
  }

  private getFilteredRecords(): readonly ObservationRecord[] {
    const activeRealityFilter =
      this.realityFilterOptions[this.realityFilterIdx] ?? null;
    const scoped =
      activeRealityFilter !== null
        ? this.allRecords.filter((r) => r.realityNumber === activeRealityFilter)
        : this.allRecords;

    switch (this.activeFilter) {
      case 'all':
        return scoped;
      case 'notes':
        return scoped.filter(
          (r) =>
            r.kind === 'report' ||
            r.kind === 'deduction' ||
            r.kind === 'discovery' ||
            r.kind === 'fictional'
        );
      case 'deductions':
        return scoped.filter(
          (r) => r.kind === 'deduction' || r.kind === 'discovery'
        );
      case 'interactions':
        return scoped.filter((r) => r.kind === 'interaction');
    }
  }

  private renderCurrentPage(): void {
    const activeScope =
      this.realityFilterOptions[this.realityFilterIdx] ?? null;
    if (activeScope === null) {
      this.realityFilterText.setText(
        this.realityFilterOptions.length > 1
          ? 'Scope: All Realities (Tap to switch)'
          : 'Scope: All Realities'
      );
    } else if (activeScope === 0) {
      this.realityFilterText.setText('Scope: Orientation / Pre-Shift');
    } else {
      this.realityFilterText.setText(`Scope: Reality 0${activeScope}`);
    }

    for (const tab of this.filterTabs) {
      const active = tab.id === this.activeFilter;
      tab.bg.setStrokeStyle(
        1,
        active ? PALETTE.playerAccent : PALETTE.hudBorder,
        active ? 0.9 : 0.45
      );
      tab.text.setColor(active ? '#e6cfa0' : PALETTE.hudMuted);
    }

    const filtered = this.getFilteredRecords();
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    this.page = Math.max(0, Math.min(this.page, totalPages - 1));

    const start = this.page * PAGE_SIZE;
    const pageItems = filtered.slice(start, start + PAGE_SIZE);

    this.emptyText.setVisible(pageItems.length === 0);
    this.pageText.setText(`${this.page + 1} / ${totalPages}`);
    this.prevBg.setAlpha(this.page > 0 ? 1 : 0.4);
    this.nextBg.setAlpha(this.page < totalPages - 1 ? 1 : 0.4);

    for (let i = 0; i < this.rows.length; i += 1) {
      const row = this.rows[i];
      const rec = pageItems[i];
      if (row === undefined) continue;

      if (rec === undefined) {
        row.recordId = '';
        row.bg.setVisible(false);
        row.text.setVisible(false);
        row.removeBg.setVisible(false);
        row.removeText.setVisible(false);
        continue;
      }

      row.recordId = rec.id;
      const scopeTag =
        rec.realityNumber !== undefined
          ? rec.realityNumber === 0
            ? 'OR '
            : `R${rec.realityNumber} `
          : '';

      let tag: string;
      let borderColor: number = PALETTE.hudBorder;
      if (rec.kind === 'discovery') {
        tag = 'CONFIRMED';
        borderColor = 0x6fcf97;
      } else if (rec.kind === 'deduction') {
        tag = rec.locked ? 'LOCKED' : 'DRAFT';
        borderColor = PALETTE.playerAccent;
      } else if (rec.kind === 'fictional') {
        tag = '???';
        borderColor = 0xb5838d;
      } else if (rec.kind === 'report') {
        tag = 'NOTE';
        borderColor = PALETTE.playerAccent;
      } else {
        tag = 'LOG';
      }

      const bodyText = rec.evidenceMeta?.reportText ?? rec.actionPerformed;
      const preview =
        bodyText.length > 82 ? `${bodyText.slice(0, 79)}...` : bodyText;
      row.text.setText(
        `[${scopeTag}${rec.clockFormatted}] ${tag} · ${rec.objectLabel}: ${preview}`
      );
      row.bg.setStrokeStyle(
        1,
        borderColor,
        rec.kind === 'interaction' ? 0.45 : 0.8
      );
      row.bg.setVisible(true);
      row.text.setVisible(true);

      const canDelete = !rec.locked && rec.kind !== 'fictional';
      row.removeBg.setVisible(canDelete);
      row.removeText.setVisible(canDelete);
    }
  }
}
