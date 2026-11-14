import { Hono, type Context } from 'hono';
import {
  DISCOVERY, classifyStatus, parseCompetitionHome, parseMatchDetail, parseMatches, parsePlayer, parseStandings,
  parseTeam, parseTeamList, seasonFromMatches, settleStaleLive, sortCompetitions, urls,
  type ApiEnvelope, type Competition, type DiscoveryConfig, type LiveMatch, type Match, type MatchDetail, type PlayerListItem, type SetScore,
} from '@gnvf/parser';
import { cached, combine, type Store } from './cache';

export interface Deps {
  fetchPage(url: string): Promise<string>;
  store: Store;
  now(): number;
  appOrigin: string;
  /** Resolves false when the client has used up its request budget. */
  rateLimit(clientKey: string): Promise<boolean>;
  config?: DiscoveryConfig;
  /** Scores straight from the upstream live hub; when absent or failing, match pages are read instead. */
  liveScores?(matchIds: number[]): Promise<LiveMatch[]>;
}

/** Seconds each kind of upstream page may be served from cache. */
export const TTL = {
  live: 20, matches: 30, competitions: 86_400, standings: 60, match: 30, matchFinished: 86_400, team: 3_600, player: 3_600, home: 3_600,
} as const;

const DEV_ORIGIN = 'http://localhost:5173';
const TBILISI_OFFSET_MS = 4 * 3_600_000; // Georgia is UTC+4 all year
const ID = /^\d{1,6}$/;

class NotFound extends Error {}
class BadRequest extends Error {}

export type CompetitionCore = Omit<Competition, 'status'>;

export function createApp(deps: Deps) {
  const ctx = { store: deps.store, now: deps.now };
  const page = <T>(key: string, ttl: number | ((d: T) => number), url: string, parse: (html: string) => T) =>
    cached<T>(ctx, key, ttl, async () => parse(await deps.fetchPage(url)));

  const localNow = () => new Date(deps.now() + TBILISI_OFFSET_MS).toISOString().slice(0, 16);

  // ---- loaders -----------------------------------------------------------------------------

  const home = async (id: number): Promise<ApiEnvelope<CompetitionCore>> => {
    const env = await page<CompetitionCore | null>(`home:${id}`, TTL.home, urls.home(id), (h) =>
      parseCompetitionHome(h, id),
    );
    if (env.data === null) throw new NotFound();
    return env as ApiEnvelope<CompetitionCore>;
  };

  const matches = (id: number, pid: number | null, ttl: number = TTL.matches) =>
    page<Match[]>(`matches:${id}:${pid ?? 0}`, ttl, urls.matches(id, pid), (h) =>
      settleStaleLive(parseMatches(h, id, pid ?? 0), localNow().slice(0, 10)),
    );

  /**
   * The matches list only carries set counts. Set scores of finished matches come from the live
   * hub in one call and are kept for a week; a list that the hub could not fully answer is
   * retried after five minutes. Without the hub the list is served as it is.
   */
  const matchesWithSets = async (id: number, pid: number | null): Promise<ApiEnvelope<Match[]>> => {
    const env = await matches(id, pid);
    const finished = env.data.filter((m) => m.status === 'finished' && m.id !== null).map((m) => m.id!);
    if (!deps.liveScores || finished.length === 0) return env;
    try {
      const sets = await cached<Record<string, SetScore[]>>(
        ctx,
        `sets:${id}:${pid ?? 0}`,
        (known) => (finished.every((mId) => known[mId]) ? 7 * 86_400 : 300),
        async () => {
          const scores = await deps.liveScores!(finished);
          return Object.fromEntries(scores.filter((s) => s.sets.length > 0).map((s) => [s.matchId, s.sets]));
        },
      );
      return {
        ...env,
        data: env.data.map((m) => (m.id !== null && sets.data[m.id] ? { ...m, sets: sets.data[m.id] } : m)),
      };
    } catch {
      return env;
    }
  };

  const allMatches = async (id: number, ttl: number = TTL.matches) => {
    const h = await home(id);
    const pids: (number | null)[] = h.data.phases.length > 0 ? h.data.phases.map((p) => p.pid) : [null];
    const parts = await Promise.all(pids.map((pid) => matches(id, pid, ttl)));
    return { home: h, parts, list: parts.flatMap((p) => p.data) };
  };

  const competition = async (id: number): Promise<ApiEnvelope<Competition>> => {
    const { home: h, parts, list } = await allMatches(id);
    return combine([h, ...parts], {
      ...h.data,
      season: h.data.season ?? seasonFromMatches(list),
      status: classifyStatus(list, localNow().slice(0, 10)),
    });
  };

  const config = deps.config ?? DISCOVERY;

  /** Every competition that has teams: the known ids plus a few above the highest, in case a new one opened. */
  const competitions = async (): Promise<ApiEnvelope<Competition[]>> => {
    const env = await cached<{ list: Competition[]; complete: boolean }>(
      ctx,
      'competitions',
      // A list built while some pages were failing is retried soon rather than kept for a day.
      (d) => (d.complete ? TTL.competitions : 300),
      async () => {
        const top = Math.max(...config.knownIds);
        const probes = Array.from({ length: config.probeAhead }, (_, i) => top + 1 + i);
        const settled = await Promise.allSettled([...config.knownIds, ...probes].map((id) => competition(id)));
        const list = settled
          .filter((r): r is PromiseFulfilledResult<ApiEnvelope<Competition>> => r.status === 'fulfilled')
          .map((r) => ({ ...r.value.data, ...config.overrides[r.value.data.id] }));
        if (list.length === 0) throw new Error('no competition could be read');
        // An id without teams is an ordinary "not found"; any other failure means the list has a gap.
        const complete = settled.every((r) => r.status === 'fulfilled' || r.reason instanceof NotFound);
        return { list: sortCompetitions(list), complete };
      },
    );
    return { ...env, data: env.data.list };
  };

  const defaultPid = async (id: number, given: number | null) =>
    given ?? (await home(id)).data.phases[0]?.pid ?? null;

  const team = (id: number, teamId: number) =>
    page(`team:${id}:${teamId}`, TTL.team, urls.team(teamId, id), (h) => parseTeam(h, teamId));

  const teams = async (id: number) => {
    const h = await home(id);
    const first = h.data.teamIds[0];
    // Every team page carries the strip with all teams and their names.
    const env = await page(`teams:${id}`, TTL.team, urls.team(first, id), parseTeamList);
    return combine([h, env], env.data);
  };

  const matchDetail = (id: number, mId: number, cid: number | null, pid: number | null, ttl?: number) =>
    page<MatchDetail>(
      `match:${id}:${mId}`,
      ttl ?? ((d) => (d.status === 'finished' ? TTL.matchFinished : TTL.match)),
      urls.match(mId, id, cid, pid),
      (h) => parseMatchDetail(h, { matchId: mId, competitionId: id, cid, pid: pid ?? 0 }),
    );

  /** A match is worth polling if it shows a partial score, or its start time is around now. */
  const mayBeLive = (m: Match, now: string): boolean => {
    if (m.id === null) return false;
    if (m.status === 'live') return true;
    if (m.status !== 'scheduled' || m.dateTime === null) return false;
    if (m.dateTime.length === 10) return m.dateTime === now.slice(0, 10);
    const diffMin = (Date.parse(`${now}:00Z`) - Date.parse(`${m.dateTime}:00Z`)) / 60_000;
    return diffMin >= -10 && diffMin <= 240;
  };

  const live = async (id: number): Promise<ApiEnvelope<LiveMatch[]>> => {
    const { home: h, parts, list } = await allMatches(id, TTL.live);
    const now = localNow();
    const candidates = list.filter((m) => mayBeLive(m, now));
    if (candidates.length === 0) return combine([h, ...parts], []);
    const ids = candidates.map((m) => m.id!);

    const scores = await cached<LiveMatch[]>(ctx, `live:${id}:${ids.join(',')}`, TTL.live, async () => {
      if (deps.liveScores) {
        try {
          return await deps.liveScores(ids);
        } catch {
          // fall through to the match pages
        }
      }
      const details = await Promise.all(
        candidates.map((m) => matchDetail(id, m.id!, m.cid, m.pid || null, TTL.live)),
      );
      return details.map(({ data: d }) => ({
        matchId: d.id!,
        status: d.status,
        homeSets: d.homeSets ?? 0,
        awaySets: d.awaySets ?? 0,
        sets: d.sets,
        currentSet: d.status === 'live' ? Math.max(d.sets.length, 1) : null,
      }));
    });
    return combine([h, ...parts, scores], scores.data.filter((s) => s.status !== 'scheduled'));
  };

  const players = async (id: number): Promise<ApiEnvelope<PlayerListItem[]>> => {
    const h = await home(id);
    const parts = await Promise.all(h.data.teamIds.map((teamId) => team(id, teamId)));
    const data = parts.flatMap((p) =>
      p.data.roster.map((r) => ({ ...r, teamId: p.data.id, teamName: p.data.name })),
    );
    return combine([h, ...parts], data);
  };

  // ---- http --------------------------------------------------------------------------------

  const app = new Hono();

  const num = (raw: string | undefined): number => {
    if (raw === undefined || !ID.test(raw)) throw new BadRequest();
    return Number(raw);
  };
  const optNum = (raw: string | undefined): number | null => (raw === undefined ? null : num(raw));

  app.use('*', async (c, next) => {
    const origin = c.req.header('Origin');
    if (origin && (origin === deps.appOrigin || origin === DEV_ORIGIN)) {
      c.header('Access-Control-Allow-Origin', origin);
    }
    c.header('Vary', 'Origin');
    if (c.req.method === 'OPTIONS') return c.body(null, 204);
    if (c.req.method !== 'GET') return c.json({ error: 'method_not_allowed' }, 405);
    await next();
  });

  const route = <T>(path: string, maxAge: number, handler: (c: Context) => Promise<ApiEnvelope<T>>) =>
    app.get(path, async (c) => {
      try {
        // Validate before spending rate budget or touching upstream.
        const params = Object.values(c.req.param() as Record<string, string>);
        if (params.some((p) => !ID.test(p))) throw new BadRequest();
        for (const q of ['pid', 'cid']) optNum(c.req.query(q));
        const client = c.req.header('CF-Connecting-IP') ?? 'unknown';
        if (!(await deps.rateLimit(client))) return c.json({ error: 'rate_limited' }, 429);
        const body = await handler(c);
        c.header('Cache-Control', `public, max-age=${body.stale ? 5 : maxAge}`);
        return c.json(body);
      } catch (err) {
        if (err instanceof BadRequest) return c.json({ error: 'bad_request' }, 400);
        if (err instanceof NotFound) return c.json({ error: 'not_found' }, 404);
        return c.json({ error: 'upstream_unavailable' }, 502);
      }
    });

  const id = (c: Context) => num(c.req.param('id'));

  route('/api/competitions', 3_600, () => competitions());
  route('/api/c/:id', TTL.matches, (c) => competition(id(c)));
  route('/api/c/:id/matches', TTL.matches, async (c) =>
    matchesWithSets(id(c), await defaultPid(id(c), optNum(c.req.query('pid')))),
  );
  route('/api/c/:id/standings', TTL.standings, async (c) => {
    const pid = await defaultPid(id(c), optNum(c.req.query('pid')));
    return page(`standings:${id(c)}:${pid ?? 0}`, TTL.standings, urls.standings(id(c), pid), parseStandings);
  });
  route('/api/c/:id/teams', TTL.team, (c) => teams(id(c)));
  route('/api/c/:id/team/:teamId', TTL.team, (c) => team(id(c), num(c.req.param('teamId'))));
  route('/api/c/:id/players', TTL.team, (c) => players(id(c)));
  route('/api/c/:id/player/:teamId/:playerId', TTL.player, (c) => {
    const teamId = num(c.req.param('teamId'));
    const playerId = num(c.req.param('playerId'));
    return page(`player:${teamId}:${playerId}`, TTL.player, urls.player(teamId, playerId, id(c)), (h) =>
      parsePlayer(h, playerId),
    );
  });
  route('/api/c/:id/match/:mId', TTL.match, (c) =>
    matchDetail(id(c), num(c.req.param('mId')), optNum(c.req.query('cid')), optNum(c.req.query('pid'))),
  );
  route('/api/c/:id/live', TTL.live, (c) => live(id(c)));

  app.notFound((c) => c.json({ error: 'not_found' }, 404));

  return Object.assign(app, { internals: { competition, home } });
}
