import type { ApiEnvelope, LiveMatch, Match } from '@gnvf/parser';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { api, resourceKey, type Resource } from '../api';
import { applyLive, shouldPoll, tbilisiNow } from '../lib/matches';
import { useCompetition } from '../state/competition';

/** How long each kind of data is considered fresh in the app (matches the Worker's cache). */
const FRESH_MS: Record<Resource['kind'], number> = {
  matches: 30_000, standings: 60_000, match: 30_000, live: 15_000,
  teams: 3_600_000, players: 3_600_000, team: 3_600_000, player: 3_600_000,
};
const LIVE_INTERVAL_MS = 15_000;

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
export function useResource<T>(resource: Resource | null, options: { refetchInterval?: number | false } = {}): ResourceState<T> {
  const { competition } = useCompetition();
  const q = useQuery<ApiEnvelope<T>>({
    queryKey: ['resource', competition.id, competition.status, resource ? resourceKey(competition.id, resource) : null],
    queryFn: () => api.get<T>(competition, resource!),
    enabled: resource !== null,
    staleTime: resource ? FRESH_MS[resource.kind] : 0,
    refetchInterval: options.refetchInterval ?? false,
  });
  return {
    data: q.data?.data,
    stale: Boolean(q.data && (q.data.stale || q.isError)),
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
  const { pid } = useCompetition();
  const q = useResource<Match[]>({ kind: 'matches', pid });
  const matches = useLiveOverlay(q.data ?? NONE);
  return { ...q, matches };
}
