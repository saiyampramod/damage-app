/**
 * Settle up for a group (the founder, 1 Dec: "the group settle up looks good"), the look every
 * Settle up shares (`SettlePage`):
 *
 * - On top: Back, the group's name over its date and how many people, and the pencil (Edit group).
 * - Who you owe or who owes you across the group's combined tally, and the amount, big, with the
 *   round Pay (or the bell to remind them): it opens the pay card (`PayPopup`) on whoever you owe
 *   most. `start` opens it on them.
 * - Two tiles: Total spent and Bills (his call: "just show total spend and no of bills").
 * - Still to settle: who you still owe (− in red) or who still owes you (+ in green) in the tally.
 * - Tap a tag for the pay card on them (his call, 1 Dec); once paid, it moves to the end, faded.
 * - BILLS: every bill in the group, newest first, as the Bills tab's cards (`BillLine` `card`, his
 *   call: "the line items style"): the mini tag, the name, date and total, and what it means for you.
 * - The dark pay bar floating at the bottom (`usePayCard`), which opens the pay card too.
 *
 * Replaced (1 Dec): the tile in the group's colour on top, the hall of fame cards (`fame.ts`
 * `groupBadges`), the rows of who you pay and the bills as BILL | AMOUNT.
 */
import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ME, people } from '@/data/mock';
import { billsIn, leftOn, toItem, useStore } from '@/data/store';
import type { Bill, PersonId } from '@/data/types';
import { inr } from '@/lib/format';

import { BillLine } from '../BillLine';

import type { Settler } from './PayPopup';
import {
  Balance,
  SectionTitle,
  SettleHead,
  StillToSettle,
  Tile,
  Tiles,
  dayOf,
  pageStyles,
  usePayCard,
} from './SettlePage';

/**
 * Who you settle with in the group's combined tally, most money first. Accounts only: a guest is
 * never in a group's tally.
 */
export function groupSettlersOf(group: Bill): Settler[] {
  const order = (p: PersonId) => group.people.indexOf(p);
  return (
    group.transfers
      .filter((t) => (t.from === ME || t.to === ME) && !people[t.from]?.guest && !people[t.to]?.guest)
      .map((t) => ({
        person: t.from === ME ? t.to : t.from,
        way: t.from === ME ? ('owe' as const) : ('owed' as const),
        amount: t.done ? t.amount : leftOn(t),
        done: t.done,
        items: [toItem(group, t)],
        what: group.name,
      }))
      // Still to pay first, paid ones after (the founder, 21 Nov: "move them to the side and the pending
      // ones come first"); then most money first, as Home's People row (ties in the group's order).
      .sort((a, b) => Number(a.done) - Number(b.done) || b.amount - a.amount || order(a.person) - order(b.person))
  );
}

export function GroupSettle({ group, start }: { group: Bill; start?: PersonId }) {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  useStore();
  const insets = useSafeAreaInsets();
  const list = groupSettlersOf(group);
  const pay = usePayCard(list, start);
  const inside = billsIn(group.id);
  const spent = inside.reduce((a, b) => a + b.total, 0);
  const bills = [...inside].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <View style={pageStyles.screen}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + pay.room }}
        showsVerticalScrollIndicator={false}>
        <SettleHead
          title={group.name}
          sub={`${dayOf(group)} · ${group.people.length} people`}
          onEdit={() => router.push({ pathname: '/group/new', params: { id: group.id } })}
        />
        <Balance list={list} onPay={() => pay.open()} />
        <Tiles>
          <Tile label="Total spent" value={inr(spent)} />
          <Tile label="Bills" value={String(inside.length)} />
        </Tiles>
        <StillToSettle list={list} onPay={pay.open} />

        <SectionTitle text="BILLS" />
        {/* BillLine's cards keep their own gutter and gap. */}
        {bills.map((b) => (
          <BillLine key={b.id} bill={b} card />
        ))}
      </ScrollView>

      {pay.layer}
    </View>
  );
}
