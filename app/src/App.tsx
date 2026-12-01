import { QueryClient, QueryClientProvider, useIsRestoring } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useState } from 'react';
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
import { KEEP_MS, createPersister, shouldSave } from './state/persist';
import { t } from './strings';

export const makeQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      // Keep showing what we have while refreshing; the service worker answers when offline.
      queries: { retry: 1, refetchOnWindowFocus: true, networkMode: 'offlineFirst', gcTime: KEEP_MS },
    },
  });
const queryClient = makeQueryClient();

function Root() {
  const competitions = useCompetitionsQuery();
  // Saved data is being read back: nothing is loading yet, but nothing has failed either.
  const restoring = useIsRestoring();
  if (competitions.isLoading || (restoring && !competitions.data)) return <div className="boot"><h1>{t.appName}</h1><Loading /></div>;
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

/**
 * What was on screen last time is saved in the browser and shown at once on the next opening,
 * while fresh data is requested as usual (see `shouldSave` for what is never saved).
 */
export function App({ client = queryClient }: { client?: QueryClient }) {
  const [persister] = useState(createPersister);
  if (!persister) {
    return (
      <QueryClientProvider client={client}>
        <Root />
      </QueryClientProvider>
    );
  }
  return (
    <PersistQueryClientProvider
      client={client}
      persistOptions={{ persister, maxAge: KEEP_MS, buster: __BUILD_ID__, dehydrateOptions: { shouldDehydrateQuery: shouldSave } }}
    >
      <Root />
    </PersistQueryClientProvider>
  );
}
