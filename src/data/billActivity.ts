/**
 * A bill's Activity: what happened on it, newest first (the ⋯ on the tagging screen; the founder,
 * 9 Dec, after the website's clock button).
 *
 * Demo mode: worked out from the example bill (made, the receipt, who was added, who tagged what,
 * who paid, the reveal, payments), spread over the evening it happened. Live mode: what the
 * server's activity feed says about this bill (`activity.ts` `feed`), until bill-split sends a
 * bill's own trail (its `BillEvent` rows); nothing here is made up from the example bills.
 */
import { inr } from '@/lib/format';

import { feed } from './activity';
import { ME } from './mock';
import { LIVE } from './mode';
import { nameOf } from './quick';
import { receiptOf } from './store';
import type { Bill, PersonId } from './types';

export type Happening = { id: string; who: PersonId; what: string; at: number };

const MIN = 60 * 1000;

/** "Jay", "Jay and Riya", "Jay, Riya and Neth". */
function names(ids: PersonId[]): string {
  const n = ids.map((p) => (p === ME ? 'you' : nameOf(p)));
  return n.length < 2 ? (n[0] ?? '') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}

/** "Wheat beer pitcher", "Wheat beer pitcher and 2 more". */
function things(list: string[]): string {
  return list.length < 2 ? (list[0] ?? '') : `${list[0]} and ${list.length - 1} more`;
}

/** The feed's say about this bill. `moneyOnly`: just payments and nudges (demo mode works out the rest). */
function fromFeed(bill: Bill, moneyOnly = false): Happening[] {
  return feed().flatMap((e): Happening[] => {
    if (!('billId' in e) || e.billId !== bill.id) return [];
    if (moneyOnly && e.kind !== 'paid' && e.kind !== 'nudged') return [];
    if (e.kind === 'added') return [{ id: e.id, who: e.person, what: 'added you', at: e.at }];
    if (e.kind === 'revealed') return [{ id: e.id, who: e.person, what: 'revealed the damage', at: e.at }];
    if (e.kind === 'paid')
      return [{ id: e.id, who: e.person, what: `paid ${e.to === ME ? 'you' : nameOf(e.to)} ${inr(e.amount)}`, at: e.at }];
    if (e.kind === 'nudged') return [{ id: e.id, who: e.person, what: `nudged you for ${inr(e.amount)}`, at: e.at }];
    return [];
  });
}

export function billActivity(bill: Bill): Happening[] {
  if (LIVE) return fromFeed(bill).sort((a, b) => b.at - a.at);
  const r = receiptOf(bill.id);
  const now = Date.now();
  // The evening it happened: 8.15pm on the bill's day, or a few hours ago if that's still to come.
  const day = new Date(bill.date);
  day.setHours(20, 15, 0, 0);
  const start = Math.min(day.getTime(), now - 3 * 60 * MIN);
  const maker = bill.people[0] ?? ME;
  const out: Happening[] = [{ id: 'made', who: maker, what: 'made the bill', at: start }];
  if (r?.lines.length) {
    const n = r.lines.length;
    out.push({ id: 'receipt', who: maker, what: `added the receipt · ${n} ${n === 1 ? 'item' : 'items'}`, at: start + MIN });
  }
  const others = bill.people.filter((p) => p !== maker);
  if (others.length) out.push({ id: 'people', who: maker, what: `added ${names(others)}`, at: start + 2 * MIN });
  if (r) {
    bill.people.forEach((p, i) => {
      const had = r.lines.filter((l) => (l.tags[p] ?? 0) > 0).map((l) => l.name);
      if (had.length) out.push({ id: `tag-${p}`, who: p, what: `tagged ${things(had)}`, at: start + (9 + 6 * i) * MIN });
    });
    Object.entries(r.paid).forEach(([p, amount], i) => {
      if (amount > 0) out.push({ id: `paid-${p}`, who: p, what: `paid the bill · ${inr(amount)}`, at: start + (42 + i) * MIN });
    });
  }
  if (bill.status === 'wait' || bill.status === 'settled')
    out.push({ id: 'revealed', who: maker, what: 'revealed the damage', at: start + 55 * MIN });
  return [...out.filter((h) => h.at <= now), ...fromFeed(bill, true)].sort((a, b) => b.at - a.at);
}
