import { createApp } from './app';
import { cacheApiStore } from './cache';
import { hubPoints, hubScores } from './signalr';
import { fetchPage } from './upstream';

interface RateLimiter { limit(options: { key: string }): Promise<{ success: boolean }> }
interface Env { APP_ORIGIN: string; RATE_LIMITER?: RateLimiter }

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Response | Promise<Response> {
    const app = createApp({
      fetchPage,
      store: cacheApiStore((caches as unknown as { default: Cache }).default),
      now: () => Date.now(),
      defer: (work) => ctx.waitUntil(work),
      appOrigin: env.APP_ORIGIN,
      liveScores: (ids) => hubScores(ids),
      setPoints: (mId, set) => hubPoints(mId, set),
      rateLimit: async (key) => (env.RATE_LIMITER ? (await env.RATE_LIMITER.limit({ key })).success : true),
    });
    return app.fetch(request, env, ctx);
  },
};
