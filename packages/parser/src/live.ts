import type { LiveMatch } from './types';

/**
 * The upstream live page is an empty shell that SignalR fills in the browser, so its HTML carries
 * no scores. Live state is derived from the matches list instead (see worker live route).
 */
export function parseLive(_html: string): LiveMatch[] {
  return [];
}
