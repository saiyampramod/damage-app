/**
 * Who's signed in (live mode). Sign-in is by a six-digit code sent to your email
 * (`sendCode`, then `verifyCode`); a new account then gives its name and UPI ID
 * (`finishProfile`). The two tokens live in `expo-secure-store`, never AsyncStorage, and the
 * account (name, email, UPI ID) beside them so the app opens signed in without the network.
 *
 * The web build the website serves at /app (`SAME_ORIGIN`) has two more things:
 * - someone already signed in on the website is signed in here too, with no second sign-in:
 *   with no tokens of its own, the app asks `/api/v1/me` with nothing but the website's cookie,
 *   and if that answers, the cookie is the session (`setCookieAuth` in api.ts);
 * - tokens from signing in here by code go in the browser's storage, so a reload keeps you in.
 * Signing out ends both: the tokens, and the website's own session.
 *
 * Demo mode has no session: `useSession()` always says signed in and nothing here runs.
 */
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { showToast } from '@/components/Toast';

import {
  api,
  clearTokens,
  currentTokens,
  onSessionEnded,
  saveTokens,
  setCookieAuth,
  setTokenStore,
  type TokenStore,
  type Tokens,
} from './api';
import { forgetPicks } from './lastPick';
import { LIVE, SAME_ORIGIN } from './mode';
import { clearRecurring } from './recurring';
import { clearSocial } from './social';
import { clearAll, setMe } from './store';
import type { WireMe } from './wire';

export type User = { id: string; name: string; email: string; upiId: string | null };

export type Session = {
  status: 'loading' | 'signedOut' | 'signedIn';
  user: User | null;
  /** A new account that hasn't given its name yet: the sign-in screen asks for it. */
  needsProfile: boolean;
};

const TOKENS_KEY = 'damage.tokens';
const USER_KEY = 'damage.user';

/**
 * Secure storage on a phone. The web has none: there the browser's own storage keeps the tokens
 * (only this site can read it), and if it can't be used (a private window, storage blocked) the
 * session lasts until the page closes.
 */
type Kv = {
  get(k: string): Promise<string | null>;
  set(k: string, v: string): Promise<void>;
  del(k: string): Promise<void>;
};

function memoryKv(): Kv {
  const m = new Map<string, string>();
  return {
    get: async (k) => m.get(k) ?? null,
    set: async (k, v) => {
      m.set(k, v);
    },
    del: async (k) => {
      m.delete(k);
    },
  };
}

function browserKv(): Kv {
  const mem = memoryKv();
  const ls = (): Storage | null => {
    try {
      return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
    } catch {
      return null;
    }
  };
  return {
    get: async (k) => {
      try {
        const v = ls()?.getItem(k);
        if (v != null) return v;
      } catch {
        // Blocked: what this page holds in memory is all there is.
      }
      return mem.get(k);
    },
    set: async (k, v) => {
      await mem.set(k, v);
      try {
        ls()?.setItem(k, v);
      } catch {
        // Full or blocked: kept in memory until the page closes.
      }
    },
    del: async (k) => {
      await mem.del(k);
      try {
        ls()?.removeItem(k);
      } catch {
        // Nothing to do.
      }
    },
  };
}

const kv: Kv =
  Platform.OS === 'web'
    ? browserKv()
    : {
        get: (k) => SecureStore.getItemAsync(k),
        set: (k, v) => SecureStore.setItemAsync(k, v),
        del: (k) => SecureStore.deleteItemAsync(k),
      };

function parse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

const tokenStore: TokenStore = {
  load: async () => parse<Tokens>(await kv.get(TOKENS_KEY)),
  save: (t) => kv.set(TOKENS_KEY, JSON.stringify(t)),
  clear: () => kv.del(TOKENS_KEY),
};

if (LIVE) setTokenStore(tokenStore);

let state: Session = LIVE
  ? { status: 'loading', user: null, needsProfile: false }
  : { status: 'signedIn', user: null, needsProfile: false };
const listeners = new Set<() => void>();

function set(next: Session) {
  state = next;
  listeners.forEach((l) => l());
}

export const getSession = (): Session => state;

/** Redraws when you sign in or out. */
export function useSession(): Session {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    getSession,
    getSession,
  );
}

const toUser = (u: WireMe | User): User => ({ id: u.id, name: u.name, email: u.email, upiId: u.upiId ?? null });

async function keepUser(user: User, needsProfile: boolean) {
  await kv.set(USER_KEY, JSON.stringify({ user, needsProfile }));
}

/** Your account changed (Profile, or the server said so): kept, and shown everywhere. */
export async function updateUser(u: WireMe | User) {
  const user = toUser(u);
  setMe({ name: user.name, upi: user.upiId });
  set({ ...state, user });
  await keepUser(user, state.needsProfile);
}

let loading: Promise<void> | null = null;

/** At start: signed in if this phone has a session, out if not. */
export function loadSession(): Promise<void> {
  if (!LIVE) return Promise.resolve();
  if (!loading) loading = load();
  return loading;
}

async function load() {
  try {
    const tokens = await currentTokens();
    const saved = parse<{ user: User; needsProfile: boolean }>(await kv.get(USER_KEY));
    if (!tokens?.refreshToken || !saved?.user) {
      if (SAME_ORIGIN && (await fromWebsite())) return;
      set({ status: 'signedOut', user: null, needsProfile: false });
      return;
    }
    setMe({ name: saved.user.name, upi: saved.user.upiId });
    set({ status: 'signedIn', user: saved.user, needsProfile: !!saved.needsProfile });
    // Bring the account up to date in the background; a failure here changes nothing.
    api
      .get<WireMe>('/api/v1/me')
      .then(updateUser)
      .catch(() => undefined);
  } catch {
    set({ status: 'signedOut', user: null, needsProfile: false });
  }
}

/**
 * The web build at /app: is this browser signed in on the website? Then that's who's here, on
 * the website's cookie, with no tokens. False when it isn't (or the server can't be reached).
 */
async function fromWebsite(): Promise<boolean> {
  try {
    // No Authorization header: the browser sends the website's cookie with it by itself.
    const me = await api.get<WireMe>('/api/v1/me', { auth: false, timeoutMs: 10_000 });
    if (!me?.id) return false;
    setCookieAuth(true);
    const user = toUser(me);
    setMe({ name: user.name, upi: user.upiId });
    set({ status: 'signedIn', user, needsProfile: false });
    return true;
  } catch {
    return false;
  }
}

/** Ends the website's own session in this browser (its sign-out takes a CSRF token first). */
async function endWebsiteSession() {
  try {
    const res = await fetch('/api/auth/csrf', { headers: { Accept: 'application/json' } });
    const { csrfToken } = (await res.json()) as { csrfToken?: string };
    if (!csrfToken) return;
    await fetch('/api/auth/signout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Auth-Return-Redirect': '1' },
      body: `csrfToken=${encodeURIComponent(csrfToken)}&callbackUrl=${encodeURIComponent('/app')}`,
    });
  } catch {
    // Can't reach it: the website session stays, and this page still signs out.
  }
}

/** Step one: email a code. */
export async function sendCode(email: string): Promise<{ ok: boolean; expiresInMinutes: number }> {
  return api.post('/api/v1/auth/code', { email: email.trim() }, { auth: false });
}

type Verified = Tokens & { user: WireMe; isNewUser: boolean };

/** Step two: the code from the email. Signs you in; a new account still needs its name. */
export async function verifyCode(email: string, code: string): Promise<{ isNewUser: boolean; user: User }> {
  const a = await api.post<Verified>('/api/v1/auth/verify', { email: email.trim(), code }, { auth: false });
  await saveTokens({
    accessToken: a.accessToken,
    accessTokenExpiresAt: a.accessTokenExpiresAt,
    refreshToken: a.refreshToken,
    refreshTokenExpiresAt: a.refreshTokenExpiresAt,
  });
  const user = toUser(a.user);
  await keepUser(user, a.isNewUser);
  // Tokens from here on, even if the website's cookie was the session until now.
  setCookieAuth(false);
  // Anything left from someone signed in before goes before the new person's bills arrive.
  forget();
  setMe({ name: user.name, upi: user.upiId });
  set({ status: 'signedIn', user, needsProfile: a.isNewUser });
  return { isNewUser: a.isNewUser, user };
}

/** A new account's name and UPI ID (optional). Then the app opens. */
export async function finishProfile(name: string, upi: string) {
  const me = await api.patch<WireMe>('/api/v1/me', { name: name.trim(), upiId: upi.trim() || null });
  const user = toUser(me);
  setMe({ name: user.name, upi: user.upiId });
  set({ status: 'signedIn', user, needsProfile: false });
  await keepUser(user, false);
}

/** Everything on this phone that belonged to the person signed in. */
function forget() {
  clearAll();
  clearSocial();
  clearRecurring();
  forgetPicks();
}

let ending = false;

async function endHere() {
  if (ending) return;
  ending = true;
  try {
    setCookieAuth(false);
    await clearTokens();
    await kv.del(USER_KEY);
    forget();
    set({ status: 'signedOut', user: null, needsProfile: false });
  } finally {
    ending = false;
  }
}

/**
 * Sign out: the server forgets this phone's session, then the phone forgets everything. On the
 * web build at /app the website's own session ends too, or the next load would sign you back in.
 */
export async function signOut() {
  const t = await currentTokens();
  if (t?.refreshToken) {
    // Always `{ ok: true }`; if it can't be reached the session still ends here.
    await api
      .post('/api/v1/auth/logout', { refreshToken: t.refreshToken }, { auth: false, timeoutMs: 5000 })
      .catch(() => undefined);
  }
  if (SAME_ORIGIN) await endWebsiteSession();
  await endHere();
}

/**
 * Delete your account (`DELETE /api/v1/me`, bill-split's docs/API.md). The server erases your
 * sign-in, email, UPI ID and friends and keeps your name on the bills you share, which stay for
 * everyone else. Then everything of yours goes from this phone, as on Sign out. Throws the
 * server's `ApiError` when it refused, and nothing here changes.
 */
export async function deleteAccount() {
  await api.del<{ ok: true }>('/api/v1/me');
  // The website's cookie no longer works either; this just clears it from the browser.
  if (SAME_ORIGIN) await endWebsiteSession();
  await endHere();
}

// The server ended the session (signed out elsewhere, a password change on the website, a
// refresh token used twice): sign out here too.
onSessionEnded(() => {
  if (state.status !== 'signedIn') return;
  endHere()
    // The web build at /app: still signed in on the website? Then carry on as that, quietly.
    .then(() => (SAME_ORIGIN ? fromWebsite() : false))
    .then((back) => {
      if (!back) showToast('You’ve been signed out. Sign in again.');
    });
});
