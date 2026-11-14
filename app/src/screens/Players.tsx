import type { PlayerListItem } from '@gnvf/parser';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Page } from '../components/Page';
import { EmptyState } from '../components/Status';
import { useResource } from '../hooks/data';
import { useCompId, withComp } from '../state/competition';
import { t } from '../strings';

export function PlayersView({ players }: { players: PlayerListItem[] }) {
  const comp = useCompId();
  const [search, setSearch] = useState('');
  const [position, setPosition] = useState('');
  const [teamId, setTeamId] = useState('');

  const positions = useMemo(() => [...new Set(players.map((p) => p.position).filter((p): p is string => !!p))].sort(), [players]);
  const teams = useMemo(() => {
    const seen = new Map<number, string>();
    for (const p of players) seen.set(p.teamId, p.teamName);
    return [...seen].sort((a, b) => a[1].localeCompare(b[1]));
  }, [players]);

  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return players
      .filter((p) => (needle === '' || p.name.toLowerCase().includes(needle))
        && (position === '' || p.position === position)
        && (teamId === '' || String(p.teamId) === teamId))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [players, search, position, teamId]);

  return (
    <>
      <div className="filters">
        <input type="search" className="input" placeholder={t.search} aria-label={t.search} value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="filters-row">
          <select className="select" aria-label={t.col.team} value={teamId} onChange={(e) => setTeamId(e.target.value)}>
            <option value="">{t.allTeams}</option>
            {teams.map(([id, name]) => <option key={id} value={String(id)}>{name}</option>)}
          </select>
          <select className="select" aria-label={t.col.position} value={position} onChange={(e) => setPosition(e.target.value)}>
            <option value="">{t.allPositions}</option>
            {positions.map((p) => <option key={p} value={p}>{t.position[p] ?? p}</option>)}
          </select>
        </div>
      </div>
      {shown.length === 0 ? <EmptyState /> : (
        <ul className="card plain-list player-list">
          {shown.map((p) => (
            <li key={`${p.teamId}-${p.id}`}>
              <Link to={withComp(`/player/${p.teamId}/${p.id}`, comp)}>
                <span className="player-name">{p.name}</span>
                <span className="muted">{p.teamName}</span>
                {p.position && <span className="muted">{t.position[p.position] ?? p.position}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function Players() {
  const state = useResource<PlayerListItem[]>({ kind: 'players' });
  return <Page state={state}>{(players) => <PlayersView players={players} />}</Page>;
}
