import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { competition } from '../lib/fixtures';
import { renderApp } from '../lib/render';
import { CompetitionProvider } from '../state/competition';
import { Shell } from './Shell';

const all = [
  competition({ id: 12, season: '2025/26', status: 'archive', phases: [{ pid: 15, name: 'Phase 1' }, { pid: 19, name: 'Semi Finals' }] }),
];

function renderShell(route = '/') {
  return renderApp(
    <CompetitionProvider all={all}>
      <Routes>
        <Route element={<Shell />}>
          <Route path="*" element={<p>screen</p>} />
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
    expect(screen.getByText('screen')).toBeInTheDocument();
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
    const a = renderShell('/matches');
    expect(screen.getAllByRole('tab').map((el) => el.textContent)).toEqual(['Phase 1', 'Semi Finals']);
    expect(screen.getByRole('tab', { name: 'Phase 1' })).toHaveAttribute('aria-selected', 'true');
    a.unmount();
    renderShell('/team/66');
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
