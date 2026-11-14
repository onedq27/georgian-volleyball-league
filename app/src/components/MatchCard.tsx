import type { Match } from '@gnvf/parser';
import { Link } from 'react-router-dom';
import { formatDay, formatTime, winner } from '../lib/matches';
import { DASH, t } from '../strings';
import { TeamLogo } from './TeamLogo';

export function matchHref(m: Pick<Match, 'id' | 'cid' | 'pid'>): string | null {
  if (m.id === null) return null;
  const query = [m.cid ? `cid=${m.cid}` : null, m.pid ? `pid=${m.pid}` : null].filter(Boolean).join('&');
  return `/match/${m.id}${query ? `?${query}` : ''}`;
}

export function MatchCard({ match: m }: { match: Match }) {
  const won = winner(m);
  const played = m.status !== 'scheduled';
  const time = formatTime(m.dateTime);
  const day = formatDay(m.dateTime);

  const side = (which: 'home' | 'away') => {
    const team = which === 'home' ? m.home : m.away;
    const sets = which === 'home' ? m.homeSets : m.awaySets;
    return (
      <div className={`side${won === which ? ' win' : ''}`}>
        <TeamLogo team={team} size={32} />
        <span className="side-name">{team.name || DASH}</span>
        <span className="side-score">{played && sets !== null ? sets : DASH}</span>
      </div>
    );
  };

  const body = (
    <>
      <div className="match-meta">
        {m.status === 'live' ? (
          <span className="badge-live">{t.live}</span>
        ) : (
          <>
            {day && <span className="meta-day">{day}</span>}
            {time && <span className="meta-time">{time}</span>}
            {!day && <span className="meta-day">{t.timeUnknown}</span>}
          </>
        )}
        {m.venue && <span className="meta-venue">{m.venue}</span>}
      </div>
      {side('home')}
      {side('away')}
      {m.sets.length > 0 && (
        <div className="match-sets">
          {m.sets.map((s, i) => (
            <span key={i} className={m.status === 'live' && i === m.sets.length - 1 ? 'set set-current' : 'set'}>
              {s.home}:{s.away}
            </span>
          ))}
        </div>
      )}
    </>
  );

  const href = matchHref(m);
  const className = `card match-card${m.status === 'live' ? ' is-live' : ''}`;
  return href ? <Link to={href} className={className}>{body}</Link> : <div className={className}>{body}</div>;
}
