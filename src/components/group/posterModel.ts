/**
 * What a group's poster says (Bills → Groups, `GroupPosters`): its colour, its name, one line on
 * who owes whom, and the amount. Pure: reads the store, draws nothing.
 *
 * - you owe: "−₹756" in red, "You owe Jay and Riya";
 * - you get back: "+₹882" in green, "Om and Riya owe you";
 * - settled: what was spent, in ink, "Settled, everyone’s paid up";
 * - nothing split yet: what's been spent, "Not tagged yet"; no bills at all: ₹0, "No bills yet";
 * - split and square: what was spent, "All square".
 */
import { ME, people } from '@/data/mock';
import { letterOf, nameOf } from '@/data/quick';
import { groupColor, groupView, leftOn } from '@/data/store';
import type { Bill, PersonId } from '@/data/types';
import { inr } from '@/lib/format';
import { avatarColor, colors } from '@/theme/tokens';

import { signed } from '../money/Signed';
import { KIND_WORD } from './kinds';

export type Poster = {
  id: string;
  name: string;
  tint: string;
  /** The big number at the bottom, signed when money moves. */
  amount: string;
  amountColor: string;
  /** The line over the amount. */
  say: string;
  /** "Trip · 6 people" */
  kindLine: string;
  /** "3 bills · ₹18,400 spent" */
  billsLine: string;
  /** Up to three faces, you first, then how many more. */
  faces: { id: PersonId; letter: string; color: string }[];
  more: number;
  settled: boolean;
  label: string;
};

/** Everyone in a group, you first, accounts only. */
export const membersOf = (g: Bill) => [ME, ...g.people.filter((p) => p !== ME && !people[p]?.guest)];

const unique = (ids: PersonId[]) => ids.filter((id, i) => ids.indexOf(id) === i);

/** "Jay", "Jay and Riya", "Jay, Riya and 2 more". */
function listNames(ids: PersonId[]): string {
  const names = ids.map(nameOf);
  if (names.length <= 2) return names.join(' and ');
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

export function posterOf(g: Bill): Poster {
  const v = groupView(g);
  const everyone = membersOf(g);
  const n = v.bills.length;
  let amount = inr(v.spent);
  let amountColor: string = colors.ink;
  let say: string;
  if (v.settled) {
    say = 'Settled, everyone’s paid up';
  } else if (v.balance <= -0.5) {
    const to = unique(g.transfers.filter((t) => t.from === ME && leftOn(t) >= 0.5).map((t) => t.to));
    amount = signed(v.balance);
    amountColor = colors.outText;
    say = to.length ? `You owe ${listNames(to)}` : 'You owe';
  } else if (v.balance >= 0.5) {
    const from = unique(g.transfers.filter((t) => t.to === ME && leftOn(t) >= 0.5).map((t) => t.from));
    amount = signed(v.balance);
    amountColor = colors.inText;
    say = from.length ? `${listNames(from)} ${from.length === 1 ? 'owes' : 'owe'} you` : 'You get back';
  } else if (!n) {
    say = 'No bills yet';
  } else if (v.open) {
    say = 'Not tagged yet';
  } else {
    say = 'All square';
  }

  const shown = everyone.slice(0, 3);
  const kind = KIND_WORD[g.groupKind ?? 'outing'];
  const kindLine = `${kind} · ${everyone.length} ${everyone.length === 1 ? 'person' : 'people'}`;
  const billsLine = n ? `${n} ${n === 1 ? 'bill' : 'bills'} · ${inr(v.spent)} spent` : 'No bills yet';
  return {
    id: g.id,
    name: g.name,
    tint: groupColor(g),
    amount,
    amountColor,
    say,
    kindLine,
    billsLine,
    faces: shown.map((id) => ({ id, letter: letterOf(id), color: avatarColor(id) })),
    more: everyone.length - shown.length,
    settled: v.settled,
    label: `${g.name}. ${say}, ${amount.replace('−', 'minus ')}. ${kindLine}, ${billsLine}`,
  };
}

/**
 * A group's name on at most two lines (the founder, 11 Nov): one line when it's one word,
 * otherwise split where the two lines come out most even. `measure` is a line's width.
 */
export function twoLines(name: string, measure: (text: string) => number): string[] {
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length <= 1) return words;
  let best: string[] = [];
  let bestW = Infinity;
  for (let k = 1; k < words.length; k++) {
    const a = words.slice(0, k).join(' ');
    const b = words.slice(k).join(' ');
    const w = Math.max(measure(a), measure(b));
    if (w < bestW) {
      bestW = w;
      best = [a, b];
    }
  }
  return best;
}

/** How fast a name too long for its line slides, in points a second, and the pause before it starts. */
export const SLIDE_SPEED = 42;
export const SLIDE_WAIT = 900;
