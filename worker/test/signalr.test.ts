import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { hubScores } from '../src/signalr';

const payload = readFileSync(
  fileURLToPath(new URL('../../packages/parser/fixtures/hub-386-387-394.json', import.meta.url)),
  'utf8',
);

function fakeHub(sendBody: string = payload, failOn?: string) {
  const calls: { step: string; url: string; body: string | null }[] = [];
  const fetchFn = async (input: string, init?: { method?: string; body?: URLSearchParams }) => {
    const url = new URL(input);
    const step = url.pathname.split('/').pop()!;
    calls.push({ step, url: input, body: init?.body ? init.body.get('data') : null });
    if (step === failOn) return new Response('nope', { status: 500 });
    if (step === 'negotiate') return Response.json({ ConnectionToken: 'tok/en+1' });
    if (step === 'connect') return Response.json({ C: 's-0', S: 1, M: [] });
    if (step === 'start') return Response.json({ Response: 'started' });
    if (step === 'send') return new Response(sendBody);
    return new Response('{}');
  };
  return { calls, fetchFn };
}

describe('hubScores', () => {
  it('asks the hub for all ids in one call and returns their scores', async () => {
    const { calls, fetchFn } = fakeHub();
    const scores = await hubScores([386, 387, 394], fetchFn);
    expect(scores.map((s) => [s.matchId, s.status])).toEqual([[386, 'finished'], [387, 'finished'], [394, 'scheduled']]);
    expect(calls.map((c) => c.step).slice(0, 4)).toEqual(['negotiate', 'connect', 'start', 'send']);
    expect(JSON.parse(calls[3].body!)).toMatchObject({
      H: 'signalrlivehubfederations', M: 'getLiveScoreListData_From_ES', A: ['386;387;394', 'gnvf'],
    });
    expect(calls[3].url).toContain(`connectionToken=${encodeURIComponent('tok/en+1')}`);
  });

  it('does not contact the hub for an empty id list', async () => {
    const { calls, fetchFn } = fakeHub();
    expect(await hubScores([], fetchFn)).toEqual([]);
    expect(calls).toEqual([]);
  });

  it.each(['negotiate', 'connect', 'send'])('throws when the %s step fails', async (step) => {
    const { fetchFn } = fakeHub(payload, step);
    await expect(hubScores([386], fetchFn)).rejects.toThrow();
  });

  it('throws when the hub reports an invocation error', async () => {
    const { fetchFn } = fakeHub(JSON.stringify({ I: '1', E: 'There was an error invoking Hub method' }));
    await expect(hubScores([386], fetchFn)).rejects.toThrow('hub');
  });
});
