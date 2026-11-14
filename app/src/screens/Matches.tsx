import type { Match, TeamRef } from '@gnvf/parser';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MatchCard } from '../components/MatchCard';
import { Page } from '../components/Page';
import { EmptyState } from '../components/Status';
import { useMatches, useResource } from '../hooks/data';
import { groupByRound } from '../lib/matches';
import { t } from '../strings';

export function MatchesView({ matches, teams }: { matches: Match[]; teams: TeamRef[] }) {
  const [teamId, setTeamId] = useState('');
  const shown = useMemo(
    () => (teamId === '' ? matches : matches.filter((m) => String(m.home.id) === teamId || String(m.away.id) === teamId)),
    [matches, teamId],
  );
  const groups = groupByRound(shown);
  // Open the list at the first day that still has something to play.
  const nextIndex = groups.findIndex((g) => g.matches.some((m) => m.status !== 'finished'));
  const next = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (nextIndex > 0) next.current?.scrollIntoView?.({ block: 'start' });
    // only when the screen opens or the filter changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId, matches.length]);

  return (
    <>
      {teams.length > 0 && (
        <select className="select" aria-label={t.col.team} value={teamId} onChange={(e) => setTeamId(e.target.value)}>
          <option value="">{t.allTeams}</option>
          {teams.map((tm) => <option key={tm.id} value={String(tm.id)}>{tm.name}</option>)}
        </select>
      )}
      {groups.length === 0 && <EmptyState />}
      {groups.map((g, i) => (
        <section key={g.label} className="section" ref={i === nextIndex ? next : undefined}>
          <h2 className="section-title">{g.label}</h2>
          <div className="stack">{g.matches.map((m) => <MatchCard key={m.key} match={m} />)}</div>
        </section>
      ))}
    </>
  );
}

export function Matches() {
  const matches = useMatches();
  const teams = useResource<TeamRef[]>({ kind: 'teams' });
  return <Page state={matches}>{() => <MatchesView matches={matches.matches} teams={teams.data ?? []} />}</Page>;
}
