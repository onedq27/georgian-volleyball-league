import type { ApiEnvelope, Competition, LiveMatch, Match } from '@gnvf/parser';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { api, resourceKey, type Resource } from '../api';
import { applyLive, shouldPoll, tbilisiNow } from '../lib/matches';
import { useCompetition } from '../state/competition';

/** How long each kind of data is considered fresh in the app (matches the Worker's cache). */
const FRESH_MS: Record<Resource['kind'], number> = {
  matches: 30_000, standings: 60_000, match: 30_000, live: 15_000, points: 15_000,
  teams: 3_600_000, players: 3_600_000, team: 3_600_000, player: 3_600_000,
};
const LIVE_INTERVAL_MS = 15_000;
const LIST_INTERVAL_MS = 30_000;

/**
 * How often the matches list (or a match page) is re-read on a timer: only while a match is on
 * or due. The live feed gives the running score; this is what brings in the final result.
 */
export function pollInterval(status: Competition['status'], matches: Match[] | undefined, now: string): number | false {
  return status === 'current' && matches !== undefined && shouldPoll(matches, now) ? LIST_INTERVAL_MS : false;
}

/**
 * Data of a competition in play that is far older than its refresh period means the refresh is
 * not getting through (Worker unreachable, saved copy shown): worth telling the user.
 */
export function isOutdated(
  kind: Resource['kind'],
  status: Competition['status'],
  fetchedAt: string | undefined,
  nowMs: number,
): boolean {
  if (status !== 'current' || !fetchedAt) return false;
  return nowMs - Date.parse(fetchedAt) > Math.max(10 * 60_000, 5 * FRESH_MS[kind]);
}

export interface ResourceState<T> {
  data: T | undefined;
  /** True when what is shown may be out of date: upstream was down, or the last refresh failed. */
  stale: boolean;
  fetchedAt: string | undefined;
  isLoading: boolean;
  isError: boolean;
  refetch(): void;
}

/** One resource of the selected competition. Pass null to load nothing. */
export function useResource<T>(
  resource: Resource | null,
  options: { refetchInterval?: number | false | ((data: T | undefined) => number | false) } = {},
): ResourceState<T> {
  const { competition } = useCompetition();
  const q = useQuery<ApiEnvelope<T>>({
    queryKey: ['resource', competition.id, competition.status, resource ? resourceKey(competition.id, resource) : null],
    queryFn: () => api.get<T>(competition, resource!),
    enabled: resource !== null,
    staleTime: resource ? FRESH_MS[resource.kind] : 0,
    refetchInterval:
      typeof options.refetchInterval === 'function'
        ? (query) => (options.refetchInterval as (d: T | undefined) => number | false)(query.state.data?.data)
        : (options.refetchInterval ?? false),
  });
  return {
    data: q.data?.data,
    stale: Boolean(
      q.data && (q.data.stale || q.isError || (resource && isOutdated(resource.kind, competition.status, q.data.fetchedAt, Date.now()))),
    ),
    fetchedAt: q.data?.fetchedAt,
    isLoading: q.isLoading && resource !== null,
    isError: q.isError && !q.data,
    refetch: () => void q.refetch(),
  };
}

/** Re-renders once a minute so "is a match about to start?" is re-evaluated without a reload. */
function useMinuteClock(): string {
  const [now, setNow] = useState(() => tbilisiNow());
  useEffect(() => {
    const timer = setInterval(() => setNow(tbilisiNow()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * Overlays live scores on the given matches. Live scores are only requested for a competition in
 * play, while a match is on or due, and (React Query default) while the page is visible.
 */
export function useLiveOverlay(base: Match[]): Match[] {
  const { competition } = useCompetition();
  const client = useQueryClient();
  const now = useMinuteClock();
  const poll = competition.status === 'current' && shouldPoll(base, now);
  const live = useResource<LiveMatch[]>(poll ? { kind: 'live' } : null, { refetchInterval: poll ? LIVE_INTERVAL_MS : false });

  // A match the list still shows as open but the feed reports finished: reload results and table.
  const justFinished = (live.data ?? []).some(
    (l) => l.status === 'finished' && base.some((m) => m.id === l.matchId && m.status !== 'finished'),
  );
  useEffect(() => {
    if (justFinished) void client.invalidateQueries({ queryKey: ['resource', competition.id] });
  }, [justFinished, client, competition.id]);

  return useMemo(() => applyLive(base, live.data ?? []), [base, live.data]);
}

const NONE: Match[] = [];

/** Matches of the selected phase, with live scores applied. */
export function useMatches(): ResourceState<Match[]> & { matches: Match[] } {
  const { competition, pid } = useCompetition();
  const q = useResource<Match[]>(
    { kind: 'matches', pid },
    { refetchInterval: (data) => pollInterval(competition.status, data, tbilisiNow()) },
  );
  const matches = useLiveOverlay(q.data ?? NONE);
  return { ...q, matches };
}
