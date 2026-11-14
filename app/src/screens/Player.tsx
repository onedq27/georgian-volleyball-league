import type { PlayerDetail } from '@gnvf/parser';
import { Link, useParams } from 'react-router-dom';
import { Page } from '../components/Page';
import { StatTables } from '../components/StatTables';
import { TeamLogo } from '../components/TeamLogo';
import { useResource } from '../hooks/data';
import { formatDate } from '../lib/matches';
import { useCompId, withComp } from '../state/competition';
import { DASH, t } from '../strings';

/** `2003-01-01` → `1 იანვარი 2003`. */
function longDate(iso: string): string {
  return `${formatDate(iso).split(',')[0]} ${iso.slice(0, 4)}`;
}

export function PlayerView({ player: p }: { player: PlayerDetail }) {
  const comp = useCompId();
  const facts: [string, string | number][] = [];
  const add = (label: string, value: string | number | null) => {
    if (value !== null && value !== '') facts.push([label, value]);
  };
  add(t.col.position, p.position ? (t.position[p.position] ?? p.position) : null);
  add(t.col.height, p.height);
  add(t.col.spike, p.spikeReach);
  add(t.col.block, p.blockReach);
  for (const item of p.info) {
    add(t.info[item.label] ?? item.label, item.label === 'birthDate' ? longDate(item.value) : item.value);
  }
  if (!p.info.some((i) => i.label === 'birthDate')) add(t.col.born, p.birthYear);

  return (
    <>
      <header className="entity-head">
        <TeamLogo team={{ name: p.name, logoUrl: p.photoUrl }} size={88} club={false} />
        <div>
          <h1>{p.number !== null && <span className="jersey">{p.number}</span>}{p.name || DASH}</h1>
          {p.teamName && (p.teamId !== null ? <Link to={withComp(`/team/${p.teamId}`, comp)} className="muted-link">{p.teamName}</Link> : <span className="muted">{p.teamName}</span>)}
        </div>
      </header>
      {facts.length > 0 && (
        <dl className="card facts">
          {facts.map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      )}
      <StatTables tables={p.statTables} />
    </>
  );
}

export function Player() {
  const { teamId, playerId } = useParams();
  const ok = teamId && playerId && /^\d+$/.test(teamId) && /^\d+$/.test(playerId);
  const state = useResource<PlayerDetail>(ok ? { kind: 'player', teamId: Number(teamId), playerId: Number(playerId) } : null);
  return <Page state={state}>{(player) => <PlayerView player={player} />}</Page>;
}
