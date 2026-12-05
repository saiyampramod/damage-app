/**
 * Demo or live. With no `EXPO_PUBLIC_API_URL` the app runs on its example data exactly as it
 * always has (the web build preview depends on that). With one, it signs in and every screen
 * reads and writes that server (`api.ts`, `session.ts`, `sync.ts`).
 *
 * `EXPO_PUBLIC_API_URL=same-origin` is for the web build the website serves itself (bill-split's
 * `public/app`, at /app): the app talks to the address it was opened from, so there's no CORS and
 * the website's own sign-in cookie can carry over (`session.ts`). It only means something on the
 * web; a phone build needs a real address, and with `same-origin` it stays in demo mode.
 *
 * Expo writes `EXPO_PUBLIC_*` values into the bundle when it builds, so this has to read
 * `process.env.EXPO_PUBLIC_API_URL` spelled out in full, never through a variable. Metro's
 * cache doesn't notice the value changing: switch modes with `--clear`.
 */
import { Platform } from 'react-native';

const RAW = (process.env.EXPO_PUBLIC_API_URL ?? '').trim();

/** The web build served by the Damage server itself: requests go to the page's own address. */
export const SAME_ORIGIN = RAW === 'same-origin' && Platform.OS === 'web';

if (RAW === 'same-origin' && Platform.OS !== 'web') {
  console.warn('EXPO_PUBLIC_API_URL=same-origin only works on the web. This build runs on example data.');
}

/**
 * Where requests go. Empty on the same-origin web build: a path like `/api/v1/me` then goes to
 * the address the page came from.
 */
export const API_URL = RAW === 'same-origin' ? '' : RAW.replace(/\/+$/, '');

/** True when the app talks to a real server. */
export const LIVE = SAME_ORIGIN || API_URL.length > 0;

/**
 * The server's own address, for links that leave the app (a bill's guest link). The page's
 * address on the same-origin web build, the API's elsewhere; empty in demo mode.
 */
export function serverOrigin(): string {
  if (SAME_ORIGIN) return typeof window !== 'undefined' ? window.location.origin : '';
  return API_URL;
}
