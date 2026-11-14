export const UPSTREAM = 'https://gnvf-web.dataproject.com';
const IMAGES = 'https://images.dataproject.com/gnvf';

const q = (o: Record<string, number | string | null | undefined>) =>
  Object.entries(o)
    .filter(([, v]) => v !== null && v !== undefined)
    .map(([k, v]) => `${k}=${v}`)
    .join('&');

export const urls = {
  home: (id: number) => `${UPSTREAM}/CompetitionHome.aspx?${q({ ID: id })}`,
  matches: (id: number, pid?: number | null) => `${UPSTREAM}/CompetitionMatches.aspx?${q({ ID: id, PID: pid })}`,
  standings: (id: number, pid?: number | null) => `${UPSTREAM}/CompetitionStandings.aspx?${q({ ID: id, PID: pid })}`,
  team: (teamId: number, id: number) => `${UPSTREAM}/CompetitionTeamDetails.aspx?${q({ TeamID: teamId, ID: id })}`,
  player: (teamId: number, playerId: number, id: number) =>
    `${UPSTREAM}/PlayerDetails.aspx?${q({ TeamID: teamId, PlayerID: playerId, ID: id })}`,
  match: (mId: number, id: number, cid?: number | null, pid?: number | null) =>
    `${UPSTREAM}/MatchStatistics.aspx?${q({ mID: mId, ID: id, CID: cid, PID: pid, type: 'LegList' })}`,
  live: (id: number) => `${UPSTREAM}/LiveScore.aspx?${q({ ID: id })}`,
  teamLogo: (teamId: number) => `${IMAGES}/TeamLogo/200/200/TeamLogo_${teamId}.jpg`,
  teamPhoto: (teamId: number) => `${IMAGES}/TeamPhoto/500/450/TeamPhoto_${teamId}.jpg`,
};
