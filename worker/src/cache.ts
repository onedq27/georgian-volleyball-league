import type { ApiEnvelope } from '@gnvf/parser';

interface Entry {
  data: unknown;
  fetchedAt: number;
  /** When the last reload attempt failed; used to back off instead of retrying on every request. */
  failedAt?: number;
  /** A remembered failure with no data at all. */
  missing?: boolean;
}

export interface Store {
  get(key: string): Promise<Entry | null>;
  put(key: string, entry: Entry): Promise<void>;
}

export interface CacheCtx {
  store: Store;
  now(): number;
  /** Loads in progress. Per context: in a Worker a request must not await another request's I/O. */
  inflight: Map<string, Promise<ApiEnvelope<unknown>>>;
  /** Keeps work running after the answer has been sent (`waitUntil` in a Worker). */
  defer(work: Promise<unknown>): void;
  /** Keys whose reload was already left running by this context. */
  reloading: Set<string>;
}

export const cacheCtx = (
  store: Store,
  now: () => number,
  defer: (work: Promise<unknown>) => void = () => undefined,
): CacheCtx => ({ store, now, inflight: new Map(), defer, reloading: new Set() });

export function memoryStore(): Store {
  const map = new Map<string, Entry>();
  return {
    get: async (key) => map.get(key) ?? null,
    put: async (key, entry) => void map.set(key, entry),
  };
}

/** Keeps entries for a week so a stale copy survives long upstream outages. */
export function cacheApiStore(cache: Cache): Store {
  const req = (key: string) => new Request(`https://cache.gnvf.internal/${encodeURIComponent(key)}`);
  return {
    async get(key) {
      const res = await cache.match(req(key));
      return res ? ((await res.json()) as Entry) : null;
    },
    async put(key, entry) {
      await cache.put(
        req(key),
        new Response(JSON.stringify(entry), {
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=604800' },
        }),
      );
    },
  };
}

/** Seconds to wait after a failed reload before asking upstream again. */
const RETRY_WITH_COPY = 60;
const RETRY_WITHOUT_COPY = 30;

export interface CachedOptions<T> {
  /** Return true when a reloaded value must not replace the cached one (e.g. a filled list turning empty). */
  reject?(next: T, previous: T): boolean;
  /**
   * Seconds past its ttl during which the cached value is still the answer: it is returned at
   * once and reloaded after the answer, so nobody waits for a slow page that rarely changes.
   * Not for scores.
   */
  staleFor?: number | ((data: T) => number);
}

/**
 * Returns the cached value while it is younger than `ttl` seconds; otherwise reloads it.
 * If reloading fails, the last good value is returned with `stale: true` and upstream is left
 * alone for a minute. A failure with nothing cached is remembered for 30 seconds.
 * Callers within one context share a load in progress.
 * With `staleFor`, a value that expired recently is returned as it is and reloaded afterwards.
 */
export function cached<T>(
  ctx: CacheCtx,
  key: string,
  ttl: number | ((data: T) => number),
  load: () => Promise<T>,
  options: CachedOptions<T> = {},
): Promise<ApiEnvelope<T>> {
  const running = ctx.inflight.get(key);
  if (running) return running as Promise<ApiEnvelope<T>>;

  const run = (async (): Promise<ApiEnvelope<T>> => {
    const hit = await ctx.store.get(key).catch(() => null);
    const copy = hit && !hit.missing ? hit : null;
    const now = ctx.now();
    const envelope = (stale: boolean): ApiEnvelope<T> => ({
      data: copy!.data as T,
      fetchedAt: new Date(copy!.fetchedAt).toISOString(),
      stale,
    });
    const seconds = copy ? (typeof ttl === 'function' ? ttl(copy.data as T) : ttl) : 0;
    if (copy && now - copy.fetchedAt < seconds * 1000) return envelope(false);
    if (hit?.failedAt !== undefined && now - hit.failedAt < (copy ? RETRY_WITH_COPY : RETRY_WITHOUT_COPY) * 1000) {
      if (copy) return envelope(true);
      throw new Error('upstream unavailable (recent failure)');
    }
    // A cache that cannot be written must not turn a good answer into an error.
    const put = (entry: Entry) => ctx.store.put(key, entry).catch(() => undefined);
    const reload = async (): Promise<ApiEnvelope<T>> => {
      try {
        const data = await load();
        if (copy && options.reject?.(data, copy.data as T)) throw new Error('reloaded value rejected');
        await put({ data, fetchedAt: now });
        return { data, fetchedAt: new Date(now).toISOString(), stale: false };
      } catch (err) {
        await put(copy ? { ...copy, failedAt: now } : { data: null, fetchedAt: 0, failedAt: now, missing: true });
        if (copy) return envelope(true);
        throw err;
      }
    };
    const grace = !copy ? 0 : typeof options.staleFor === 'function' ? options.staleFor(copy.data as T) : (options.staleFor ?? 0);
    if (copy && now - copy.fetchedAt < (seconds + grace) * 1000) {
      if (!ctx.reloading.has(key)) {
        ctx.reloading.add(key);
        ctx.defer(reload().finally(() => ctx.reloading.delete(key)));
      }
      return envelope(false);
    }
    return reload();
  })().finally(() => ctx.inflight.delete(key));

  ctx.inflight.set(key, run as Promise<ApiEnvelope<unknown>>);
  return run;
}

/** One envelope out of several: as old as its oldest part, stale if any part is. */
export function combine<T>(parts: ApiEnvelope<unknown>[], data: T): ApiEnvelope<T> {
  const oldest = parts.map((p) => p.fetchedAt).sort()[0] ?? new Date(0).toISOString();
  return { data, fetchedAt: oldest, stale: parts.some((p) => p.stale) };
}
