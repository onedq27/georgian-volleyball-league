import { describe, expect, it } from 'vitest';
import { cached, cacheCtx, memoryStore, type Store } from '../src/cache';

function setup(opts: { store?: Store } = {}) {
  let clock = 1_000_000;
  let loads = 0;
  let fail = false;
  let value = 'a';
  const store: Store = opts.store ?? memoryStore();
  const deferred: Promise<unknown>[] = [];
  const ctx = cacheCtx(store, () => clock, (work) => void deferred.push(work));
  const run = (
    ttl: number | ((d: string) => number) = 30,
    options?: { reject?: (next: string, prev: string) => boolean; staleFor?: number },
  ) =>
    cached<string>(ctx, 'k', ttl, async () => {
      loads++;
      if (fail) throw new Error('down');
      return value;
    }, options);
  return {
    run,
    /** Lets the reloads that were left running after the answer finish. */
    settle: async () => { await Promise.all(deferred.splice(0)); },
    deferredCount: () => deferred.length,
    store,
    now: () => clock,
    loads: () => loads,
    advance: (s: number) => (clock += s * 1000),
    setFail: (f: boolean) => (fail = f),
    setValue: (v: string) => (value = v),
  };
}

describe('cached', () => {
  it('loads once and serves the fresh copy within the ttl', async () => {
    const t = setup();
    const first = await t.run();
    t.advance(29);
    const second = await t.run();
    expect(t.loads()).toBe(1);
    expect(second).toEqual({ data: 'a', fetchedAt: first.fetchedAt, stale: false });
  });

  it('reloads after the ttl has passed', async () => {
    const t = setup();
    const first = await t.run();
    t.advance(31);
    t.setValue('b');
    const second = await t.run();
    expect(t.loads()).toBe(2);
    expect(second.data).toBe('b');
    expect(second.stale).toBe(false);
    expect(second.fetchedAt).not.toBe(first.fetchedAt);
  });

  it('serves the last good copy marked stale when the reload fails', async () => {
    const t = setup();
    const first = await t.run();
    t.advance(120);
    t.setFail(true);
    const second = await t.run();
    expect(second).toEqual({ data: 'a', fetchedAt: first.fetchedAt, stale: true });
  });

  it('rejects when loading fails and nothing was ever cached', async () => {
    const t = setup();
    t.setFail(true);
    await expect(t.run()).rejects.toThrow('down');
  });

  it('shares one load between concurrent callers', async () => {
    const t = setup();
    const [a, b] = await Promise.all([t.run(), t.run()]);
    expect(t.loads()).toBe(1);
    expect(a).toEqual(b);
  });

  it('lets the ttl depend on the cached data', async () => {
    const t = setup();
    await t.run((d) => (d === 'a' ? 1000 : 1));
    t.advance(500);
    await t.run((d) => (d === 'a' ? 1000 : 1));
    expect(t.loads()).toBe(1);
  });

  it('does not retry a failing upstream for a minute, serving the stale copy meanwhile', async () => {
    const t = setup();
    await t.run();
    t.advance(120);
    t.setFail(true);
    await t.run();
    expect(t.loads()).toBe(2);
    t.advance(30);
    expect((await t.run()).stale).toBe(true);
    expect(t.loads()).toBe(2);
    t.advance(31);
    await t.run();
    expect(t.loads()).toBe(3);
  });

  it('remembers a failure with nothing cached for 30 seconds instead of hammering upstream', async () => {
    const t = setup();
    t.setFail(true);
    await expect(t.run()).rejects.toThrow();
    await expect(t.run()).rejects.toThrow();
    expect(t.loads()).toBe(1);
    t.advance(31);
    t.setFail(false);
    expect((await t.run()).data).toBe('a');
  });

  it('keeps the good copy when the reload yields something the caller rejects', async () => {
    const t = setup();
    const reject = (next: string, prev: string) => next === '' && prev !== '';
    const first = await t.run(30, { reject });
    t.advance(60);
    t.setValue('');
    expect(await t.run(30, { reject })).toEqual({ data: 'a', fetchedAt: first.fetchedAt, stale: true });
  });

  it('still answers when the cache cannot be written', async () => {
    const broken: Store = { get: async () => null, put: async () => { throw new Error('cache full'); } };
    const t = setup({ store: broken });
    expect((await t.run()).data).toBe('a');
  });

  it('does not share an in-flight load between two requests (contexts)', async () => {
    const store = memoryStore();
    let loads = 0;
    const load = async () => { loads++; return 'x'; };
    await Promise.all([
      cached(cacheCtx(store, () => 1), 'k', 30, load),
      cached(cacheCtx(store, () => 1), 'k', 30, load),
    ]);
    expect(loads).toBe(2);
  });
});

describe('cached with staleFor (answer at once, reload afterwards)', () => {
  it('answers with the expired copy at once and reloads it after the answer', async () => {
    const t = setup();
    const first = await t.run(30, { staleFor: 600 });
    t.advance(31);
    t.setValue('b');
    const second = await t.run(30, { staleFor: 600 });
    expect(second).toEqual({ data: 'a', fetchedAt: first.fetchedAt, stale: false });
    expect(t.deferredCount()).toBe(1);
    await t.settle();
    expect(t.loads()).toBe(2);
    const third = await t.run(30, { staleFor: 600 });
    expect(third.data).toBe('b');
    expect(t.loads()).toBe(2);
  });

  it('starts one reload however often the expired copy is asked for in one request', async () => {
    const t = setup();
    await t.run(30, { staleFor: 600 });
    t.advance(31);
    await t.run(30, { staleFor: 600 });
    await t.run(30, { staleFor: 600 });
    await t.settle();
    expect(t.loads()).toBe(2);
  });

  it('waits for the reload when the copy is older than the allowance', async () => {
    const t = setup();
    await t.run(30, { staleFor: 600 });
    t.advance(631);
    t.setValue('b');
    const second = await t.run(30, { staleFor: 600 });
    expect(second.data).toBe('b');
    expect(t.deferredCount()).toBe(0);
  });

  it('waits for the first load when nothing is cached', async () => {
    const t = setup();
    expect((await t.run(30, { staleFor: 600 })).data).toBe('a');
    expect(t.deferredCount()).toBe(0);
  });

  it('keeps the copy when the later reload fails, and leaves upstream alone for a minute', async () => {
    const t = setup();
    await t.run(30, { staleFor: 600 });
    t.advance(31);
    t.setFail(true);
    expect((await t.run(30, { staleFor: 600 })).stale).toBe(false);
    await t.settle();
    expect(t.loads()).toBe(2);
    t.advance(10);
    const after = await t.run(30, { staleFor: 600 });
    expect(after).toMatchObject({ data: 'a', stale: true });
    expect(t.loads()).toBe(2);
    expect(t.deferredCount()).toBe(0);
  });

  it('without staleFor still waits for the reload', async () => {
    const t = setup();
    await t.run();
    t.advance(31);
    t.setValue('b');
    expect((await t.run()).data).toBe('b');
    expect(t.deferredCount()).toBe(0);
  });
});
