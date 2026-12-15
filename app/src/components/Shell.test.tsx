import { fireEvent, screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { competition } from '../lib/fixtures';
import { renderApp } from '../lib/render';
import { CompetitionProvider, useCompetition } from '../state/competition';
import { Shell } from './Shell';

const all = [
  competition({ id: 16, gender: 'women' }),
  competition({ id: 12, season: '2025/26', status: 'archive', phases: [{ pid: 15, name: 'Phase 1' }, { pid: 19, name: 'Semi Finals' }] }),
];

function Probe() {
  const { competition: c } = useCompetition();
  seen.push(c.id);
  return <p>screen for {c.id}</p>;
}
const seen: number[] = [];

function renderShell(route = '/?c=12') {
  seen.length = 0;
  return renderApp(
    <CompetitionProvider all={all}>
      <Routes>
        <Route element={<Shell />}>
          <Route path="*" element={<Probe />} />
        </Route>
      </Routes>
    </CompetitionProvider>,
    route,
  );
}

describe('Shell', () => {
  it('renders the screen, the five navigation entries and the source credit without React errors', () => {
    // Browsers may return a value from scrollTo; an effect must not hand that to React as a cleanup.
    vi.stubGlobal('scrollTo', () => ({ then: () => undefined }));
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { unmount } = renderShell();
    expect(screen.getByText('screen for 12')).toBeInTheDocument();
    expect(screen.getAllByRole('link').filter((a) => a.classList.contains('nav-item'))).toHaveLength(5);
    expect(screen.getByRole('link', { name: 'მონაცემები: GNVF / Data Project' })).toHaveAttribute(
      'href', 'https://gnvf-web.dataproject.com/CompetitionHome.aspx?ID=12',
    );
    unmount();
    expect(errors).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    errors.mockRestore();
  });

  it('offers the phases of a multi-phase competition, but not on team and player screens', () => {
    vi.stubGlobal('scrollTo', () => undefined);
    const a = renderShell('/matches?c=12');
    expect(screen.getAllByRole('tab').map((el) => el.textContent)).toEqual(['Phase 1', 'Semi Finals']);
    expect(screen.getByRole('tab', { name: 'Phase 1' })).toHaveAttribute('aria-selected', 'true');
    a.unmount();
    renderShell('/team/66?c=12');
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('opens a link in the competition it belongs to and never renders the screen for another one', () => {
    vi.stubGlobal('scrollTo', () => undefined);
    renderShell('/team/66?c=12'); // the default would be 16
    expect(screen.getByText('screen for 12')).toBeInTheDocument();
    expect(seen.every((id) => id === 12)).toBe(true);
    expect(screen.getByRole('button', { name: /2025\/26/ })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('ignores a competition id it does not know', () => {
    vi.stubGlobal('scrollTo', () => undefined);
    renderShell('/team/66?c=999');
    expect(screen.getByText('screen for 16')).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('switches between the dark and the light background and remembers the pick', () => {
    vi.stubGlobal('scrollTo', () => undefined);
    const a = renderShell('/?c=16');
    expect(document.documentElement.dataset.theme).toBe('dark'); // the phone's setting until picked
    expect(localStorage.getItem('gnvf.theme')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'ნათელი ფონი' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('gnvf.theme')).toBe('light');
    fireEvent.click(screen.getByRole('button', { name: 'მუქი ფონი' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    a.unmount();
    // The next opening starts with what was picked.
    renderShell('/?c=16');
    expect(screen.getByRole('button', { name: 'ნათელი ფონი' })).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe('dark');
    delete document.documentElement.dataset.theme;
    vi.unstubAllGlobals();
  });
});
