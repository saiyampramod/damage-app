/**
 * A recurring bill (a rule in `data/recurring.ts`) as a price tag: black, the founder's colour for
 * recurring (27 Oct). How often it comes, the amount each time, when it's next, who it's split
 * with. In a group, the group's badge and name lead the kicker, as on a bill in a group. Tapping it
 * opens the rule (`/recurring?id=`). No button: nothing is due from you until it comes round.
 */
import { ME, people } from '@/data/mock';
import { dueText, nextDue, type Recurring } from '@/data/recurring';
import { billById, groupColor } from '@/data/store';
import { inr } from '@/lib/format';

import type { TagModel } from './billTag';
import { kindOfText } from './billKind';
import { KIND_ICON } from './group/kinds';

const EVERY = { weekly: 'weekly', monthly: 'monthly', yearly: 'yearly' } as const;

export function recurTag(r: Recurring): TagModel {
  const group = r.groupId ? billById(r.groupId) : undefined;
  return {
    tone: 'done',
    kind: 'recur',
    // Rent is a house, Wi-Fi the wifi mark; anything else the repeat arrows.
    icon: kindOfText(r.name) ?? 'repeat',
    kicker: group ? EVERY[r.repeat] : `Recurring · ${EVERY[r.repeat]}`,
    amount: r.amount === null ? 'Varies' : inr(r.amount),
    label: `Next on ${dueText(nextDue(r))}`,
    people: r.people.filter((p) => p !== ME && !people[p]?.guest),
    group: group
      ? { name: group.name, color: groupColor(group), icon: KIND_ICON[group.groupKind ?? 'outing'] }
      : undefined,
  };
}
