import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import { EmptyState, ErrorState, Loading } from './components/Status';
import { Home } from './screens/Home';
import { MatchDetail } from './screens/MatchDetail';
import { Matches } from './screens/Matches';
import { Player } from './screens/Player';
import { Players } from './screens/Players';
import { Standings } from './screens/Standings';
import { Team } from './screens/Team';
import { Teams } from './screens/Teams';
import { CompetitionProvider, useCompetitionsQuery } from './state/competition';
import { t } from './strings';

const queryClient = new QueryClient({
  defaultOptions: {
    // Keep showing what we have while refreshing; the service worker answers when offline.
    queries: { retry: 1, refetchOnWindowFocus: true, networkMode: 'offlineFirst', gcTime: 24 * 3_600_000 },
  },
});

function Root() {
  const competitions = useCompetitionsQuery();
  if (competitions.isLoading) return <div className="boot"><h1>{t.appName}</h1><Loading /></div>;
  if (!competitions.data) return <div className="boot"><h1>{t.appName}</h1><ErrorState onRetry={() => void competitions.refetch()} /></div>;
  if (competitions.data.length === 0) return <div className="boot"><h1>{t.appName}</h1><EmptyState /></div>;
  return (
    <CompetitionProvider all={competitions.data}>
      <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route element={<Shell />}>
            <Route path="/" element={<Home />} />
            <Route path="/matches" element={<Matches />} />
            <Route path="/match/:mId" element={<MatchDetail />} />
            <Route path="/standings" element={<Standings />} />
            <Route path="/teams" element={<Teams />} />
            <Route path="/team/:teamId" element={<Team />} />
            <Route path="/players" element={<Players />} />
            <Route path="/player/:teamId/:playerId" element={<Player />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </HashRouter>
    </CompetitionProvider>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Root />
    </QueryClientProvider>
  );
}
