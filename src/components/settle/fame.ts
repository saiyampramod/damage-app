/**
 * The hall of fame on a bill's Settle up (the founder, 12 Nov: "a leader board or hall of fame
 * with very funny quirky awards for people"). Every award comes from the bill itself, so it is
 * true on any bill: who fronted it, the biggest and the lightest share (or everyone even), the
 * priciest line, the biggest payment still open, and a line the whole table shared. Quirky, never
 * mean. At most six, in that order.
 *
 * Since 21 Nov a bill's Settle up gives EVERYONE ONE BADGE (`badgesFor`; the founder: "give everyone
 * a single badge… and people keep collecting badges… these are like points"). `badgeCounts` is how
 * many each person has collected across every revealed bill.
 */
import { ME, bills } from '@/data/mock';
import { nameOf } from '@/data/quick';
import { shares, whoHad, type Line, type Receipt } from '@/data/receipt';
import { NEEDS_YOU } from '@/data/money';
import { billsIn, byBill, coveredByGroup, leftOn, receiptOf } from '@/data/store';
import type { Bill, PersonId, Transfer } from '@/data/types';
import { inr, listNames } from '@/lib/format';

/** Shares are rounded to whole rupees that add up, so equal shares can differ by up to this much. */
const ROUNDING = 1;

export type AwardIcon =
  | 'bank'
  | 'trophy'
  | 'crown'
  | 'star'
  | 'feather'
  | 'hourglass'
  | 'spoon'
  | 'equal'
  | 'check'
  | 'moon'
  | 'grid'
  | 'tab'
  | 'inbox'
  | 'smile';

export type Award = {
  key: string;
  who: PersonId[];
  title: string;
  why: string;
  /** The reason without an amount the card's share already shows ("Lightest share"). */
  short?: string;
  icon: AwardIcon;
};

/** "Margherita pizza ×2", or just the name for one. */
const lineName = (l: Line) => (l.qty > 1 ? `${l.name} ×${l.qty}` : l.name);

/** "You & Riya", "Jay, Om and Riya", or "Everyone" when it's the whole table. */
export function whoWords(who: PersonId[], everyone: number): string {
  if (who.length > 2 && who.length === everyone) return 'Everyone';
  const names = who.map(nameOf);
  return names.length === 2 ? `${names[0]} & ${names[1]}` : listNames(names);
}

export function awardsFor(bill: Bill, r: Receipt): Award[] {
  const ppl = bill.people;
  const sh = shares(r, ppl);
  const out: Award[] = [];

  // Who fronted it.
  const payers = ppl.filter((p) => (r.paid[p] ?? 0) >= 0.5).sort((a, b) => (r.paid[b] ?? 0) - (r.paid[a] ?? 0));
  if (payers.length) {
    const p = payers[0];
    out.push({
      key: 'bank',
      who: [p],
      title: p === ME ? 'The Captain' : `The Bank of ${nameOf(p)}`,
      why: payers.length === 1 ? `Fronted all ${inr(r.paid[p])}` : `Fronted ${inr(r.paid[p])}, the most`,
      icon: p === ME ? 'trophy' : 'bank',
    });
  }

  // The biggest share, or everyone dead even.
  const vals = ppl.map((p) => ({ p, v: sh.total[p] ?? 0 })).filter((x) => x.v > 0);
  const max = Math.max(...vals.map((x) => x.v));
  const min = Math.min(...vals.map((x) => x.v));
  // Shares are whole rupees that add up, so an even split can come out ₹1 apart: that's still even.
  const even = vals.length >= 2 && max - min <= ROUNDING;
  if (even) {
    out.push({
      key: 'even',
      who: vals.map((x) => x.p),
      title: 'Dead even',
      why: `${inr(max)} each. Nobody went rogue.`,
      icon: 'equal',
    });
  } else if (vals.length >= 2) {
    const top = vals.filter((x) => max - x.v <= ROUNDING).map((x) => x.p);
    out.push({
      key: 'big',
      who: top,
      title: top.length > 1 ? 'Big spenders' : 'Big spender',
      why: `${inr(max)}${top.length > 1 ? ' each' : ''}, the biggest share`,
      icon: 'crown',
    });
  }

  // The priciest line.
  const priciest = [...r.lines].sort((a, b) => b.price - a.price)[0];
  if (priciest && priciest.price > 0 && whoHad(priciest).length) {
    out.push({
      key: 'top',
      who: whoHad(priciest),
      title: 'Top order',
      why: `${lineName(priciest)}, ${inr(priciest.price)}`,
      icon: 'star',
    });
  }

  // The biggest payment still open.
  const open = bill.transfers
    .filter((t) => leftOn(t) >= 0.5 && !(bill.groupId && coveredByGroup(bill, t)))
    .sort((a, b) => leftOn(b) - leftOn(a))[0];
  if (open) {
    out.push({
      key: 'loading',
      who: [open.from],
      title: 'Still loading…',
      why: `${inr(leftOn(open))} and counting`,
      icon: 'hourglass',
    });
  }

  // A line the whole table shared (not the top order again): the one with the most of it.
  const shared = r.lines
    .filter((l) => l !== priciest && ppl.length >= 3 && whoHad(l).length === ppl.length)
    .sort((a, b) => b.qty - a.qty || b.price - a.price)[0];
  if (shared) {
    out.push({
      key: 'share',
      who: whoHad(shared),
      title: shared.qty >= ppl.length ? 'Round for the table' : 'Sharing is caring',
      why: shared.qty >= ppl.length ? `${lineName(shared)}, one each` : `${lineName(shared)}, split ${ppl.length} ways`,
      icon: 'spoon',
    });
  }

  // The lightest share, when there's one.
  if (!even && vals.length >= 3) {
    const low = vals.filter((x) => x.v - min <= ROUNDING).map((x) => x.p);
    if (low.length === 1) {
      out.push({
        key: 'light',
        who: low,
        title: 'Cheap date',
        why: `Lightest plate at the table, ${inr(min)}`,
        icon: 'feather',
      });
    }
  }

  return out.slice(0, 6);
}

/**
 * One badge for each person on the bill, never two, and every badge true of them on this bill. The
 * one-of-a-kind badges go first, each to the person it is truest of (when that person already has
 * one, only someone tied with them can take it, or nobody): who fronted it, the biggest share, the
 * priciest line (not one the whole table had), the lightest share, the biggest payment still open,
 * the most plates shared, the most plates all to themselves, the most different plates. Anyone left
 * gets one several people can hold: still owing, dead even, paid up, or along for the ride.
 */
export function badgesFor(bill: Bill, r: Receipt, shareOf?: (p: PersonId) => number): Map<PersonId, Award> {
  const ppl = bill.people;
  const sh = shares(r, ppl);
  const share = shareOf ?? ((p: PersonId) => sh.total[p] ?? 0);
  const got = new Map<PersonId, Award>();
  const give = (p: PersonId | undefined, a: Omit<Award, 'who'>) => {
    if (p && !got.has(p)) got.set(p, { ...a, who: [p] });
  };
  /** The first of `best` (all tied for it) without a badge yet. */
  const free = (best: PersonId[]) => best.find((p) => !got.has(p));
  /** Everyone tied for the most of `score` (at least `floor`). */
  const most = (score: (p: PersonId) => number, floor: number) => {
    const top = Math.max(...ppl.map(score));
    return top >= floor ? ppl.filter((p) => top - score(p) < 0.5) : [];
  };
  const yours = (p: PersonId) => (p === ME ? 'yours' : 'theirs');

  const vals = ppl.filter((p) => share(p) > 0);
  const max = Math.max(0, ...vals.map(share));
  const min = Math.min(...vals.map(share));
  const even = vals.length >= 2 && max - min <= ROUNDING;
  /** What they still have to pay, and what's still to come back to them. */
  const open = (t: Transfer) => !(bill.groupId && coveredByGroup(bill, t));
  const left = (p: PersonId) =>
    bill.transfers.filter((t) => t.from === p && open(t)).reduce((a, t) => a + leftOn(t), 0);
  const owed = (p: PersonId) => bill.transfers.filter((t) => t.to === p && open(t)).reduce((a, t) => a + leftOn(t), 0);

  // Who fronted it.
  const payer = free(most((p) => r.paid[p] ?? 0, 0.5));
  if (payer) {
    const n = ppl.filter((p) => (r.paid[p] ?? 0) >= 0.5).length;
    give(payer, {
      key: 'bank',
      title: payer === ME ? 'The Captain' : `The Bank of ${nameOf(payer)}`,
      why: n === 1 ? `Fronted all ${inr(r.paid[payer])}` : `Fronted ${inr(r.paid[payer])}, the most`,
      icon: payer === ME ? 'trophy' : 'bank',
    });
  }
  // The biggest share.
  if (!even && vals.length >= 2) {
    give(free(vals.filter((p) => max - share(p) <= ROUNDING)), {
      key: 'big',
      title: 'Big spender',
      why: `${inr(max)}, the biggest share`,
      short: 'The biggest share',
      icon: 'crown',
    });
  }
  // The priciest line, when not everyone had it.
  const priciest = [...r.lines].sort((a, b) => b.price - a.price)[0];
  if (priciest && priciest.price > 0 && whoHad(priciest).length && whoHad(priciest).length < ppl.length) {
    const most1 = Math.max(...whoHad(priciest).map((p) => priciest.tags[p]));
    give(free(whoHad(priciest).filter((p) => most1 - priciest.tags[p] < 1e-6)), {
      key: 'top',
      title: 'Top order',
      why: `${lineName(priciest)}, ${inr(priciest.price)}`,
      icon: 'star',
    });
  }
  // The lightest share.
  if (!even && vals.length >= 3) {
    give(free(vals.filter((p) => share(p) - min <= ROUNDING)), {
      key: 'light',
      title: 'Cheap date',
      why: bill.kind === 'group' ? `Lightest share, ${inr(min)}` : `Lightest plate at the table, ${inr(min)}`,
      short: bill.kind === 'group' ? 'Lightest share' : 'Lightest plate at the table',
      icon: 'feather',
    });
  }
  // The biggest payment still open.
  const loading = free(most(left, 0.5));
  if (loading)
    give(loading, {
      key: 'loading',
      title: 'Still loading…',
      why: `${inr(left(loading))} and counting`,
      icon: 'hourglass',
    });
  // The most plates shared with someone.
  const sharedOf = (p: PersonId) => r.lines.filter((l) => whoHad(l).length >= 2 && (l.tags[p] ?? 0) > 1e-6).length;
  const sharer = free(most(sharedOf, 2));
  if (sharer)
    give(sharer, {
      key: 'share',
      title: 'Sharing is caring',
      // Shared, not "halves": a plate can be split three ways or ten.
      why: `Shared ${sharedOf(sharer)} ${bill.kind === 'group' ? 'things' : 'plates'}`,
      icon: 'spoon',
    });
  // The most plates all to themselves.
  const soloOf = (p: PersonId) => r.lines.filter((l) => whoHad(l).length === 1 && whoHad(l)[0] === p);
  const wolf = free(most((p) => soloOf(p).length, 1));
  if (wolf) {
    const mine = soloOf(wolf);
    give(wolf, {
      key: 'solo',
      title: 'Lone wolf',
      why: mine.length === 1 ? `${lineName(mine[0])}, all ${yours(wolf)}` : `${mine.length} plates, all ${yours(wolf)}`,
      icon: 'moon',
    });
  }
  // The most different plates.
  const kinds = (p: PersonId) => r.lines.filter((l) => (l.tags[p] ?? 0) > 1e-6).length;
  const taster = free(most(kinds, 3));
  if (taster)
    give(taster, { key: 'variety', title: 'Variety pack', why: `A bit of ${kinds(taster)} things`, icon: 'grid' });

  // Everyone else.
  for (const p of ppl) {
    if (got.has(p)) continue;
    if (left(p) >= 0.5) give(p, { key: 'tab', title: 'On the tab', why: `${inr(left(p))} to go`, icon: 'tab' });
    // Still owed money isn't "all squared".
    else if (owed(p) >= 0.5)
      give(p, { key: 'owed', title: 'Money incoming', why: `${inr(owed(p))} on its way back`, icon: 'inbox' });
    else if (even && share(p) > 0)
      give(p, {
        key: 'even',
        title: 'Dead even',
        // Their own share: an even split can be ₹1 apart once it's in whole rupees.
        why: `${inr(share(p))}, an even split`,
        short: 'An even split',
        icon: 'equal',
      });
    else if (share(p) >= 0.5)
      give(p, {
        key: 'paid',
        title: 'Paid up',
        why: `${inr(share(p))}, all squared`,
        short: 'All squared',
        icon: 'check',
      });
    else give(p, { key: 'ride', title: 'Along for the ride', why: 'Came for the company', icon: 'smile' });
  }
  return got;
}

/**
 * How many badges each person has collected: one for every revealed bill they're on (a bill on its
 * own or in a group). Like points.
 */
export function badgeCounts(): Map<PersonId, number> {
  const n = new Map<PersonId, number>();
  for (const b of bills) {
    if (b.kind !== 'bill' || (b.status !== 'wait' && b.status !== 'settled')) continue;
    const r = receiptOf(b.id);
    if (!r) continue;
    for (const p of badgesFor(b, r).keys()) n.set(p, (n.get(p) ?? 0) + 1);
  }
  return n;
}

/**
 * A group's hall of fame (the founder, 21 Nov: a group's Settle up combines it with everyone's share
 * too): one badge each for the whole group, by the same rules, over every bill the tally counts (a
 * bill still being tagged isn't in it). Shares are the group's own, bill by bill (`byBill`), so a
 * badge's amount matches the share on the card; lines and who paid come from the bills' receipts.
 */
export function groupBadges(group: Bill): Map<PersonId, Award> {
  const lines: Line[] = [];
  const paid: Record<PersonId, number> = {};
  for (const b of billsIn(group.id)) {
    if (NEEDS_YOU.includes(b.status)) continue;
    const r = receiptOf(b.id);
    if (!r) continue;
    lines.push(...r.lines.map((l) => ({ ...l, id: `${b.id}:${l.id}` })));
    for (const [p, v] of Object.entries(r.paid)) paid[p] = (paid[p] ?? 0) + v;
  }
  if (!lines.length) return new Map();
  const shareOf = (p: PersonId) => byBill(group, p).rows.reduce((a, x) => a + x.share, 0);
  return badgesFor(group, { lines, paid, tax: 0, service: 0, discount: 0 }, shareOf);
}
