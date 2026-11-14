import type { LiveMatch, Match, TeamRef } from '@gnvf/parser';

const MONTHS = [
  'იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი',
  'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი',
];
const WEEKDAYS = ['კვირა', 'ორშაბათი', 'სამშაბათი', 'ოთხშაბათი', 'ხუთშაბათი', 'პარასკევი', 'შაბათი'];
export const NO_DATE = 'თარიღი უცნობია';

const dayOf = (dateTime: string) => dateTime.slice(0, 10);
const minutes = (dateTime: string) => Date.parse(`${dateTime.length === 10 ? `${dateTime}T00:00` : dateTime}:00Z`) / 60_000;

/** `2026-11-07T14:00` → `7 ნოემბერი, შაბათი`. */
export function formatDate(dateTime: string | null): string {
  if (!dateTime) return NO_DATE;
  const [y, m, d] = dayOf(dateTime).split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${d} ${MONTHS[m - 1]}, ${WEEKDAYS[weekday]}`;
}

/** Short form for cards: `7 ნოე`. */
export function formatDay(dateTime: string | null): string | null {
  if (!dateTime) return null;
  const [, m, d] = dayOf(dateTime).split('-').map(Number);
  return `${d} ${MONTHS[m - 1].slice(0, 3)}`;
}

export function formatTime(dateTime: string | null): string | null {
  return dateTime && dateTime.length > 10 ? dateTime.slice(11, 16) : null;
}

/** Current local time in Georgia (UTC+4, no daylight saving) as `YYYY-MM-DDTHH:mm`. */
export function tbilisiNow(ms: number = Date.now()): string {
  return new Date(ms + 4 * 3_600_000).toISOString().slice(0, 16);
}

const byDateAsc = (a: Match, b: Match) =>
  a.dateTime === b.dateTime ? 0 : a.dateTime === null ? 1 : b.dateTime === null ? -1 : a.dateTime < b.dateTime ? -1 : 1;

export interface HomeGroups { live: Match[]; today: Match[]; recent: Match[]; upcoming: Match[] }

export function groupForHome(matches: Match[], now: string): HomeGroups {
  const today = dayOf(now);
  const live = matches.filter((m) => m.status === 'live');
  const rest = matches.filter((m) => m.status !== 'live');
  return {
    live,
    today: rest.filter((m) => m.dateTime !== null && dayOf(m.dateTime) === today).sort(byDateAsc),
    recent: rest
      .filter((m) => m.status === 'finished' && (m.dateTime === null || dayOf(m.dateTime) < today))
      .sort((a, b) => byDateAsc(b, a))
      .slice(0, 5),
    upcoming: rest
      .filter((m) => m.status === 'scheduled' && (m.dateTime === null || dayOf(m.dateTime) > today))
      .sort(byDateAsc)
      .slice(0, 5),
  };
}

export interface MatchGroup { label: string; matches: Match[] }

/** By round when the phase has several; a single long round is split by day instead. */
export function groupByRound(matches: Match[]): MatchGroup[] {
  const rounds = new Set(matches.map((m) => m.round));
  const labelOf = (m: Match) => (rounds.size > 1 ? (m.round ?? '—') : formatDate(m.dateTime));
  const groups: MatchGroup[] = [];
  for (const m of matches) {
    const label = labelOf(m);
    let group = groups.find((g) => g.label === label);
    if (!group) groups.push((group = { label, matches: [] }));
    group.matches.push(m);
  }
  return groups;
}

/** Whether live scores are worth asking for: a match is on, about to start, or overdue. */
export function shouldPoll(matches: Match[], now: string): boolean {
  return matches.some((m) => {
    if (m.status === 'live') return true;
    if (m.status !== 'scheduled' || m.dateTime === null) return false;
    if (m.dateTime.length === 10) return m.dateTime === dayOf(now);
    const sinceStart = minutes(now) - minutes(m.dateTime);
    return sinceStart >= -15 && sinceStart <= 210;
  });
}

/** Overlays live scores on a matches list. Finished matches are final and never overwritten. */
export function applyLive(matches: Match[], live: LiveMatch[]): Match[] {
  if (live.length === 0) return matches;
  const byId = new Map(live.map((l) => [l.matchId, l]));
  return matches.map((m) => {
    const l = m.id === null ? undefined : byId.get(m.id);
    if (!l || m.status === 'finished') return m;
    return { ...m, status: l.status, homeSets: l.homeSets, awaySets: l.awaySets, sets: l.sets };
  });
}

export interface CrossCell { homeSets: number; awaySets: number; matchId: number | null }
export interface Cross { teams: TeamRef[]; cell(homeId: number, awayId: number): CrossCell | null }

/** Home-versus-away results grid, like the upstream "Results Breakdown" table. */
export function buildCross(teams: TeamRef[], matches: Match[]): Cross {
  const cells = new Map<string, CrossCell>();
  for (const m of matches) {
    if (m.status !== 'finished' || m.home.id === null || m.away.id === null) continue;
    cells.set(`${m.home.id}-${m.away.id}`, { homeSets: m.homeSets ?? 0, awaySets: m.awaySets ?? 0, matchId: m.id });
  }
  return { teams, cell: (homeId, awayId) => cells.get(`${homeId}-${awayId}`) ?? null };
}

export function winner(m: Match): 'home' | 'away' | null {
  if (m.status !== 'finished' || m.homeSets === null || m.awaySets === null || m.homeSets === m.awaySets) return null;
  return m.homeSets > m.awaySets ? 'home' : 'away';
}
