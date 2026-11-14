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

export function useCompetitionsQuery() {
  return useQuery({ queryKey: ['competitions'], queryFn: api.competitions, staleTime: 3_600_000 });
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
