/**
 * Settle up for a group, in the Mirror look (`SettleSheet`; the founder, 11 Dec, "Group · its
 * colour"):
 *
 * - THE SHEET, frozen on top, in the group's own colour run up under the clock: round Back, then the
 *   clock (Payments, `PaymentsSheet`: through the group and on its bills) and the ⋮ (Group settings,
 *   and Delete group for its creator, which opens Group settings with its question up), the name, where you stand in the group's combined tally over the amount,
 *   the coins (they open the pay card on whoever you owe most; `start` opens it on them), then Total
 *   spent and Your share across its bills (Your share opens Everyone).
 * - Its tabs: TO SETTLE, who you still pay or collect from in the tally, a card each with Pay or
 *   Remind (tap for the pay card on them), paid ones after, faded; BILLS, every bill in it, newest
 *   first, as the Bills tab's cards (`BillLine` `card`: the mini tag, the name, date and total, what
 *   it means for you); EVERYONE, a card each, you first, the same as a bill's Everyone (the founder,
 *   12 Dec: "see how the everyone in bills have a drop down, I want the same in group"): their face,
 *   name and a chevron, how many bills and their share across them, and on the right what's still
 *   open for them, green with "To collect" or red with "To pay", or grey "Settled" / "Square". Tap
 *   to open it: BILL | SHARE | PAID, each bill they're on with their share of it and what they've
 *   put in on it (paid the bill, plus paid back, less got back), a small green "settled" under the
 *   ones they're square on; then what moved through the group's own tally, if anything; then the
 *   two in all, whose difference is what's open (the founder, 12 Dec: "can we also add the amount
 *   they paid? So people know why their balances are this"). Both come from the
 *   payments, the server's own rows, never from the phone working shares out again: what's open is
 *   their open payments in the group's tally (the same as To settle and the pay bar), and a bill is
 *   settled for them once every payment of theirs on it is done (or squared through the group).
 *   Worked out from the receipt instead, a bill could miss its "settled" over a rupee of rounding
 *   (the founder, 12 Dec: Riya paid ₹1,575 on Dali and lala, the phone made her share ₹1,574). Kept that
 *   simple on purpose (the founder, 12 Dec: "too much info… can we make it simpler?" over a first
 *   version with what each paid, paid back and what each bill left). It used to say "Paid ₹0" under
 *   everyone but the payer, which read as nobody having paid anyone back ("how would I know people
 *   those bills got settled?"): that was what they'd paid the restaurant.
 * - The dark pay bar floating at the bottom (`usePayCard`), which opens the pay card too.
 *
 * Replaced (11 Dec): the white top with the name over the date, the balance with the round Pay, the
 * Total spent and Bills tiles, Still to settle's faces and the BILLS list under them.
 */
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ME, people } from '@/data/mock';
import { nameOf } from '@/data/quick';
import {
  billsIn,
  byBill,
  coveredByGroup,
  groupColor,
  leftOn,
  openFor,
  toItem,
  totalsOf,
  useStore,
  type Totals,
} from '@/data/store';
import type { Bill, PersonId } from '@/data/types';
import { inr } from '@/lib/format';
import { colors, radius, stroke } from '@/theme/tokens';

import { BillLine } from '../BillLine';
import { Icon } from '../Icon';
import { ActionMenu, type MenuItem } from '../receipt/BillMenu';
import { BillTabs } from '../receipt/BillTabs';
import { Txt } from '../Txt';

import { PaymentsSheet } from './PaymentsSheet';
import type { Settler } from './PayPopup';
import { Face, pageStyles, usePayCard } from './SettlePage';
import { SettleRows, SettleSheet } from './SettleSheet';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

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
  const [tab, setTab] = useState<'settle' | 'bills' | 'everyone'>('settle');
  const [opened, setOpened] = useState<PersonId[]>([]);
  const [pop, setPop] = useState<'menu' | 'payments' | null>(null);
  const settings = (ask?: string) =>
    router.push({ pathname: '/group/new', params: ask ? { id: group.id, ask } : { id: group.id } });
  const menu: MenuItem[] = [
    { icon: 'settings', label: 'Group settings', onPress: () => settings() },
    ...(group.isOwner !== false
      ? [{ icon: 'trash' as const, label: 'Delete group', danger: true, onPress: () => settings('delete') }]
      : []),
  ];
  const toggle = (p: PersonId) => setOpened((o) => (o.includes(p) ? o.filter((x) => x !== p) : [...o, p]));
  const scroll = useRef<ScrollViewInstance>(null);
  const list = groupSettlersOf(group);
  const pay = usePayCard(list, start);
  const inside = billsIn(group.id);
  const spent = inside.reduce((a, b) => a + b.total, 0);
  const bills = [...inside].sort((a, b) => b.date.localeCompare(a.date));
  const openCount = list.filter((x) => !x.done).length;
  const totals = totalsOf(group);
  const everyone = [ME, ...group.people.filter((p) => p !== ME)].filter((p) => group.people.includes(p));
  const show = (t: typeof tab) => {
    setTab(t);
    scroll.current?.scrollTo({ y: 0, animated: true });
  };
  // Your share: Everyone, with your own card (first) open.
  const showMine = () => {
    setOpened((o) => (o.includes(ME) ? o : [...o, ME]));
    show('everyone');
  };

  const sheet = (
    <SettleSheet
      bill={group}
      list={list}
      fill={groupColor(group)}
      onBack={goBack}
      onPayments={() => setPop('payments')}
      onMenu={() => setPop('menu')}
      onCoins={() => pay.open()}
      facts={[
        { label: 'TOTAL SPENT', value: inr(spent) },
        { label: 'YOUR SHARE', value: inr(totals.get(ME)?.share ?? 0), onPress: showMine },
      ]}>
      <BillTabs
        steps={[
          ['settle', 'To settle', openCount === 0 && list.length > 0, openCount || undefined],
          ['bills', 'Bills', false, inside.length],
          ['everyone', 'Everyone', false],
        ]}
        value={tab}
        onChange={setTab}
        label="Settle up"
      />
    </SettleSheet>
  );

  return (
    <View style={pageStyles.screen}>
      {/* FROZEN: the sheet and its tabs stay put; only the list under them scrolls. */}
      <View style={styles.frozen}>{sheet}</View>
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: 16, paddingBottom: insets.bottom + pay.room }}
        showsVerticalScrollIndicator={false}>
        {tab === 'settle' ? (
          <SettleRows list={list} onPay={pay.open} />
        ) : tab === 'bills' ? (
          // BillLine's cards keep their own gutter and gap.
          bills.map((b) => <BillLine key={b.id} bill={b} card />)
        ) : (
          <View style={pageStyles.pad}>
            {everyone.map((p) => (
              <PersonCard
                key={p}
                group={group}
                person={p}
                totals={totals.get(p)}
                open={opened.includes(p)}
                onToggle={() => toggle(p)}
              />
            ))}
          </View>
        )}
      </ScrollView>
      {pay.layer}
      <PaymentsSheet source={group} open={pop === 'payments'} onClose={() => setPop(null)} />
      <ActionMenu open={pop === 'menu'} items={menu} onClose={() => setPop(null)} />
    </View>
  );
}

/**
 * Someone's card in a group's Everyone: who, their share across its bills, what's still open for
 * them, and, opened, how that adds up bill by bill (`byBill`).
 */
function PersonCard({
  group,
  person,
  totals,
  open,
  onToggle,
}: {
  group: Bill;
  person: PersonId;
  totals: Totals | undefined;
  open: boolean;
  onToggle: () => void;
}) {
  'use no memo';
  const me = person === ME;
  const name = me ? 'You' : nameOf(person);
  const how = byBill(group, person);
  // What's still open for them: their payments in the group's tally, as To settle has them.
  const bal = openFor(group, person);
  const movedAny = how.rows.some((x) => Math.abs(x.moved) >= 0.5) || Math.abs(how.viaGroup) >= 0.5;
  // Their share and what they've put in, in all; the difference is what's open.
  const shareAll = how.rows.reduce((a, x) => a + x.share, 0);
  const paidAll = how.rows.reduce((a, x) => a + x.paid + x.moved, 0) + how.viaGroup;
  const sub = `${how.rows.length} ${how.rows.length === 1 ? 'bill' : 'bills'} · share ${inr(totals?.share ?? 0)}`;
  const [amount, color, pill] =
    bal <= -0.5
      ? [-bal, colors.outText, 'To pay']
      : bal >= 0.5
        ? [bal, colors.inText, 'To collect']
        : [totals?.share ?? 0, colors.inkSoft, movedAny ? 'Settled' : 'Square'];
  return (
    <View style={styles.card}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${sub}. ${pill} ${inr(amount)}`}
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.cardTop, pressed && { opacity: 0.7 }]}>
        <Face id={person} size={44} />
        <View style={styles.who}>
          <View style={styles.nameRow}>
            <Txt variant="title" numberOfLines={1} style={{ flexShrink: 1 }}>
              {name}
            </Txt>
            <View style={{ transform: [{ rotate: open ? '-90deg' : '90deg' }] }}>
              <Icon name="chevron" size={16} strokeWidth={2.8} color={colors.inkSoft} />
            </View>
          </View>
          <Txt variant="rowSub" color={colors.inkSoft} numberOfLines={1}>
            {sub}
          </Txt>
        </View>
        <View style={styles.right}>
          <Txt variant="card" color={color} numberOfLines={1} style={pageStyles.num}>
            {inr(amount)}
          </Txt>
          <View style={styles.pill}>
            <Txt variant="label">{pill}</Txt>
          </View>
        </View>
      </Pressable>
      {open ? (
        <View style={styles.body}>
          <View style={styles.head} accessibilityElementsHidden importantForAccessibility="no">
            <Txt variant="micro" color={colors.inkHint} style={styles.bill}>
              BILL
            </Txt>
            <Txt variant="micro" color={colors.inkHint} style={styles.col}>
              SHARE
            </Txt>
            <Txt variant="micro" color={colors.inkHint} style={styles.col}>
              PAID
            </Txt>
          </View>
          {how.rows.map((x) => {
            // Every payment of theirs on this bill done (or, for one with you, squared through the
            // group); or square on the whole group once money has moved (a group squared through its
            // tally settles every bill in it).
            const theirs = x.bill.transfers.filter((t) => t.from === person || t.to === person);
            const settled =
              (theirs.length > 0 &&
                theirs.every((t) => t.done || ((t.from === ME || t.to === ME) && coveredByGroup(x.bill, t)))) ||
              (Math.abs(bal) < 0.5 && movedAny);
            // What they've put in on it: paid the bill, plus paid back, less got back.
            const put = x.paid + x.moved;
            return (
              <View
                key={x.bill.id}
                style={styles.row}
                accessible
                accessibilityLabel={`${x.bill.name}, share ${inr(x.share)}, paid ${inr(put)}${settled ? ', settled' : ''}`}>
                <View style={styles.bill}>
                  <Txt variant="body" numberOfLines={2}>
                    {x.bill.name}
                  </Txt>
                  {settled ? (
                    <Txt variant="small" color={colors.inText}>
                      settled
                    </Txt>
                  ) : null}
                </View>
                <Txt variant="body" style={[styles.col, pageStyles.num]}>
                  {inr(x.share)}
                </Txt>
                <Txt variant="body" style={[styles.col, pageStyles.num]}>
                  {`${put < -0.5 ? '−' : ''}${inr(put)}`}
                </Txt>
              </View>
            );
          })}
          {Math.abs(how.viaGroup) >= 0.5 ? (
            <View style={styles.row}>
              <Txt variant="body" color={colors.inkSoft} style={styles.bill}>
                Through the group
              </Txt>
              <View style={styles.col} />
              <Txt variant="body" color={colors.inkSoft} style={[styles.col, pageStyles.num]}>
                {`${how.viaGroup < -0.5 ? '−' : ''}${inr(how.viaGroup)}`}
              </Txt>
            </View>
          ) : null}
          <View style={styles.total}>
            <Txt variant="lead" style={styles.bill}>
              In all
            </Txt>
            <Txt variant="lead" style={[styles.col, pageStyles.num]}>
              {inr(shareAll)}
            </Txt>
            <Txt variant="lead" style={[styles.col, pageStyles.num]}>
              {inr(paidAll)}
            </Txt>
          </View>
        </View>
      ) : null}
    </View>
  );
}

// Everyone's cards are a bill's Everyone cards (`BillSettle` `ShareCard`), measure for measure.
const styles = StyleSheet.create({
  frozen: { backgroundColor: colors.paper },
  card: {
    marginBottom: 12,
    borderWidth: stroke.m,
    borderColor: colors.ink,
    borderRadius: 20,
    backgroundColor: colors.paper,
    overflow: 'hidden',
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 84, paddingHorizontal: 14, paddingVertical: 12 },
  who: { flex: 1, minWidth: 0, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  right: { alignItems: 'flex-end', gap: 6 },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.chipEdge,
    backgroundColor: colors.inset,
  },
  body: { paddingHorizontal: 14, paddingBottom: 12, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.hairline },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
  bill: { flex: 1, minWidth: 0 },
  col: { minWidth: 64, textAlign: 'right' },
  total: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: stroke.s,
    borderTopColor: colors.ink,
  },
});
