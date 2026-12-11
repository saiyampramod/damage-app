/**
 * The live state behind People, Bills and the person, group and bill pages.
 *
 * It reads and changes the example data in `mock.ts` in place (settling a payment
 * marks it done, moving a bill sets its group) and
 * tells every screen using `useStore()` to draw again.
 *
 * Live mode (`EXPO_PUBLIC_API_URL` set): the same functions run, so every screen keeps its
 * instant change, and each then tells the server (`remote()`, registered by `sync.ts`), which
 * answers with the bill or group as it now stands; that answer replaces what's here. The
 * examples are never built; `replaceAll` fills the store from the server instead.
 */
import { useSyncExternalStore } from 'react';

import { ME, bills, people } from './mock';
import { LIVE } from './mode';
import { NEEDS_YOU } from './money';
import {
  evenAmong,
  fewest,
  followRates,
  forget,
  grandTotal,
  had,
  lineId,
  netFor,
  paidUp,
  shares,
  toTag,
  type Line,
  type Receipt,
} from './receipt';
import { remote } from './remote';
import { PAID_BACK, sampleReceipt } from './samples';
import type { Bill, GroupKind, Person, PersonId, Transfer } from './types';
import { absorbLineIds, keepRates, type AppData } from './wire';
import { groupColors } from '../theme/tokens';

const GROUP_TINTS = groupColors.length;

let version = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function changed() {
  version++;
  listeners.forEach((l) => l());
}

/** For the other example-data modules (friends, activity, recurring): redraw every screen. */
export const notify = changed;

/** Call at the top of a screen so it draws again when payments or bills change. */
export function useStore(): number {
  return useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
}

/* ---------- bills and groups ---------- */

/**
 * Live mode: a bill or group made on the phone gets the server's id once it's saved. Screens that
 * opened it by its first id (`/bill/r…`) still find it.
 */
const alias = new Map<string, string>();

/** The id a bill goes by now. */
export const currentId = (id: string): string => alias.get(id) ?? id;

export const billById = (id: string): Bill | undefined =>
  bills.find((b) => b.id === id) ?? (alias.has(id) ? bills.find((b) => b.id === alias.get(id)) : undefined);

/** The bills inside a group, newest first. */
export const billsIn = (groupId: string): Bill[] =>
  bills.filter((b) => b.groupId === groupId).sort((a, b) => b.date.localeCompare(a.date));

/** Bills on their own and groups: the top level of every list. */
export const topLevel = (): Bill[] => bills.filter((b) => !b.groupId);

export const groups = (): Bill[] => bills.filter((b) => b.kind === 'group');

/** Everyone in it apart from you, without guests. */
export const othersIn = (bill: Bill): PersonId[] =>
  bill.people.filter((p) => p !== ME && !people[p]?.guest);

export const STATUS_WORD: Record<Bill['status'], string> = {
  tag: 'Tagging',
  paid: 'Who paid?',
  close: 'Ready to reveal',
  wait: 'Settling',
  settled: 'Settled',
};

/* ---------- money between you and each person ---------- */

/** One amount between you and someone on one bill or group. + they owe you, − you owe them. */
export type Item = { person: PersonId; bill: Bill; amount: number; transfer: Transfer };

const involvesMe = (t: Transfer) => t.from === ME || t.to === ME;

/** What's still to pay on a payment: nothing once it's done, else its amount less any part payments. */
export const leftOn = (t: Transfer) => (t.done ? 0 : Math.max(0, t.amount - (t.got ?? 0)));
/** What has been paid on a payment so far: all of it once it's done. */
export const paidOn = (t: Transfer) => (t.done ? t.amount : Math.min(t.amount, t.got ?? 0));

/** A payment from your side. An open one counts only what's left on it (part payments, 29 Oct). */
export function toItem(bill: Bill, t: Transfer): Item {
  const v = t.done ? t.amount : leftOn(t);
  return {
    person: t.to === ME ? t.from : t.to,
    bill,
    amount: t.to === ME ? v : -v,
    transfer: t,
  };
}

/** Same key for the same person on the same bill, wherever it shows up. */
export const itemKey = (i: { person: PersonId; bill: Bill }) => `${i.bill.id}:${i.person}`;

export const total = (items: Item[]) => items.reduce((a, i) => a + i.amount, 0);

function collect(done: boolean, keep: (i: Item) => boolean): Item[] {
  const out: Item[] = [];
  for (const b of bills) {
    // A bill in a group is counted through its group, which takes in whatever is still open on it.
    if (b.groupId) continue;
    if (!done && b.status !== 'wait') continue;
    for (const t of b.transfers) {
      if (t.done !== done || !involvesMe(t)) continue;
      const it = toItem(b, t);
      if (!people[it.person]?.guest && keep(it)) out.push(it);
    }
  }
  return out;
}

/** Everything still open between you and others. */
export const openItems = (keep: (i: Item) => boolean = () => true) => collect(false, keep);
/** Everything already paid between you and others. */
export const doneItems = (keep: (i: Item) => boolean = () => true) => collect(true, keep);

export const openWith = (p: PersonId) => openItems((i) => i.person === p);
export const openOn = (bill: Bill) => openItems((i) => i.bill.id === bill.id);
export const doneWith = (p: PersonId) => doneItems((i) => i.person === p);
export const doneOn = (bill: Bill) => doneItems((i) => i.bill.id === bill.id);

/**
 * A bill's own payment between you and someone, in a group, is covered once the group no longer
 * needs it: the group is settled, or you and they have already paid each other through the
 * group's tally (so clearing the bill too would pay twice).
 */
export function coveredByGroup(bill: Bill, t: Transfer): boolean {
  const g = bill.groupId ? billById(bill.groupId) : undefined;
  if (!g) return false;
  if (g.status === 'settled') return true;
  const other = t.from === ME ? t.to : t.from;
  return g.transfers.some(
    (x) => x.done && ((x.from === ME && x.to === other) || (x.to === ME && x.from === other)),
  );
}

/**
 * Your own open payments on one bill that you can clear right now, a bill in a group too: every
 * bill can be settled on its own (the founder's rule). What the group already covered is left out.
 */
export function clearable(bill: Bill): Item[] {
  if (bill.kind !== 'bill' || bill.status !== 'wait') return [];
  return bill.transfers
    .filter((t) => !t.done && involvesMe(t) && !coveredByGroup(bill, t))
    .map((t) => toItem(bill, t))
    .filter((i) => !people[i.person]?.guest);
}

/** How many open bills sit behind what you and this person owe each other. A group counts each of its bills. */
export function billCountWith(p: PersonId): number {
  let n = 0;
  for (const i of openWith(p)) {
    n +=
      i.bill.kind === 'group' ? billsIn(i.bill.id).filter((b) => b.status !== 'settled').length : 1;
  }
  return n;
}

/** Everything this person owes you has been nudged already. */
export function nudgedAllWith(p: PersonId): boolean {
  const l = openWith(p).filter((i) => i.amount > 0);
  return l.length > 0 && l.every((i) => nudged.has(itemKey(i)));
}

/** One net amount per person across every open bill and group. */
export function nets(): Map<PersonId, number> {
  const m = new Map<PersonId, number>();
  for (const i of openItems()) m.set(i.person, (m.get(i.person) ?? 0) + i.amount);
  return m;
}

/** Payments in a bill or group that don't involve you. */
export const betweenOthers = (bill: Bill) => bill.transfers.filter((t) => !involvesMe(t));

/** Everyone you have money open with, biggest first. + they owe you, − you owe them. */
export function balances(): { person: PersonId; amount: number; bills: number }[] {
  return [...nets()]
    .filter(([, v]) => Math.abs(v) >= 0.5)
    .map(([person, amount]) => ({ person, amount, bills: billCountWith(person) }))
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
}

/**
 * The receipt at the top of Home, from the same numbers as People (a bill in a group is counted
 * once, through its group).
 */
export function homeTotals() {
  let comingIn = 0;
  let goingOut = 0;
  let peopleIn = 0;
  let peopleOut = 0;
  for (const v of nets().values()) {
    if (v >= 0.5) {
      comingIn += v;
      peopleIn++;
    } else if (v <= -0.5) {
      goingOut -= v;
      peopleOut++;
    }
  }
  return { comingIn, goingOut, net: comingIn - goingOut, peopleIn, peopleOut };
}

/** How many open bills show as price tags, on Home and at the top of Bills. The rest are rows. */
export const FEATURED = 6;

/**
 * Every bill still open, in the one order Home and Bills both use: waiting on you first (tag,
 * who paid, close), then the rest, newest first. Bills in a group are included (their tag says
 * which group).
 */
export function openBillList(): Bill[] {
  const newest = (a: Bill, b: Bill) => b.date.localeCompare(a.date);
  const own = bills.filter((b) => b.kind === 'bill');
  return [
    ...own.filter((b) => NEEDS_YOU.includes(b.status)).sort(newest),
    ...own.filter((b) => b.status === 'wait').sort(newest),
  ];
}

/** The open bills shown as price tags: the first `FEATURED` of `openBillList`. Home shows exactly these. */
export const featuredBills = (): Bill[] => openBillList().slice(0, FEATURED);

/** When the last thing happened on it: a group is as fresh as its newest bill. */
export function lastTouched(b: Bill): string {
  return b.kind === 'group' ? billsIn(b.id).reduce((d, x) => (x.date > d ? x.date : d), b.date) : b.date;
}

/** Waiting on you: a bill to tag, pay for or close, or a group with one of those inside. */
export function needsYouOn(b: Bill): boolean {
  return b.kind === 'group'
    ? billsIn(b.id).some((x) => NEEDS_YOU.includes(x.status))
    : NEEDS_YOU.includes(b.status);
}

/**
 * Bills on their own and open groups, in the one order Bills and Home share (a group's bills live
 * inside the group and never show here on their own): anything waiting on you first, then by the
 * last thing that happened.
 */
export function openTagList(): Bill[] {
  const byTouch = (a: Bill, b: Bill) => lastTouched(b).localeCompare(lastTouched(a));
  const list = [...openBillList().filter((b) => !b.groupId), ...groupList().active];
  return [
    ...list.filter(needsYouOn).sort(byTouch),
    ...list.filter((b) => !needsYouOn(b)).sort(byTouch),
  ];
}

/** A group at a glance: what's been spent, where you stand, and how far it's got. */
export type GroupView = {
  group: Bill;
  bills: Bill[];
  spent: number;
  /** + you get back, − you owe. */
  balance: number;
  paymentsDone: number;
  payments: number;
  /** Bills still being tagged or waiting on who paid. */
  open: number;
  settled: boolean;
};

export function groupView(g: Bill): GroupView {
  const inside = billsIn(g.id);
  const me = totalsOf(g).get(ME);
  return {
    group: g,
    bills: inside,
    spent: inside.reduce((a, b) => a + b.total, 0),
    balance: me?.balance ?? 0,
    paymentsDone: g.transfers.filter((t) => t.done).length,
    payments: g.transfers.length,
    open: inside.filter((b) => NEEDS_YOU.includes(b.status)).length,
    settled: g.status === 'settled',
  };
}

/** Groups you're in: the active ones newest first, then the settled ones. */
export function groupList(): { active: Bill[]; settled: Bill[] } {
  const all = groups().sort((a, b) => b.date.localeCompare(a.date));
  return {
    active: all.filter((g) => g.status !== 'settled'),
    settled: all.filter((g) => g.status === 'settled'),
  };
}

/* ---------- settling, with undo ---------- */

const justNow = new Set<Transfer>();
/** Settled while the app has been open: shown as "just now". */
export const settledJustNow = (t: Transfer) => justNow.has(t);

/**
 * Mark these as paid. A bill or group whose payments are all done becomes settled. Paying on a
 * bill inside a group works its group out again. Returns a function that puts everything back
 * (for Undo).
 */
export function settle(items: Item[]): () => void {
  const before = items.map((i) => ({
    t: i.transfer,
    done: i.transfer.done,
    bill: i.bill,
    status: i.bill.status,
  }));
  for (const i of items) {
    i.transfer.done = true;
    justNow.add(i.transfer);
  }
  for (const i of items) if (i.bill.transfers.every((t) => t.done)) i.bill.status = 'settled';
  items.forEach((i) => retallyGroupOf(i.bill));
  changed();
  for (const x of before) if (!x.done) tellPayment(x.bill, x.t);
  return () => {
    for (const x of before) {
      x.t.done = x.done;
      x.bill.status = x.status;
      justNow.delete(x.t);
    }
    before.forEach((x) => retallyGroupOf(x.bill));
    changed();
    for (const x of before) if (!x.done) tellPayment(x.bill, x.t);
  };
}

/** Live mode: tell the server where one payment stands now. */
function tellPayment(bill: Bill, t: Transfer) {
  remote()?.payment(bill, {
    from: t.from,
    to: t.to,
    amount: t.amount,
    done: t.done,
    ...(!t.done && t.got ? { got: t.got } : {}),
  });
}

/** A payment is finished: done, and its bill (or group) settled if it was the last one. */
function finish(bill: Bill, t: Transfer) {
  t.done = true;
  justNow.add(t);
  if (bill.transfers.every((x) => x.done)) bill.status = 'settled';
}

/** Puts a payment, its bill and that bill's group back the way they were (for Undo). */
function keep(bill: Bill, t: Transfer): () => void {
  const was = { amount: t.amount, done: t.done, got: t.got, status: bill.status, now: justNow.has(t) };
  return () => {
    t.amount = was.amount;
    t.done = was.done;
    t.got = was.got;
    bill.status = was.status;
    if (!was.now) justNow.delete(t);
    retallyGroupOf(bill);
    changed();
    tellPayment(bill, t);
  };
}

/**
 * Money in on one payment, all of it or part (Settle up's Mark payment, 29 Oct). Once it's all
 * in, the payment is done. Returns a function that puts it back (for Undo).
 */
export function receive(item: Item, amount: number): () => void {
  const t = item.transfer;
  const undo = keep(item.bill, t);
  if (t.done || amount < 0.5) return undo;
  t.got = Math.min(t.amount, (t.got ?? 0) + Math.round(amount));
  if (t.amount - t.got < 0.5) finish(item.bill, t);
  retallyGroupOf(item.bill);
  changed();
  tellPayment(item.bill, t);
  return undo;
}

/**
 * Fix what someone owes on one payment (Settle up's Edit, 29 Oct): the whole amount, part
 * payments included. If what's come in already covers it, the payment is done. Returns Undo.
 */
export function setOwed(item: Item, amount: number): () => void {
  const t = item.transfer;
  const undo = keep(item.bill, t);
  t.amount = Math.max(0, Math.round(amount));
  if (!t.done && t.amount - (t.got ?? 0) < 0.5) finish(item.bill, t);
  retallyGroupOf(item.bill);
  changed();
  // Live mode: the server has no way to change what a payment is for, only whether it's paid,
  // so its answer puts the amount back. No screen calls this today.
  tellPayment(item.bill, t);
  return undo;
}

/* ---------- reminders ---------- */

const nudged = new Set<string>();
export const wasReminded = (key: string) => nudged.has(key);

export function markReminded(keys: string[]) {
  keys.forEach((k) => nudged.add(k));
  changed();
}

/* ---------- moving a bill into or out of a group ---------- */

/**
 * Move a bill into a group or out of one. Its own payments stay with it, and both groups work
 * their payments out again: the one it left without it, the one it joined with it.
 */
export function moveBill(bill: Bill, groupId: string | undefined) {
  const from = bill.groupId;
  bill.groupId = groupId;
  const r = receipts.get(bill.id);
  const revealed = r && !NEEDS_YOU.includes(bill.status);
  bill.mine = groupId && revealed ? netFor(r, bill.people, ME) : undefined;
  for (const g of [from, groupId]) {
    const group = g ? billById(g) : undefined;
    if (group) retally(group);
  }
  changed();
  if (from !== groupId) remote()?.moveBill(bill, from);
}

/* ---------- bills from a receipt: tagging, who paid, the reveal ---------- */

const receipts = new Map<string, Receipt>();

/** The receipt behind a scanned or typed bill. Other bills don't have one. */
export const receiptOf = (billId: string): Receipt | undefined =>
  receipts.get(billId) ?? receipts.get(alias.get(billId) ?? '');

/** Bring the bill's total, stage and payer in line with its receipt. */
function syncReceipt(bill: Bill, r: Receipt) {
  bill.total = grandTotal(r);
  bill.status = toTag(r).length ? 'tag' : paidUp(r) ? 'close' : 'paid';
  bill.taggedCount = bill.people.filter((p) => r.lines.some((l) => had(l, p))).length;
  bill.payer = Object.keys(r.paid).sort((a, b) => r.paid[b] - r.paid[a])[0];
}

/**
 * A new bill from the Check it step. It starts with just you, or with a group's people
 * when it was scanned into a group. Returns its id. `scanId` (live mode) ties it to the scan.
 */
export function addReceiptBill(name: string, receipt: Receipt, groupId?: string, scanId?: string): string {
  const group = groupId ? billById(groupId) : undefined;
  const bill: Bill = {
    id: `r${Date.now().toString(36)}`,
    kind: 'bill',
    name,
    date: new Date().toISOString().slice(0, 10),
    status: 'tag',
    total: 0,
    people: group ? [ME, ...group.people.filter((p) => p !== ME && !people[p]?.guest)] : [ME],
    transfers: [],
    groupId: group?.id,
  };
  bills.push(bill);
  receipts.set(bill.id, receipt);
  syncReceipt(bill, receipt);
  if (group) group.billCount = billsIn(group.id).length;
  changed();
  remote()?.createBill(bill, receipt, { reveal: false, scanId });
  return bill.id;
}

/**
 * Change a bill's receipt in place (tags, lines, who paid). A single payer who had covered
 * the whole bill keeps covering it when the total moves.
 */
export function editReceipt(bill: Bill, change: (r: Receipt) => void) {
  const r = receipts.get(bill.id);
  if (!r) return;
  const before = grandTotal(r);
  change(r);
  followRates(r);
  const payers = Object.keys(r.paid);
  if (payers.length === 1 && Math.abs(r.paid[payers[0]] - before) < 1) {
    r.paid[payers[0]] = grandTotal(r);
  }
  syncReceipt(bill, r);
  changed();
  remote()?.receiptChanged(bill);
}

/** Who's on the bill. You always are; anyone dropped takes their tags and payments with them. */
export function setBillPeople(bill: Bill, ids: PersonId[]) {
  // Each person once: picking a group can bring in people who are already on the bill.
  const next = [ME, ...new Set(ids.filter((p) => p !== ME))];
  bill.people = next;
  const group = bill.groupId ? billById(bill.groupId) : undefined;
  // Anyone added to a bill in a group joins the group too.
  if (group) group.people = [...group.people, ...next.filter((p) => !group.people.includes(p))];
  // Who's on it goes to the server first; the receipt's changes (their tags and payments gone)
  // follow it.
  remote()?.billPeople(bill);
  editReceipt(bill, (r) => Object.assign(r, forget(r, next)));
}

/**
 * Who's on the bill, and the group it goes into (or none). A group is for account holders only,
 * so a bill with a guest on it stays out of groups. False when it couldn't go in.
 */
export function setWho(bill: Bill, groupId: string | undefined, ids: PersonId[]): boolean {
  const group = groupId ? billById(groupId) : undefined;
  if (group && [...bill.people, ...ids].some((p) => people[p]?.guest)) return false;
  if (bill.groupId !== group?.id) moveBill(bill, group?.id);
  setBillPeople(bill, ids);
  return true;
}

/** What someone paid towards the bill. Zero takes them off Who paid. */
export function setPaid(bill: Bill, p: PersonId, amount: number) {
  editReceipt(bill, (r) => {
    if (amount > 0) r.paid[p] = amount;
    else delete r.paid[p];
  });
}

/**
 * The bill's payments: every one already made stays exactly as it was, and what's left is
 * squared in the fewest payments. On a bill nobody has paid back yet that is just the fewest
 * payments for the receipt. On a bill edited after money moved it is the difference: a top-up
 * when someone now owes more, a refund when they paid more than their new share.
 */
function square(bill: Bill, r: Receipt) {
  const made = bill.transfers.filter((t) => t.done);
  const balance = new Map<PersonId, number>();
  const add = (p: PersonId, v: number) => balance.set(p, (balance.get(p) ?? 0) + v);
  for (const p of bill.people) add(p, netFor(r, bill.people, p));
  for (const t of made) {
    add(t.from, t.amount);
    add(t.to, -t.amount);
  }
  const rest = fewest([...balance].map(([p, v]) => ({ p, v }))).map((t) => ({ ...t, done: false }));
  bill.transfers = [...made, ...rest];
  bill.status = rest.length ? 'wait' : 'settled';
}

/**
 * Lock a bill and work out its own payments (`square`). A bill in a group gets them too (it can
 * be settled on its own) and records what it means for you.
 */
function lock(bill: Bill, r: Receipt) {
  square(bill, r);
  bill.mine = bill.groupId ? netFor(r, bill.people, ME) : undefined;
}

/** Someone has paid through the group's tally. From then on its bills settle through it. */
export const groupStarted = (g: Bill) => g.transfers.some((t) => t.done);

/**
 * A group's total and payments. It adds up every revealed bill in it, takes off what was already
 * paid on a bill or through the group, and squares what's left in the fewest payments. The
 * payments already made through the group stay as they are. Only run when a bill joins, leaves,
 * is revealed or reopened, or is paid on its own: never because a group payment was made, so the
 * rest of the tally doesn't shuffle under someone halfway through paying it.
 */
function retally(g: Bill) {
  const inside = billsIn(g.id);
  const balance = new Map<PersonId, number>();
  const add = (p: PersonId, v: number) => balance.set(p, (balance.get(p) ?? 0) + v);
  for (const b of inside) {
    const r = receipts.get(b.id);
    if (!r || NEEDS_YOU.includes(b.status)) continue;
    for (const p of b.people) add(p, netFor(r, b.people, p));
    for (const t of b.transfers) {
      const v = paidOn(t);
      if (!v) continue;
      add(t.from, v);
      add(t.to, -v);
    }
  }
  // The group's open payments are worked out again below; money already in on one of them
  // (a part payment) is kept as a payment of its own, so it isn't lost.
  const made = [
    ...g.transfers.filter((t) => t.done),
    ...g.transfers
      .filter((t) => !t.done && (t.got ?? 0) >= 0.5)
      .map((t) => ({ from: t.from, to: t.to, amount: t.got ?? 0, done: true })),
  ];
  for (const t of made) {
    add(t.from, t.amount);
    add(t.to, -t.amount);
  }
  g.total = inside.reduce((a, b) => a + b.total, 0);
  g.billCount = inside.length;
  const rest = fewest([...balance].map(([p, v]) => ({ p, v }))).map((t) => ({ ...t, done: false }));
  g.transfers = [...made, ...rest];
  if (g.transfers.length) g.status = rest.length ? 'wait' : 'settled';
}

/** After a bill in a group is revealed or reopened, its group's payments are worked out again. */
function retallyGroupOf(bill: Bill) {
  const g = bill.groupId ? billById(bill.groupId) : undefined;
  if (g) retally(g);
}

/**
 * "What's the damage?": locks the bill and works out the fewest payments. A bill in a group has
 * none of its own; it records your share and the group settles it.
 */
export function revealDamage(bill: Bill) {
  const r = receipts.get(bill.id);
  if (!r || toTag(r).length || !paidUp(r)) return;
  lock(bill, r);
  retallyGroupOf(bill);
  changed();
  remote()?.reveal(bill);
}

/**
 * A revealed bill can always be edited, settled or not (the founder's rule: a mistake found after
 * everyone paid still has to be fixable). Only a bill without a receipt can't.
 */
export function canReopen(bill: Bill): boolean {
  return bill.kind === 'bill' && !!receipts.get(bill.id) && !NEEDS_YOU.includes(bill.status);
}

/** What has already been paid back on a bill, on the bill itself. */
export const paidBack = (bill: Bill) => bill.transfers.reduce((a, t) => a + paidOn(t), 0);

/**
 * Unlock a revealed bill to fix a mistake: tagging and who paid open again. Nothing already paid
 * is lost: those payments stay on the bill, and at the next "What's the damage?" only the
 * difference is worked out (`square`). In a group, the group works itself out again without the
 * bill until it's revealed again (its page says the bill is still open). False when it can't.
 */
export function reopenBill(bill: Bill): boolean {
  const r = receipts.get(bill.id);
  if (!r || !canReopen(bill)) return false;
  bill.transfers = bill.transfers.filter((t) => t.done);
  bill.mine = undefined;
  syncReceipt(bill, r);
  retallyGroupOf(bill);
  changed();
  remote()?.reopen(bill);
  return true;
}

/**
 * Mark a payment as not paid after all (it was ticked by mistake, or never went through). On a
 * bill, if that leaves two open payments between the same two people (it can, on a bill edited
 * after it was paid) the open payments are squared again; everything already paid stays. In a group, the group's
 * payments are worked out again. Returns a function that puts it all back (for Undo).
 */
export function unsettle(item: Item): () => void {
  const { bill, transfer } = item;
  const before = { list: bill.transfers, status: bill.status };
  const r = receipts.get(bill.id);
  transfer.done = false;
  justNow.delete(transfer);
  if (bill.kind === 'group') {
    retally(bill);
  } else if (NEEDS_YOU.includes(bill.status)) {
    // Being edited: the next "What's the damage?" squares it with this payment open again.
  } else {
    // Two open payments between the same two people (a top-up or refund from an edit, next to
    // the one just un-ticked) become one.
    const open = bill.transfers.filter((t) => !t.done);
    const pair = (t: Transfer) => [t.from, t.to].sort().join(':');
    const tangled = open.some((a) => open.some((b) => a !== b && pair(a) === pair(b)));
    if (tangled && r) square(bill, r);
    else bill.status = 'wait';
    retallyGroupOf(bill);
  }
  changed();
  tellPayment(bill, transfer);
  return () => {
    transfer.done = true;
    bill.transfers = before.list;
    bill.status = before.status;
    // A group gets back its own payments exactly as they were; a bill's group is worked out again.
    if (bill.kind !== 'group') retallyGroupOf(bill);
    changed();
    tellPayment(bill, transfer);
  };
}

/* ---------- new groups and quick bills ---------- */

const newId = (prefix: string) =>
  `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** The colour a new group gets: the first one no other group has, else the next in turn. */
export function nextGroupTint(): number {
  const used = new Set(groups().map((g) => g.tint));
  for (let i = 0; i < GROUP_TINTS; i++) if (!used.has(i)) return i;
  return groups().length % GROUP_TINTS;
}

/** A group's colour. One made before colours existed gets one from its id. */
export function groupColor(g: Bill): string {
  if (g.tint !== undefined) return groupColors[g.tint % GROUP_TINTS];
  let n = 0;
  for (const ch of g.id) n += ch.charCodeAt(0);
  return groupColors[n % GROUP_TINTS];
}

/** Create new group: you and these people (accounts only, so no guests). Returns its id. */
export function addGroup(
  name: string,
  groupKind: GroupKind,
  ids: PersonId[],
  tint: number = nextGroupTint(),
): string {
  const g: Bill = {
    id: newId('g'),
    kind: 'group',
    groupKind,
    tint,
    name,
    date: new Date().toISOString().slice(0, 10),
    status: 'wait',
    total: 0,
    billCount: 0,
    people: [ME, ...new Set(ids.filter((p) => p !== ME && !people[p]?.guest))],
    transfers: [],
  };
  bills.push(g);
  changed();
  remote()?.createGroup(g);
  return g.id;
}

/**
 * Who's in a group. Adding is open to anyone with an account. Someone on one of its bills stays:
 * taking them out would leave that bill without them. Returns who had to stay.
 */
export function setGroupPeople(g: Bill, ids: PersonId[]): PersonId[] {
  const onBills = new Set(billsIn(g.id).flatMap((b) => b.people));
  const want = new Set([ME, ...ids.filter((p) => !people[p]?.guest)]);
  const stay = g.people.filter((p) => !want.has(p) && onBills.has(p));
  g.people = [...g.people.filter((p) => want.has(p) || onBills.has(p)), ...[...want].filter((p) => !g.people.includes(p))];
  changed();
  remote()?.groupPeople(g);
  return stay;
}

/** Edit group: its name, kind and colour. Who's in goes through `setGroupPeople`. */
export function editGroup(g: Bill, c: { name: string; groupKind: GroupKind; tint: number }) {
  g.name = c.name;
  g.groupKind = c.groupKind;
  g.tint = c.tint;
  changed();
  remote()?.editGroup(g);
}

/** Who can't leave a group: anyone on one of its bills. */
export function stuckInGroup(g: Bill): Set<PersonId> {
  return new Set(billsIn(g.id).flatMap((b) => b.people));
}

/** What deleting a group does to its bills (`deleteGroup`). */
export type GroupDeletion = 'bills stay' | 'bills go' | 'settle first';

/**
 * Nothing paid through the group yet: its bills stay, each on its own, with their own payments
 * (every bill in a group has them). Paid through it and all settled: its bills go with it. Paid
 * through it and still open: it can't go yet, because its bills on their own would ask again for
 * money already paid through the group.
 */
export function deletion(g: Bill): GroupDeletion {
  if (!groupStarted(g)) return 'bills stay';
  return g.status === 'settled' ? 'bills go' : 'settle first';
}

/** Delete group, the way `deletion` says. Returns Undo. */
export function deleteGroup(g: Bill): () => void {
  const way = deletion(g);
  if (way === 'settle first') return () => {};
  const inside = billsIn(g.id);
  const was = inside.map((b) => ({ b, mine: b.mine }));
  const gone = way === 'bills go' ? [g, ...inside] : [g];
  const at = gone.map((x) => ({ x, i: bills.indexOf(x) })).sort((a, b) => a.i - b.i);
  if (way === 'bills stay') {
    for (const b of inside) {
      b.groupId = undefined;
      b.mine = undefined;
    }
  }
  for (const x of gone) bills.splice(bills.indexOf(x), 1);
  changed();
  // Live mode: the server deletes it once Undo has had its moment.
  const callOff = remote()?.deleteGroup(g);
  return () => {
    callOff?.();
    for (const { x, i } of at) if (!bills.includes(x)) bills.splice(Math.min(i, bills.length), 0, x);
    for (const { b, mine } of was) {
      b.groupId = g.id;
      b.mine = mine;
    }
    changed();
  };
}

/** Edit bill (Check it, `?edit=`): a new name for the bill. Blank or the same changes nothing. */
export function renameBill(bill: Bill, name: string) {
  const n = name.trim();
  if (!n || n === bill.name) return;
  bill.name = n;
  changed();
  remote()?.renameBill(bill);
}

/**
 * Delete bill: only its maker (the founder's rule, 29 Oct; live mode knows from the server, demo
 * mode has no owner, so it's you). Quick bills and receipt bills alike; never a group.
 */
export const canDeleteBill = (bill: Bill) => bill.kind === 'bill' && bill.isOwner !== false;

/** What deleting a bill would do (`deleteBill`). */
export type BillDeletion = 'goes' | 'paid' | 'paid in group';

/**
 * A bill goes for everyone on it, unless money has already moved on it: then it can't, because the
 * server deletes its payments with it and a payment that really happened would vanish (the
 * founder's pick, 8 Dec). `paid`: someone paid on the bill itself. `paid in group`: it's revealed
 * in a group someone has already paid through, and the group's payments were squared with it.
 */
export function billDeletion(bill: Bill): BillDeletion {
  if (paidBack(bill) >= 0.5) return 'paid';
  const g = bill.groupId ? billById(bill.groupId) : undefined;
  if (g && !NEEDS_YOU.includes(bill.status) && groupStarted(g)) return 'paid in group';
  return 'goes';
}

/** Delete bill, when `billDeletion` says it goes. Returns Undo. */
export function deleteBill(bill: Bill): () => void {
  if (billDeletion(bill) !== 'goes') return () => {};
  const at = bills.indexOf(bill);
  if (at < 0) return () => {};
  bills.splice(at, 1);
  retallyGroupOf(bill);
  changed();
  // Live mode: the server deletes it once Undo has had its moment.
  const callOff = remote()?.deleteBill(bill);
  return () => {
    callOff?.();
    if (!bills.includes(bill)) bills.splice(Math.min(at, bills.length), 0, bill);
    retallyGroupOf(bill);
    changed();
  };
}

/** Leave group: only once you're on none of its bills and square in it (`canLeave`). */
export function canLeave(g: Bill): boolean {
  if (stuckInGroup(g).has(ME)) return false;
  return Math.abs(totalsOf(g).get(ME)?.balance ?? 0) < 0.5;
}

/**
 * Leave group: you come out of it and it goes from your lists; the others keep it. Returns Undo.
 * The server has no way to leave a group yet, so live mode doesn't offer it (Group settings says so).
 */
export function leaveGroup(g: Bill): () => void {
  const i = bills.indexOf(g);
  const was = g.people;
  g.people = g.people.filter((p) => p !== ME);
  if (i >= 0) bills.splice(i, 1);
  changed();
  return () => {
    g.people = was;
    if (!bills.includes(g)) bills.splice(Math.min(Math.max(i, 0), bills.length), 0, g);
    changed();
  };
}

/** A Quick bill, as Add saves it: one amount, who paid it, and how it's split. */
export type QuickInput = {
  name: string;
  amount: number;
  /** Everyone it's split between. */
  ins: PersonId[];
  /** What each payer put in. */
  paid: Record<PersonId, number>;
  /** Each person's share of the amount, when it isn't split equally. */
  share?: Record<PersonId, number>;
  groupId?: string;
};

/**
 * Save a Quick bill. It has no receipt to tag, so it is one line already tagged and paid for, and
 * its damage is revealed straight away: it lands settling, with its payments worked out (and, in a
 * group, its group worked out again). Anyone new to the group joins it. Returns its id.
 */
export function addQuickBill(q: QuickInput): string {
  const group = q.groupId ? billById(q.groupId) : undefined;
  const ids = [...new Set([ME, ...q.ins, ...Object.keys(q.paid)])];
  const base: Line = { id: lineId(), name: q.name, qty: 1, price: q.amount, mode: 'even', tags: {} };
  let line: Line;
  if (q.share) {
    const sum = q.ins.reduce((a, p) => a + (q.share?.[p] ?? 0), 0) || 1;
    const tags: Record<PersonId, number> = {};
    q.ins.forEach((p) => {
      const v = q.share?.[p] ?? 0;
      if (v > 0) tags[p] = v / sum;
    });
    line = { ...base, mode: 'units', tags };
  } else {
    line = { ...base, ...evenAmong(base, q.ins) };
  }
  const paid: Record<PersonId, number> = {};
  for (const [p, v] of Object.entries(q.paid)) if (v > 0) paid[p] = v;
  const r: Receipt = { lines: [line], tax: 0, service: 0, discount: 0, paid };
  const bill: Bill = {
    id: newId('q'),
    kind: 'bill',
    name: q.name,
    date: new Date().toISOString().slice(0, 10),
    status: 'tag',
    total: 0,
    people: ids,
    transfers: [],
    groupId: group?.id,
  };
  bills.push(bill);
  receipts.set(bill.id, r);
  if (group) {
    group.people = [...group.people, ...ids.filter((p) => !group.people.includes(p))];
  }
  syncReceipt(bill, r);
  const ready = !toTag(r).length && paidUp(r);
  if (ready) lock(bill, r);
  if (group) retally(group);
  changed();
  remote()?.createBill(bill, r, { reveal: ready });
  return bill.id;
}

/* ---------- the example bills ---------- */

/**
 * Every example bill opens like a scanned one, so each gets its receipt from `samples.ts`, and
 * everything else is worked out from it: the total, who paid, its stage, and once revealed its
 * payments (or, in a group, what it means for you). A group's payments are the fewest that square
 * up all of its bills together. Whoever is in PAID_BACK has paid what they owed.
 */
function seedExamples() {
  for (const b of bills) {
    const r = sampleReceipt(b.id);
    if (!r) continue;
    receipts.set(b.id, r);
    const stage = b.status;
    syncReceipt(b, r);
    if (NEEDS_YOU.includes(stage)) continue;
    lock(b, r);
    // A bill on its own was paid back on itself; a bill in a group, through the group.
    const back = PAID_BACK[b.id] ?? [];
    if (!b.groupId) {
      for (const t of b.transfers) t.done = stage === 'settled' || back.includes(t.from);
    }
    if (stage === 'settled' || (b.transfers.length && b.transfers.every((t) => t.done)))
      b.status = 'settled';
  }
  for (const g of groups()) {
    const back = PAID_BACK[g.id] ?? [];
    const settled = g.status === 'settled';
    g.transfers = [];
    retally(g);
    for (const t of g.transfers) t.done = settled || back.includes(t.from);
    if (g.transfers.length && g.transfers.every((t) => t.done)) g.status = 'settled';
  }
}
if (!LIVE) seedExamples();

/* ---------- totals, like Splitwise ---------- */

/** Where one person stands: what they paid, their share, what they've paid out and got back. */
export type Totals = { paid: number; share: number; made: number; got: number; balance: number };

/**
 * What's still open for someone on a bill or a group, from its payments alone: + to get, − to pay.
 * A group's payments square everything open on its revealed bills, so a group reads its own.
 *
 * THE ONE PLACE "what's open" COMES FROM. The payments are the server's rows in live mode (the
 * ledger, bill-split `ledger.ts`), so every screen shows the amount people are actually asked to
 * pay. Worked out again from the receipt on the phone, it could come out a rupee away from them
 * whenever the two round differently (the founder, 12 Dec: Riya paid the ₹1,575 the server asked
 * for on Dali and lala, the phone made her share ₹1,574, and the group showed her as owing a rupee
 * less and that bill as not settled: "I don't want this rounding issue to be a problem").
 */
export function openFor(source: Bill, p: PersonId): number {
  return source.transfers.reduce(
    (a, t) => a + (t.to === p ? leftOn(t) : 0) - (t.from === p ? leftOn(t) : 0),
    0,
  );
}

/**
 * Someone's share of a bill, as money. Once it's revealed (it has payments), the share its
 * payments were worked out from: what they paid the bill, less what's coming to them, plus what
 * they pay out. Those are the server's rows in live mode, so this is the amount the server asked
 * them for, to the paisa, and it always agrees with what they paid (see `openFor`). Before that,
 * the receipt's own sum (`shares`), which is the server's rule too.
 */
export function shareOn(bill: Bill, p: PersonId, r: Receipt | undefined = receipts.get(bill.id)): number {
  const own = r ? (shares(r, bill.people).total[p] ?? 0) : 0;
  if (!r || !bill.transfers.length) return own;
  const net = bill.transfers.reduce((a, t) => a + (t.to === p ? t.amount : 0) - (t.from === p ? t.amount : 0), 0);
  return (r.paid[p] ?? 0) - net;
}

/**
 * Everyone's totals on a bill, or on a group across its revealed bills: what each paid the bills,
 * their share (`shareOn`), and what moved. `balance` is what's still open for them (`openFor`, the
 * payments themselves): + they get back, − they owe.
 */
export function totalsOf(source: Bill): Map<PersonId, Totals> {
  const out = new Map<PersonId, Totals>();
  const get = (p: PersonId) => {
    let t = out.get(p);
    if (!t) out.set(p, (t = { paid: 0, share: 0, made: 0, got: 0, balance: 0 }));
    return t;
  };
  source.people.forEach(get);
  const inside =
    source.kind === 'group'
      ? billsIn(source.id).filter((b) => !NEEDS_YOU.includes(b.status))
      : [source];
  const moved = (ts: Transfer[]) =>
    ts.forEach((x) => {
      const v = paidOn(x);
      if (!v) return;
      get(x.from).made += v;
      get(x.to).got += v;
    });
  for (const b of inside) {
    const r = receipts.get(b.id);
    if (!r) continue;
    for (const p of b.people) {
      const t = get(p);
      t.share += shareOn(b, p, r);
      t.paid += r.paid[p] ?? 0;
    }
    moved(b.transfers);
  }
  if (source.kind === 'group') moved(source.transfers);
  for (const [p, t] of out) t.balance = openFor(source, p);
  return out;
}

/**
 * One bill in a group, from one person's side: what they paid, their share, what they paid back
 * (+) or got back (−) on the bill itself, and what that leaves: + they get back, − they owe.
 */
export type BillSide = {
  bill: Bill;
  paid: number;
  share: number;
  moved: number;
  net: number;
  /** Settled on its own, so it adds nothing to the group's payments. */
  own: boolean;
};

/**
 * How a group's balance for this person adds up, bill by bill: the revealed bills they're on, what
 * those leave, and what they've already paid (+) or got (−) through the group. `balance` is what's
 * open in the group's payments (`openFor`), the same number as `totalsOf(group)`.
 */
export function byBill(
  g: Bill,
  p: PersonId,
): { rows: BillSide[]; bills: number; viaGroup: number; balance: number } {
  const rows: BillSide[] = [];
  for (const b of billsIn(g.id)) {
    const r = receipts.get(b.id);
    if (!r || NEEDS_YOU.includes(b.status) || !b.people.includes(p)) continue;
    const share = shareOn(b, p, r);
    const paid = r.paid[p] ?? 0;
    // What they've paid back (+) or got back (−) on it, a part payment too.
    let moved = 0;
    for (const t of b.transfers) {
      if (t.from === p) moved += paidOn(t);
      if (t.to === p) moved -= paidOn(t);
    }
    rows.push({
      bill: b,
      paid,
      share,
      moved,
      net: paid - share + moved,
      own: b.transfers.length > 0 && b.transfers.every((t) => t.done),
    });
  }
  let viaGroup = 0;
  for (const t of g.transfers) {
    if (t.from === p) viaGroup += paidOn(t);
    if (t.to === p) viaGroup -= paidOn(t);
  }
  const bills = rows.reduce((a, x) => a + x.net, 0);
  // Where it leaves them is the group's own payments (`openFor`), never the receipts' sum.
  return { rows, bills, viaGroup, balance: openFor(g, p) };
}

/* ---------- live mode: what the server says ---------- */

/** Make `target` exactly `next`, keeping the object (screens hold on to it). */
function assign<T extends object>(target: T, next: T) {
  const t = target as Record<string, unknown>;
  for (const k of Object.keys(t)) if (!(k in next)) delete t[k];
  Object.assign(target, next);
}

/**
 * Put the server's receipt into the one the screens hold: each line keeps its object where the
 * id matches, and a percentage add-on the server didn't send back stays while it still matches.
 */
function assignReceipt(target: Receipt, next: Receipt) {
  const rates = keepRates(target, next);
  const old = new Map(target.lines.map((l) => [l.id, l]));
  target.lines = next.lines.map((l) => {
    const o = old.get(l.id);
    if (!o) return l;
    assign(o, l);
    return o;
  });
  target.tax = next.tax;
  target.service = next.service;
  target.discount = next.discount;
  target.paid = next.paid;
  if (rates) target.rates = rates;
  else delete target.rates;
}

function blankMe(): Person {
  return { id: ME, name: '', letter: '', shape: 'circle' };
}

/** People from a server answer: added, or brought up to date. You stay as your account says. */
export function mergePeople(list: Person[]) {
  for (const p of list) {
    if (p.id === ME) continue;
    if (people[p.id]) assign(people[p.id], p);
    else people[p.id] = p;
  }
}

/**
 * Everything the store holds, from the server (a full sync): bills and groups, people, receipts.
 * Objects already on screen are kept and brought up to date, so a page holding a bill or a line
 * keeps working. `me` is you as your account says (name, UPI ID).
 */
export function replaceAll(next: AppData, me?: Partial<Person>) {
  const old = new Map(bills.map((b) => [b.id, b]));
  const list = next.bills.map((nb) => {
    const o = old.get(nb.id);
    if (!o) return nb;
    assign(o, nb);
    return o;
  });
  bills.length = 0;
  bills.push(...list);
  for (const [id, r] of Object.entries(next.receipts)) {
    const cur = receipts.get(id);
    if (cur) assignReceipt(cur, r);
    else receipts.set(id, r);
  }
  for (const id of [...receipts.keys()]) if (!(id in next.receipts)) receipts.delete(id);
  for (const k of Object.keys(people)) if (k !== ME && !(k in next.people)) delete people[k];
  mergePeople(Object.values(next.people));
  if (!people[ME]) people[ME] = blankMe();
  if (me) Object.assign(people[ME], me);
  changed();
}

/**
 * One bill or group as the server now has it (a write's answer), with its receipt for a bill.
 * Returns the store's object for it. Call `notify()` once the whole answer is in.
 */
export function applyBill(next: Bill, r?: Receipt): Bill {
  const at = bills.findIndex((b) => b.id === next.id);
  let bill = next;
  if (at >= 0) {
    bill = bills[at];
    assign(bill, next);
  } else {
    bills.push(next);
  }
  if (r) {
    const cur = receipts.get(bill.id);
    if (cur) {
      absorbLineIds(cur, r);
      assignReceipt(cur, r);
    } else receipts.set(bill.id, r);
  }
  return bill;
}

/** A bill or group made on the phone has been saved: from now on it goes by the server's id. */
export function rekey(tempId: string, realId: string) {
  if (tempId === realId) return;
  const b = bills.find((x) => x.id === tempId);
  // An answer for the real id got in first: keep the phone's object, drop the copy.
  const dup = bills.findIndex((x) => x.id === realId);
  if (b && dup >= 0) bills.splice(dup, 1);
  if (b) b.id = realId;
  const r = receipts.get(tempId);
  if (r) {
    receipts.delete(tempId);
    receipts.set(realId, r);
  }
  for (const x of bills) if (x.groupId === tempId) x.groupId = realId;
  alias.set(tempId, realId);
  changed();
}

/** You, as your account says. */
export function setMe(me: { name: string; upi?: string | null }) {
  if (!people[ME]) people[ME] = blankMe();
  const p = people[ME];
  p.name = me.name;
  p.letter = me.name.trim().charAt(0).toUpperCase();
  if (me.upi) p.upi = me.upi;
  else delete p.upi;
  changed();
}

/** Profile: your name. In live mode it's saved to your account (and every bill you're on). */
export function saveMyName(name: string) {
  const me = people[ME];
  me.name = name;
  me.letter = name.charAt(0).toUpperCase();
  changed();
  remote()?.saveMe({ name });
}

/** Profile: your UPI ID, or none. */
export function saveMyUpi(upi: string | undefined) {
  people[ME].upi = upi;
  changed();
  remote()?.saveMe({ upi: upi ?? null });
}

/**
 * Someone else's UPI ID, typed in on the pay card when they haven't added one (the founder, 21 Nov:
 * "if an id has not been added, give them an option to add an id"). Kept on this phone: the server
 * has no way yet to take another person's UPI ID.
 */
export function saveUpiFor(person: PersonId, upi: string) {
  if (!people[person]) return;
  people[person].upi = upi;
  changed();
}

/** Signed out: nothing of the last person's is left. */
export function clearAll() {
  bills.length = 0;
  receipts.clear();
  alias.clear();
  nudged.clear();
  justNow.clear();
  for (const k of Object.keys(people)) delete people[k];
  people[ME] = blankMe();
  changed();
}
