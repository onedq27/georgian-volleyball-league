import { api, archiveFile, workerPath } from './api';
import { competition } from './lib/fixtures';

const envelope = <T,>(data: T) => ({ data, fetchedAt: '2026-11-14T12:00:00.000Z', stale: false });

function mockFetch(routes: Record<string, unknown | number>) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url);
    const hit = Object.entries(routes).find(([k]) => url.endsWith(k));
    if (!hit || typeof hit[1] === 'number') return new Response('{}', { status: typeof hit?.[1] === 'number' ? hit[1] : 404 });
    return Response.json(hit[1]);
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('resource addressing', () => {
  it('maps archived resources to files and leaves the rest to the worker', () => {
    expect(archiveFile({ kind: 'matches', pid: 15 })).toBe('matches-15');
    expect(archiveFile({ kind: 'standings', pid: null })).toBe('standings-0');
    expect(archiveFile({ kind: 'team', teamId: 66 })).toBe('team-66');
    expect(archiveFile({ kind: 'teams' })).toBe('teams');
    expect(archiveFile({ kind: 'players' })).toBe('players');
    expect(archiveFile({ kind: 'match', mId: 386 })).toBeNull();
    expect(archiveFile({ kind: 'player', teamId: 66, playerId: 1008 })).toBeNull();
    expect(archiveFile({ kind: 'live' })).toBeNull();
  });
  it('builds worker paths', () => {
    expect(workerPath(15, { kind: 'matches', pid: 23 })).toBe('/api/c/15/matches?pid=23');
    expect(workerPath(15, { kind: 'standings', pid: null })).toBe('/api/c/15/standings');
    expect(workerPath(15, { kind: 'match', mId: 386, cid: 22, pid: 23 })).toBe('/api/c/15/match/386?cid=22&pid=23');
    expect(workerPath(15, { kind: 'match', mId: 386 })).toBe('/api/c/15/match/386');
    expect(workerPath(15, { kind: 'player', teamId: 66, playerId: 1008 })).toBe('/api/c/15/player/66/1008');
    expect(workerPath(15, { kind: 'live' })).toBe('/api/c/15/live');
  });
});

describe('api.get', () => {
  it('reads a current competition from the worker', async () => {
    const calls = mockFetch({ '/api/c/15/teams': envelope([1]) });
    expect((await api.get(competition(), { kind: 'teams' })).data).toEqual([1]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('/api/c/15/teams');
  });
  it('reads an archived competition from its static file', async () => {
    const calls = mockFetch({ 'archive/12/teams.json': envelope([2]) });
    const c = competition({ id: 12, status: 'archive' });
    expect((await api.get(c, { kind: 'teams' })).data).toEqual([2]);
    expect(calls).toHaveLength(1);
  });
  it('falls back to the worker when the archive has no such file', async () => {
    const calls = mockFetch({ '/api/c/12/standings?pid=15': envelope({ rows: [] }) });
    const c = competition({ id: 12, status: 'archive' });
    expect((await api.get(c, { kind: 'standings', pid: 15 })).data).toEqual({ rows: [] });
    expect(calls).toHaveLength(2);
  });
  it('goes straight to the worker for resources that are never archived', async () => {
    const calls = mockFetch({ '/api/c/12/match/378': envelope({ id: 378 }) });
    await api.get(competition({ id: 12, status: 'archive' }), { kind: 'match', mId: 378 });
    expect(calls).toHaveLength(1);
  });
  it('rejects with the status when the worker answers an error', async () => {
    mockFetch({ '/api/c/15/teams': 502 });
    await expect(api.get(competition(), { kind: 'teams' })).rejects.toThrow('502');
  });
});

describe('api.competitions', () => {
  const live = [competition(), competition({ id: 12, season: '2025/26', status: 'archive', name: 'from worker' })];
  const archived = [competition({ id: 12, season: '2025/26', status: 'archive', name: 'from archive' }), competition({ id: 9, season: '2024/25', status: 'archive' })];

  it('merges worker and archive lists, the worker entry winning, newest season first', async () => {
    mockFetch({ '/api/competitions': envelope(live), 'archive/index.json': archived });
    const list = await api.competitions();
    expect(list.map((c) => c.id)).toEqual([15, 12, 9]);
    expect(list[1].name).toBe('from worker');
  });
  it('still offers the archived seasons when the worker is unreachable', async () => {
    mockFetch({ '/api/competitions': 502, 'archive/index.json': archived });
    expect((await api.competitions()).map((c) => c.id)).toEqual([12, 9]);
  });
  it('works without an archive', async () => {
    mockFetch({ '/api/competitions': envelope(live) });
    expect((await api.competitions()).map((c) => c.id)).toEqual([15, 12]);
  });
  it('rejects when neither source answers', async () => {
    mockFetch({});
    await expect(api.competitions()).rejects.toThrow();
  });
});
