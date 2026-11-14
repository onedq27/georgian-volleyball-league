import { describe, expect, it } from 'vitest';
import { cached, cacheCtx, memoryStore, type Store } from '../src/cache';

function setup(opts: { store?: Store } = {}) {
  let clock = 1_000_000;
  let loads = 0;
  let fail = false;
  let value = 'a';
  const store: Store = opts.store ?? memoryStore();
  const ctx = cacheCtx(store, () => clock);
  const run = (ttl: number | ((d: string) => number) = 30, options?: { reject?: (next: string, prev: string) => boolean }) =>
    cached<string>(ctx, 'k', ttl, async () => {
      loads++;
      if (fail) throw new Error('down');
      return value;
    }, options);
  return {
    run,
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
