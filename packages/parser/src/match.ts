// Statistics / play-by-play: every match sampled on 2026-11-14 (competitions 9, 11, 12, 13, 15, 16)
// has HF_ThereAreStats = False and empty tabs, so only the flag is read. If the federation starts
// publishing statistics, `hasStats` turns true and the tab content needs a parser.
import { clean, int, load, parseDateTime, teamIdFromLogo, text, type Doc } from './html';
import { statusFromSets } from './matches';
import type { MatchDetail, SetScore, TeamRef } from './types';
import { urls } from './urls';

const C = 'Content_Main_';

export function parseSetScores(raw: string | null | undefined): SetScore[] {
  const t = clean(raw);
  if (!t) return [];
  return [...t.matchAll(/(\d{1,2})\s*\/\s*(\d{1,2})/g)].map((m) => ({ home: Number(m[1]), away: Number(m[2]) }));
}

function team(doc: Doc, logoId: string, nameId: string): TeamRef {
  const id = teamIdFromLogo(doc.byId(C + logoId)?.getAttribute('style'));
  return { id, name: text(doc.byId(C + nameId)) ?? '', logoUrl: id === null ? null : urls.teamLogo(id) };
}

export function parseMatchDetail(
  html: string,
  ctx: { matchId: number; competitionId: number; cid: number | null; pid: number },
): MatchDetail {
  const doc = load(html);
  const wonHome = int(text(doc.byId(`${C}LBL_WonSetHome`)));
  const wonAway = int(text(doc.byId(`${C}LBL_WonSetGuest`)));
  const sets = parseSetScores(doc.byId(`${C}LB_SetsPartials`)?.text);
  const status = statusFromSets(wonHome, wonAway) === 'scheduled' && sets.length > 0 ? 'live' : statusFromSets(wonHome, wonAway);

  const stadium = text(doc.byId(`${C}LB_Stadium`));
  const city = text(doc.byId(`${C}LB_Stadium_sm`));
  const venue = stadium && city && stadium.endsWith(city) ? clean(stadium.slice(0, -city.length)) : stadium;

  return {
    id: ctx.matchId,
    key: `m${ctx.matchId}`,
    competitionId: ctx.competitionId,
    cid: ctx.cid,
    pid: ctx.pid,
    round: null,
    dateTime: parseDateTime(doc.byId(`${C}LB_DateTime`)?.text),
    venue,
    city: venue === stadium ? null : city,
    home: team(doc, 'DIV_LogoHome_Image', 'LBL_HomeTeam'),
    away: team(doc, 'DIV_LogoGuest_Image', 'LBL_GuestTeam'),
    homeSets: status === 'scheduled' ? null : (wonHome ?? 0),
    awaySets: status === 'scheduled' ? null : (wonAway ?? 0),
    sets: status === 'scheduled' ? [] : sets,
    status,
    hasStats: /^true$/i.test(doc.byId('HF_ThereAreStats')?.getAttribute('value') ?? ''),
    referees: [],
    statTables: [],
    playByPlay: [],
  };
}
