import { useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useCompetition } from '../state/competition';
import { useTheme } from '../state/theme';
import { t } from '../strings';
import { CompetitionSwitcher } from './CompetitionSwitcher';
import { OfflineBadge } from './Status';

const UPSTREAM = 'https://gnvf-web.dataproject.com/CompetitionHome.aspx?ID=';

const ICONS: Record<string, string> = {
  home: 'M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10',
  matches: 'M7 3v3M17 3v3M4 9h16M5 5.5h14a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1Z',
  standings: 'M5 20V10M12 20V4M19 20v-7',
  teams: 'M12 3 4.5 6v5.5c0 4.4 3.1 7.9 7.5 9.5 4.4-1.6 7.5-5.1 7.5-9.5V6L12 3Z',
  players: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5c.8-3.6 3.8-5.5 7.5-5.5s6.7 1.9 7.5 5.5',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
};

const NAV = [
  { to: '/', key: 'home', label: t.nav.home, end: true },
  { to: '/matches', key: 'matches', label: t.nav.matches },
  { to: '/standings', key: 'standings', label: t.nav.standings },
  { to: '/teams', key: 'teams', label: t.nav.teams },
  { to: '/players', key: 'players', label: t.nav.players },
];

/** Detail screens are tied to one competition; switching it returns to that section's list. */
const LIST_OF: [RegExp, string][] = [[/^\/match\//, '/matches'], [/^\/team\//, '/teams'], [/^\/player\//, '/players']];

export function Shell() {
  const { all, competition, pid, select, setPid } = useCompetition();
  const location = useLocation();
  const navigate = useNavigate();
  const { theme, toggle } = useTheme();

  // The screen between the bars is what scrolls (theme.css, .app): a new screen starts at its top.
  const screen = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (screen.current) screen.current.scrollTop = 0;
  }, [location.pathname]);

  // A link may name its competition (?c=15): switch to it before showing the screen, so a shared
  // or reopened link never loads another season's team, player or match under the same number.
  const [query] = useSearchParams();
  const wanted = /^\d+$/.test(query.get('c') ?? '') ? Number(query.get('c')) : null;
  const mismatch = wanted !== null && wanted !== competition.id && all.some((c) => c.id === wanted);
  useEffect(() => {
    if (mismatch) select(wanted!);
  }, [mismatch, wanted, select]);

  const onSelect = (id: number) => {
    select(id);
    const list = LIST_OF.find(([re]) => re.test(location.pathname));
    // Detail screens belong to one competition; otherwise just drop a stale ?c= from the address.
    navigate(list ? list[1] : location.pathname, { replace: true });
  };
  const showPhases = competition.phases.length > 1 && !/^\/(player|team|teams|players|match\/)/.test(location.pathname);

  return (
    <div className="app">
      <div className="top-pin" aria-hidden="true" />
      <header className="topbar">
        <div className="topbar-row">
          <img className="brand-logo" src={`${import.meta.env.BASE_URL}icons/logo-96.png`} alt="" width="34" height="34" />
          <span className="brand">{t.appName}</span>
          <OfflineBadge />
          {/* Shows what a tap switches to: the sun on the dark background, the moon on the light one. */}
          <button type="button" className="theme-btn" onClick={toggle} aria-label={theme === 'dark' ? t.themeLight : t.themeDark}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={ICONS[theme === 'dark' ? 'sun' : 'moon']} />
            </svg>
          </button>
          <CompetitionSwitcher all={all} current={competition} onSelect={onSelect} />
        </div>
        {showPhases && (
          <div className="phases" role="tablist" aria-label={competition.name}>
            {competition.phases.map((p, i) => (
              <button
                key={p.pid}
                type="button"
                role="tab"
                aria-selected={p.pid === pid}
                className={`chip${p.pid === pid ? ' chip-on' : ''}`}
                onClick={() => setPid(p.pid)}
              >
                {p.name ?? `${i + 1}`}
              </button>
            ))}
          </div>
        )}
      </header>

      <main className="content" ref={screen}>
        {!mismatch && <Outlet />}
        <footer className="source">
          <a href={`${UPSTREAM}${competition.id}`} target="_blank" rel="noreferrer">{t.source}</a>
        </footer>
      </main>

      <nav className="bottomnav" aria-label={t.appName}>
        {NAV.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => (isActive ? 'nav-item on' : 'nav-item')}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={ICONS[item.key]} />
            </svg>
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
