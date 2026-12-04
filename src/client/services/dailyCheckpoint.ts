import type { InvestigationSessionManager } from '../core/sessionManager.ts';
import type { AnomalyEngine } from '../core/anomalyEngine.ts';
import type { RuntimeObjectState } from '../core/objectState.ts';
import type { Point2D } from '../core/roomTypes.ts';
export type DailyCheckpoint = {
  version: 1;
  challenge: string;
  seed?: string;
  savedAt: number;
  owner: string;
  session: ReturnType<InvestigationSessionManager['checkpoint']>;
  engine: ReturnType<AnomalyEngine['checkpoint']>;
  objects: [string, RuntimeObjectState][];
  ground: Point2D;
};
function record(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object';
}
function valid(v: unknown, day: string): v is DailyCheckpoint {
  if (
    !record(v) ||
    v.version !== 1 ||
    v.challenge !== day ||
    (v.seed !== undefined && typeof v.seed !== 'string') ||
    typeof v.savedAt !== 'number' ||
    !record(v.session) ||
    !record(v.engine) ||
    !record(v.ground)
  )
    return false;
  const s = v.session;
  return (
    typeof v.ground.x === 'number' &&
    typeof v.ground.y === 'number' &&
    Array.isArray(v.objects) &&
    v.objects.every(
      (row) =>
        Array.isArray(row) && typeof row[0] === 'string' && record(row[1])
    ) &&
    Array.isArray(v.engine.instances) &&
    Array.isArray(v.engine.readyReverts) &&
    typeof v.engine.elapsedSeconds === 'number' &&
    [
      'orientation',
      'investigating',
      'finalizing_deductions',
      'reality_transition',
      'reviewing_deductions',
    ].includes(String(s.state)) &&
    typeof s.currentRealityIndex === 'number' &&
    Number.isInteger(s.currentRealityIndex) &&
    s.currentRealityIndex >= 0 &&
    s.currentRealityIndex < 3 &&
    Array.isArray(s.draftsByReality) &&
    Array.isArray(s.stableByReality) &&
    Array.isArray(s.frozenSnapshotsByReality) &&
    Array.isArray(s.lockedResults) &&
    typeof s.finalizingRemainingSeconds === 'number'
  );
}
export function readCheckpoint(key: string, day: string) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return valid(parsed, day) ? parsed : null;
  } catch {
    return null;
  }
}
