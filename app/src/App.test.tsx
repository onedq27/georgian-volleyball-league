import { render, screen, waitFor } from '@testing-library/react';
import { App, makeQueryClient } from './App';
import { competition, match } from './lib/fixtures';
import { STORAGE_KEY } from './state/persist';

const list = [competition({ id: 15, name: 'High League Men 2026/27' })];
const env = (data: unknown) => ({ data, fetchedAt: new Date().toISOString(), stale: false });

/** A Worker that answers, or (when `down`) never does. */
function serve(down = false) {
  vi.stubGlobal('scrollTo', () => undefined);
  vi.stubGlobal('fetch', (url: string) => {
    const u = String(url);
    if (u.includes('archive/')) return Promise.resolve(new Response('{}', { status: 404 }));
    if (u.includes('club-images')) return Promise.resolve(Response.json({ logos: {}, photos: {} }));
    if (down) return new Promise<Response>(() => undefined);
    if (u.endsWith('/api/competitions')) return Promise.resolve(Response.json(env(list)));
    if (u.includes('/matches')) return Promise.resolve(Response.json(env([match({ id: 386, status: 'finished', homeSets: 3, awaySets: 1 })])));
    if (u.includes('/standings')) return Promise.resolve(Response.json(env({ phaseName: null, rows: [] })));
    return Promise.resolve(Response.json(env([])));
  });
}
afterEach(() => vi.unstubAllGlobals());

describe('App remembers what it showed last', () => {
  it('shows the last seen competition and matches at once on the next opening, before the network answers', async () => {
    serve();
    const first = render(<App client={makeQueryClient()} />);
    await screen.findAllByText('3');
    await waitFor(() => expect(localStorage.getItem(STORAGE_KEY) ?? '').toContain('/api/c/15/matches'), { timeout: 4000 });
    first.unmount();

    serve(true); // the Worker never answers now
    render(<App client={makeQueryClient()} />);
    expect((await screen.findAllByText('3')).length).toBeGreaterThan(0);
  });

  it('shows loading, not an error, on the very first opening while the network is slow', async () => {
    serve(true);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { container } = render(<App client={makeQueryClient()} />);
    await new Promise((r) => setTimeout(r, 50));
    expect(container.querySelector('.boot')).not.toBeNull();
    expect(screen.queryByRole('button')).not.toBeInTheDocument(); // no "retry" button: nothing has failed
    errors.mockRestore();
  });

  it('ignores saved data it cannot read', async () => {
    localStorage.setItem(STORAGE_KEY, '{broken');
    serve();
    render(<App client={makeQueryClient()} />);
    expect((await screen.findAllByText('3')).length).toBeGreaterThan(0);
  });
});
