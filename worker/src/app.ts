import { Hono, type Context } from 'hono';
import {
  DISCOVERY, classifyStatus, parseCompetitionHome, parseMatchDetail, parseMatches, parsePlayer, parseStandings,
  parseTeam, parseTeamList, seasonFromMatches, settleStaleLive, sortCompetitions, urls,
  type ApiEnvelope, type Competition, type DiscoveryConfig, type LiveMatch, type Match, type MatchDetail, type PlayerListItem, type SetScore, type Standings, type Team, type TeamRef,
} from '@gnvf/parser';
import { cacheCtx, cached, combine, type CachedOptions, type Store } from './cache';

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
  /** The score after every rally of one set, from the upstream live hub. */
  setPoints?(matchId: number, set: number): Promise<SetScore[]>;
  /** Keeps work running after the answer has been sent (`waitUntil`). Without it nothing is reloaded late. */
  defer?(work: Promise<unknown>): void;
}

/** Seconds each kind of upstream page may be served from cache. */
export const TTL = {
  live: 20, matches: 30, competitions: 86_400, standings: 60, match: 30, matchFinished: 86_400, team: 3_600, player: 3_600, home: 3_600,
} as const;

/**
 * Seconds past their ttl during which pages that rarely change are still served at once and
 * re-read after the answer. Matches, standings and live scores are never served this way.
 */
const STALE_FOR = { competitions: 86_400, home: 3 * 3_600, team: 23 * 3_600, player: 23 * 3_600 } as const;

const DEV_ORIGIN = 'http://localhost:5173';
const TBILISI_OFFSET_MS = 4 * 3_600_000; // Georgia is UTC+4 all year
const ID = /^\d{1,6}$/;
/** Present on every page of the federation site; an error or maintenance page lacks it. */
const PAGE_MARKER = 'Competition Site by Data Project';

/** A filled list must not be replaced by an empty one: that is a broken page, not news. */
const emptied = <T,>(size: (d: T) => number): CachedOptions<T> => ({
  reject: (next, previous) => size(next) === 0 && size(previous) > 0,
});

class NotFound extends Error {}
class BadRequest extends Error {}

export type CompetitionCore = Omit<Competition, 'status'>;

export function createApp(deps: Deps) {
  const ctx = cacheCtx(deps.store, deps.now, deps.defer);
  const page = <T>(
    key: string,
    ttl: number | ((d: T) => number),
    url: string,
    parse: (html: string) => T,
    options?: CachedOptions<T>,
  ) =>
    cached<T>(
      ctx,
      key,
      ttl,
      async () => {
        const html = await deps.fetchPage(url);
        if (!html.includes(PAGE_MARKER)) throw new Error('not a competition page');
        return parse(html);
      },
      options,
    );

  const localNow = () => new Date(deps.now() + TBILISI_OFFSET_MS).toISOString().slice(0, 16);

  // ---- loaders -----------------------------------------------------------------------------

  const home = async (id: number): Promise<ApiEnvelope<CompetitionCore>> => {
    const env = await page<CompetitionCore | null>(
      `home:${id}`,
      TTL.home,
      urls.home(id),
      (h) => parseCompetitionHome(h, id),
      { reject: (next, previous) => next === null && previous !== null, staleFor: STALE_FOR.home },
    );
    if (env.data === null) throw new NotFound();
    return env as ApiEnvelope<CompetitionCore>;
  };

  const matches = (id: number, pid: number | null, ttl: number = TTL.matches) =>
    page<Match[]>(
      `matches:${id}:${pid ?? 0}`,
      ttl,
      urls.matches(id, pid),
      (h) => settleStaleLive(parseMatches(h, id, pid ?? 0), localNow().slice(0, 10)),
      emptied((d) => d.length),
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
      const known = await cached<{ sets: Record<string, SetScore[]>; asked: number[] }>(
        ctx,
        `sets:${id}:${pid ?? 0}`,
        (d) => {
          if (finished.every((mId) => d.sets[mId])) return 7 * 86_400;
          // Asked before and the hub had nothing (forfeit, old season): try again a few times a day.
          return finished.every((mId) => d.asked.includes(mId)) ? 6 * 3_600 : 0;
        },
        async () => {
          const scores = await deps.liveScores!(finished);
          return {
            sets: Object.fromEntries(scores.filter((s) => s.sets.length > 0).map((s) => [s.matchId, s.sets])),
            asked: finished,
          };
        },
      );
      const sets = known.data.sets;
      return { ...env, data: env.data.map((m) => (m.id !== null && sets[m.id] ? { ...m, sets: sets[m.id] } : m)) };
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
  /** One competition, or null when the id has no teams. Kept a day so a cold list builds up over calls. */
  const summary = (id: number) =>
    cached<Competition | null>(ctx, `comp:${id}`, TTL.competitions, async () => {
      try {
        return (await competition(id)).data;
      } catch (err) {
        if (err instanceof NotFound) return null;
        throw err;
      }
    });

  const competitions = async (): Promise<ApiEnvelope<Competition[]>> => {
    const env = await cached<{ list: Competition[]; complete: boolean }>(
      ctx,
      'competitions',
      // A list built while some pages were failing is retried soon rather than kept for a day.
      (d) => (d.complete ? TTL.competitions : 300),
      async () => {
        const top = Math.max(...config.knownIds);
        const probes = Array.from({ length: config.probeAhead }, (_, i) => top + 1 + i);
        // Newest first and one at a time: if the platform's per-request limits cut the work short,
        // the current seasons are the ones already done, and the next call continues from the cache.
        const ids = [...config.knownIds, ...probes].sort((a, b) => b - a);
        const list: Competition[] = [];
        let complete = true;
        for (const id of ids) {
          try {
            const c = (await summary(id)).data;
            if (c) list.push({ ...c, ...config.overrides[c.id] });
          } catch {
            complete = false;
          }
        }
        if (list.length === 0) throw new Error('no competition could be read');
        return { list: sortCompetitions(list), complete };
      },
      // Only a complete list: an incomplete one is hiding a competition and must be rebuilt before answering.
      { staleFor: (d) => (d.complete ? STALE_FOR.competitions : 0) },
    );
    return { ...env, data: env.data.list };
  };

  /** The requested phase if the competition has it, else its first phase (null when it has none). */
  const resolvePid = async (id: number, given: number | null): Promise<number | null> => {
    const phases = (await home(id)).data.phases;
    if (given === null) return phases[0]?.pid ?? null;
    if (!phases.some((p) => p.pid === given)) throw new NotFound();
    return given;
  };

  const requireTeam = async (id: number, teamId: number) => {
    if (!(await home(id)).data.teamIds.includes(teamId)) throw new NotFound();
  };

  const team = (id: number, teamId: number) =>
    page<Team>(`team:${id}:${teamId}`, TTL.team, urls.team(teamId, id), (h) => parseTeam(h, teamId), {
      ...emptied((d) => d.roster.length),
      staleFor: STALE_FOR.team,
    });

  const teams = async (id: number) => {
    const h = await home(id);
    const first = h.data.teamIds[0];
    // Every team page carries the strip with all teams and their names.
    const env = await page<TeamRef[]>(`teams:${id}`, TTL.team, urls.team(first, id), parseTeamList, {
      ...emptied((d) => d.length),
      staleFor: STALE_FOR.team,
    });
    return combine([h, env], env.data);
  };

  const matchDetail = (id: number, mId: number, cid: number | null, pid: number | null, ttl?: number) =>
    page<MatchDetail>(
      `match:${id}:${mId}`,
      ttl ?? ((d) => (d.status === 'finished' ? TTL.matchFinished : TTL.match)),
      urls.match(mId, id, cid, pid),
      (h) => parseMatchDetail(h, { matchId: mId, competitionId: id, cid, pid: pid ?? 0 }),
    );

  /**
   * A match is worth asking the live feed about if it shows a partial score, or its start time is
   * around now. Finished matches stay in for five hours after their start so that screens opened
   * during the match receive the final score.
   */
  const mayBeLive = (m: Match, now: string): boolean => {
    if (m.id === null) return false;
    if (m.status === 'live') return true;
    if (m.dateTime === null) return false;
    if (m.dateTime.length === 10) return m.dateTime === now.slice(0, 10);
    const sinceStart = (Date.parse(`${now}:00Z`) - Date.parse(`${m.dateTime}:00Z`)) / 60_000;
    return sinceStart >= -10 && sinceStart <= (m.status === 'finished' ? 300 : 240);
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
    matchesWithSets(id(c), await resolvePid(id(c), optNum(c.req.query('pid')))),
  );
  route('/api/c/:id/standings', TTL.standings, async (c) => {
    const pid = await resolvePid(id(c), optNum(c.req.query('pid')));
    return page<Standings>(`standings:${id(c)}:${pid ?? 0}`, TTL.standings, urls.standings(id(c), pid), parseStandings, emptied((d) => d.rows.length));
  });
  route('/api/c/:id/teams', TTL.team, (c) => teams(id(c)));
  route('/api/c/:id/team/:teamId', TTL.team, async (c) => {
    const teamId = num(c.req.param('teamId'));
    await requireTeam(id(c), teamId);
    return team(id(c), teamId);
  });
  route('/api/c/:id/players', TTL.team, (c) => players(id(c)));
  route('/api/c/:id/player/:teamId/:playerId', TTL.player, async (c) => {
    const teamId = num(c.req.param('teamId'));
    const playerId = num(c.req.param('playerId'));
    await requireTeam(id(c), teamId);
    return page(`player:${id(c)}:${teamId}:${playerId}`, TTL.player, urls.player(teamId, playerId, id(c)), (h) =>
      parsePlayer(h, playerId),
      { staleFor: STALE_FOR.player },
    );
  });
  route('/api/c/:id/match/:mId', TTL.match, async (c) => {
    // Only matches the competition lists; their own cid/pid are used, whatever the caller sent.
    const mId = num(c.req.param('mId'));
    const listed = (await allMatches(id(c))).list.find((m) => m.id === mId);
    if (!listed) throw new NotFound();
    const env = await matchDetail(id(c), mId, listed.cid, listed.pid || null);
    return { ...env, data: { ...env.data, round: listed.round } };
  });
  // Rally-by-rally score of one set. A finished match never changes; an empty answer may be filled in later.
  route('/api/c/:id/match/:mId/set/:set', TTL.live, async (c) => {
    const mId = num(c.req.param('mId'));
    const set = num(c.req.param('set'));
    if (set < 1 || set > 5) throw new BadRequest();
    const listed = (await allMatches(id(c))).list.find((m) => m.id === mId);
    if (!listed) throw new NotFound();
    if (!deps.setPoints) return { data: [], fetchedAt: new Date(deps.now()).toISOString(), stale: false };
    const finished = listed.status === 'finished';
    return cached<SetScore[]>(
      ctx,
      `points:${mId}:${set}`,
      (d) => (!finished ? TTL.live : d.length > 0 ? 7 * 86_400 : 3_600),
      () => deps.setPoints!(mId, set),
    );
  });
  // Short browser cache: the app polls this.
  route('/api/c/:id/live', 5, (c) => live(id(c)));

  app.notFound((c) => c.json({ error: 'not_found' }, 404));

  return Object.assign(app, { internals: { competition, home } });
}
