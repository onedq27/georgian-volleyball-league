import { clean, int, intParam, load, text, type Doc, type El } from './html';
import type { Coach, RosterPlayer, Team, TeamHistoryEntry, TeamRef } from './types';
import { urls } from './urls';

const PLAYER_ROW = /_PlayerListView_ctrl\d+_PlayerRow(_Alt)?$/;

/** The strip of team logos that upstream prints on most competition pages. */
export function parseTeamList(html: string): TeamRef[] {
  return teamList(load(html));
}

function teamList(doc: Doc): TeamRef[] {
  const out: TeamRef[] = [];
  for (const hfId of doc.idsEndingWith('_HF_TeamID')) {
    if (!hfId.includes('TeamListView')) continue;
    const id = int(doc.byId(hfId)?.getAttribute('value'));
    if (id === null || out.some((t) => t.id === id)) continue;
    const img = doc.byId(hfId.replace(/HF_TeamID$/, 'Image1'));
    out.push({ id, name: clean(img?.getAttribute('title')) ?? '', logoUrl: urls.teamLogo(id) });
  }
  return out;
}

const pTexts = (el: El | null | undefined): (string | null)[] =>
  el ? el.querySelectorAll('p').map((p) => text(p)) : [];

function rosterPlayer(doc: Doc, rowId: string): RosterPlayer | null {
  const row = doc.byId(rowId)!;
  const id = intParam(row.getAttribute('onclick'), 'PlayerID');
  if (id === null) return null;
  const grid = row.querySelector('.t-row');
  const cols = grid ? grid.childNodes.filter((n): n is El => (n as El).tagName === 'DIV') : [];
  // Desktop columns, counted from the end: block, spike, birth year, height, position, name.
  const fromEnd = (n: number) => pTexts(cols[cols.length - n])[0] ?? null;
  const photo = row.querySelector('img')?.getAttribute('src') ?? null;
  return {
    id,
    number: int(text(row.querySelector('.DIV_PlayerNumber'))),
    name: fromEnd(6) ?? '',
    position: fromEnd(5),
    height: int(fromEnd(4)),
    birthYear: int(fromEnd(3)),
    spikeReach: int(fromEnd(2)),
    blockReach: int(fromEnd(1)),
    photoUrl: photo,
  };
}

function coaches(doc: Doc): Coach[] {
  const out: Coach[] = [];
  for (const imgId of doc.idsEndingWith('')) {
    const m = /_HF_Photo_Coach_(\d+)$/.exec(imgId);
    if (!m) continue;
    const img = doc.byId(imgId)!;
    const src = img.getAttribute('src') ?? null;
    const ps = pTexts(img.parentNode?.parentNode as El).filter((t): t is string => t !== null);
    if (ps.length === 0) continue;
    const idMatch = src ? /TeamCoach_\d+_(\d+)/.exec(src) : null;
    out.push({
      id: idMatch ? Number(idMatch[1]) : null,
      name: ps[0],
      role: ps.length > 1 ? ps[ps.length - 1] : null,
      photoUrl: src,
    });
  }
  return out;
}

function history(doc: Doc): TeamHistoryEntry[] {
  const ul = doc.byId('ul_teamdetails_history');
  if (!ul) return [];
  return ul
    .querySelectorAll('li')
    .map((li) => ({
      year: int(text(li.querySelector('h4'))),
      competitionId: intParam(li.querySelector('a')?.getAttribute('href'), 'ID'),
      name: text(li.querySelector('p')) ?? '',
    }))
    .filter((h) => h.name !== '');
}

export function parseTeam(html: string, teamId: number): Team {
  const doc = load(html);
  const roster: RosterPlayer[] = [];
  for (const rowId of doc.idsEndingWith('')) {
    if (!PLAYER_ROW.test(rowId)) continue;
    const p = rosterPlayer(doc, rowId);
    if (p && !roster.some((r) => r.id === p.id)) roster.push(p);
  }
  return {
    id: teamId,
    name: teamList(doc).find((t) => t.id === teamId)?.name ?? '',
    logoUrl: urls.teamLogo(teamId),
    roster,
    coaches: coaches(doc),
    history: history(doc),
  };
}
