import { parseHubPoints, parseHubScores, type LiveMatch, type SetScore } from '@gnvf/parser';

// The federation site's live page is fed by this SignalR 2 hub. A hub method can be invoked over
// plain HTTP (long-polling transport): negotiate → connect → start → send; the answer to `send`
// carries the result. See docs/live-score-notes.md.
const HUB_URL = 'https://dataprojectservicesignalr.azurewebsites.net/signalr';
const HUB = 'signalrlivehubfederations';
const FEDERATION = 'gnvf';
const HEADERS = { Origin: 'https://gnvf-web.dataproject.com', 'User-Agent': 'Mozilla/5.0' };

type FetchFn = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: URLSearchParams; signal?: AbortSignal },
) => Promise<Response>;

/** Invokes one hub method and returns the raw answer (`{ R: … }`). */
async function hubCall(method: string, args: unknown[], fetchFn: FetchFn): Promise<Record<string, unknown>> {
  const data = encodeURIComponent(JSON.stringify([{ name: HUB }]));
  const call = async (step: string, query: string, body?: URLSearchParams) => {
    const res = await fetchFn(`${HUB_URL}/${step}?${query}`, {
      method: body ? 'POST' : 'GET',
      headers: HEADERS,
      body,
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(`live hub ${step} answered ${res.status}`);
    return res.json() as Promise<Record<string, unknown>>;
  };

  const negotiated = await call('negotiate', `clientProtocol=2.1&connectionData=${data}`);
  const token = encodeURIComponent(String(negotiated.ConnectionToken));
  const query = `transport=longPolling&clientProtocol=2.1&connectionToken=${token}&connectionData=${data}`;
  await call('connect', query);
  await call('start', query);
  try {
    const answer = await call(
      'send',
      query,
      new URLSearchParams({
        data: JSON.stringify({ H: HUB, M: method, A: args, I: 1 }),
      }),
    );
    if (answer.E) throw new Error(`live hub error: ${String(answer.E)}`);
    return answer;
  } finally {
    // Tell the hub we are gone; nothing depends on the outcome.
    void call('abort', query, new URLSearchParams()).catch(() => undefined);
  }
}

export async function hubScores(ids: number[], fetchFn: FetchFn = fetch as unknown as FetchFn): Promise<LiveMatch[]> {
  if (ids.length === 0) return [];
  return parseHubScores(await hubCall('getLiveScoreListData_From_ES', [ids.join(';'), FEDERATION], fetchFn));
}

/** The score after every rally of one set (1–5). The hub wants numbers here, not strings. */
export async function hubPoints(matchId: number, set: number, fetchFn: FetchFn = fetch as unknown as FetchFn): Promise<SetScore[]> {
  return parseHubPoints(await hubCall('getPlayByPlayData', [matchId, set, FEDERATION, false], fetchFn));
}
