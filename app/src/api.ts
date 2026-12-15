import { sortCompetitions, type ApiEnvelope, type Competition } from '@gnvf/parser';

/** Address of the Cloudflare Worker (set VITE_API_BASE at build time). */
const API_BASE: string = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ?? 'http://localhost:8787';
const ARCHIVE_BASE = `${import.meta.env.BASE_URL}archive/`;

export type Resource =
  | { kind: 'matches'; pid: number | null }
  | { kind: 'standings'; pid: number | null }
  | { kind: 'teams' }
  | { kind: 'players' }
  | { kind: 'team'; teamId: number }
  | { kind: 'match'; mId: number; cid?: number | null; pid?: number | null }
  | { kind: 'player'; teamId: number; playerId: number }
  | { kind: 'points'; mId: number; set: number }
  | { kind: 'live' };

/** File name in the static archive, or null for resources that are only served by the Worker. */
export function archiveFile(r: Resource): string | null {
  switch (r.kind) {
    case 'matches': return `matches-${r.pid ?? 0}`;
    case 'standings': return `standings-${r.pid ?? 0}`;
    case 'teams': return 'teams';
    case 'players': return 'players';
    case 'team': return `team-${r.teamId}`;
    default: return null;
  }
}

export function workerPath(id: number, r: Resource): string {
  const base = `/api/c/${id}`;
  const query = (o: Record<string, number | null | undefined>) => {
    const parts = Object.entries(o).filter(([, v]) => v != null).map(([k, v]) => `${k}=${v}`);
    return parts.length ? `?${parts.join('&')}` : '';
  };
  switch (r.kind) {
    case 'matches': return `${base}/matches${query({ pid: r.pid })}`;
    case 'standings': return `${base}/standings${query({ pid: r.pid })}`;
    case 'teams': return `${base}/teams`;
    case 'players': return `${base}/players`;
    case 'team': return `${base}/team/${r.teamId}`;
    case 'match': return `${base}/match/${r.mId}${query({ cid: r.cid, pid: r.pid })}`;
    case 'player': return `${base}/player/${r.teamId}/${r.playerId}`;
    case 'points': return `${base}/match/${r.mId}/set/${r.set}`;
    case 'live': return `${base}/live`;
  }
}

/** Stable key for caching a resource of a competition. */
export const resourceKey = (id: number, r: Resource): string => workerPath(id, r);

async function json<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`request failed (${res.status})`);
  return (await res.json()) as T;
}

export const api = {
  /** Archived competitions come from static files; anything missing there, and everything current, from the Worker. */
  async get<T>(c: Pick<Competition, 'id' | 'status'>, r: Resource): Promise<ApiEnvelope<T>> {
    const file = c.status === 'archive' ? archiveFile(r) : null;
    if (file) {
      try {
        return await json<ApiEnvelope<T>>(`${ARCHIVE_BASE}${c.id}/${file}.json`);
      } catch {
        // not archived — ask the Worker
      }
    }
    return json<ApiEnvelope<T>>(`${API_BASE}${workerPath(c.id, r)}`);
  },

  async competitions(): Promise<Competition[]> {
    const [live, archived] = await Promise.allSettled([
      json<ApiEnvelope<Competition[]>>(`${API_BASE}/api/competitions`),
      json<Competition[]>(`${ARCHIVE_BASE}index.json`),
    ]);
    if (live.status === 'rejected' && archived.status === 'rejected') throw live.reason;
    const byId = new Map<number, Competition>();
    if (archived.status === 'fulfilled') for (const c of archived.value) byId.set(c.id, c);
    if (live.status === 'fulfilled') for (const c of live.value.data) byId.set(c.id, c);
    return sortCompetitions([...byId.values()]);
  },
};
