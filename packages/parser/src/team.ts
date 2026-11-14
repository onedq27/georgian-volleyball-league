import { clean, int, intParam, load, pTexts, type Doc } from './html';
import type { Coach, RosterPlayer, Team, TeamHistoryEntry, TeamRef } from './types';
import { urls } from './urls';

const PLAYER_ROW = /_PlayerListView_ctrl\d+_PlayerRow(_Alt)?$/;
const COACH_PHOTO = /_HF_Photo_Coach_\d+$/;
const TEAM_STRIP_ID = /TeamListView_ctrl\d+_HF_TeamID$/;

/** The strip of team logos that upstream prints on most competition pages. */
export function parseTeamList(html: string): TeamRef[] {
  return teamList(load(html));
}

function teamList(doc: Doc): TeamRef[] {
  const out: TeamRef[] = [];
  for (const hf of doc.matching(TEAM_STRIP_ID)) {
    const id = int(hf.getAttribute('value'));
    if (id === null || out.some((t) => t.id === id)) continue;
    const img = doc.byId(hf.id.replace(/HF_TeamID$/, 'Image1'));
    out.push({ id, name: clean(img?.getAttribute('title')) ?? '', logoUrl: urls.teamLogo(id) });
  }
  return out;
}

function roster(doc: Doc): RosterPlayer[] {
  const rows = doc.matching(PLAYER_ROW);
  const out: RosterPlayer[] = [];
  for (const row of rows) {
    const id = intParam(row.getAttribute('onclick'), 'PlayerID');
    if (id === null || out.some((p) => p.id === id)) continue;
    const markup = doc.slice(row, rows);
    // A row has ten columns: photo, large photo, number, mobile summary, name, position,
    // height, birth year, spike reach, block reach.
    const cols = markup.split(/<div class="t-col\b/).slice(1, 11).map((c) => pTexts(c));
    const col = (n: number) => cols[n]?.[0] ?? null;
    out.push({
      id,
      number: int(col(2)),
      name: col(4) ?? '',
      position: col(5),
      height: int(col(6)),
      birthYear: int(col(7)),
      spikeReach: int(col(8)),
      blockReach: int(col(9)),
      photoUrl: /<img\b[^>]*\bsrc="([^"]+)"/.exec(markup)?.[1] ?? null,
    });
  }
  return out;
}

function coaches(doc: Doc): Coach[] {
  const out: Coach[] = [];
  for (const img of doc.matching(COACH_PHOTO)) {
    const src = img.getAttribute('src');
    // The name is printed just before the photo, the role just after it.
    const before = pTexts(doc.html.slice(Math.max(0, img.index - 2500), img.index)).filter((t) => t !== null);
    const name = before[before.length - 1];
    if (!name) continue;
    const after = pTexts(doc.html.slice(img.index, img.index + 2500)).filter((t) => t !== null);
    const idMatch = src ? /TeamCoach_\d+_(\d+)/.exec(src) : null;
    out.push({ id: idMatch ? Number(idMatch[1]) : null, name, role: after[0] ?? null, photoUrl: src });
  }
  return out;
}

function history(doc: Doc): TeamHistoryEntry[] {
  const ul = doc.byId('ul_teamdetails_history');
  if (!ul) return [];
  const list = doc.html.slice(ul.index, doc.html.indexOf('</ul>', ul.index));
  const out: TeamHistoryEntry[] = [];
  for (const li of list.split(/<li\b/).slice(1)) {
    const name = pTexts(li)[0];
    if (!name) continue;
    out.push({
      year: int(/<h4[^>]*>([^<]*)/.exec(li)?.[1]),
      competitionId: intParam(/href="([^"]*)"/.exec(li)?.[1], 'ID'),
      name,
    });
  }
  return out;
}

export function parseTeam(html: string, teamId: number): Team {
  const doc = load(html);
  return {
    id: teamId,
    name: teamList(doc).find((t) => t.id === teamId)?.name ?? '',
    logoUrl: urls.teamLogo(teamId),
    roster: roster(doc),
    coaches: coaches(doc),
    history: history(doc),
  };
}
