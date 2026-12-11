/**
 * Your usuals: the lines on a bill you nearly always have, so you confirm them in one tap instead
 * of tagging each. The server works them out from the bills you've tagged before
 * (`GET /api/v1/bills/{id}/usuals`, a take rate: had it on X of the Y bills it was on); the
 * example data has a few of its own. Three rules, the founder's calls (5 Dec):
 * - Nothing counts until you confirm. Confirming tags you the way tapping yourself on each line
 *   would, so it syncs like any tag and has an Undo.
 * - Only ever yours. Nobody sees what somebody else usually has.
 * - Matched by name only ("IPA Pint 330ml" is "ipa pint"; "KF Pint" isn't "Kingfisher Draught").
 */
import { useEffect, useState } from 'react';
import { api } from './api';
import { ME } from './mock';
import { LIVE } from './mode';
import { leftOf, plus, withUnits, type Line, type Tags } from './receipt';
import { receiptOf } from './store';
import type { Bill } from './types';

export type Usual = {
  lineId: string;
  /** usual: ticked to start with. maybe: offered, not ticked. */
  level: 'usual' | 'maybe';
  /** How much of the line confirming gives you. */
  claim: number;
  times: number;
  of: number;
  /** The words to show: "You had it 5 of 6 times". */
  reason: string;
};

const EPS = 1e-6;

/** The example data's history: what you have on most nights out. */
const EXAMPLE: Record<string, Pick<Usual, 'level' | 'times' | 'of'>> = {
  'peri peri wings': { level: 'usual', times: 4, of: 5 },
  'pepperoni pizza': { level: 'maybe', times: 2, of: 4 },
};

/** Bills you said Not now on, while the app is open. */
const notNow = new Set<string>();

/**
 * You on a line as your usual, the way a tap would put you there: a line of several with some
 * left, your usual number of it (no more than is left); a line shared evenly, you join it and it's
 * shared again with you in it; a line others claimed by hand, what's left. Null when you're on it
 * already or there's no room.
 */
export function withYourUsual(l: Line, claim: number): Tags | null {
  if ((l.tags[ME] ?? 0) > EPS) return null;
  const left = leftOf(l);
  if (l.qty > 1 && left > EPS) return withUnits(l, ME, Math.min(claim, left));
  if (l.mode === 'units') return left > EPS ? withUnits(l, ME, Math.min(claim, left)) : null;
  return plus(l, ME);
}

function exampleUsuals(lines: Line[]): Usual[] {
  return lines.flatMap((l) => {
    const known = EXAMPLE[l.name.trim().toLowerCase()];
    const claim = withYourUsual(l, 1)?.tags[ME] ?? 0;
    if (!known || claim < EPS) return [];
    return [
      { lineId: l.id, claim, ...known, reason: `You had it ${known.times} of ${known.of} times` },
    ];
  });
}

/** Off for now (the founder, 9 Dec): no usuals card on Items, and nothing asked of the server. */
export const SHOW_USUALS = false;

/**
 * Your usuals on this bill that you can still take: on a line that's there, that you're not on
 * yet, with room. Empty once the damage is revealed or after Not now.
 */
export function useUsuals(bill: Bill): { usuals: Usual[]; notNow: () => void } {
  // Reads the receipt as it changes in place: not to be memoised by the React Compiler.
  'use no memo';
  const lines = receiptOf(bill.id)?.lines ?? [];
  const open =
    SHOW_USUALS && bill.status !== 'wait' && bill.status !== 'settled' && !notNow.has(bill.id);
  const lineIds = lines.map((l) => l.id).join(',');
  const [fetched, setFetched] = useState<{ bill: string; usuals: Usual[] }>();
  const [, redraw] = useState(0);

  useEffect(() => {
    if (!LIVE || !open || !lineIds) return;
    let gone = false;
    // A bill still being made has a phone-only id: this misses, and runs again once it's real.
    api
      .get<{ usuals: Usual[] }>(`/api/v1/bills/${bill.id}/usuals`)
      .then((a) => !gone && setFetched({ bill: bill.id, usuals: a.usuals }))
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [bill.id, open, lineIds]);

  const all = LIVE ? (fetched?.bill === bill.id ? fetched.usuals : []) : exampleUsuals(lines);
  const usuals = open
    ? all.filter((u) => {
        const l = lines.find((x) => x.id === u.lineId);
        return l ? withYourUsual(l, u.claim) !== null : false;
      })
    : [];
  return {
    usuals,
    notNow: () => {
      notNow.add(bill.id);
      redraw((n) => n + 1);
    },
  };
}
