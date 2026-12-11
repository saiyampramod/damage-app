/**
 * The server's JSON and the app's shapes, both ways: what comes back from `/api/v1` and what goes
 * out to its writes (bill-split's docs/API.md, "Reading" and "Writing").
 * Pure functions with no React Native in them, so `scripts/live-check.mjs` runs them in node.
 *
 * The server's shapes are already the app's own (one id per person: a user id, or a guest's seat
 * id), with one swap: the server calls you by your user id, and the app calls you `ME` ('me')
 * everywhere (your lime avatar, "You", every `=== ME`). So your id is swapped for `ME` on the way
 * in, in every place a person id can sit, and swapped back on the way out.
 */
import { ME } from './mock';
import { ADD_ONS, ofItems, type AddOn, type Line, type Receipt } from './receipt';
import type { Bill, BillStatus, GroupKind, Person, PersonId, Transfer } from './types';

/* ---------- what the server sends ---------- */

export type WirePerson = {
  id: string;
  name: string;
  upi?: string | null;
  guest?: boolean;
  phone?: string;
  guestLink?: string;
  /** A friend code, when the server sends one with a person (friends lists). */
  code?: string;
};

export type WireTransfer = {
  from: string;
  to: string;
  amount: number;
  done: boolean;
  got?: number;
  currency?: string;
  /** When it was marked paid (ISO), on one that's done. */
  paidAt?: string;
};

/**
 * `GET /api/v1/activity` (bill-split PR #102): what happened on your bills and groups in the last
 * 30 days, worked out from the rows themselves. Claims ride along; the app doesn't answer them yet.
 */
export type WireActivity = {
  me: string;
  events: {
    kind: string;
    person: string;
    to?: string;
    billId?: string;
    groupId?: string;
    amount?: number;
    at: string;
  }[];
};

export type WireBill = {
  id: string;
  kind: 'bill' | 'group';
  name: string;
  date: string;
  status: BillStatus;
  total: number;
  people: string[];
  payer?: string | null;
  groupKind?: GroupKind | null;
  tint?: number | null;
  billCount?: number;
  taggedCount?: number;
  transfers: WireTransfer[];
  groupId?: string | null;
  mine?: number | null;
  currency?: string;
  isOwner?: boolean;
  /** Bills: whether you may reveal it (the owner; after a reopen, whoever reopened it too). */
  canReveal?: boolean;
  openBillCount?: number;
};

export type WireLine = {
  id: string;
  name: string;
  qty: number;
  price: number;
  mode?: 'even' | 'units';
  tags?: Record<string, number>;
  extra?: boolean;
  category?: string | null;
};

export type WireReceipt = {
  lines: WireLine[];
  tax: number;
  service: number;
  discount: number;
  paid?: Record<string, number>;
  rates?: Partial<Record<AddOn, number>> | null;
};

/** `GET /api/v1/bills?include=receipts`. `receipts` is missing on a server without the write half. */
export type WireBillList = {
  me: string;
  bills: WireBill[];
  people: WirePerson[];
  receipts?: Record<string, WireReceipt>;
};

/** `GET /api/v1/bills/{id}` for a bill, and every write that changes one (`group` when it's in one). */
export type WireBillAnswer = {
  me: string;
  bill: WireBill;
  receipt: WireReceipt;
  people: WirePerson[];
  shares?: Record<string, number>;
  group?: WireBill;
  /** `PUT …/group`: the group the bill just left. */
  leftGroup?: WireBill;
};

/** `GET /api/v1/bills/{id}` for a group, and every write that changes one. */
export type WireGroupAnswer = {
  me: string;
  group: WireBill;
  people: WirePerson[];
  bills: { bill: WireBill; receipt: WireReceipt; shares?: Record<string, number> }[];
};

export type WireFriends = {
  me: string;
  code: string;
  friends: WirePerson[];
  incoming: WirePerson[];
  outgoing: WirePerson[];
  suggested: WirePerson[];
};

export type WireMe = {
  id: string;
  name: string;
  email: string;
  upiId: string | null;
  defaultCurrency?: string | null;
};

/* ---------- your id ---------- */

/** Who "me" is on the server: your user id. */
export type Ids = { me: string };

export const toApp = (ids: Ids, id: string): PersonId => (id === ids.me ? ME : id);
export const toWire = (ids: Ids, id: PersonId): string => (id === ME ? ids.me : id);

function keysTo(rec: Record<string, number> | undefined | null, f: (id: string) => string) {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(rec ?? {})) out[f(k)] = v;
  return out;
}

/* ---------- in: the server's shapes as the app's ---------- */

/** The letter on someone's avatar: the first letter of their name. */
export function letterFor(name: string): string {
  const first = Array.from(name.trim())[0];
  return first ? first.toUpperCase() : '?';
}

/** The day something happened, on this phone's calendar ("2026-11-11"), as the app keeps dates. */
export function localDay(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** A person as the app draws them: always a circle, the letter from their name. */
export function appPerson(ids: Ids, p: WirePerson): Person {
  return {
    id: toApp(ids, p.id),
    name: p.name,
    letter: letterFor(p.name),
    shape: 'circle',
    ...(p.upi ? { upi: p.upi } : {}),
    ...(p.guest ? { guest: true } : {}),
  };
}

const KINDS: GroupKind[] = ['trip', 'outing', 'monthly'];

export function appTransfer(ids: Ids, t: WireTransfer): Transfer {
  return {
    from: toApp(ids, t.from),
    to: toApp(ids, t.to),
    amount: t.amount,
    done: !!t.done,
    ...(t.got ? { got: t.got } : {}),
    ...(t.done && t.paidAt && !Number.isNaN(Date.parse(t.paidAt)) ? { paidAt: Date.parse(t.paidAt) } : {}),
  };
}

export function appBill(ids: Ids, b: WireBill): Bill {
  const out: Bill = {
    id: b.id,
    kind: b.kind === 'group' ? 'group' : 'bill',
    name: b.name,
    date: localDay(b.date),
    status: b.status,
    total: b.total,
    people: b.people.map((p) => toApp(ids, p)),
    transfers: (b.transfers ?? []).map((t) => appTransfer(ids, t)),
  };
  if (b.payer) out.payer = toApp(ids, b.payer);
  if (b.groupKind && KINDS.includes(b.groupKind)) out.groupKind = b.groupKind;
  if (typeof b.tint === 'number') out.tint = b.tint;
  if (typeof b.billCount === 'number') out.billCount = b.billCount;
  if (typeof b.taggedCount === 'number') out.taggedCount = b.taggedCount;
  if (b.groupId) out.groupId = b.groupId;
  if (typeof b.mine === 'number') out.mine = b.mine;
  if (typeof b.isOwner === 'boolean') out.isOwner = b.isOwner;
  if (typeof b.canReveal === 'boolean') out.canReveal = b.canReveal;
  if (b.currency) out.currency = b.currency;
  return out;
}

export function appLine(ids: Ids, l: WireLine): Line {
  return {
    id: l.id,
    name: l.name,
    qty: l.qty,
    price: l.price,
    mode: l.mode === 'even' ? 'even' : 'units',
    tags: keysTo(l.tags, (k) => toApp(ids, k)),
    ...(l.extra ? { extra: true } : {}),
    ...(l.category ? { category: l.category } : {}),
  };
}

export function appReceipt(ids: Ids, r: WireReceipt): Receipt {
  const out: Receipt = {
    lines: (r.lines ?? []).map((l) => appLine(ids, l)),
    tax: r.tax ?? 0,
    service: r.service ?? 0,
    discount: r.discount ?? 0,
    paid: keysTo(r.paid, (k) => toApp(ids, k)),
  };
  const rates: Partial<Record<AddOn, number>> = {};
  for (const k of ADD_ONS) if (typeof r.rates?.[k] === 'number') rates[k] = r.rates[k];
  if (Object.keys(rates).length) out.rates = rates;
  return out;
}

/** Everything the store holds, from the server: bills and groups, people, receipts. */
export type AppData = {
  bills: Bill[];
  people: Record<PersonId, Person>;
  receipts: Record<string, Receipt>;
};

/**
 * The bill list, people and receipts in the app's shapes. People seen on any bill come first,
 * then anyone in `more` (`GET /api/v1/people`, friends) the bills didn't mention; you are always
 * `ME`. Receipts come from the list (`?include=receipts`) or, on an older server, from `extra`
 * (one `GET /api/v1/bills/{id}` per bill).
 */
export function appData(
  list: WireBillList,
  more: WirePerson[] = [],
  extra: Record<string, WireReceipt> = {},
): AppData {
  const ids = { me: list.me };
  const people: Record<PersonId, Person> = {};
  for (const p of [...list.people, ...more]) {
    const known = people[toApp(ids, p.id)];
    // A guest's seat and an account never share an id; the first full entry wins.
    if (!known || (!known.upi && p.upi)) people[toApp(ids, p.id)] = appPerson(ids, p);
  }
  const bills = list.bills.map((b) => appBill(ids, b));
  const receipts: Record<string, Receipt> = {};
  for (const b of list.bills) {
    if (b.kind !== 'bill') continue;
    const r = list.receipts?.[b.id] ?? extra[b.id];
    if (r) receipts[b.id] = appReceipt(ids, r);
  }
  return { bills, people, receipts };
}

/* ---------- out: the app's changes in the server's shapes ---------- */

/**
 * In writes the server takes a line's price PER UNIT, while the app (and every GET) keeps the
 * whole line's price. So every line goes out with both: `price` per unit, and `total`, the whole
 * line, which the server takes over `price` (bill-split docs/API.md, "Writing"), so 3 for ₹1,000
 * stays ₹1,000 to the paisa.
 */
export const LINE_PRICE_PER_UNIT = true;
export const priceOut = (l: Pick<Line, 'price' | 'qty'>) =>
  LINE_PRICE_PER_UNIT && l.qty > 0 ? l.price / l.qty : l.price;

const tagsOut = (ids: Ids, tags: Record<PersonId, number>) => {
  const out: Record<string, number> = {};
  for (const [p, n] of Object.entries(tags)) if (n > 1e-9) out[toWire(ids, p)] = n;
  return out;
};

export const paidOut = (ids: Ids, paid: Record<PersonId, number>) => {
  const out: Record<string, number> = {};
  for (const [p, n] of Object.entries(paid)) if (n > 0) out[toWire(ids, p)] = n;
  return out;
};

/**
 * One line for `POST /bills` or `PUT /bills/{id}/receipt`. A line the server knows keeps its id
 * (and its tags, unless they're sent); a new one goes without an id and with whoever had it.
 */
export function lineOut(ids: Ids, l: Line, known: boolean) {
  const tags = tagsOut(ids, l.tags);
  return {
    ...(known ? { id: l.id } : {}),
    name: l.name,
    qty: l.qty,
    price: priceOut(l),
    total: l.price,
    extra: !!l.extra,
    category: l.category ?? null,
    ...(!known && Object.keys(tags).length ? { tags } : {}),
  };
}

function ratesOut(r: Receipt) {
  const rates: Partial<Record<AddOn, number>> = {};
  for (const k of ADD_ONS) if (r.rates?.[k] !== undefined) rates[k] = r.rates[k];
  return Object.keys(rates).length ? rates : undefined;
}

/** `POST /api/v1/bills`: a bill from Check it (no tags yet) or a Quick bill (tagged and paid). */
export function newBillBody(
  ids: Ids,
  bill: Bill,
  r: Receipt,
  opts: { groupId?: string; people?: PersonId[]; reveal: boolean; scanId?: string },
) {
  const paid = paidOut(ids, r.paid);
  const rates = ratesOut(r);
  return {
    name: bill.name,
    date: bill.date,
    ...(opts.groupId ? { groupId: opts.groupId } : {}),
    ...(opts.people?.length ? { people: opts.people.map((p) => toWire(ids, p)) } : {}),
    receipt: {
      lines: r.lines.map((l) => lineOut(ids, l, false)),
      tax: r.tax,
      service: r.service,
      discount: r.discount,
      ...(rates ? { rates } : {}),
      ...(Object.keys(paid).length ? { paid } : {}),
    },
    reveal: opts.reveal,
    ...(opts.scanId ? { scanId: opts.scanId } : {}),
  };
}

/** `PUT /api/v1/bills/{id}/receipt`: every line and add-on in one go. */
export function receiptBody(ids: Ids, r: Receipt, known: Set<string>) {
  const rates = ratesOut(r);
  return {
    lines: r.lines.map((l) => lineOut(ids, l, known.has(l.id))),
    tax: r.tax,
    service: r.service,
    discount: r.discount,
    ...(rates ? { rates } : {}),
  };
}

/** `PUT /api/v1/bills/{id}/lines/{lineId}/tags`. */
export const tagsBody = (ids: Ids, l: Line) => ({ tags: tagsOut(ids, l.tags) });

/** `PUT /api/v1/bills/{id}/paid`. */
export const paidBody = (ids: Ids, r: Receipt) => ({ paid: paidOut(ids, r.paid) });

/**
 * `PUT /api/v1/bills/{id}/people`: the people on it besides you. Accounts and guests already on
 * the bill go by their ids (a guest's id is their seat).
 */
export const peopleBody = (ids: Ids, bill: Bill) => ({
  people: bill.people.filter((p) => p !== ME).map((p) => toWire(ids, p)),
});

/** `POST /api/v1/groups` and `PUT /api/v1/groups/{id}/people` (you're always in it). */
export const groupBody = (ids: Ids, g: Bill) => ({
  name: g.name,
  kind: g.groupKind ?? 'outing',
  tint: g.tint ?? 0,
  people: g.people.filter((p) => p !== ME).map((p) => toWire(ids, p)),
});

/* ---------- what changed on a receipt ---------- */

const EPS = 1e-6;

export const cloneReceipt = (r: Receipt): Receipt => ({
  lines: r.lines.map((l) => ({ ...l, tags: { ...l.tags } })),
  tax: r.tax,
  service: r.service,
  discount: r.discount,
  ...(r.rates ? { rates: { ...r.rates } } : {}),
  paid: { ...r.paid },
});

function sameNumbers(a: Record<string, number>, b: Record<string, number>) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if (Math.abs((a[k] ?? 0) - (b[k] ?? 0)) > EPS) return false;
  return true;
}

function sameRates(a: Receipt['rates'], b: Receipt['rates']) {
  return ADD_ONS.every((k) => a?.[k] === b?.[k]);
}

/**
 * What changed between the receipt the server has and the one on the phone: the lines or
 * add-ons (`PUT …/receipt`), who had a line the server already knows (`PUT …/lines/{id}/tags`),
 * and who paid (`PUT …/paid`).
 */
export function receiptDiff(server: Receipt, phone: Receipt) {
  const known = new Map(server.lines.map((l) => [l.id, l]));
  let lines =
    server.lines.length !== phone.lines.length ||
    Math.abs(server.tax - phone.tax) > EPS ||
    Math.abs(server.service - phone.service) > EPS ||
    Math.abs(server.discount - phone.discount) > EPS ||
    !sameRates(server.rates, phone.rates);
  const tags: string[] = [];
  phone.lines.forEach((l, i) => {
    const s = known.get(l.id);
    if (!s) {
      lines = true;
      return;
    }
    if (
      server.lines[i]?.id !== l.id ||
      s.name !== l.name ||
      Math.abs(s.qty - l.qty) > EPS ||
      Math.abs(s.price - l.price) > EPS ||
      !!s.extra !== !!l.extra
    )
      lines = true;
    if (!sameNumbers(s.tags, l.tags)) tags.push(l.id);
  });
  return { lines, tags, paid: !sameNumbers(server.paid, phone.paid) };
}

/**
 * The server only sends a percentage add-on back if it keeps rates. When it doesn't, the phone's
 * rate (10% service) stays as long as the server's amount is still that percentage of the items,
 * so it keeps following the items as they change.
 */
export function keepRates(phone: Receipt, server: Receipt): Receipt['rates'] {
  if (server.rates && Object.keys(server.rates).length) return { ...server.rates };
  const out: Partial<Record<AddOn, number>> = {};
  for (const k of ADD_ONS) {
    const rate = phone.rates?.[k];
    if (rate !== undefined && Math.abs(ofItems(server, rate) - server[k]) < 0.011) out[k] = rate;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Lines added on the phone get the server's ids once it has them: each line the server doesn't
 * know yet takes the id of a new server line with the same name, count and price, in order.
 * Changes `phone` in place.
 */
export function absorbLineIds(phone: Receipt, server: Receipt) {
  const serverIds = new Set(server.lines.map((l) => l.id));
  const phoneIds = new Set(phone.lines.map((l) => l.id));
  const free = server.lines.filter((l) => !phoneIds.has(l.id));
  for (const l of phone.lines) {
    if (serverIds.has(l.id)) continue;
    const k = free.findIndex(
      (s) => s.name === l.name && Math.abs(s.qty - l.qty) < EPS && Math.abs(s.price - l.price) < 0.011,
    );
    if (k < 0) continue;
    l.id = free[k].id;
    free.splice(k, 1);
  }
}
