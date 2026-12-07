export type RedisSetOptions = {
  nx?: true;
  xx?: true;
  expiration?: Date;
};

export type RedisZRangeOptions = {
  by: 'score' | 'lex' | 'rank';
  reverse?: boolean;
  limit?: { offset: number; count: number };
};

export type RedisZMember = {
  member: string;
  score: number;
};

export type RedisTxLike = {
  multi(): Promise<void>;
  discard(): Promise<void>;
  exec(): Promise<unknown[]>;
  set(key: string, value: string, options?: RedisSetOptions): Promise<unknown>;
  del(...keys: string[]): Promise<unknown>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<unknown>;
  hSetNX(key: string, field: string, value: string): Promise<unknown>;
  hIncrBy(key: string, field: string, value: number): Promise<unknown>;
  zAdd(key: string, ...members: RedisZMember[]): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
};

export type RedisStoreAdapter = {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string, options?: RedisSetOptions): Promise<string>;
  del(...keys: string[]): Promise<void>;
  hGet(key: string, field: string): Promise<string | undefined>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<number>;
  hSetNX(key: string, field: string, value: string): Promise<number>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hIncrBy(key: string, field: string, value: number): Promise<number>;
  zAdd(key: string, ...members: RedisZMember[]): Promise<number>;
  zRange(
    key: string,
    start: number | string,
    stop: number | string,
    options?: RedisZRangeOptions
  ): Promise<RedisZMember[]>;
  zRem?(key: string, members: string[]): Promise<number>;
  zScore(key: string, member: string): Promise<number | undefined>;
  zCard(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<void>;
  watch(...keys: string[]): Promise<RedisTxLike>;
};

export class TransactionConflictError extends Error {
  constructor(message = 'Redis watched key modified concurrently') {
    super(message);
    this.name = 'TransactionConflictError';
  }
}

export async function runWatchedTransaction<T>(
  store: RedisStoreAdapter,
  keys: readonly string[],
  work: (
    tx: RedisTxLike
  ) => Promise<{ readonly abort?: boolean; readonly result: T }>,
  maxAttempts = 5
): Promise<T> {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const tx = await store.watch(...keys);
    try {
      const outcome = await work(tx);
      if (outcome.abort) {
        await tx.discard().catch(() => undefined);
        return outcome.result;
      }
      await tx.exec();
      return outcome.result;
    } catch (error) {
      await tx.discard().catch(() => undefined);
      if (attempt === maxAttempts - 1) {
        throw error;
      }
    }
  }
  throw new TransactionConflictError('Exceeded maximum watch retry attempts');
}

export function isSetNxSucceeded(result: string): boolean {
  return result === 'OK' || result === '1';
}

type StoredEntry =
  | { readonly kind: 'string'; value: string; expiresAtMs: number | null }
  | {
      readonly kind: 'hash';
      fields: Map<string, string>;
      expiresAtMs: number | null;
    }
  | {
      readonly kind: 'zset';
      scores: Map<string, number>;
      expiresAtMs: number | null;
    };

/**
 * Deterministic in-memory RedisStoreAdapter for unit and concurrency tests.
 * Supports key expiration, NX guards, hashes, sorted sets, and optimistic WATCH/MULTI/EXEC.
 */
export class InMemoryRedisStore implements RedisStoreAdapter {
  private readonly entries = new Map<string, StoredEntry>();
  private readonly versions = new Map<string, number>();
  private readonly nowProvider: () => number;

  constructor(nowProvider: () => number = () => Date.now()) {
    this.nowProvider = nowProvider;
  }

  private bumpVersion(key: string): void {
    this.versions.set(key, (this.versions.get(key) ?? 0) + 1);
  }

  private getEntry(key: string): StoredEntry | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAtMs !== null && this.nowProvider() >= entry.expiresAtMs) {
      this.entries.delete(key);
      this.bumpVersion(key);
      return undefined;
    }
    return entry;
  }

  async get(key: string): Promise<string | undefined> {
    const entry = this.getEntry(key);
    if (!entry) return undefined;
    if (entry.kind !== 'string') {
      throw new Error(`WRONGTYPE reading string at ${key}`);
    }
    return entry.value;
  }

  async set(
    key: string,
    value: string,
    options?: RedisSetOptions
  ): Promise<string> {
    const existing = this.getEntry(key);
    if (options?.nx && existing !== undefined) {
      return '';
    }
    if (options?.xx && existing === undefined) {
      return '';
    }
    const expiresAtMs =
      options?.expiration !== undefined ? options.expiration.getTime() : null;
    this.entries.set(key, { kind: 'string', value, expiresAtMs });
    this.bumpVersion(key);
    return 'OK';
  }

  async del(...keys: string[]): Promise<void> {
    for (const key of keys) {
      if (this.entries.delete(key)) {
        this.bumpVersion(key);
      }
    }
  }

  private ensureHash(key: string): {
    fields: Map<string, string>;
    expiresAtMs: number | null;
  } {
    const entry = this.getEntry(key);
    if (!entry) {
      const created = {
        kind: 'hash' as const,
        fields: new Map<string, string>(),
        expiresAtMs: null,
      };
      this.entries.set(key, created);
      return created;
    }
    if (entry.kind !== 'hash') {
      throw new Error(`WRONGTYPE accessing hash at ${key}`);
    }
    return entry;
  }

  async hGet(key: string, field: string): Promise<string | undefined> {
    const entry = this.getEntry(key);
    if (!entry) return undefined;
    if (entry.kind !== 'hash') {
      throw new Error(`WRONGTYPE accessing hash at ${key}`);
    }
    return entry.fields.get(field);
  }

  async hSet(
    key: string,
    fieldValues: Record<string, string>
  ): Promise<number> {
    const hash = this.ensureHash(key);
    let added = 0;
    for (const [field, value] of Object.entries(fieldValues)) {
      if (!hash.fields.has(field)) added += 1;
      hash.fields.set(field, value);
    }
    this.bumpVersion(key);
    return added;
  }

  async hSetNX(key: string, field: string, value: string): Promise<number> {
    const hash = this.ensureHash(key);
    if (hash.fields.has(field)) {
      return 0;
    }
    hash.fields.set(field, value);
    this.bumpVersion(key);
    return 1;
  }

  async hGetAll(key: string): Promise<Record<string, string>> {
    const entry = this.getEntry(key);
    if (!entry) return {};
    if (entry.kind !== 'hash') {
      throw new Error(`WRONGTYPE accessing hash at ${key}`);
    }
    const result: Record<string, string> = {};
    for (const [field, value] of entry.fields.entries()) {
      result[field] = value;
    }
    return result;
  }

  async hIncrBy(key: string, field: string, value: number): Promise<number> {
    const hash = this.ensureHash(key);
    const current = Number(hash.fields.get(field) ?? '0');
    const next = Math.trunc(current) + Math.trunc(value);
    hash.fields.set(field, String(next));
    this.bumpVersion(key);
    return next;
  }

  private ensureZSet(key: string): {
    scores: Map<string, number>;
    expiresAtMs: number | null;
  } {
    const entry = this.getEntry(key);
    if (!entry) {
      const created = {
        kind: 'zset' as const,
        scores: new Map<string, number>(),
        expiresAtMs: null,
      };
      this.entries.set(key, created);
      return created;
    }
    if (entry.kind !== 'zset') {
      throw new Error(`WRONGTYPE accessing zset at ${key}`);
    }
    return entry;
  }

  async zAdd(key: string, ...members: RedisZMember[]): Promise<number> {
    const zset = this.ensureZSet(key);
    let added = 0;
    for (const item of members) {
      if (!zset.scores.has(item.member)) added += 1;
      zset.scores.set(item.member, item.score);
    }
    this.bumpVersion(key);
    return added;
  }

  async zRange(
    key: string,
    start: number | string,
    stop: number | string,
    options?: RedisZRangeOptions
  ): Promise<RedisZMember[]> {
    const entry = this.getEntry(key);
    if (!entry) return [];
    if (entry.kind !== 'zset') {
      throw new Error(`WRONGTYPE accessing zset at ${key}`);
    }
    const ordered: RedisZMember[] = [...entry.scores.entries()]
      .map(([member, score]) => ({ member, score }))
      .sort((a, b) => {
        if (a.score !== b.score) {
          return options?.reverse ? b.score - a.score : a.score - b.score;
        }
        return options?.reverse
          ? b.member.localeCompare(a.member)
          : a.member.localeCompare(b.member);
      });

    if (options?.by === 'score') {
      const min = Number(start);
      const max = Number(stop);
      const filtered = ordered.filter((m) =>
        options.reverse
          ? m.score <= min && m.score >= max
          : m.score >= min && m.score <= max
      );
      if (options.limit) {
        return filtered.slice(
          options.limit.offset,
          options.limit.offset + options.limit.count
        );
      }
      return filtered;
    }

    const len = ordered.length;
    const rawStart = Number(start);
    const rawStop = Number(stop);
    const s = rawStart < 0 ? Math.max(0, len + rawStart) : rawStart;
    const e = rawStop < 0 ? len + rawStop : rawStop;
    if (s >= len || e < s) return [];
    return ordered.slice(s, Math.min(len, e + 1));
  }

  async zRem(key: string, members: string[]): Promise<number> {
    const entry = this.getEntry(key);
    if (!entry) return 0;
    if (entry.kind !== 'zset') {
      throw new Error(`WRONGTYPE accessing zset at ${key}`);
    }
    let removed = 0;
    for (const m of members) {
      if (entry.scores.delete(m)) removed += 1;
    }
    if (removed > 0) this.bumpVersion(key);
    return removed;
  }

  async zScore(key: string, member: string): Promise<number | undefined> {
    const entry = this.getEntry(key);
    if (!entry) return undefined;
    if (entry.kind !== 'zset') {
      throw new Error(`WRONGTYPE accessing zset at ${key}`);
    }
    return entry.scores.get(member);
  }

  async zCard(key: string): Promise<number> {
    const entry = this.getEntry(key);
    if (!entry) return 0;
    if (entry.kind !== 'zset') {
      throw new Error(`WRONGTYPE accessing zset at ${key}`);
    }
    return entry.scores.size;
  }

  async expire(key: string, seconds: number): Promise<void> {
    const entry = this.getEntry(key);
    if (!entry) return;
    const expiresAtMs = this.nowProvider() + Math.max(0, seconds) * 1000;
    if (entry.kind === 'string') {
      this.entries.set(key, { ...entry, expiresAtMs });
    } else if (entry.kind === 'hash') {
      this.entries.set(key, { ...entry, expiresAtMs });
    } else {
      this.entries.set(key, { ...entry, expiresAtMs });
    }
    this.bumpVersion(key);
  }

  async watch(...keys: string[]): Promise<RedisTxLike> {
    const watched = new Map<string, number>();
    for (const key of keys) {
      this.getEntry(key);
      watched.set(key, this.versions.get(key) ?? 0);
    }
    const ops: (() => Promise<unknown>)[] = [];
    let inMulti = false;

    const tx: RedisTxLike = {
      async multi(): Promise<void> {
        inMulti = true;
      },
      async discard(): Promise<void> {
        ops.length = 0;
        inMulti = false;
      },
      set: async (
        key: string,
        value: string,
        options?: RedisSetOptions
      ): Promise<unknown> => {
        const fn = () => this.set(key, value, options);
        if (inMulti) {
          ops.push(fn);
          return undefined;
        }
        return fn();
      },
      del: async (...delKeys: string[]): Promise<unknown> => {
        const fn = () => this.del(...delKeys);
        if (inMulti) {
          ops.push(fn);
          return undefined;
        }
        return fn();
      },
      hSet: async (
        key: string,
        fieldValues: Record<string, string>
      ): Promise<unknown> => {
        const fn = () => this.hSet(key, fieldValues);
        if (inMulti) {
          ops.push(fn);
          return undefined;
        }
        return fn();
      },
      hSetNX: async (
        key: string,
        field: string,
        value: string
      ): Promise<unknown> => {
        const fn = () => this.hSetNX(key, field, value);
        if (inMulti) {
          ops.push(fn);
          return undefined;
        }
        return fn();
      },
      hIncrBy: async (
        key: string,
        field: string,
        value: number
      ): Promise<unknown> => {
        const fn = () => this.hIncrBy(key, field, value);
        if (inMulti) {
          ops.push(fn);
          return undefined;
        }
        return fn();
      },
      zAdd: async (
        key: string,
        ...members: RedisZMember[]
      ): Promise<unknown> => {
        const fn = () => this.zAdd(key, ...members);
        if (inMulti) {
          ops.push(fn);
          return undefined;
        }
        return fn();
      },
      expire: async (key: string, seconds: number): Promise<unknown> => {
        const fn = () => this.expire(key, seconds);
        if (inMulti) {
          ops.push(fn);
          return undefined;
        }
        return fn();
      },
      exec: async (): Promise<unknown[]> => {
        for (const [key, expectedVersion] of watched.entries()) {
          this.getEntry(key);
          if ((this.versions.get(key) ?? 0) !== expectedVersion) {
            ops.length = 0;
            inMulti = false;
            throw new TransactionConflictError(`WATCH conflict on ${key}`);
          }
        }
        const results: unknown[] = [];
        for (const op of ops) {
          results.push(await op());
        }
        ops.length = 0;
        inMulti = false;
        return results;
      },
    };
    return tx;
  }
}
