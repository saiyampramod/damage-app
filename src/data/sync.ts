/**
 * Live mode: the store kept in step with the server.
 *
 * Reading (`syncNow`): after sign-in, at start and whenever the app comes back to the front,
 * `GET /api/v1/bills?include=receipts`, `GET /api/v1/people` and `GET /api/v1/friends` REPLACE
 * the store's bills, people and receipts (`store.replaceAll`), with your user id turned into
 * `ME` everywhere (`wire.ts`). The examples are never built. A server without the write half
 * yet (no receipts in the list, no people or friends endpoints) still works: receipts come one
 * bill at a time, people from the bills, and friends are nobody.
 *
 * Writing (the `Remote` the store calls after each instant change): each change goes to its
 * endpoint (bill-split docs/API.md, "Writing"), one at a time per bill or group, and the answer (the
 * bill or group as the server now has it) replaces what the store holds: the server's numbers
 * are the truth. While more changes to the same bill are still on their way, an answer only
 * updates what the server is known to have, so it can't undo a newer tap. A receipt is sent as
 * the difference between what the server has and what's on the phone, so a burst of taps goes
 * out as one or two calls. A failure shows the server's message and syncs again.
 *
 * Bills and groups made on the phone have a temporary id until the server answers; then they
 * take the server's (`store.rekey`), screens opened on the first id still find them, and
 * anything that needs the real id (a bill going into a new group) waits for it.
 */
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { showToast } from '@/components/Toast';
import { photoDataFor } from '@/lib/photoData';

import { api, ApiError, messageOf, newIdempotencyKey } from './api';
import { ME, people } from './mock';
import { LIVE } from './mode';
import { lineId, type Receipt } from './receipt';
import { setRemote, type FriendAction, type PaymentChange, type Remote } from './remote';
import { getSession, updateUser } from './session';
import { takeActivity } from './activity';
import { applyFriends, codeOf, typedCode, type FriendsData } from './social';
import * as store from './store';
import type { Bill, PersonId } from './types';
import {
  absorbLineIds,
  appBill,
  appData,
  appPerson,
  appReceipt,
  cloneReceipt,
  groupBody,
  keepRates,
  letterFor,
  newBillBody,
  paidBody,
  peopleBody,
  receiptBody,
  receiptDiff,
  tagsBody,
  toWire,
  type Ids,
  type WireBillAnswer,
  type WireBillList,
  type WireActivity,
  type WireFriends,
  type WireGroupAnswer,
  type WireMe,
  type WirePerson,
  type WireReceipt,
} from './wire';

type Answer = WireBillAnswer | WireGroupAnswer;

/** How long Undo has before a group is really deleted (the toast shows Undo for 4.5s). */
export const DELETE_AFTER_MS = 5000;

/** Your user id on the server, from the last answer or your account. */
let lastMe = '';
const ids = (): Ids => ({ me: lastMe || getSession().user?.id || '' });

/* ---------- one line of writes per bill or group ---------- */

/** Writes that aren't about one bill (your account, friends) queue on their own keys. */
const ACCOUNT = {} as Bill;
const FRIENDS = {} as Bill;

const lines = new WeakMap<object, Promise<void>>();
const waiting = new WeakMap<object, number>();
/** The receipt the server is known to have, per bill. A receipt write sends what differs from it. */
const baseline = new WeakMap<object, Receipt>();
/** An answer that came back while more writes were still queued: used if nothing newer comes. */
const held = new WeakMap<object, Answer>();
/** A bill or group whose create failed: what's queued behind it is dropped. */
const failed = new WeakSet<object>();
/** A temporary id, and the real one it will become. */
const creating = new Map<string, Promise<string>>();

let busy = 0;
/** Goes up with every write, so a sync can tell something changed while it was reading. */
let writeCount = 0;
let idleWaiters: (() => void)[] = [];
const pendingDeletes = new Map<string, () => void>();

/*
 * The website: leaving the page with a save still on its way. A reload a moment after marking a
 * payment used to cancel the request before the server ran it, and the payment came back
 * unmarked after the reload. Three things now: the write itself is sent `keepalive` (api.ts) so
 * the browser finishes sending it; the browser asks "Leave site?" while anything is being sent;
 * and a note in this tab's sessionStorage says a page went with something on its way, so the
 * next load reads the server again a moment later, after that last write has landed.
 */
const WEB = Platform.OS === 'web' && typeof window !== 'undefined';
const SENDING = 'damage.sending';

/**
 * Written as the page goes, not when a write starts and stops: closing the page rejects the
 * request on this side even while the browser goes on sending it, so a note cleared when the
 * write "finished" would be gone by the time the next page looked.
 */
function noteIfSending() {
  if (!WEB || !busy) return;
  try {
    window.sessionStorage.setItem(SENDING, String(Date.now()));
  } catch {
    // Storage blocked: the "Leave site?" question still covers it.
  }
}

/** True once, on the load after a page went while it was still sending. */
function cutShort(): boolean {
  if (!WEB) return false;
  try {
    const at = Number(window.sessionStorage.getItem(SENDING));
    window.sessionStorage.removeItem(SENDING);
    return at > 0 && Date.now() - at < 120_000;
  } catch {
    return false;
  }
}

function askBeforeLeaving(e: Event) {
  if (!busy) return;
  noteIfSending();
  e.preventDefault();
  // Older browsers only ask when returnValue is set.
  (e as unknown as { returnValue: string }).returnValue = '';
}

function settleIdle() {
  if (busy || pendingDeletes.size) return;
  const w = idleWaiters;
  idleWaiters = [];
  w.forEach((f) => f());
}

/** Resolves once nothing is being sent and no delete is waiting out its Undo. */
export function idle(): Promise<void> {
  if (!busy && !pendingDeletes.size) return Promise.resolve();
  return new Promise((r) => idleWaiters.push(r));
}

/** Not a server error: what's queued behind a bill that couldn't be made. */
class Dropped extends Error {}

function enqueue(key: object, job: () => Promise<Answer | null>): Promise<void> {
  waiting.set(key, (waiting.get(key) ?? 0) + 1);
  busy++;
  writeCount++;
  const next = (lines.get(key) ?? Promise.resolve()).then(async () => {
    let answer: Answer | null = null;
    let error: unknown = null;
    try {
      if (failed.has(key)) throw new Dropped();
      answer = await job();
    } catch (e) {
      error = e;
    }
    waiting.set(key, (waiting.get(key) ?? 1) - 1);
    if (error) {
      if (!(error instanceof Dropped)) failure(error);
    } else {
      const last = answer ?? ((waiting.get(key) ?? 0) === 0 ? held.get(key) : undefined);
      if (last) {
        held.delete(key);
        absorb(last);
      }
    }
    busy--;
    settleIdle();
  });
  lines.set(key, next);
  return next;
}

function failure(e: unknown) {
  // The session ended: `session.ts` signs out and says so.
  if (e instanceof ApiError && e.code === 'session_ended') return;
  showToast(messageOf(e));
  resyncSoon();
}

/** The real id for an id that may be a bill or group still being made on the server. */
async function realId(id: string): Promise<string> {
  const p = creating.get(id);
  if (!p) return store.currentId(id);
  const real = await p;
  if (real === id) throw new Dropped();
  return real;
}

/** A create that lost its answer on the way back is sent once more with the same key. */
async function once<T>(f: () => Promise<T>): Promise<T> {
  try {
    return await f();
  } catch (e) {
    if (e instanceof ApiError && e.status === 0) return f();
    throw e;
  }
}

/* ---------- answers into the store ---------- */

/** One bill or group from an answer: applied, unless more writes to it are still on their way. */
function put(i: Ids, wb: Parameters<typeof appBill>[1], wr?: WireReceipt) {
  const local = store.billById(wb.id);
  const r = wr ? appReceipt(i, wr) : undefined;
  if (local && (waiting.get(local) ?? 0) > 0) {
    // Newer changes are queued: keep the phone's state and only note what the server has now.
    if (r) {
      const phone = store.receiptOf(local.id);
      if (phone) {
        absorbLineIds(phone, r);
        r.rates = keepRates(phone, r);
      }
      baseline.set(local, r);
    }
    return;
  }
  const bill = store.applyBill(appBill(i, wb), r);
  if (r) {
    const now = store.receiptOf(bill.id);
    if (now) baseline.set(bill, cloneReceipt(now));
  }
}

function absorb(a: Answer) {
  lastMe = a.me;
  const i = ids();
  store.mergePeople(a.people.map((p) => appPerson(i, p)));
  if ('bill' in a) {
    put(i, a.bill, a.receipt);
    if (a.group) put(i, a.group);
    if (a.leftGroup) put(i, a.leftGroup);
  } else {
    put(i, a.group);
    for (const x of a.bills) put(i, x.bill, x.receipt);
  }
  store.notify();
}

/** Remember an answer that arrived while more writes to the same bill were waiting. */
function keepFor(key: object, a: Answer): Answer | null {
  if ((waiting.get(key) ?? 0) > 1) {
    held.set(key, a);
    // Still bring in what's safe (the server's receipt and ids), without touching the screen.
    const i = ids();
    if ('bill' in a) put(i, a.bill, a.receipt);
    return null;
  }
  return a;
}

/* ---------- the writes ---------- */

const bills = (path = '') => `/api/v1/bills${path}`;

function receiptJob(bill: Bill) {
  return async (): Promise<Answer | null> => {
    const id = await realId(bill.id);
    const phone = store.receiptOf(id);
    if (!phone) return null;
    let server = baseline.get(bill);
    if (!server) {
      // Never seen this bill's receipt from the server (shouldn't happen): ask for it.
      const fresh = await api.get<WireBillAnswer>(bills(`/${id}`));
      lastMe = fresh.me;
      server = appReceipt(ids(), fresh.receipt);
    }
    const now = cloneReceipt(phone);
    const d = receiptDiff(server, now);
    const i = ids();
    let answer: WireBillAnswer | null = null;
    if (d.lines) {
      const known = new Set(server.lines.map((l) => l.id));
      answer = await api.put<WireBillAnswer>(bills(`/${id}/receipt`), receiptBody(i, now, known));
    }
    for (const lid of d.tags) {
      const l = now.lines.find((x) => x.id === lid);
      if (l) answer = await api.put<WireBillAnswer>(bills(`/${id}/lines/${lid}/tags`), tagsBody(i, l));
    }
    if (d.paid) answer = await api.put<WireBillAnswer>(bills(`/${id}/paid`), paidBody(i, now));
    if (!answer) return null;
    baseline.set(bill, now);
    return keepFor(bill, answer);
  };
}

/** Send a bill write and hand back its answer (kept aside if more writes to it are waiting). */
function billWrite(bill: Bill, f: (id: string) => Promise<Answer>) {
  enqueue(bill, async () => {
    const a = await f(await realId(bill.id));
    return keepFor(bill, a);
  });
}

/** Ask the server for one bill or group as it is now. */
function refresh(b: Bill) {
  enqueue(b, async () => api.get<Answer>(bills(`/${await realId(b.id)}`)));
}

/**
 * Delete a group or a bill once its Undo has had its moment (sent at once if the app goes to the
 * back, `flushDeletes`). Returns the Undo, which calls it off.
 */
function deleteLater(x: Bill, kind: 'groups' | 'bills') {
  const id = x.id;
  let off = false;
  const fire = () => {
    clearTimeout(timer);
    if (off || !pendingDeletes.has(id)) return;
    pendingDeletes.delete(id);
    enqueue(x, async () => {
      await api.del(`/api/v1/${kind}/${await realId(id)}`);
      resyncSoon();
      return null;
    });
    settleIdle();
  };
  const timer = setTimeout(fire, DELETE_AFTER_MS);
  pendingDeletes.set(id, fire);
  return () => {
    off = true;
    clearTimeout(timer);
    pendingDeletes.delete(id);
    settleIdle();
  };
}

const writer: Remote = {
  createBill(bill, receipt, { reveal, scanId }) {
    const temp = bill.id;
    const key = newIdempotencyKey();
    // As it was made: anything changed after this follows it as its own write.
    const sent = cloneReceipt(receipt);
    const startGroup = bill.groupId;
    // A Quick bill says who's on it; one from Check it starts with you (or the group's people).
    const on = startGroup && !reveal ? undefined : bill.people.filter((p) => p !== ME && !people[p]?.guest);
    const done = enqueue(bill, async () => {
      try {
        const groupId = startGroup ? await realId(startGroup) : undefined;
        const body = newBillBody(ids(), bill, sent, { groupId, people: on, reveal, scanId });
        const a = await once(() => api.post<WireBillAnswer>(bills(), body, { idempotencyKey: key }));
        lastMe = a.me;
        store.rekey(temp, a.bill.id);
        return keepFor(bill, a);
      } catch (e) {
        failed.add(bill);
        throw e;
      }
    });
    creating.set(temp, done.then(() => store.currentId(temp)));
  },

  receiptChanged(bill) {
    enqueue(bill, receiptJob(bill));
  },

  renameBill(bill) {
    billWrite(bill, (id) => api.patch<WireBillAnswer>(bills(`/${id}`), { name: bill.name }));
  },

  billPeople(bill) {
    billWrite(bill, (id) => api.put<WireBillAnswer>(bills(`/${id}/people`), peopleBody(ids(), bill)));
  },

  moveBill(bill, from) {
    billWrite(bill, async (id) => {
      const to = bill.groupId ? await realId(bill.groupId) : null;
      const a = await api.put<WireBillAnswer>(bills(`/${id}/group`), { groupId: to });
      // The group it left works itself out again without it: in the answer, or asked for.
      const left = from ? store.billById(from) : undefined;
      if (left && left.id !== to && !a.leftGroup) refresh(left);
      return a;
    });
  },

  reveal(bill) {
    billWrite(bill, (id) => api.post<WireBillAnswer>(bills(`/${id}/reveal`)));
  },

  reopen(bill) {
    billWrite(bill, (id) => api.post<WireBillAnswer>(bills(`/${id}/reopen`)));
  },

  payment(bill, change: PaymentChange) {
    billWrite(bill, (id) => {
      const i = ids();
      return api.put<Answer>(bills(`/${id}/payments`), {
        from: toWire(i, change.from),
        to: toWire(i, change.to),
        amount: change.amount,
        done: change.done,
        ...(change.got !== undefined ? { got: change.got } : {}),
      });
    });
  },

  createGroup(group) {
    const temp = group.id;
    const key = newIdempotencyKey();
    const done = enqueue(group, async () => {
      try {
        const a = await once(() =>
          api.post<WireGroupAnswer>('/api/v1/groups', groupBody(ids(), group), { idempotencyKey: key }),
        );
        lastMe = a.me;
        store.rekey(temp, a.group.id);
        return keepFor(group, a);
      } catch (e) {
        failed.add(group);
        throw e;
      }
    });
    creating.set(temp, done.then(() => store.currentId(temp)));
  },

  editGroup(group) {
    billWrite(group, (id) =>
      api.patch<WireGroupAnswer>(`/api/v1/groups/${id}`, {
        name: group.name,
        kind: group.groupKind ?? 'outing',
        tint: group.tint ?? 0,
      }),
    );
  },

  groupPeople(group) {
    billWrite(group, (id) =>
      api.put<WireGroupAnswer>(`/api/v1/groups/${id}/people`, { people: groupBody(ids(), group).people }),
    );
  },

  deleteGroup(group) {
    return deleteLater(group, 'groups');
  },

  deleteBill(bill) {
    return deleteLater(bill, 'bills');
  },

  saveMe(change) {
    enqueue(ACCOUNT, async () => {
      const body: { name?: string; upiId?: string | null } = {};
      if (change.name !== undefined) body.name = change.name;
      if (change.upi !== undefined) body.upiId = change.upi;
      const me = await api.patch<WireMe>('/api/v1/me', body);
      await updateUser(me);
      return null;
    });
  },

  friend(action: FriendAction, id: PersonId) {
    enqueue(FRIENDS, async () => {
      const i = ids();
      let answer: WireFriends;
      if (action === 'send') {
        const code = typedCode(id) ?? codeOf(id);
        if (!code) {
          const name = people[id]?.name ?? 'them';
          throw new ApiError(0, 'no_code', `Ask ${name} for their friend code and add them by it.`);
        }
        answer = await api.post<WireFriends>('/api/v1/friends', { code }, { idempotencyKey: newIdempotencyKey() });
      } else if (action === 'accept') {
        answer = await api.post<WireFriends>(`/api/v1/friends/${toWire(i, id)}/accept`);
      } else {
        answer = await api.del<WireFriends>(`/api/v1/friends/${toWire(i, id)}`);
      }
      takeFriends(answer);
      return null;
    });
  },
};

/** Your friends from the server, into `social.ts` (and everyone in them into `people`). */
function takeFriends(f: WireFriends | null) {
  if (!f) return applyFriends(null);
  lastMe = f.me || lastMe;
  const i = ids();
  const conv = (list: WirePerson[] = []) => list.map((p) => appPerson(i, p));
  const codes: Record<PersonId, string> = {};
  for (const p of [...(f.friends ?? []), ...(f.incoming ?? []), ...(f.outgoing ?? []), ...(f.suggested ?? [])]) {
    if (p.code) codes[appPerson(i, p).id] = p.code;
  }
  const d: FriendsData = {
    code: f.code ?? '',
    friends: conv(f.friends),
    incoming: conv(f.incoming),
    outgoing: conv(f.outgoing),
    suggested: conv(f.suggested),
    codes,
  };
  applyFriends(d);
}

if (LIVE) setRemote(writer);

/* ---------- reading everything ---------- */

/** A call to an endpoint the server may not have yet: its 404 is "nothing". */
async function optional<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

/** An older server's list has no receipts: get each bill's, a few at a time. */
async function receiptsOneByOne(list: WireBillList): Promise<Record<string, WireReceipt>> {
  const todo = list.bills.filter((b) => b.kind === 'bill').map((b) => b.id);
  const out: Record<string, WireReceipt> = {};
  const worker = async () => {
    for (let id = todo.shift(); id; id = todo.shift()) {
      try {
        const a = await api.get<WireBillAnswer>(bills(`/${id}`));
        out[id] = a.receipt;
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 404)) throw e;
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out;
}

type Fetched = {
  list: WireBillList;
  more: WirePerson[];
  friends: WireFriends | null;
  /** The activity feed: null until the server has it (PR #102), or when it can't be read. */
  activity: WireActivity | null;
  extra: Record<string, WireReceipt>;
};

async function fetchAll(): Promise<Fetched> {
  const [list, ppl, friends, activity] = await Promise.all([
    api.get<WireBillList>(bills('?include=receipts')),
    optional(api.get<{ me: string; people: WirePerson[] }>('/api/v1/people')),
    optional(api.get<WireFriends>('/api/v1/friends')),
    // Never holds the rest up: the bills load whether or not the feed can be read.
    api.get<WireActivity>('/api/v1/activity').catch(() => null),
  ]);
  const extra = list.receipts ? {} : await receiptsOneByOne(list);
  return { list, more: [...(ppl?.people ?? []), ...(friends?.friends ?? [])], friends, activity, extra };
}

function applyAll(f: Fetched) {
  lastMe = f.list.me;
  const data = appData(f.list, f.more, f.extra);
  const user = getSession().user;
  store.replaceAll(
    data,
    user ? { name: user.name, letter: letterFor(user.name), upi: user.upiId ?? undefined } : undefined,
  );
  for (const b of data.bills) {
    const r = store.receiptOf(b.id);
    const bill = store.billById(b.id);
    if (r && bill) baseline.set(bill, cloneReceipt(r));
  }
  takeFriends(f.friends);
  takeActivity(f.activity);
}

let syncing: Promise<void> | null = null;

/**
 * Load everything from the server and replace what the store holds. Waits until nothing is
 * being sent, and reads again if something was changed on the phone while it was reading.
 */
export function syncNow(): Promise<void> {
  if (!LIVE) return Promise.resolve();
  if (!syncing) {
    syncing = (async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        await idle();
        const mark = writeCount;
        const f = await fetchAll();
        if (writeCount !== mark || busy) continue;
        applyAll(f);
        return;
      }
    })().finally(() => {
      syncing = null;
    });
  }
  return syncing;
}

let resyncTimer: ReturnType<typeof setTimeout> | null = null;

/** Sync again shortly (after a failed write), once however many ask. */
export function resyncSoon() {
  if (resyncTimer) clearTimeout(resyncTimer);
  resyncTimer = setTimeout(() => {
    resyncTimer = null;
    syncNow().catch(report);
  }, 300);
}

function report(e: unknown) {
  if (e instanceof ApiError && e.code === 'session_ended') return;
  showToast(messageOf(e));
}

/** Deletes waiting out their Undo go now (the app is going to the background). */
export function flushDeletes() {
  [...pendingDeletes.values()].forEach((fire) => fire());
}

/**
 * The root layout's hook: sync when you're signed in, again whenever the app comes back to the
 * front, and send any delete still waiting out its Undo when it goes to the back.
 */
export function useLiveSync(signedIn: boolean) {
  useEffect(() => {
    if (!LIVE || !signedIn) return;
    const again = cutShort();
    const later: ReturnType<typeof setTimeout>[] = [];
    syncNow()
      .then(() => {
        // The last page went mid-save: read again once that write has had time to land
        // (twice, for a slow connection).
        if (again) for (const ms of [2500, 8000]) later.push(setTimeout(() => syncNow().catch(report), ms));
      })
      .catch(report);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') syncNow().catch(report);
      else if (s === 'background') flushDeletes();
    });
    // pagehide too: iPhone Safari never asks "Leave site?", but it does say the page is going.
    if (WEB) {
      window.addEventListener('beforeunload', askBeforeLeaving);
      window.addEventListener('pagehide', noteIfSending);
    }
    return () => {
      sub.remove();
      later.forEach(clearTimeout);
      if (WEB) {
        window.removeEventListener('beforeunload', askBeforeLeaving);
        window.removeEventListener('pagehide', noteIfSending);
      }
    };
  }, [signedIn]);
}

/* ---------- scanning a receipt ---------- */

export type Scanned = { name: string; date?: string; scanId?: string; receipt: Receipt };

/** A photo on the phone as a data URL, read the way React Native reads any file it fetches. */
async function dataUrlOf(uri: string): Promise<string> {
  const blob = await (await fetch(uri)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () =>
      typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Unreadable photo'));
    reader.onerror = () => reject(new Error('Unreadable photo'));
    reader.readAsDataURL(blob);
  });
}

type ScanAnswer = { name?: string; date?: string; scanId?: string; receipt: WireReceipt };

/**
 * Live mode: send a photo to the reader (`POST /api/v1/receipts/scan`) and get its lines back.
 * The web build sends it as a file (multipart). The phone sends it as base64 in a plain JSON
 * request, which the route also takes: a multipart file upload from an iPhone kept failing as
 * "Can't reach Damage" while every JSON call got through (5 Dec), and the photo is small by now
 * (`lib/shrinkPhoto`, well under Vercel's 4.5 MB).
 */
/** How far the reader has got (bill-split docs/API.md, "Live progress"), for the reading screen. */
export type ScanProgress = {
  stage: 'reading' | 'totals' | 'checking' | 'rechecking';
  items: string[];
  why?: string;
};

/** Long enough for the server's own limit (60s) to answer first, with its own words. */
const SCAN_TIMEOUT_MS = 70_000;

export async function scanReceipt(uri: string, onProgress?: (p: ScanProgress) => void): Promise<Scanned> {
  let a: ScanAnswer;
  // The reader streams how far it's got; a server without that answers as before.
  const onLine = onProgress
    ? (line: Record<string, unknown>) =>
        onProgress({
          stage: (line.stage as ScanProgress['stage']) ?? 'reading',
          items: Array.isArray(line.items) ? line.items.map(String) : [],
          why: typeof line.why === 'string' ? line.why : undefined,
        })
    : undefined;
  if (uri.startsWith('blob:') || uri.startsWith('data:')) {
    // The web build: the picker hands back a blob or data URL.
    const form = new FormData();
    const blob = await (await fetch(uri)).blob();
    form.append('image', blob, 'receipt.jpg');
    a = await api.upload<ScanAnswer>('/api/v1/receipts/scan', form, { timeoutMs: SCAN_TIMEOUT_MS, onLine });
  } else {
    const mimeType = /\.png$/i.test(uri) ? 'image/png' : 'image/jpeg';
    // The image tool's own bytes when the photo was shrunk; otherwise read back from the file.
    // The server strips a data URL's "data:…;base64," itself.
    const imageBase64 = photoDataFor(uri) ?? (await dataUrlOf(uri));
    a = await api.post<ScanAnswer>('/api/v1/receipts/scan', { imageBase64, mimeType }, { timeoutMs: SCAN_TIMEOUT_MS, onLine });
  }
  const r = appReceipt(ids(), { ...a.receipt, lines: a.receipt.lines.map((l) => ({ ...l, id: l.id ?? '' })) });
  // Fresh lines, nobody's yet. The reader's ids are placeholders: each line gets the phone's own.
  r.lines = r.lines.map((l) => ({ ...l, id: lineId(), mode: 'even', tags: {} }));
  r.paid = {};
  return { name: a.name ?? '', date: a.date, scanId: a.scanId, receipt: r };
}
