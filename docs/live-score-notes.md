# Live score — how it works

Investigated 2026-11-14.

## Source

The federation site's `LiveScore.aspx` is an empty shell; scores are pushed to the browser by a
SignalR 2 hub:

- Hub URL: `https://dataprojectservicesignalr.azurewebsites.net/signalr`
- Hub name: `signalRLiveHubFederations`
- Server method: `getLiveScoreListData_From_ES(matchIds, federationCode)`
  - `matchIds`: match ids joined with `;` (e.g. `"386;387"`). A comma-separated list returns one
    all-zero placeholder row; `|` makes the hub return an error.
  - `federationCode`: `"gnvf"` (first part of the site host name).
- Client push methods (not used by us): `updateMatchSetData_ES`, `updateMatchScoreData_ES`,
  `updateMatchAllSetData_ES`.

## Reading it without a socket

A hub method can be invoked over plain HTTP with the long-polling transport. Four requests:

1. `GET  /negotiate?clientProtocol=2.1&connectionData=[{"name":"signalrlivehubfederations"}]` → `ConnectionToken`
2. `GET  /connect?transport=longPolling&clientProtocol=2.1&connectionToken=…&connectionData=…`
3. `GET  /start?…`
4. `POST /send?…` with form field `data={"H":"signalrlivehubfederations","M":"getLiveScoreListData_From_ES","A":["386;387","gnvf"],"I":1}`

The response to `send` carries the result directly (`{"R":[…],"I":"1"}`), about 160 ms. Each row has
`ChampionshipMatchID`, `Status` (0 not started, 1 in progress — inferred, 2 finished), `WonSetHome`,
`WonSetGuest`, `Set1Home` … `Set5Guest`, `GoldenSet*`, `MatchDateTime`. A captured answer is in
`packages/parser/fixtures/hub-386-387-394.json`.

Implemented in `worker/src/signalr.ts` (`hubScores`) and `packages/parser/src/live.ts`
(`parseHubScores`).

## What the Worker does (`GET /api/c/:id/live`, 20 s cache shared by all users)

1. Reads the matches list and picks matches that may be under way: a partial score, or a start
   time between 10 minutes ahead and 4 hours ago (matches with a date but no time: all day).
2. No such match → empty answer, the hub is not contacted.
3. Otherwise one hub call for all of them. If the hub fails, each match page
   (`MatchStatistics.aspx`) is read instead — it shows set scores but only as fresh as the page.
4. Matches still reported as not started are left out; finished ones are kept so the app can
   show the final score at once.

## Still to verify during a real live match

Only finished and not-started matches existed when this was built, so check on a match day:

- [ ] `Status` is `1` while a match is being played (the code also treats any set points or won
      sets as "live", so a different value would still work).
- [ ] The running set's points change between two calls 20 s apart.
- [ ] The federation actually enters points live (if they only enter the final result, the app
      will show the match as started only once the result is in).
- [ ] A fifth set and a golden set appear as expected.
