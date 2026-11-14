import { Hono } from 'hono';

type Env = { APP_ORIGIN: string };

const UPSTREAM = 'https://gnvf-web.dataproject.com';
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

const app = new Hono<{ Bindings: Env }>();

// Temporary go/no-go probe: can a Worker read the federation site at all?
app.get('/api/probe', async (c) => {
  const res = await fetch(`${UPSTREAM}/CompetitionHome.aspx?ID=15`, { headers: { 'User-Agent': UA } });
  const body = await res.text();
  const teams = new Set([...body.matchAll(/TeamID=(\d+)/g)].map((m) => m[1])).size;
  return c.json({ ok: res.ok && teams > 0, status: res.status, bytes: body.length, teams });
});

export default app;
