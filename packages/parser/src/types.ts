export type Gender = 'men' | 'women' | 'unknown';
export interface Phase { pid: number; name: string | null }
export interface Competition {
  id: number; name: string; season: string | null; gender: Gender;
  phases: Phase[]; teamIds: number[]; status: 'current' | 'archive';
}
export interface TeamRef { id: number | null; name: string; logoUrl: string | null }
export type MatchStatus = 'scheduled' | 'live' | 'finished';
export interface SetScore { home: number; away: number }
export interface Match {
  /** Upstream match id; null for fixtures the federation has not opened yet. */
  id: number | null;
  /** Always present and unique within a phase: `m<id>` or `s<pid>-<leg>-<index>`. */
  key: string;
  competitionId: number; cid: number | null; pid: number;
  round: string | null;
  /** Local (Asia/Tbilisi) time `YYYY-MM-DDTHH:mm`, or `YYYY-MM-DD` when the time is not set. */
  dateTime: string | null;
  venue: string | null;
  home: TeamRef; away: TeamRef;
  homeSets: number | null; awaySets: number | null;
  sets: SetScore[]; status: MatchStatus;
}
export interface StandingRow {
  rank: number; team: TeamRef; points: number;
  played: number; won: number; lost: number;
  setsWon: number; setsLost: number; pointsWon: number; pointsLost: number;
  breakdown: { w30: number; w31: number; w32: number; l23: number; l13: number; l03: number };
  setRatio: number | null; pointRatio: number | null; penalty: number | null;
}
export interface Standings { phaseName: string | null; rows: StandingRow[] }
export interface RosterPlayer {
  id: number; number: number | null; name: string; position: string | null;
  height: number | null; birthYear: number | null;
  spikeReach: number | null; blockReach: number | null; photoUrl: string | null;
}
export interface Coach { id: number | null; name: string; role: string | null; photoUrl: string | null }
export interface TeamHistoryEntry { year: number | null; competitionId: number | null; name: string }
export interface Team {
  id: number; name: string; logoUrl: string | null;
  roster: RosterPlayer[]; coaches: Coach[]; history: TeamHistoryEntry[];
}
export interface StatTable { title: string | null; columns: string[]; rows: string[][] }
export interface PlayerDetail extends RosterPlayer {
  teamId: number | null; teamName: string | null;
  info: { label: string; value: string }[];
  statTables: StatTable[];
}
export interface MatchDetail extends Match {
  city: string | null;
  /** Upstream flag; the federation has not published statistics for any match sampled so far. */
  hasStats: boolean;
  referees: string[]; statTables: StatTable[];
  playByPlay: { set: number; home: number; away: number; text: string | null }[];
}
export interface LiveMatch {
  matchId: number; status: MatchStatus; homeSets: number; awaySets: number; sets: SetScore[]; currentSet: number | null;
}
export interface PlayerListItem extends RosterPlayer { teamId: number; teamName: string }
export interface ApiEnvelope<T> { data: T; fetchedAt: string; stale: boolean }
