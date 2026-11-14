import type { ReactNode } from 'react';
import type { ResourceState } from '../hooks/data';
import { ErrorState, Loading, StaleNotice } from './Status';

/** Loading / error / stale handling shared by every screen: data on screen always wins over an error. */
export function Page<T>({ state, children }: { state: ResourceState<T>; children: (data: T) => ReactNode }) {
  if (state.data === undefined) {
    return state.isError ? <ErrorState onRetry={state.refetch} /> : <Loading />;
  }
  return (
    <>
      <StaleNotice stale={state.stale} fetchedAt={state.fetchedAt} />
      {children(state.data)}
    </>
  );
}
