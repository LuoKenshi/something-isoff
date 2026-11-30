import {
  computeClockReading,
  DEFAULT_CLOCK_START_SECONDS,
} from './objectState.ts';

export type ObservationRecordKind =
  'interaction' | 'report' | 'deduction' | 'discovery' | 'fictional';

export type ObservationLogFilter =
  'all' | 'notes' | 'deductions' | 'interactions';

export type ObservationRecord = {
  readonly id: string;
  readonly objectId: string;
  readonly objectLabel: string;
  readonly actionPerformed: string;
  readonly stateSummary: string;
  readonly timestampSeconds: number;
  readonly clockFormatted: string;
  readonly kind: ObservationRecordKind;
  readonly verified: boolean;
  readonly realityNumber?: number;
  readonly phaseLabel?: string;
  readonly locked?: boolean;
  readonly anomalyTag?: string;
  readonly draftId?: string;
  readonly evidenceMeta?: {
    readonly sessionOrdinal: number;
    readonly deductionId?: string;
    readonly linkedObjectId?: string;
    readonly reportText?: string;
    readonly additionalObjectIds?: readonly string[];
  };
};

export type AddObservationInput = {
  readonly objectId: string;
  readonly objectLabel: string;
  readonly actionPerformed: string;
  readonly stateSummary: string;
  readonly timestampSeconds: number;
  readonly kind: ObservationRecordKind;
  readonly verified?: boolean;
  readonly clockTotalSeconds?: number;
  readonly clockFormattedOverride?: string;
  readonly realityNumber?: number;
  readonly phaseLabel?: string;
  readonly locked?: boolean;
  readonly anomalyTag?: string;
  readonly draftId?: string;
  readonly deductionId?: string;
  readonly linkedObjectId?: string;
  readonly reportText?: string;
  readonly additionalObjectIds?: readonly string[];
};

const MAX_RECORDS = 120;

/**
 * Pure session-aware investigation log retaining bounded records across reality
 * transitions with reality filtering, pagination, locked read-only assessments,
 * and strict separation of fictional narrative entries from authentic evidence.
 */
export class InvestigationLog {
  private records: ObservationRecord[] = [];
  private sequence = 0;
  private readonly clockStartSeconds: number;

  constructor(clockStartSeconds = DEFAULT_CLOCK_START_SECONDS) {
    this.clockStartSeconds = clockStartSeconds;
  }

  clearPreparationRecords(): void {
    this.records = this.records.filter(
      (record) => record.phaseLabel !== 'Look around'
    );
  }

  addRecord(input: AddObservationInput): ObservationRecord {
    this.sequence += 1;
    const clock =
      input.clockTotalSeconds !== undefined
        ? computeClockReading(input.clockTotalSeconds, 0)
        : computeClockReading(this.clockStartSeconds, input.timestampSeconds);

    const evidenceMeta: ObservationRecord['evidenceMeta'] = {
      sessionOrdinal: this.sequence,
      ...(input.deductionId !== undefined
        ? { deductionId: input.deductionId }
        : {}),
      ...(input.linkedObjectId !== undefined
        ? { linkedObjectId: input.linkedObjectId }
        : {}),
      ...(input.reportText !== undefined
        ? { reportText: input.reportText }
        : {}),
      ...(input.additionalObjectIds !== undefined
        ? { additionalObjectIds: input.additionalObjectIds }
        : {}),
    };

    const record: ObservationRecord = {
      id: `obs-${this.sequence}`,
      objectId: input.objectId,
      objectLabel: input.objectLabel,
      actionPerformed: input.actionPerformed,
      stateSummary: input.stateSummary,
      timestampSeconds: input.timestampSeconds,
      clockFormatted: input.clockFormattedOverride ?? clock.formatted,
      kind: input.kind,
      verified: input.verified ?? false,
      ...(input.realityNumber !== undefined
        ? { realityNumber: input.realityNumber }
        : {}),
      ...(input.phaseLabel !== undefined
        ? { phaseLabel: input.phaseLabel }
        : {}),
      ...(input.locked !== undefined ? { locked: input.locked } : {}),
      ...(input.anomalyTag !== undefined
        ? { anomalyTag: input.anomalyTag }
        : {}),
      ...(input.draftId !== undefined ? { draftId: input.draftId } : {}),
      evidenceMeta,
    };

    const next = [record, ...this.records];
    this.records = this.enforceCap(next);
    return record;
  }

  updateFictionalRecord(
    anomalyTag: string,
    nextClockFormatted: string,
    nextText?: string
  ): boolean {
    let changed = false;
    this.records = this.records.map((r) => {
      if (r.kind !== 'fictional' || r.anomalyTag !== anomalyTag) {
        return r;
      }
      changed = true;
      return {
        ...r,
        clockFormatted: nextClockFormatted,
        ...(nextText !== undefined
          ? { actionPerformed: nextText, stateSummary: nextText }
          : {}),
      };
    });
    return changed;
  }

  removeRecord(recordId: string): boolean {
    const target = this.records.find((r) => r.id === recordId);
    if (target === undefined || target.locked || target.kind === 'fictional') {
      return false;
    }
    this.records = this.records.filter((r) => r.id !== recordId);
    return true;
  }

  removeByDraftId(draftId: string): boolean {
    const target = this.records.find((r) => r.draftId === draftId);
    if (target === undefined || target.locked) {
      return false;
    }
    this.records = this.records.filter((r) => r.draftId !== draftId);
    return true;
  }

  updateDraftRecord(
    draftId: string,
    patch: {
      readonly objectId: string;
      readonly objectLabel: string;
      readonly actionPerformed: string;
      readonly stateSummary: string;
      readonly deductionId?: string;
      readonly linkedObjectId?: string;
      readonly reportText?: string;
      readonly additionalObjectIds?: readonly string[];
    }
  ): boolean {
    const idx = this.records.findIndex((r) => r.draftId === draftId);
    if (idx < 0) return false;
    const prev = this.records[idx];
    if (prev === undefined || prev.locked) return false;

    const updated: ObservationRecord = {
      ...prev,
      objectId: patch.objectId,
      objectLabel: patch.objectLabel,
      actionPerformed: patch.actionPerformed,
      stateSummary: patch.stateSummary,
      evidenceMeta: {
        sessionOrdinal: prev.evidenceMeta?.sessionOrdinal ?? this.sequence,
        ...(patch.deductionId !== undefined
          ? { deductionId: patch.deductionId }
          : {}),
        ...(patch.linkedObjectId !== undefined
          ? { linkedObjectId: patch.linkedObjectId }
          : {}),
        ...(patch.reportText !== undefined
          ? { reportText: patch.reportText }
          : {}),
        ...(patch.additionalObjectIds !== undefined
          ? { additionalObjectIds: patch.additionalObjectIds }
          : {}),
      },
    };
    const copy = [...this.records];
    copy[idx] = updated;
    this.records = copy;
    return true;
  }

  /**
   * Marks all records belonging to a submitted reality as read-only so
   * submitted assessments remain immutable without revealing evaluation truth.
   */
  lockRealityRecords(realityNumber: number): void {
    this.records = this.records.map((r) =>
      r.realityNumber === realityNumber ? { ...r, locked: true } : r
    );
  }

  getRecords(
    filter: ObservationLogFilter = 'all',
    realityNumber?: number | null
  ): readonly ObservationRecord[] {
    const scoped =
      realityNumber !== undefined && realityNumber !== null
        ? this.records.filter((r) => r.realityNumber === realityNumber)
        : this.records;

    switch (filter) {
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

  getPage(
    pageIndex: number,
    pageSize: number,
    filter: ObservationLogFilter = 'all',
    realityNumber?: number | null
  ): {
    readonly items: readonly ObservationRecord[];
    readonly page: number;
    readonly totalPages: number;
    readonly totalItems: number;
  } {
    const filtered = this.getRecords(filter, realityNumber);
    const safeSize = Math.max(1, pageSize);
    const totalPages = Math.max(1, Math.ceil(filtered.length / safeSize));
    const clampedPage = Math.max(0, Math.min(pageIndex, totalPages - 1));
    const start = clampedPage * safeSize;
    return {
      items: filtered.slice(start, start + safeSize),
      page: clampedPage,
      totalPages,
      totalItems: filtered.length,
    };
  }

  /**
   * Returns only genuine player-generated / system-verified records,
   * excluding any fictional anomaly entries (e.g. A11).
   */
  getAuthenticRecords(): readonly ObservationRecord[] {
    return this.records.filter((r) => r.kind !== 'fictional');
  }

  clear(): void {
    this.records = [];
    this.sequence = 0;
  }

  private enforceCap(list: ObservationRecord[]): ObservationRecord[] {
    if (list.length <= MAX_RECORDS) return list;

    // Prefer evicting unlocked interaction logs from oldest entries first, preserving deductions/locked records
    const kept: ObservationRecord[] = [];
    let toDrop = list.length - MAX_RECORDS;

    for (let i = list.length - 1; i >= 0; i -= 1) {
      const rec = list[i];
      if (rec === undefined) continue;
      if (toDrop > 0 && !rec.locked && rec.kind === 'interaction') {
        toDrop -= 1;
        continue;
      }
      kept.push(rec);
    }

    kept.reverse();
    return kept.slice(0, MAX_RECORDS);
  }
}
