/**
 * Friends: the social side of Damage, on the example data. A friend is someone you can split with
 * from any picker without sharing a bill first. You add one by their friend code, their link or
 * QR, or from "People you may know"; they get a request, and once they accept you're friends.
 * Requests come the other way too (Accept or Ignore, here and in Activity).
 *
 * Everyone in the example bills is already a friend; Arjun and Meera have asked. A request you
 * send is accepted a few seconds later, so the whole loop can be tried on one phone.
 *
 * Live mode: friends, requests both ways, people you may know and your code come from
 * `GET /api/v1/friends` (`applyFriends`, called by `sync.ts`); every action keeps its instant
 * change here and is then sent to the server (`remote()`), whose answer replaces it all. Nobody
 * says yes on their own. A request goes by friend code, the only way the API takes one.
 */
import { ME, MY_CODE, people, strangers } from './mock';
import { LIVE } from './mode';
import { remote } from './remote';
import { notify } from './store';
import type { Person, PersonId } from './types';

export type FriendState = 'friend' | 'incoming' | 'outgoing';

type Link = { state: FriendState; at: number };

const HOUR = 60 * 60 * 1000;
const links = new Map<PersonId, Link>();
const timers = new Map<PersonId, ReturnType<typeof setTimeout>>();

/** Things that happened between you and other people, for Activity. */
export type FriendEvent = { id: string; kind: 'accepted' | 'friends'; person: PersonId; at: number };
const events: FriendEvent[] = [];
export const friendEvents = () => events;

if (!LIVE) {
  for (const id of Object.keys(people)) {
    if (id !== ME && !people[id].guest) links.set(id, { state: 'friend', at: Date.now() - 90 * 24 * HOUR });
  }
  links.set('arjun', { state: 'incoming', at: Date.now() - 3 * HOUR });
  links.set('meera', { state: 'incoming', at: Date.now() - 26 * HOUR });
}

/** Live mode: your code from the server, and people you may know in the server's order. */
let liveCode = '';
let liveSuggested: PersonId[] = [];

/** How long a friend code is: the server's are 6, the examples' 7. */
export const CODE_LENGTH = LIVE ? 6 : 7;

/** Your friend code: what others type, or what your link and QR carry. */
export const myCode = (): string => (LIVE ? liveCode : MY_CODE);

/** Your link, for Share my link. */
export const myLink = (): string => `damage.app/f/${myCode()}`;

const byName = (a: PersonId, b: PersonId) => nameFor(a).localeCompare(nameFor(b));
const nameFor = (id: PersonId) => people[id]?.name ?? strangers[id]?.name ?? id;

export const friendState = (id: PersonId): FriendState | undefined => links.get(id)?.state;
export const isFriend = (id: PersonId) => friendState(id) === 'friend';
/** When they asked, or when you asked them. */
export const askedAt = (id: PersonId) => links.get(id)?.at ?? Date.now();

/** Your friends, A–Z. */
export const friends = (): PersonId[] =>
  [...links].filter(([, l]) => l.state === 'friend').map(([id]) => id).sort(byName);

/** People who've asked to be your friend, newest first. */
export const requestsIn = (): PersonId[] =>
  [...links].filter(([, l]) => l.state === 'incoming').sort((a, b) => b[1].at - a[1].at).map(([id]) => id);

/** People you've asked, still waiting on them. */
export const requestsOut = (): PersonId[] =>
  [...links].filter(([, l]) => l.state === 'outgoing').map(([id]) => id);

/** Friends you and they both have. */
export const mutualOf = (id: PersonId): PersonId[] =>
  (strangers[id]?.mutual ?? []).filter((m) => isFriend(m));

/** People on Damage you aren't connected to yet who share friends with you, most in common first. */
export const suggestions = (): PersonId[] =>
  LIVE
    ? liveSuggested.filter((id) => !links.has(id))
    : Object.keys(strangers)
        .filter((id) => !links.has(id) && mutualOf(id).length > 0)
        .sort((a, b) => mutualOf(b).length - mutualOf(a).length || byName(a, b));

/** Live mode: friend codes the server sent with people, by id. */
const liveCodes = new Map<PersonId, string>();

/** Someone's friend code. Friends from the examples get one made from their name. */
export function codeOf(id: PersonId): string {
  if (id === ME) return myCode();
  if (strangers[id]) return strangers[id].code;
  if (LIVE) return liveCodes.get(id) ?? '';
  const name = nameFor(id).toUpperCase().replace(/[^A-Z]/g, '');
  let n = 0;
  for (const c of id) n = (n * 31 + c.charCodeAt(0)) % 89;
  return `${name.slice(0, 5)}${n + 10}`.slice(0, 7);
}

export const MY_LINK = `damage.app/f/${MY_CODE}`;

/** Live mode: someone known only by the code you typed, until the server says who it is. */
const CODE_PREFIX = 'code:';

/** Codes are typed loosely: any case, spaces or a pasted link. */
export function cleanCode(text: string): string {
  const last = text.trim().split('/').pop() ?? '';
  return last.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7);
}

/** Who a friend code belongs to: you, someone you know, someone new, or nobody. */
export function findByCode(text: string): PersonId | undefined {
  const code = cleanCode(text);
  if (code.length < 4) return undefined;
  if (LIVE) {
    // The server looks codes up itself when you send the request, so a whole code stands in for
    // the person until then.
    if (code.length < CODE_LENGTH) return undefined;
    if (code === myCode()) return ME;
    const known = [...Object.keys(strangers), ...liveCodes.keys()].find((id) => codeOf(id) === code);
    if (known) return known;
    const id = `${CODE_PREFIX}${code}`;
    if (!strangers[id]) strangers[id] = { id, name: code, shape: 'circle', code, mutual: [] };
    return id;
  }
  if (code === MY_CODE) return ME;
  return [...Object.keys(people), ...Object.keys(strangers)].find(
    (id) => id !== ME && !people[id]?.guest && codeOf(id) === code,
  );
}

/** Bring someone new into your people once you're friends, so every picker has them. */
function welcome(id: PersonId) {
  const s = strangers[id];
  if (s && !people[id]) {
    const { code: _code, mutual: _mutual, ...person } = s;
    people[id] = person;
  }
}

/** Ask someone to be your friend. In the examples they say yes a few seconds later. */
export function sendRequest(id: PersonId) {
  if (id === ME || links.get(id)?.state === 'friend') return;
  if (links.get(id)?.state === 'incoming') return accept(id);
  links.set(id, { state: 'outgoing', at: Date.now() });
  if (LIVE) {
    notify();
    remote()?.friend('send', id);
    return;
  }
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id);
      if (links.get(id)?.state !== 'outgoing') return;
      welcome(id);
      links.set(id, { state: 'friend', at: Date.now() });
      events.unshift({ id: `acc-${id}-${Date.now()}`, kind: 'accepted', person: id, at: Date.now() });
      notify();
    }, 4000),
  );
  notify();
}

export function accept(id: PersonId) {
  if (links.get(id)?.state !== 'incoming') return;
  welcome(id);
  links.set(id, { state: 'friend', at: Date.now() });
  // Live mode keeps Activity empty until the server has a feed.
  if (!LIVE) events.unshift({ id: `fr-${id}-${Date.now()}`, kind: 'friends', person: id, at: Date.now() });
  notify();
  remote()?.friend('accept', id);
}

export function ignore(id: PersonId) {
  const was = links.get(id)?.state;
  if (was === 'incoming') links.delete(id);
  notify();
  if (was === 'incoming') remote()?.friend('ignore', id);
}

/** Take back a request you sent. */
export function cancelRequest(id: PersonId) {
  const t = timers.get(id);
  if (t) clearTimeout(t);
  timers.delete(id);
  const was = links.get(id)?.state;
  if (was === 'outgoing') links.delete(id);
  notify();
  if (was === 'outgoing') remote()?.friend('cancel', id);
}

/** Stop being friends. Bills you share stay as they are. */
export function unfriend(id: PersonId) {
  const was = links.get(id)?.state;
  if (was === 'friend') links.delete(id);
  notify();
  if (was === 'friend') remote()?.friend('unfriend', id);
}

/* ---------- live mode ---------- */

/** Friends as the server sends them, in the app's shapes (`sync.ts` converts). */
export type FriendsData = {
  code: string;
  friends: Person[];
  incoming: Person[];
  outgoing: Person[];
  suggested: Person[];
  /** Friend codes the server sent with people, by id. */
  codes: Record<PersonId, string>;
};

/** The code someone typed, for a person known only by it (`findByCode`). */
export const typedCode = (id: PersonId): string | undefined =>
  id.startsWith(CODE_PREFIX) ? id.slice(CODE_PREFIX.length) : undefined;

/**
 * Everything friend-shaped, from the server: who your friends are (they're also in `people`, so
 * every picker has them), requests both ways and people you may know (in `strangers`), and your
 * code. Null when the server has no friends endpoint yet: nobody, and no code.
 */
export function applyFriends(d: FriendsData | null) {
  links.clear();
  liveCodes.clear();
  for (const k of Object.keys(strangers)) delete strangers[k];
  liveCode = d?.code ?? '';
  liveSuggested = [];
  if (!d) {
    notify();
    return;
  }
  const now = Date.now();
  for (const [id, code] of Object.entries(d.codes)) liveCodes.set(id, code);
  for (const p of d.friends) {
    if (!people[p.id]) people[p.id] = p;
    links.set(p.id, { state: 'friend', at: now });
  }
  const meet = (p: Person) => {
    if (!people[p.id] && !strangers[p.id]) strangers[p.id] = { ...p, code: d.codes[p.id] ?? '', mutual: [] };
  };
  d.incoming.forEach((p) => {
    meet(p);
    links.set(p.id, { state: 'incoming', at: now });
  });
  d.outgoing.forEach((p) => {
    meet(p);
    links.set(p.id, { state: 'outgoing', at: now });
  });
  d.suggested.forEach(meet);
  liveSuggested = d.suggested.map((p) => p.id);
  notify();
}

/** Signed out: no friends, requests or code left. */
export function clearSocial() {
  timers.forEach((t) => clearTimeout(t));
  timers.clear();
  events.length = 0;
  applyFriends(null);
}
