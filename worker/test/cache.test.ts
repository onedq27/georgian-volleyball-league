import { describe, expect, it } from 'vitest';
import { cached, memoryStore } from '../src/cache';

function setup() {
  let clock = 1_000_000;
  let loads = 0;
  let fail = false;
  let value = 'a';
  const store = memoryStore();
  const run = (ttl: number | ((d: string) => number) = 30) =>
    cached<string>({ store, now: () => clock }, 'k', ttl, async () => {
      loads++;
      if (fail) throw new Error('down');
      return value;
    });
  return {
    run,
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
});
