# Georgian Volleyball League App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A phone-installable web app showing all GNVF league data (standings, matches, results, teams, rosters, players, live scores) for men and women across seasons, mirrored live from `https://gnvf-web.dataproject.com`.

**Architecture:** A shared HTML→JSON parser package is used by (a) a Cloudflare Worker that fetches the federation site on demand and serves cached JSON, and (b) a Node script that snapshots finished seasons to static JSON. A React PWA on GitLab Pages reads static JSON for archived seasons and the Worker for current ones, polling during live matches.

**Tech Stack:** Node 20, npm workspaces, TypeScript 5, Vitest, `node-html-parser`, Cloudflare Workers + Wrangler, Hono (Worker router), Vite + React 18 + React Router (hash routing) + TanStack Query, `vite-plugin-pwa`, GitLab CI/Pages.

**Spec:** `docs/superpowers/specs/2026-11-14-volleyball-league-app-design.md` (Georgian). Read it before starting.

## Global Constraints

- Upstream base URL: `https://gnvf-web.dataproject.com`. No public API; HTML only. English only.
- Never hammer upstream: every upstream page is fetched at most once per cache TTL regardless of user count. TTLs: live 20 s, matches 30 s, standings 60 s, match detail 30 s (24 h once finished), team/player 1 h, competitions list 24 h.
- Worker is not an open proxy: only the routes below, all path params must match `^\d{1,6}$`, otherwise HTTP 400.
- CORS: allow only the origin in Worker var `APP_ORIGIN` (plus `http://localhost:5173` in dev).
- UI language Georgian; team/player names stay Latin exactly as upstream gives them.
- Dark theme default, light via `prefers-color-scheme`. Mobile-first (360 px wide must work, no horizontal page scroll; wide tables scroll inside their own container).
- App footer/about shows: `მონაცემები: GNVF / Data Project` linking to the upstream competition page. No federation logo, no "official" wording.
- Not in v1: news, media gallery, push notifications, accounts, favourites.
- Times are upstream local times (Asia/Tbilisi); keep them as naive local ISO strings (`2026-11-07T14:00`), display as-is.
- Fixtures in `packages/parser/fixtures/` were captured 2026-11-14 and are frozen; do not refetch them. New fixtures get new file names.
- Commit after every task. Do not push; the user adds the GitLab remote.

## Review Focus

1. Upstream is down, slow, or returns an error page → Worker serves the last good JSON with `stale: true`; app shows data plus a small "ბოლო განახლება …" notice, never a blank screen. (Task 6, Task 10)
2. Upstream HTML shape changes or a table is missing → parser returns empty arrays / nulls, never throws on absent optional parts; Worker responds 502 with `{error}` only if there is no stale copy. (Tasks 2–5, 6)
3. Matches without a result (scheduled, postponed, forfeit) and roster fields given as `-` → `null` values, UI shows `—` and no `NaN`/`undefined`. (Tasks 2, 4, 12, 14)
4. Competition with several phases (PIDs), zero matches, or zero teams (empty IDs such as 2) → phase switcher appears only when >1 phase; empty states show "მონაცემი არ არის". (Tasks 2, 7, 11)
5. Phone offline or Worker unreachable on app open → last viewed data renders from cache with an offline badge. (Task 16)

## File Structure

```
package.json                    workspaces: packages/*, worker, app, scripts
tsconfig.base.json
.gitlab-ci.yml
README.md                       setup guide in Georgian (Cloudflare + GitLab steps)
packages/parser/
  fixtures/*.html               frozen upstream pages
  src/types.ts                  all shared data types
  src/html.ts                   helpers: parse(), text(), int(), intParam()
  src/competition.ts            parseCompetitionHome
  src/matches.ts                parseMatches
  src/standings.ts              parseStandings
  src/team.ts                   parseTeam
  src/player.ts                 parsePlayer
  src/match.ts                  parseMatchDetail
  src/live.ts                   parseLive
  src/urls.ts                   upstream URL builders
  src/index.ts                  re-exports
  test/*.test.ts
worker/
  wrangler.toml
  src/index.ts                  Hono app, routes, CORS, validation, rate limit
  src/upstream.ts               fetchPage()
  src/cache.ts                  cached() with stale fallback
  src/competitions.ts           discovery + classification
  test/*.test.ts
scripts/
  archive.ts                    snapshot archived competitions → app/public/archive/
app/
  index.html, vite.config.ts
  src/main.tsx, src/App.tsx     router + shell
  src/api.ts                    data source selection + fetchers
  src/strings.ts                Georgian UI copy
  src/theme.css
  src/hooks/                    useCompetition, useLivePolling
  src/components/               MatchCard, TeamLogo, StandingsTable, BottomNav, CompetitionSwitcher, StaleNotice, EmptyState
  src/screens/                  Home, Matches, MatchDetail, Standings, Teams, Team, Players, Player
  public/archive/               generated JSON
  public/icons/
```

## Shared Types (`packages/parser/src/types.ts`) — produced by Task 2, consumed everywhere

```ts
export type Gender = 'men' | 'women' | 'unknown';
export interface Phase { pid: number; name: string }
export interface Competition {
  id: number; name: string; season: string | null; gender: Gender;
  phases: Phase[]; teamIds: number[]; status: 'current' | 'archive';
}
export interface TeamRef { id: number; name: string; logoUrl: string | null }
export type MatchStatus = 'scheduled' | 'live' | 'finished';
export interface SetScore { home: number; away: number }
export interface Match {
  id: number; competitionId: number; cid: number | null; pid: number;
  round: string | null; dateTime: string | null; venue: string | null;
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
export interface CrossCell { homeTeamId: number; awayTeamId: number; homeSets: number; awaySets: number }
export interface Standings { phaseName: string | null; rows: StandingRow[]; cross: CrossCell[] }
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
export interface PlayerDetail extends RosterPlayer {
  teamId: number | null; teamName: string | null;
  info: { label: string; value: string }[];           // any extra labelled fields upstream shows
  statTables: StatTable[];
}
export interface StatTable { title: string | null; columns: string[]; rows: string[][] }
export interface MatchDetail extends Match {
  referees: string[]; statTables: StatTable[];        // empty when upstream has none
  playByPlay: { set: number; home: number; away: number; text: string | null }[];
}
export interface LiveMatch { matchId: number; homeSets: number; awaySets: number; sets: SetScore[]; currentSet: number | null }
export interface ApiEnvelope<T> { data: T; fetchedAt: string; stale: boolean }
```

Parsers are pure: `(html: string, ctx) => T`. They never throw on missing optional parts.

---

### Task 1: Workspace scaffold + Worker reachability probe (GO/NO-GO)

The whole approach depends on the federation site answering requests from Cloudflare. Prove it first.

**Files:**
- Create: `package.json`, `tsconfig.base.json`, `.gitignore`, `worker/package.json`, `worker/wrangler.toml`, `worker/src/index.ts`, `README.md`

**Interfaces:**
- Produces: deployed Worker URL (recorded in `README.md` and `app/.env.production` as `VITE_API_BASE` later); route `GET /api/probe` → `{ ok: boolean, status: number, bytes: number, teams: number }`.

- [ ] **Step 1:** `git init`; create root `package.json` with workspaces `["packages/*","worker","app","scripts"]`, Node engines `>=20`; `.gitignore` (node_modules, dist, .wrangler, app/public/archive). Commit the existing `docs/` and `packages/parser/fixtures/`.
- [ ] **Step 2:** Create `worker/` with Wrangler (`name = "gnvf-api"`, `compatibility_date` = today, `[vars] APP_ORIGIN = "http://localhost:5173"`). `src/index.ts`: Hono app with `GET /api/probe` that fetches `https://gnvf-web.dataproject.com/CompetitionHome.aspx?ID=15` with a browser-like `User-Agent` and returns status, byte length, and the count of distinct `TeamID=(\d+)` matches.
- [ ] **Step 3:** Run `npx wrangler dev` in `worker/`, then `curl localhost:8787/api/probe`. Expected: `{"ok":true,"status":200,...,"teams":10}`.
- [ ] **Step 4:** Write the Cloudflare section of `README.md` in Georgian: create free account at dash.cloudflare.com → in `worker/` run `npx wrangler login` → `npx wrangler deploy` → copy the printed `*.workers.dev` URL.
- [ ] **Step 5: USER ACTION.** Ask the user to follow Step 4's instructions (suggest `! cd worker && npx wrangler login` then `! npx wrangler deploy`). Then `curl https://<worker-url>/api/probe`. Expected: `teams: 10`.
  - **If the deployed probe fails (403/blocked/empty) while local works: STOP.** Report to the user; the approach must be re-chosen (spec "მიდგომები"). Do not continue.
- [ ] **Step 6:** Commit `chore: scaffold workspace and worker probe`.

### Task 2: Parser foundation — types, helpers, competition home, matches

**Files:**
- Create: `packages/parser/package.json`, `src/types.ts`, `src/html.ts`, `src/urls.ts`, `src/competition.ts`, `src/matches.ts`, `src/index.ts`
- Test: `packages/parser/test/competition.test.ts`, `test/matches.test.ts`

**Interfaces:**
- Produces: all types above;
  `parseCompetitionHome(html: string, id: number): Omit<Competition,'status'> | null` (null when the page has no teams);
  `parseMatches(html: string, competitionId: number, pid: number): Match[]`;
  `urls.home(id)`, `urls.matches(id,pid)`, `urls.standings(id,pid)`, `urls.team(teamId,id)`, `urls.player(teamId,playerId,id)`, `urls.match(mId,id,cid,pid)`, `urls.live(id)`, `urls.teamLogo(teamId)` → `https://images.dataproject.com/gnvf/TeamLogo/200/200/TeamLogo_<id>.jpg`.

- [ ] **Step 1: Failing tests**

```ts
// competition.test.ts
const c = parseCompetitionHome(fx('home-15.html'), 15)!;
expect(c.name).toContain('High League Men');
expect(c.season).toBe('2026/27');
expect(c.gender).toBe('men');
expect(c.phases).toEqual([expect.objectContaining({ pid: 23 })]);
expect(c.teamIds.sort()).toEqual([66,67,68,69,70,71,72,73,74,75]);
const w = parseCompetitionHome(fx('home-16.html'), 16)!;
expect(w.gender).toBe('women');
expect(w.phases[0].pid).toBe(24);
expect(parseCompetitionHome(fx('home-empty.html'), 2)).toBeNull();

// matches.test.ts
const ms = parseMatches(fx('matches-15-23.html'), 15, 23);
expect(ms).toHaveLength(33);
const m = ms.find(x => x.id === 386)!;
expect(m).toMatchObject({
  competitionId: 15, cid: 22, pid: 23, dateTime: '2026-11-07T14:00',
  venue: 'Arena 2 Sports Complex', homeSets: 3, awaySets: 1, status: 'finished',
});
expect(m.home.name).toBe('Thor M'); expect(m.away.name).toBe('Telavi M');
expect(m.home.id).toBeGreaterThan(0);
expect(ms.every(x => x.status !== 'finished' || x.homeSets !== null)).toBe(true);
expect(ms.filter(x => x.status === 'scheduled').every(x => x.homeSets === null && x.sets.length === 0)).toBe(true);
expect(parseMatches('<html></html>', 15, 23)).toEqual([]);
```

- [ ] **Step 2:** Run `npm test -w packages/parser`. Expected: FAIL (modules missing).
- [ ] **Step 3:** Implement. Gender: title contains `Women`/`Wom`/` W ` → women; `Men`/`MEN` → men; else unknown (check women first). Season: first `\d{4}/\d{2}` in the title, else null. Each upstream match appears in duplicated desktop/mobile markup — dedupe by `mID`. Status: `finished` when a set result is present and one side has 3 sets; `live` when partial sets are present; else `scheduled`. Team ids for matches: resolve from the logo URL `TeamLogo_<id>` or the team link next to the name; if neither exists, match by name against the page's team filter dropdown.
- [ ] **Step 4:** Run tests. Expected: PASS.
- [ ] **Step 5:** Commit `feat(parser): competition home and matches`.

### Task 3: Parser — standings and cross table

**Files:** Create `packages/parser/src/standings.ts`; Test `test/standings.test.ts`

**Interfaces:** Produces `parseStandings(html: string): Standings`.

- [ ] **Step 1: Failing test**

```ts
const s = parseStandings(fx('standings-15-23.html'));
expect(s.rows).toHaveLength(10);
expect(s.rows[0]).toMatchObject({
  rank: 1, points: 6, played: 2, won: 2, lost: 0, setsWon: 6, setsLost: 2,
  pointsWon: 189, pointsLost: 161, setRatio: 3, pointRatio: 1.174, penalty: null,
  breakdown: { w30: 0, w31: 2, w32: 0, l23: 0, l13: 0, l03: 0 },
});
expect(s.rows[0].team.name).toBe('Kutaisi "Aieti" M');
expect(s.rows[9].team.name).toBe('Tsageri M');
expect(s.rows[9]).toMatchObject({ points: 0, played: 2, pointsWon: 139, pointsLost: 164 });
expect(s.cross.length).toBeGreaterThan(0);
expect(s.cross.every(c => c.homeTeamId !== c.awayTeamId)).toBe(true);
expect(parseStandings('<html></html>')).toEqual({ phaseName: null, rows: [], cross: [] });
```

- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement (`-` → null). **Step 4:** Run → PASS. **Step 5:** Commit `feat(parser): standings`.

### Task 4: Parser — team and player

**Files:** Create `src/team.ts`, `src/player.ts`; add fixture `fixtures/player-1008.html` (fetch once: `PlayerDetails.aspx?TeamID=66&PlayerID=1008&ID=15`); Test `test/team.test.ts`, `test/player.test.ts`

**Interfaces:** Produces `parseTeam(html: string, teamId: number): Team`; `parsePlayer(html: string, playerId: number): PlayerDetail`.

- [ ] **Step 1: Failing tests**

```ts
const t = parseTeam(fx('team-66-15.html'), 66);
expect(t.roster).toHaveLength(14);
expect(t.roster[0]).toMatchObject({ name: 'Abuseridze Abuser', birthYear: 2003, number: null, height: null, position: null });
expect(t.roster.map(p => p.id)).toContain(1008);
expect(new Set(t.roster.map(p => p.id)).size).toBe(14);
expect(t.coaches).toEqual([expect.objectContaining({ name: 'Khomeriki Eduard', role: 'Head Coach' })]);
expect(t.history).toHaveLength(3);
expect(t.history[0]).toMatchObject({ year: 2026, name: 'High League Men 2026/27' });
expect(t.name.length).toBeGreaterThan(0);
expect(parseTeam('<html></html>', 1)).toMatchObject({ roster: [], coaches: [], history: [] });

const p = parsePlayer(fx('player-1008.html'), 1008);
expect(p.id).toBe(1008); expect(p.name.length).toBeGreaterThan(0);
expect(Array.isArray(p.statTables)).toBe(true);
```

Add to the player test exact assertions for every labelled field visible in the captured fixture (read the fixture, assert its real values).

- [ ] **Step 2–5:** FAIL → implement → PASS → commit `feat(parser): team and player`.

### Task 5: Parser — match detail and live

**Files:** Create `src/match.ts`, `src/live.ts`; Test `test/match.test.ts`, `test/live.test.ts`

**Interfaces:** Produces `parseMatchDetail(html: string, ctx: {matchId:number; competitionId:number; cid:number|null; pid:number}): MatchDetail`; `parseLive(html: string): LiveMatch[]`.

- [ ] **Step 1: Failing tests**

```ts
const d = parseMatchDetail(fx('match-386.html'), { matchId: 386, competitionId: 15, cid: 22, pid: 23 });
expect(d).toMatchObject({ dateTime: '2026-11-07T14:00', venue: 'Arena 2 Sports Complex', homeSets: 3, awaySets: 1, status: 'finished' });
expect(d.home.name).toBe('Thor M'); expect(d.away.name).toBe('Telavi M');
expect(d.sets).toEqual([{home:25,away:16},{home:25,away:20},{home:19,away:25},{home:25,away:14}]);
expect(d.statTables).toEqual([]); expect(d.playByPlay).toEqual([]);   // this match has none upstream
expect(parseLive(fx('live-15-empty.html'))).toEqual([]);
```

- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Then investigate match tabs with real stats: look through finished matches of competitions 11 and 9 for one whose page has statistics. If stats are in the initial HTML, save it as `fixtures/match-stats.html` and add assertions on its first stat table (title, column names, first row) read from the fixture. If stats only load via ASP.NET postback, implement `matchTabRequest(html, tab): {body: URLSearchParams}` in `src/match.ts` that builds the postback from `__VIEWSTATE`/`__EVENTVALIDATION`, and fixture + test the postback response the same way. If no match anywhere has stats, record that in a comment at the top of `match.ts` and leave `statTables` empty.
- [ ] **Step 4:** Run → PASS. **Step 5:** Commit `feat(parser): match detail and live`.

### Task 6: Worker — cache with stale fallback, routes, CORS, validation, rate limit

**Files:** Create `worker/src/upstream.ts`, `worker/src/cache.ts`; Modify `worker/src/index.ts`, `worker/wrangler.toml`; Test `worker/test/cache.test.ts`, `worker/test/routes.test.ts` (Vitest with `@cloudflare/vitest-pool-workers`)

**Interfaces:**
- Consumes: all parsers and `urls` from Task 2–5.
- Produces:
  `fetchPage(url: string): Promise<string>` (throws on non-200 or body < 5 000 bytes);
  `cached<T>(key: string, ttlSeconds: number, load: () => Promise<T>, ctx: ExecutionContext): Promise<ApiEnvelope<T>>`;
  routes, each returning `ApiEnvelope<…>`:
  - `GET /api/c/:id` → `Competition`
  - `GET /api/c/:id/matches?pid=` → `Match[]` (default pid = first phase)
  - `GET /api/c/:id/standings?pid=` → `Standings`
  - `GET /api/c/:id/team/:teamId` → `Team`
  - `GET /api/c/:id/teams` → `TeamRef[]`
  - `GET /api/c/:id/players` → `(RosterPlayer & {teamId:number; teamName:string})[]` — union of all team rosters (avoids upstream's postback-paged player search)
  - `GET /api/c/:id/player/:teamId/:playerId` → `PlayerDetail`
  - `GET /api/c/:id/match/:mId?cid=&pid=` → `MatchDetail`
  - `GET /api/c/:id/live` → `LiveMatch[]`

- [ ] **Step 1: Failing tests**

```ts
// cache.test.ts
// fresh: second call within ttl does not invoke load again; stale=false
// expired + load ok: load invoked, new data
// expired + load throws: returns previous data with stale=true and the ORIGINAL fetchedAt
// never cached + load throws: rejects
// routes.test.ts (upstream fetch mocked to serve fixtures)
expect((await get('/api/c/15/standings')).data.rows).toHaveLength(10);
expect((await get('/api/c/15/matches')).data).toHaveLength(33);
expect((await raw('/api/c/abc/matches')).status).toBe(400);
expect((await raw('/api/c/15/team/66;drop')).status).toBe(400);
expect((await raw('/api/anything-else')).status).toBe(404);
expect((await raw('/api/c/15/standings', { Origin: 'https://evil.example' })).headers.get('access-control-allow-origin')).toBeNull();
expect((await raw('/api/c/15/standings', { Origin: APP_ORIGIN })).headers.get('access-control-allow-origin')).toBe(APP_ORIGIN);
// upstream 500 with nothing cached → 502 { error: 'upstream_unavailable' }
// two concurrent requests for the same key → upstream fetched once
```

- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. `cached` uses the Workers Cache API (`caches.default`) with two entries per key: fresh (TTL) and stale copy (7 days). TTLs from Global Constraints. Responses carry `Cache-Control: public, max-age=<ttl>` so Cloudflare's edge absorbs repeat hits. Rate limit: Workers Rate Limiting binding, 120 requests / 60 s per client IP → 429. Check the current Wrangler docs for the binding's config syntax before writing it. Remove `/api/probe`.
- [ ] **Step 4:** Run → PASS. Deploy (`npx wrangler deploy`) and `curl <worker>/api/c/15/standings` → 10 rows.
- [ ] **Step 5:** Commit `feat(worker): api routes with caching`.

### Task 7: Worker — competition discovery

**Files:** Create `worker/src/competitions.ts`, `worker/src/config.ts`; Modify `worker/src/index.ts`; Test `worker/test/competitions.test.ts`

**Interfaces:**
- Produces: `GET /api/competitions` → `ApiEnvelope<Competition[]>` sorted by season desc then men before women;
  `config.ts`: `KNOWN_IDS = [15,16,13,12,11,9,6,5,1]`, `PROBE_AHEAD = 4`, `OVERRIDES: Record<number, Partial<Pick<Competition,'gender'|'season'|'name'>>>`;
  `classifyStatus(matches: Match[], today: string): 'current'|'archive'` — current if any match is scheduled/live or dated within the last 30 days.

- [ ] **Step 1: Failing tests** — with upstream mocked: ids with teams are returned, empty ids (`home-empty.html`) are skipped; ids `max(KNOWN_IDS)+1 … +PROBE_AHEAD` are probed and included when they have teams; `OVERRIDES` wins over parsed values; `classifyStatus` returns `current` for a match dated 29 days ago, `archive` for 31 days ago with nothing scheduled, `current` for an empty-result scheduled match, `archive` for `[]`.
- [ ] **Step 2–4:** FAIL → implement (24 h cache; probes run in parallel) → PASS.
- [ ] **Step 5:** Commit `feat(worker): competition discovery`.

### Task 8: Live score source

**Files:** Modify `packages/parser/src/live.ts`, `worker/src/index.ts`; Create `docs/live-score-notes.md`

- [ ] **Step 1:** Read upstream `LiveScore.aspx?ID=15` and its scripts (`LiveScoreListSignalR.js`, the `signalr/hubs` endpoint). Write in `docs/live-score-notes.md`: hub URL, hub/method names, message shape, and whether a Worker can read current state with plain HTTP (SignalR negotiate + long-polling transport) without a persistent socket.
- [ ] **Step 2:** Decide and implement `/api/c/:id/live` (20 s TTL):
  - If current state is obtainable over HTTP → use it, with a unit test on a captured payload saved in `fixtures/`.
  - Otherwise → derive live matches from `parseMatches` (status `live`) for every phase. Test: a matches fixture edited to contain a partial result (`1 - 1`, sets `25/20 18/25 7/5`) yields one `LiveMatch` with `currentSet: 3`.
- [ ] **Step 3:** Run tests → PASS. Note in `docs/live-score-notes.md` that end-to-end verification needs a real live match, and list what to check then.
- [ ] **Step 4:** Commit `feat: live score endpoint`.

### Task 9: Archive snapshot script

**Files:** Create `scripts/package.json`, `scripts/archive.ts`; Test `scripts/test/archive.test.ts`

**Interfaces:**
- Consumes: parsers, `urls`, `classifyStatus`, `KNOWN_IDS`.
- Produces: `npm run archive` writes `app/public/archive/index.json` (`Competition[]`, archive ones only) and per competition `app/public/archive/<id>/{competition,matches-<pid>,standings-<pid>,teams,players}.json`, `team-<teamId>.json`, `match-<mId>.json`, `player-<teamId>-<playerId>.json` — each file is the same `ApiEnvelope` shape the Worker returns, `stale: false`.

- [ ] **Step 1: Failing test** — `buildArchive(fetchPage, outDir)` with a fixture-backed `fetchPage`: writes the files above for an archived competition, writes nothing for a `current` one, and waits ≥ 300 ms between upstream requests (assert via injected `sleep` spy call count == request count − 1).
- [ ] **Step 2–4:** FAIL → implement (sequential requests, 300 ms gap, retry once on failure, skip-and-log a page that still fails) → PASS.
- [ ] **Step 5:** Run `npm run archive` for real once; confirm `index.json` lists the older competitions. Do not commit generated JSON (gitignored; CI regenerates). Commit `feat(scripts): archive snapshot`.

### Task 10: App shell — data layer, theme, navigation

**Files:** Create `app/package.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/api.ts`, `src/strings.ts`, `src/theme.css`, `src/hooks/useCompetition.ts`, `src/components/{BottomNav,CompetitionSwitcher,StaleNotice,EmptyState,TeamLogo}.tsx`; Test `app/src/api.test.ts`, `app/src/components/CompetitionSwitcher.test.tsx`

**Interfaces:**
- Consumes: Worker routes (Task 6–8), archive files (Task 9), types.
- Produces:
  `api.competitions(): Promise<Competition[]>` (merge of `archive/index.json` and Worker `/api/competitions`, deduped by id, Worker entry wins);
  `api.get<T>(c: Competition, resource: string): Promise<ApiEnvelope<T>>` — archive competition → `${BASE_URL}archive/<id>/<file>.json`, falling back to the Worker on 404; current → Worker. `resource` values: `matches-<pid>`, `standings-<pid>`, `teams`, `players`, `team-<id>`, `match-<id>`, `player-<teamId>-<playerId>`, `live`;
  `useCompetition(): { competition, all, select(id) }` — selection persisted in `localStorage` key `gnvf.competition` (try/catch), default = newest current men's competition;
  routes (hash router): `/`, `/matches`, `/match/:mId`, `/standings`, `/teams`, `/team/:teamId`, `/players`, `/player/:teamId/:playerId`;
  env `VITE_API_BASE`.

- [ ] **Step 1: Failing tests** — `api.get` picks archive URL for an archive competition and Worker URL for a current one; falls back to Worker when the archive file 404s; `competitions()` dedupes. Switcher test: renders seasons grouped with a ბიჭები/გოგოები toggle; choosing women in season 2026/27 calls `select(16)`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Design direction (apply to every screen): near-black background `#0b0f14`, raised card surface, one accent colour for live/active states, large tabular-numeral scores, 12–16 px rounded cards, Georgian-capable font stack (`"Noto Sans Georgian", system-ui`), bottom nav with 5 items (მთავარი · თამაშები · ცხრილი · გუნდები · მოთამაშეები), sticky header holding the competition switcher. Light theme via `prefers-color-scheme` using the same tokens. TanStack Query with `staleTime` matching Worker TTLs and `placeholderData: keepPreviousData`. `StaleNotice` shows `ბოლო განახლება HH:MM` when `stale` is true or the query errored with cached data. `TeamLogo` falls back to the team's initials in a circle on image error.
- [ ] **Step 4:** Run tests → PASS; `npm run dev -w app` loads with the switcher populated from the deployed Worker.
- [ ] **Step 5:** Commit `feat(app): shell, data layer, theme`.

### Task 11: Home screen

**Files:** Create `app/src/screens/Home.tsx`, `app/src/components/MatchCard.tsx`, `app/src/lib/matchGroups.ts`; Test `app/src/lib/matchGroups.test.ts`, `app/src/components/MatchCard.test.tsx`

**Interfaces:** Produces `groupForHome(matches: Match[], now: string): { live: Match[]; today: Match[]; recent: Match[]; upcoming: Match[] }` (recent = last 5 finished, newest first; upcoming = next 5 scheduled, soonest first); `<MatchCard match live? />` linking to `/match/:id`.

- [ ] **Step 1: Failing tests** — `groupForHome` ordering and limits; matches with `dateTime: null` go to the end of `upcoming`; `MatchCard` for a scheduled match shows the time and `—` instead of a score and never renders `null`/`undefined`/`NaN`; finished match bolds the winner; live match shows the `LIVE` badge.
- [ ] **Step 2–4:** FAIL → implement (sections: ლაივი, დღეს, ბოლო შედეგები, მომდევნო თამაშები, ცხრილის ტოპ-4 with a link to the full table; phase switcher only when `phases.length > 1`; `EmptyState` "მონაცემი არ არის" when there are no matches) → PASS.
- [ ] **Step 5:** Commit `feat(app): home screen`.

### Task 12: Matches list and match detail

**Files:** Create `app/src/screens/Matches.tsx`, `app/src/screens/MatchDetail.tsx`, `app/src/lib/rounds.ts`; Test `app/src/lib/rounds.test.ts`, `app/src/screens/MatchDetail.test.tsx`

**Interfaces:** Produces `groupByRound(matches: Match[]): { label: string; matches: Match[] }[]` — by `round` when present, otherwise by calendar date.

- [ ] **Step 1: Failing tests** — grouping by round and by date fallback; team filter keeps only that team's matches; `MatchDetail` with the Task 5 data renders 3–1, four set scores, venue, date; with `statTables: []` it renders no statistics section; with a scheduled match it shows `—` and the start time.
- [ ] **Step 2–4:** FAIL → implement (Matches: list scrolls to the nearest upcoming round on open; team filter chip row. MatchDetail: big score header with both logos linking to team pages, set-by-set row, stat tables in horizontally scrollable containers, play-by-play list if present) → PASS.
- [ ] **Step 5:** Commit `feat(app): matches and match detail`.

### Task 13: Standings

**Files:** Create `app/src/screens/Standings.tsx`, `app/src/components/StandingsTable.tsx`, `app/src/components/CrossTable.tsx`; Test `app/src/components/StandingsTable.test.tsx`

- [ ] **Step 1: Failing tests** — compact view shows rank, logo, team, played, won–lost, sets, points for all 10 rows in rank order; toggling "სრულად" reveals breakdown and ratio columns; `null` ratio/penalty render `—`; row tap navigates to `/team/:id`.
- [ ] **Step 2–4:** FAIL → implement (cross table in its own scroll container with sticky first column) → PASS.
- [ ] **Step 5:** Commit `feat(app): standings`.

### Task 14: Teams, team, players, player

**Files:** Create `app/src/screens/{Teams,Team,Players,Player}.tsx`; Test `app/src/screens/Team.test.tsx`, `app/src/screens/Players.test.tsx`

- [ ] **Step 1: Failing tests** — Team screen with the Task 4 data shows 14 roster rows, `—` for missing number/height/position, coach "Khomeriki Eduard · Head Coach", three history entries, and that team's matches; Players screen filters by a case-insensitive name search and by position, and shows each player's team; a player with no stat tables shows only the info block.
- [ ] **Step 2–4:** FAIL → implement (Teams: logo grid. Team: tabs შემადგენლობა / თამაშები / ისტორია; history entries link to that competition when its id is known. Player: header with photo fallback, info list, stat tables) → PASS.
- [ ] **Step 5:** Commit `feat(app): teams and players`.

### Task 15: Live polling

**Files:** Create `app/src/hooks/useLivePolling.ts`, `app/src/lib/liveWindow.ts`; Modify `Home.tsx`, `Matches.tsx`, `MatchDetail.tsx`; Test `app/src/lib/liveWindow.test.ts`, `app/src/hooks/useLivePolling.test.tsx`

**Interfaces:** Produces `shouldPoll(matches: Match[], now: string): boolean` — true if any match is `live`, or is `scheduled` with start time between 15 minutes ahead and 3.5 hours ago; `useLivePolling(competition)` merges `LiveMatch[]` over the matches query every 15 s while `shouldPoll` and `document.visibilityState === 'visible'`, and refetches matches + standings when a live match disappears from the feed.

- [ ] **Step 1: Failing tests** — `shouldPoll` boundaries (16 min ahead false, 14 min true, started 3 h ago with no result true, 4 h ago false, archive competition always false); hook does not poll when the tab is hidden; with fake timers, a live payload updates the rendered score without a reload.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(app): live polling`.

### Task 16: PWA and offline

**Files:** Modify `app/vite.config.ts`, `app/index.html`; Create `app/public/icons/{icon-192,icon-512,maskable-512}.png`, `app/src/components/OfflineBadge.tsx`; Test `app/src/components/OfflineBadge.test.tsx`

- [ ] **Step 1:** Configure `vite-plugin-pwa`: manifest name `ფრენბურთის ლიგა`, short name `ფრენბურთი`, `display: standalone`, theme/background `#0b0f14`, `start_url` and `scope` = Vite `base`. Workbox runtime caching: Worker `/api/*` and `archive/*` → `StaleWhileRevalidate` (200 entries, 7 days); `images.dataproject.com` → `CacheFirst` (30 days). Icons: an original volleyball mark on the accent colour, not the federation logo.
- [ ] **Step 2:** Failing test: `OfflineBadge` appears on the `offline` event and disappears on `online`. Implement → PASS.
- [ ] **Step 3:** Verify: `npm run build -w app && npm run preview -w app`; in Chrome DevTools → Application: manifest valid and installable; load Home and Standings, switch DevTools to Offline, reload → both screens still render with the offline badge.
- [ ] **Step 4:** Commit `feat(app): installable PWA with offline cache`.

### Task 17: GitLab CI, Pages deploy, user guide

**Files:** Create `.gitlab-ci.yml`; Modify `README.md`, `worker/wrangler.toml`, `app/vite.config.ts`

- [ ] **Step 1:** `.gitlab-ci.yml` (image `node:20`): stage `test` → `npm ci && npm test --workspaces`; stage `deploy` on the default branch → job `worker` (`npx wrangler deploy` using CI variables `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`; skipped when the token is unset) and job `pages` (`npm run archive`, `npm run build -w app` with `VITE_API_BASE` and `VITE_BASE=/$CI_PROJECT_NAME/`, publish `app/dist` as `public`). Add a scheduled-pipeline note: a weekly schedule refreshes the archive.
- [ ] **Step 2:** `vite.config.ts` reads `base` from `VITE_BASE` (default `/`).
- [ ] **Step 3:** Finish `README.md` in Georgian, step by step: create the GitLab project and push; set the three CI variables (how to create a Cloudflare API token with the "Edit Cloudflare Workers" template); after the first pipeline, set `APP_ORIGIN` in `wrangler.toml` to the Pages origin and push again; open the Pages URL on the phone and add to home screen (iOS Safari: Share → Add to Home Screen; Android Chrome: menu → Install app); how a new season appears on its own and how to use `OVERRIDES` if its gender/season is misread.
- [ ] **Step 4:** Verify locally: `npm ci && npm test --workspaces` all green; `VITE_BASE=/x/ npm run build -w app` succeeds and `app/dist/index.html` references `/x/` assets.
- [ ] **Step 5: USER ACTION.** Ask the user to create the GitLab project, add the remote, set the CI variables and push; then confirm the Pages URL loads on the phone, set `APP_ORIGIN`, and redeploy.
- [ ] **Step 6:** Commit `ci: gitlab pages and worker deploy`.
