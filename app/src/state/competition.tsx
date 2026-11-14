import type { Competition } from '@gnvf/parser';
import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { api } from '../api';

const STORAGE_KEY = 'gnvf.competition';

/** Last choice if it still exists; else the newest men's competition in play; else the best available. */
export function pickDefault(all: Competition[], storedId: number | null): Competition | null {
  return (
    all.find((c) => c.id === storedId) ??
    all.find((c) => c.status === 'current' && c.gender === 'men') ??
    all.find((c) => c.status === 'current') ??
    all[0] ??
    null
  );
}

function readStored(): number | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw && /^\d+$/.test(raw) ? Number(raw) : null;
  } catch {
    return null;
  }
}

interface CompetitionState {
  all: Competition[];
  competition: Competition;
  /** Selected phase of the competition (null when it has none). */
  pid: number | null;
  select(id: number): void;
  setPid(pid: number): void;
}

const Ctx = createContext<CompetitionState | null>(null);

export function useCompetition(): CompetitionState {
  const value = useContext(Ctx);
  if (!value) throw new Error('useCompetition outside CompetitionProvider');
  return value;
}

/** Id of the selected competition, or null outside the provider. */
export function useCompId(): number | null {
  return useContext(Ctx)?.competition.id ?? null;
}

/** Adds the competition to an in-app link, so the link opens in that competition wherever it is used. */
export function withComp(path: string, competitionId: number | null): string {
  return competitionId === null ? path : `${path}${path.includes('?') ? '&' : '?'}c=${competitionId}`;
}

export function useCompetitionsQuery() {
  // Without a competition in play the Worker's list was probably cut short or unreachable: look again soon.
  const settled = (list: Competition[] | undefined) => Boolean(list?.some((c) => c.status === 'current'));
  return useQuery({
    queryKey: ['competitions'],
    queryFn: api.competitions,
    staleTime: (query) => (settled(query.state.data) ? 3_600_000 : 30_000),
    refetchInterval: (query) => (settled(query.state.data) ? false : 60_000),
  });
}

export function CompetitionProvider({ all, children }: { all: Competition[]; children: ReactNode }) {
  const [selectedId, setSelectedId] = useState<number | null>(readStored);
  const [pids, setPids] = useState<Record<number, number>>({});
  const competition = pickDefault(all, selectedId)!;

  const value = useMemo<CompetitionState>(
    () => ({
      all,
      competition,
      pid: pids[competition.id] ?? competition.phases[0]?.pid ?? null,
      select(id) {
        setSelectedId(id);
        try {
          localStorage.setItem(STORAGE_KEY, String(id));
        } catch {
          // private mode: the choice just will not be remembered
        }
      },
      setPid: (pid) => setPids((prev) => ({ ...prev, [competition.id]: pid })),
    }),
    [all, competition, pids],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
