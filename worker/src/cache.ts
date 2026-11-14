import type { ApiEnvelope } from '@gnvf/parser';

interface Entry { data: unknown; fetchedAt: number }

export interface Store {
  get(key: string): Promise<Entry | null>;
  put(key: string, entry: Entry): Promise<void>;
}

export interface CacheCtx { store: Store; now(): number }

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

const inflight = new Map<string, Promise<ApiEnvelope<unknown>>>();

/**
 * Returns the cached value while it is younger than `ttl` seconds; otherwise reloads it.
 * If reloading fails, the last good value is returned with `stale: true`.
 * Concurrent callers for the same key share one load.
 */
export function cached<T>(
  ctx: CacheCtx,
  key: string,
  ttl: number | ((data: T) => number),
  load: () => Promise<T>,
): Promise<ApiEnvelope<T>> {
  const running = inflight.get(key);
  if (running) return running as Promise<ApiEnvelope<T>>;

  const run = (async (): Promise<ApiEnvelope<T>> => {
    const hit = await ctx.store.get(key);
    const envelope = (stale: boolean): ApiEnvelope<T> => ({
      data: hit!.data as T,
      fetchedAt: new Date(hit!.fetchedAt).toISOString(),
      stale,
    });
    if (hit) {
      const seconds = typeof ttl === 'function' ? ttl(hit.data as T) : ttl;
      if (ctx.now() - hit.fetchedAt < seconds * 1000) return envelope(false);
    }
    try {
      const data = await load();
      const fetchedAt = ctx.now();
      await ctx.store.put(key, { data, fetchedAt });
      return { data, fetchedAt: new Date(fetchedAt).toISOString(), stale: false };
    } catch (err) {
      if (hit) return envelope(true);
      throw err;
    }
  })().finally(() => inflight.delete(key));

  inflight.set(key, run as Promise<ApiEnvelope<unknown>>);
  return run;
}

/** One envelope out of several: as old as its oldest part, stale if any part is. */
export function combine<T>(parts: ApiEnvelope<unknown>[], data: T): ApiEnvelope<T> {
  const oldest = parts.map((p) => p.fetchedAt).sort()[0] ?? new Date(0).toISOString();
  return { data, fetchedAt: oldest, stale: parts.some((p) => p.stale) };
}
