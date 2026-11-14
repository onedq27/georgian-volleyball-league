/**
 * Snapshots finished competitions to static JSON (app/public/archive) so the app can show old
 * seasons without asking the Worker. Files have the same shape the Worker returns.
 *
 * Not archived on purpose: single match pages and player pages (hundreds of requests per
 * season). The app asks the Worker for those when the archive has no file.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Competition, DiscoveryConfig, LiveMatch, TeamRef } from '@gnvf/parser';
import { createApp } from '../worker/src/app';
import { memoryStore } from '../worker/src/cache';
import { buildClubImages, type SeasonTeams } from './club-images';

export interface ArchiveOptions {
  outDir: string;
  fetchPage(url: string): Promise<string>;
  liveScores?(ids: number[]): Promise<LiveMatch[]>;
  /** Whether an image URL serves an image. When given, the club image map is written too. */
  imageExists?(url: string): Promise<boolean>;
  sleep(ms: number): Promise<void>;
  now(): number;
  config?: DiscoveryConfig;
  log?(line: string): void;
}

const GAP_MS = 300;

export async function buildArchive(opts: ArchiveOptions): Promise<{ competitions: number[]; written: string[] }> {
  const log = opts.log ?? (() => undefined);

  // One upstream request at a time, 300 ms apart, each retried once.
  let queue: Promise<unknown> = Promise.resolve();
  let first = true;
  const attempt = async (url: string) => {
    if (!first) await opts.sleep(GAP_MS);
    first = false;
    return opts.fetchPage(url);
  };
  const politeFetch = (url: string): Promise<string> => {
    const next = queue.then(() => attempt(url).catch(() => attempt(url)));
    queue = next.catch(() => undefined);
    return next;
  };

  const app = createApp({
    fetchPage: politeFetch,
    liveScores: opts.liveScores,
    store: memoryStore(),
    now: opts.now,
    appOrigin: '',
    rateLimit: async () => true,
    config: opts.config,
  });

  const written: string[] = [];
  const write = (file: string, body: unknown) => {
    const path = join(opts.outDir, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(body));
    written.push(file);
  };
  /** Fetches one API resource and stores it; a failing one is reported and skipped. */
  const save = async (id: number, name: string, path: string) => {
    const res = await app.request(path);
    if (res.status !== 200) {
      log(`skipped ${id}/${name} (${res.status})`);
      return;
    }
    write(`${id}/${name}.json`, await res.json());
  };

  mkdirSync(opts.outDir, { recursive: true });
  const listRes = await app.request('/api/competitions');
  if (listRes.status !== 200) throw new Error('could not read the competition list');
  const all = ((await listRes.json()) as { data: Competition[] }).data;
  const archived = all.filter((c) => c.status === 'archive');

  for (const c of archived) {
    log(`archiving ${c.id} ${c.name} ${c.season ?? ''}`);
    const pids = c.phases.length > 0 ? c.phases.map((p) => p.pid) : [0];
    for (const pid of pids) {
      const query = pid > 0 ? `?pid=${pid}` : '';
      await save(c.id, `matches-${pid}`, `/api/c/${c.id}/matches${query}`);
      await save(c.id, `standings-${pid}`, `/api/c/${c.id}/standings${query}`);
    }
    await save(c.id, 'teams', `/api/c/${c.id}/teams`);
    for (const teamId of c.teamIds) await save(c.id, `team-${teamId}`, `/api/c/${c.id}/team/${teamId}`);
    await save(c.id, 'players', `/api/c/${c.id}/players`);
  }

  write('index.json', archived);

  // Logos and team photos from every season, so a club keeps its picture when a new season
  // starts before the federation uploads images for it. `all` is ordered newest first.
  if (opts.imageExists) {
    const seasons: SeasonTeams[] = [];
    for (const c of all) {
      const res = await app.request(`/api/c/${c.id}/teams`);
      if (res.status !== 200) continue;
      seasons.push({ season: c.season, gender: c.gender, teams: ((await res.json()) as { data: TeamRef[] }).data });
    }
    write('club-images.json', await buildClubImages(seasons, opts.imageExists));
  }
  return { competitions: archived.map((c) => c.id), written };
}

// ---- command line ------------------------------------------------------------------------------

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { fetchPage } = await import('../worker/src/upstream');
  const { hubScores } = await import('../worker/src/signalr');
  const outDir = fileURLToPath(new URL('../app/public/archive', import.meta.url));
  rmSync(outDir, { recursive: true, force: true });
  const result = await buildArchive({
    outDir,
    fetchPage,
    liveScores: (ids) => hubScores(ids),
    imageExists: async (url) => {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15_000) });
      return res.ok && (res.headers.get('content-type') ?? '').startsWith('image/');
    },
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
    log: (line) => console.log(line),
  });
  console.log(`archived competitions: ${result.competitions.join(', ') || 'none'} (${result.written.length} files)`);
}
