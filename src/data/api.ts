/**
 * The one way the app talks to the server (live mode). Every call goes to `EXPO_PUBLIC_API_URL`
 * with `X-App-Version`, and, unless it's a sign-in call, `Authorization: Bearer <access token>`.
 *
 * Tokens follow bill-split's docs/API.md exactly:
 * - the access token lasts 15 minutes; one about to run out, or a 401 `not_authenticated`, is
 *   refreshed with the refresh token, ONE refresh at a time however many calls are waiting
 *   (they all share it);
 * - the refresh token is good once: the new pair is saved BEFORE it's used;
 * - 409 `refresh_in_progress` means another refresh with the same token just won: use the
 *   tokens it saved, and sign nobody out;
 * - 401 `session_ended` means sign in again: the tokens are dropped and `onSessionEnded`
 *   listeners hear about it (`session.ts` signs out).
 *
 * Errors come back as `ApiError { status, code, message }`, with the server's `message` written
 * for the person (shown in toasts). No network is status 0, code `network` or `timeout`.
 *
 * The web build the website serves itself (`SAME_ORIGIN` in mode.ts) can also run on the
 * website's own sign-in cookie, with no tokens at all (`setCookieAuth`, from `session.ts`): calls
 * then carry no Authorization header, the browser sends the cookie, and a 401 means the website
 * session is over. `X-App-Version` goes on every call either way, and the server needs it on a
 * cookie call: a header a page on another site can't add without the server's say-so.
 */
import Constants from 'expo-constants';

import { API_URL, SAME_ORIGIN } from './mode';

/**
 * The website's build: a write may outlive the page. A reload or a closed tab a moment after a
 * tap used to cancel the request before the server ran it, so a payment shown as marked came
 * back unmarked (the server never ran it, so it never said yes). `keepalive` lets the browser
 * finish sending it. Same-origin only (a keepalive request that needs a CORS preflight isn't
 * safe everywhere), and under the browser's 64 KB for keepalive bodies in flight at once; a
 * bigger one (a new bill with a long receipt) goes as before, and `sync.ts` asks before leaving.
 */
const KEEPALIVE_LIMIT = 60_000;
let keepaliveBytes = 0;
function bytesOf(body: string | undefined): number {
  if (!body) return 0;
  try {
    return new TextEncoder().encode(body).length;
  } catch {
    return body.length * 3;
  }
}

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export type Tokens = {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
};

/** Where the two tokens live: `expo-secure-store` on a phone, the browser's storage on the web (`session.ts`), memory in tests. */
export type TokenStore = {
  load(): Promise<Tokens | null>;
  save(t: Tokens): Promise<void>;
  clear(): Promise<void>;
};

export type CallOptions = {
  /** Sent as JSON. */
  body?: unknown;
  /** Sent as multipart (a receipt photo). */
  form?: FormData;
  /** False for sign-in calls, which carry no token. */
  auth?: boolean;
  /** POST creates: the same key twice within a day makes one thing, not two. */
  idempotencyKey?: string;
  timeoutMs?: number;
};

const TIMEOUT_MS = 20_000;
/** Refresh a little early, so a call doesn't set off with a token that dies on the way. */
const EARLY_MS = 30_000;

export const APP_VERSION: string = Constants.expoConfig?.version ?? '0.0.0';

let baseUrl = API_URL;
/** For tests: point the client somewhere else. */
export function setBaseUrl(url: string) {
  baseUrl = url.replace(/\/+$/, '');
}

function memoryStore(): TokenStore {
  let t: Tokens | null = null;
  return {
    load: async () => t,
    save: async (next) => {
      t = next;
    },
    clear: async () => {
      t = null;
    },
  };
}

let store: TokenStore = memoryStore();
/** What's in the store, once read. `undefined` until then. */
let cached: Tokens | null | undefined;

export function setTokenStore(s: TokenStore) {
  store = s;
  cached = undefined;
}

export async function currentTokens(): Promise<Tokens | null> {
  if (cached === undefined) cached = await store.load();
  return cached;
}

/** Keep a new pair: written to the store first, then used. */
export async function saveTokens(t: Tokens) {
  await store.save(t);
  cached = t;
}

export async function clearTokens() {
  cached = null;
  await store.clear();
}

/**
 * Signed in by the website's cookie instead of tokens (the same-origin web build only). Set by
 * `session.ts` when `/api/v1/me` answers to the cookie alone; cleared when the session ends.
 */
let cookieAuth = false;

export function setCookieAuth(on: boolean) {
  cookieAuth = on;
}

export const usingCookie = (): boolean => cookieAuth;

const ended = new Set<() => void>();
/** Hear when the server says the session is over (sign in again). Returns a way to stop. */
export function onSessionEnded(fn: () => void): () => void {
  ended.add(fn);
  return () => {
    ended.delete(fn);
  };
}

async function endSession() {
  cookieAuth = false;
  await clearTokens();
  ended.forEach((fn) => fn());
}

/** A fresh key for a POST that makes something. */
export function newIdempotencyKey(): string {
  const r = () => Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}-${r()}${r()}`;
}

const pickTokens = (a: Tokens): Tokens => ({
  accessToken: a.accessToken,
  accessTokenExpiresAt: a.accessTokenExpiresAt,
  refreshToken: a.refreshToken,
  refreshTokenExpiresAt: a.refreshTokenExpiresAt,
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function fallbackMessage(status: number): string {
  if (status === 404) return 'That isn’t there any more.';
  if (status === 429) return 'Too many tries. Wait a minute and try again.';
  if (status >= 500) return 'Damage is having a moment. Try again in a bit.';
  return 'Something went wrong. Try again.';
}

/** The error a failed answer carries: `{ error: { code, message } }`, or the website's `{ error: "…" }`. */
async function errorOf(res: Response): Promise<ApiError> {
  let json: unknown = null;
  try {
    const text = await res.text();
    json = text ? JSON.parse(text) : null;
  } catch {
    // Not JSON (a proxy's page, an HTML 404): fall back to the status.
  }
  const err = (json as { error?: unknown } | null)?.error;
  if (err && typeof err === 'object') {
    const e = err as { code?: unknown; message?: unknown };
    return new ApiError(
      res.status,
      typeof e.code === 'string' ? e.code : `http_${res.status}`,
      typeof e.message === 'string' && e.message ? e.message : fallbackMessage(res.status),
    );
  }
  if (typeof err === 'string' && err) return new ApiError(res.status, `http_${res.status}`, err);
  return new ApiError(res.status, res.status === 404 ? 'not_found' : `http_${res.status}`, fallbackMessage(res.status));
}

async function read<T>(res: Response): Promise<T> {
  if (!res.ok) throw await errorOf(res);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

async function send(method: string, path: string, opts: CallOptions, token: string | null): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json', 'X-App-Version': APP_VERSION };
  let body: string | FormData | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  if (token) headers.Authorization = `Bearer ${token}`;
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? TIMEOUT_MS);
  const size = SAME_ORIGIN && method !== 'GET' && typeof body !== 'object' ? bytesOf(body) : -1;
  const keepalive = size >= 0 && keepaliveBytes + size <= KEEPALIVE_LIMIT;
  if (keepalive) keepaliveBytes += size;
  try {
    return await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body,
      signal: ctrl.signal,
      ...(keepalive ? { keepalive: true } : null),
    });
  } catch {
    if (ctrl.signal.aborted) throw new ApiError(0, 'timeout', 'Damage took too long to answer. Try again.');
    throw new ApiError(0, 'network', 'Can’t reach Damage. Check your connection.');
  } finally {
    clearTimeout(timer);
    if (keepalive) keepaliveBytes -= size;
  }
}

let refreshing: Promise<Tokens> | null = null;

/** One refresh at a time: everyone who needs one while it's running waits for the same answer. */
function refresh(): Promise<Tokens> {
  if (!refreshing) {
    refreshing = doRefresh().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

async function doRefresh(): Promise<Tokens> {
  // What's stored, not what this copy of the app last saw: on the web another tab shares the
  // store and may have refreshed already, and a refresh token is good once. Using the old one
  // again would sign every tab out.
  const stored = await store.load();
  if (stored) {
    const had = cached;
    cached = stored;
    const fresh = Date.parse(stored.accessTokenExpiresAt) - Date.now() >= EARLY_MS;
    if (had && stored.refreshToken !== had.refreshToken && fresh) return stored;
  }
  const used = await currentTokens();
  if (!used?.refreshToken) {
    await endSession();
    throw new ApiError(401, 'session_ended', 'Sign in again.');
  }
  const res = await send('POST', '/api/v1/auth/refresh', { body: { refreshToken: used.refreshToken } }, null);
  if (res.ok) {
    const next = pickTokens(await read<Tokens>(res));
    // The old refresh token is already dead: keep the new pair before anything uses it.
    await saveTokens(next);
    return next;
  }
  const err = await errorOf(res);
  if (err.code === 'refresh_in_progress') {
    // Another refresh with this token won. Whoever made it saves the new pair: use that.
    for (let i = 0; i < 8; i++) {
      const now = await store.load();
      if (now && now.refreshToken !== used.refreshToken) {
        cached = now;
        return now;
      }
      await sleep(100 * (i + 1));
    }
    throw err;
  }
  if (res.status === 401) {
    await endSession();
    throw new ApiError(401, 'session_ended', err.message);
  }
  // Rate limited or the server is down: the session is fine, this call just fails.
  throw err;
}

/** Tokens good for the next call: refreshed first when the access token is about to run out. */
async function usable(): Promise<Tokens> {
  const t = await currentTokens();
  if (!t) {
    await endSession();
    throw new ApiError(401, 'session_ended', 'Sign in again.');
  }
  const expires = Date.parse(t.accessTokenExpiresAt);
  if (Number.isFinite(expires) && expires - Date.now() < EARLY_MS) return refresh();
  return t;
}

/** After a 401: refresh, unless another call already did since this one set off. */
async function after401(used: Tokens): Promise<Tokens> {
  const now = await currentTokens();
  if (now && now.accessToken !== used.accessToken) return now;
  return refresh();
}

export async function call<T>(method: string, path: string, opts: CallOptions = {}): Promise<T> {
  if (opts.auth === false) return read<T>(await send(method, path, opts, null));
  if (cookieAuth) {
    // The website's cookie goes with the call by itself. Nothing to refresh: a 401 is the end.
    const res = await send(method, path, opts, null);
    if (res.status === 401) {
      const err = await errorOf(res);
      await endSession();
      throw new ApiError(401, 'session_ended', err.message);
    }
    return read<T>(res);
  }
  const tokens = await usable();
  let res = await send(method, path, opts, tokens.accessToken);
  if (res.status !== 401) return read<T>(res);
  const first = await errorOf(res);
  if (first.code === 'session_ended') {
    await endSession();
    throw first;
  }
  // `not_authenticated`: the access token is stale. The server did nothing, so trying again is safe.
  const fresh = await after401(tokens);
  res = await send(method, path, opts, fresh.accessToken);
  if (res.status === 401) {
    // A fresh token refused: the account is gone, or the session was ended elsewhere.
    const err = await errorOf(res);
    await endSession();
    throw new ApiError(401, 'session_ended', err.message);
  }
  return read<T>(res);
}

export const api = {
  get: <T>(path: string, o?: CallOptions) => call<T>('GET', path, o),
  post: <T>(path: string, body?: unknown, o?: CallOptions) => call<T>('POST', path, { ...o, body }),
  put: <T>(path: string, body?: unknown, o?: CallOptions) => call<T>('PUT', path, { ...o, body }),
  patch: <T>(path: string, body?: unknown, o?: CallOptions) => call<T>('PATCH', path, { ...o, body }),
  del: <T>(path: string, o?: CallOptions) => call<T>('DELETE', path, o),
  upload: <T>(path: string, form: FormData, o?: CallOptions) => call<T>('POST', path, { ...o, form }),
};

/** What to tell the person about an error, whatever threw it. */
export function messageOf(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  return 'Something went wrong. Try again.';
}
