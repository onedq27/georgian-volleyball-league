import { fireEvent, screen, waitFor } from '@testing-library/react';
import { TeamLogo } from '../components/TeamLogo';
import { competition, team } from '../lib/fixtures';
import { renderApp } from '../lib/render';
import { TeamView } from '../screens/Team';
import { CompetitionProvider } from '../state/competition';
import { teamPhoto } from './clubImages';

const images = {
  logos: { batumi: 'https://img.test/old-batumi.jpg', dedoflistskaro: 'https://img.test/old-dedo.jpg' },
  photos: { 'batumi|men': { url: 'https://img.test/photo-batumi.jpg', season: '2025/26' } },
};

function serve(routes: Record<string, unknown>) {
  vi.stubGlobal('fetch', async (url: string) => {
    const hit = Object.entries(routes).find(([k]) => String(url).endsWith(k));
    return hit ? Response.json(hit[1]) : new Response('{}', { status: 404 });
  });
}
afterEach(() => vi.unstubAllGlobals());

describe('TeamLogo with images from earlier seasons', () => {
  it('uses the club logo of an earlier season when this season has none', async () => {
    serve({ 'archive/club-images.json': images });
    renderApp(<TeamLogo team={team(66, 'Batumi M')} />);
    fireEvent.error(screen.getByRole('img')); // this season's logo does not exist
    await waitFor(() => expect(screen.getByRole('img')).toHaveAttribute('src', 'https://img.test/old-batumi.jpg'));
  });

  it('shows the earlier logo in a new image that loads at once, not in the broken one with a new address', async () => {
    serve({ 'archive/club-images.json': images });
    renderApp(<TeamLogo team={team(66, 'Batumi M')} />);
    const broken = screen.getByRole('img');
    expect(broken).not.toHaveAttribute('loading');
    fireEvent.error(broken);
    await waitFor(() => expect(screen.getByRole('img')).toHaveAttribute('src', 'https://img.test/old-batumi.jpg'));
    expect(screen.getByRole('img')).not.toBe(broken);
    expect(screen.getByRole('img')).not.toHaveAttribute('loading');
  });

  it('uses it directly for a team without any logo address, and matches a slightly different spelling', async () => {
    serve({ 'archive/club-images.json': images });
    renderApp(<TeamLogo team={{ name: 'Dedoflitskaro M', logoUrl: null }} />);
    await waitFor(() => expect(screen.getByRole('img')).toHaveAttribute('src', 'https://img.test/old-dedo.jpg'));
  });

  it('falls back to the bundled map when the archive has none, and to initials when the old logo fails too', async () => {
    serve({ '/club-images.json': images });
    renderApp(<TeamLogo team={team(66, 'Batumi M')} />);
    fireEvent.error(screen.getByRole('img'));
    await waitFor(() => expect(screen.getByRole('img')).toHaveAttribute('src', 'https://img.test/old-batumi.jpg'));
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByText('BM')).toBeInTheDocument();
  });

  it('shows initials for a club that never had a logo, and never borrows one for a player photo', async () => {
    serve({ 'archive/club-images.json': images });
    const a = renderApp(<TeamLogo team={team(73, 'Thor M')} />);
    fireEvent.error(screen.getByRole('img'));
    expect(await screen.findByText('TM')).toBeInTheDocument();
    a.unmount();
    renderApp(<TeamLogo team={{ name: 'Batumi M', logoUrl: null }} club={false} />);
    expect(screen.getByText('BM')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});

describe('teamPhoto', () => {
  it('finds the photo of the club for the team gender', () => {
    expect(teamPhoto(images, 'Batumi M', 'men')).toEqual({ url: 'https://img.test/photo-batumi.jpg', season: '2025/26' });
    expect(teamPhoto(images, 'Batumi W', 'men')).toBeNull(); // the name says women
    expect(teamPhoto(images, 'Batumi Volleyball Club', 'men')).toMatchObject({ season: '2025/26' });
    expect(teamPhoto(images, 'Batumi Volleyball Club', 'unknown')).toBeNull();
    expect(teamPhoto(undefined, 'Batumi M', 'men')).toBeNull();
  });
});

describe('TeamView photo', () => {
  const data = { id: 66, name: 'Batumi M', logoUrl: null, roster: [], coaches: [], history: [] };
  const wrap = (ui: React.ReactElement) => <CompetitionProvider all={[competition()]}>{ui}</CompetitionProvider>;

  it('shows the team photo and says which season it is from when it is not this one', () => {
    renderApp(wrap(<TeamView team={data} matches={[]} photo={{ url: 'https://img.test/photo-batumi.jpg', season: '2025/26' }} />));
    expect(screen.getByRole('img', { name: 'Batumi M' })).toHaveAttribute('src', 'https://img.test/photo-batumi.jpg');
    expect(screen.getByText('ფოტო: 2025/26 სეზონი')).toBeInTheDocument();
  });

  it('shows no caption for a photo of the current season and removes a photo that fails to load', () => {
    renderApp(wrap(<TeamView team={data} matches={[]} photo={{ url: 'https://img.test/p.jpg', season: '2026/27' }} season="2026/27" />));
    expect(screen.queryByText(/ფოტო:/)).not.toBeInTheDocument();
    fireEvent.error(screen.getByRole('img', { name: 'Batumi M' }));
    expect(screen.queryByRole('img', { name: 'Batumi M' })).not.toBeInTheDocument();
  });
});
