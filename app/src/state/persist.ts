import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import type { Persister } from '@tanstack/react-query-persist-client';

/** Where the last seen data is kept between openings of the app. */
export const STORAGE_KEY = 'gnvf.cache';
/** Saved data older than this is not shown again (same as the time queries are kept in memory). */
export const KEEP_MS = 24 * 3_600_000;

interface SavedQuery {
  queryKey: readonly unknown[];
  state: { status: string; data?: unknown };
}

const isLive = (item: unknown): boolean => (item as { status?: unknown } | null)?.status === 'live';

/**
 * What may be shown again on the next opening before the network answers: the competitions list
 * and the pages of a competition. Never live scores, and never a matches list or a match page
 * taken while a match was being played: an old score in the middle of a match would mislead.
 */
export function shouldSave(query: SavedQuery): boolean {
  if (query.state.status !== 'success') return false;
  const [scope, , , path] = query.queryKey;
  if (scope === 'competitions') return true;
  if (scope !== 'resource' || typeof path !== 'string') return false;
  if (path.endsWith('/live')) return false;
  const data = (query.state.data as { data?: unknown } | undefined)?.data;
  return Array.isArray(data) ? !data.some(isLive) : !isLive(data);
}

/** Null when the browser does not let the app store anything (private mode, blocked storage). */
export function createPersister(): Persister | null {
  try {
    const probe = `${STORAGE_KEY}.probe`;
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return createSyncStoragePersister({ storage: localStorage, key: STORAGE_KEY });
  } catch {
    return null;
  }
}
