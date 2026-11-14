import { clean, int, intParam, load, parseDateTime, teamIdFromLogo, text, type Doc } from './html';
import type { Match, MatchStatus, TeamRef } from './types';
import { urls } from './urls';

const ROW = /^(.*_RADLIST_Legs_ctrl(\d+)_RADLIST_Matches_ctrl(\d+)_)MatchRow$/;

export function statusFromSets(home: number | null, away: number | null): MatchStatus {
  const h = home ?? 0;
  const a = away ?? 0;
  if (Math.max(h, a) >= 3) return 'finished';
  if (h + a > 0) return 'live';
  return 'scheduled';
}

// Upstream alternates two row templates with different label ids; the mobile labels exist in both.
function team(doc: Doc, prefix: string, logoSuffix: string, nameSuffixes: string[]): TeamRef {
  const id = teamIdFromLogo(doc.byId(prefix + logoSuffix)?.getAttribute('style'));
  let name: string | null = null;
  for (const s of nameSuffixes) {
    name = text(doc.byId(prefix + s));
    if (name) break;
  }
  return {
    id,
    name: name ?? '',
    logoUrl: id === null ? null : urls.teamLogo(id),
  };
}

export function parseMatches(html: string, competitionId: number, pid: number): Match[] {
  const doc = load(html);
  const out: Match[] = [];
  const seen = new Set<string>();

  for (const rowId of doc.idsEndingWith('_MatchRow')) {
    const m = ROW.exec(rowId);
    if (!m) continue;
    const [, prefix, leg, index] = m;
    const row = doc.byId(rowId)!;
    const rowHtml = row.outerHTML;
    const id = intParam(rowHtml, 'mID');
    const key = id !== null ? `m${id}` : `s${pid}-${leg}-${index}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const legPrefix = prefix.replace(/RADLIST_Matches_ctrl\d+_$/, '');
    const round = clean(doc.byId(`${legPrefix}LYR_LegName`)?.text);

    const wonHome = int(doc.byId(`${prefix}HF_WonSetHome`)?.getAttribute('value'));
    const wonAway = int(doc.byId(`${prefix}HF_WonSetGuest`)?.getAttribute('value'));
    const status = statusFromSets(wonHome, wonAway);

    out.push({
      id,
      key,
      competitionId,
      cid: intParam(rowHtml, 'CID'),
      pid,
      round,
      dateTime: parseDateTime(
        doc.byId(`${prefix}HF_MatchDatetime`)?.getAttribute('value') ?? doc.byId(`${prefix}LB_DataOra`)?.text,
      ),
      venue: text(doc.byId(`${prefix}LB_Palasport`)),
      home: team(doc, prefix, 'Logo_Home', ['Label6', 'LBL_HomeTeamName', 'Label2']),
      away: team(doc, prefix, 'Logo_Guest', ['Label7', 'LBL_GuestTeamName', 'Label4']),
      homeSets: status === 'scheduled' ? null : (wonHome ?? 0),
      awaySets: status === 'scheduled' ? null : (wonAway ?? 0),
      sets: [],
      status,
    });
  }
  return out;
}
