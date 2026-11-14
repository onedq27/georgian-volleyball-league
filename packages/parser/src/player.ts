import { int, load, parseDateTime, text } from './html';
import type { PlayerDetail, StatTable } from './types';

const V = 'Content_Main_PlayerView_';

/** Upstream prints 0 where a number is not filled in. */
const positive = (n: number | null): number | null => (n !== null && n > 0 ? n : null);

export function parsePlayer(html: string, playerId: number): PlayerDetail {
  const doc = load(html);
  const t = (suffix: string) => text(doc.byId(V + suffix));

  const photoUrl = doc.byId('Content_Main_RadBinaryImage1')?.getAttribute('src') ?? null;
  const teamMatch = photoUrl ? /TeamPlayer_(\d+)_\d+/.exec(photoUrl) : null;
  const birthDate = parseDateTime(t('LBL_BirthDate'));

  const info: { label: string; value: string }[] = [];
  const add = (label: string, value: string | null) => {
    if (value) info.push({ label, value });
  };
  add('birthDate', birthDate);
  add('birthPlace', t('LBL_BirthPlace'));
  add('nationality', t('Label10'));

  const rows: string[][] = doc
    .matching(/_HistoryListView_ctrl\d+_link$/)
    .map((link) => {
      const prefix = link.id.slice(0, -'link'.length);
      return ['link', 'period', 'nazSport'].map((suffix) => text(doc.byId(prefix + suffix)) ?? '—');
    });
  const statTables: StatTable[] =
    rows.length > 0 ? [{ title: 'History', columns: ['Team', 'Period', 'Nationality'], rows }] : [];

  return {
    id: playerId,
    number: positive(int(t('Lbl_PlayerNumber'))),
    name: (text(doc.byId('Content_Main_playerPlaceholder')) ?? '').replace(/^\d+\s+/, ''),
    position: t('LBL_Position'),
    height: positive(int(t('Label7'))),
    birthYear: birthDate ? Number(birthDate.slice(0, 4)) : null,
    spikeReach: positive(int(t('Label5'))),
    blockReach: positive(int(t('Label6'))),
    photoUrl,
    teamId: teamMatch ? Number(teamMatch[1]) : null,
    teamName: t('Lbl_TeamName'),
    info,
    statTables,
  };
}
