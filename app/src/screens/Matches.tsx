import type { Match, TeamRef } from '@gnvf/parser';
import { useMemo, useState } from 'react';
import { MatchCard } from '../components/MatchCard';
import { Page } from '../components/Page';
import { EmptyState } from '../components/Status';
import { TeamPicker, type TeamOption } from '../components/TeamPicker';
import { useMatches, useResource } from '../hooks/data';
import { groupByRound } from '../lib/matches';

export function MatchesView({ matches, teams }: { matches: Match[]; teams: TeamRef[] }) {
  const [teamId, setTeamId] = useState('');
  const shown = useMemo(
    () => (teamId === '' ? matches : matches.filter((m) => String(m.home.id) === teamId || String(m.away.id) === teamId)),
    [matches, teamId],
  );
  const options = useMemo(() => teams.map((tm): TeamOption => ({ id: String(tm.id), name: tm.name, logoUrl: tm.logoUrl })), [teams]);
  // What is still to be played comes first, nearest day on top; below it the results, newest first.
  // A season with nothing left to play stays in the order it was played.
  const groups = useMemo(() => {
    const all = groupByRound(shown);
    const open = all.filter((g) => g.matches.some((m) => m.status !== 'finished'));
    if (open.length === 0) return all;
    return [...open, ...all.filter((g) => !open.includes(g)).reverse()];
  }, [shown]);

  return (
    <>
      {teams.length > 0 && (
        <TeamPicker teams={options} value={teamId} onChange={setTeamId} />
      )}
      {groups.length === 0 && <EmptyState />}
      {groups.map((g) => (
        <section key={g.label} className="section">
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
