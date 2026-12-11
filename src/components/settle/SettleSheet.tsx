/**
 * Settle up in the tagging screen's look, "Mirror" (the founder, 11 Dec: "you see how we changed the
 * look of the items page, I want something influenced like that for the settle page"; he picked
 * Mirror of four styles and five takes on it, then "I don't need that white spacing on top"):
 *
 * THE SHEET, frozen at the top: the bill's lime (a group's own colour, as its page's banner) RUNS UP
 * UNDER THE CLOCK, with no white top line and no rounded edge, and the round buttons sit on it:
 * Back on the left; on the right the clock (Payments, `PaymentsSheet`: what's been paid and what's
 * still open) and the ⋮ (Reopen bill and Delete bill on a bill, Group settings and Delete group on
 * a group). They replaced the pencil (the founder, 12 Dec: "this needs to be replaced. We should
 * have a payments recorded activities symbol and the three dots"). Then the name in the poster type, where you stand ("JAY OWES YOU") over the amount, the
 * number in green with a + or red with a − (large type keeps it readable on the colour; the words
 * stay ink), and beside both the coins of who's on it, tumbled, each the bigger the more money
 * between you and them (tap them for the pay card). Under that two plain numbers, no tiles: a
 * bill's Total (opens the bill) and Your share (opens your card); a group's Total spent and Your
 * share. It ends in the tagging screen's tabs: To settle (who you pay or collect from, a card each)
 * and Everyone on a bill; To settle, Bills and Everyone on a group. The dark pay bar floats at the
 * bottom.
 */
import { type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ME } from '@/data/mock';
import { nameOf } from '@/data/quick';
import type { Bill, PersonId } from '@/data/types';
import { inr } from '@/lib/format';
import { colors, fonts, gutter, radius, stroke } from '@/theme/tokens';

import { MoneyCoins } from '../group/MoneyCoins';
import { Icon } from '../Icon';
import { NameBlock } from '../receipt/ItemsPage';
import { Txt } from '../Txt';

import { HeadRound } from './parts';
import type { Settler } from './PayPopup';
import { Face, listNames } from './SettlePage';

/** One gap down the sheet, as the tagging screen's. */
export const GAP = 16;
const COINS_W = 150;
const COINS_H = 116;

/** A number on the sheet: its label, the number, and what tapping it does, if anything. */
export type Fact = { label: string; value: string; onPress?: () => void };

export function SettleSheet({
  bill,
  list,
  facts,
  fill,
  onBack,
  onPayments,
  onMenu,
  onCoins,
  children,
}: {
  bill: Bill;
  list: Settler[];
  facts: Fact[];
  /** The sheet's colour: lime on a bill, a group's own. */
  fill?: string;
  onBack: () => void;
  /** The clock on the right: Payments. */
  onPayments: () => void;
  /** The ⋮ beside it, when there's anything in it. */
  onMenu?: () => void;
  onCoins: () => void;
  /** The tabs, at the sheet's foot. */
  children?: ReactNode;
}) {
  'use no memo';
  const insets = useSafeAreaInsets();
  const open = list.filter((x) => !x.done);
  const owe = open.filter((x) => x.way === 'owe');
  const owed = open.filter((x) => x.way === 'owed');
  const sum = (xs: Settler[]) => xs.reduce((a, x) => a + x.amount, 0);
  const amount = owe.length ? sum(owe) : sum(owed);
  const words = owe.length
    ? `You owe ${listNames(owe.map((x) => x.person))}`
    : owed.length
      ? `${listNames(owed.map((x) => x.person))} ${owed.length === 1 ? 'owes' : 'owe'} you`
      : 'You’re square';
  // The number takes the colour (large type keeps it readable on the lime); the words stay ink.
  const sign = owe.length ? '−' : owed.length ? '+' : '';
  const color = owe.length ? colors.outText : owed.length ? colors.inText : colors.ink;
  // A coin's size: the money still between you and them; yours, all of it.
  const between = (id: PersonId) =>
    id === ME ? amount : open.filter((x) => x.person === id).reduce((a, x) => a + x.amount, 0);

  return (
    <View style={[styles.band, { paddingTop: insets.top + 8 }, fill ? { backgroundColor: fill } : null]}>
      <View style={styles.buttons}>
        <HeadRound icon="back" label="Back" onPress={onBack} />
        <View style={styles.right}>
          <HeadRound icon="history" label="Payments" onPress={onPayments} />
          {onMenu ? <HeadRound icon="more" label="More" onPress={onMenu} /> : null}
        </View>
      </View>
      <View style={styles.row}>
        <View style={styles.left}>
          <NameBlock bill={bill} />
          <View accessible accessibilityLabel={`${words}, ${inr(amount)}`}>
            <Txt variant="eyebrow" color={colors.inkSoft} numberOfLines={2}>
              {words.toUpperCase()}
            </Txt>
            <Txt numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[styles.big, { color }]}>
              {`${sign}${inr(amount)}`}
            </Txt>
          </View>
        </View>
        <MoneyCoins
          group={bill}
          width={COINS_W}
          height={COINS_H}
          onPress={onCoins}
          sizeBy={between}
          say="The bigger the coin, the more money between you. Tap to settle."
        />
      </View>
      <View style={styles.facts}>
        {facts.map((f, i) => {
          const inner = (
            <>
              <Txt variant="eyebrow" color={colors.inkSoft} numberOfLines={1}>
                {f.label}
              </Txt>
              <View style={styles.factRow}>
                <Txt variant="rowTitle" numberOfLines={1} style={styles.num}>
                  {f.value}
                </Txt>
                {f.onPress ? <Icon name="chevron" size={14} strokeWidth={3} color={colors.ink} /> : null}
              </View>
            </>
          );
          return (
            <View key={f.label} style={[styles.fact, i > 0 && styles.factRule]}>
              {f.onPress ? (
                <Pressable
                  onPress={f.onPress}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`${f.label} ${f.value}. Show it`}
                  style={({ pressed }) => pressed && { opacity: 0.6 }}>
                  {inner}
                </Pressable>
              ) : (
                <View accessible accessibilityLabel={`${f.label} ${f.value}`}>
                  {inner}
                </View>
              )}
            </View>
          );
        })}
      </View>
      {children}
    </View>
  );
}

/**
 * The `tabs` look's To settle: who you still pay or collect from, a card each, most money first,
 * then the ones already paid, faded. Tap one for the pay card on them.
 */
export function SettleRows({ list, onPay }: { list: Settler[]; onPay: (index: number) => void }) {
  'use no memo';
  if (!list.length)
    return (
      <Txt variant="body" color={colors.inkSoft} style={styles.none}>
        Nothing to settle between you and anyone here.
      </Txt>
    );
  return (
    <View style={styles.rows}>
      {list.map((x, i) => {
        const name = nameOf(x.person);
        const owe = x.way === 'owe';
        const say = x.done
          ? x.via
            ? `Settled through ${x.via}`
            : owe
              ? `You paid ${name}`
              : `${name} paid you`
          : owe
            ? `You owe ${name}`
            : `${name} owes you`;
        const body = (
          <>
            <Face id={x.person} size={44} />
            <View style={styles.rowWho}>
              <Txt variant="title" numberOfLines={1}>
                {name}
              </Txt>
              <Txt variant="rowSub" color={colors.inkSoft} numberOfLines={1}>
                {say}
              </Txt>
            </View>
            <View style={styles.rowRight}>
              <Txt
                variant="card"
                numberOfLines={1}
                color={x.done ? colors.inkSoft : owe ? colors.outText : colors.inText}
                style={styles.num}>
                {`${x.done ? '' : owe ? '−' : '+'}${inr(x.amount)}`}
              </Txt>
              {x.done ? (
                <View style={styles.pill}>
                  <Txt variant="label">{owe ? 'Paid' : 'Collected'}</Txt>
                </View>
              ) : (
                <View style={[styles.pill, owe && styles.pillGo]}>
                  <Txt variant="label" color={owe ? colors.onGo : colors.ink}>
                    {owe ? 'Pay' : 'Remind'}
                  </Txt>
                </View>
              )}
            </View>
          </>
        );
        return x.done ? (
          <View key={x.person} style={[styles.card, styles.cardDone]} accessible accessibilityLabel={`${say}, ${inr(x.amount)}`}>
            {body}
          </View>
        ) : (
          <Pressable
            key={x.person}
            onPress={() => onPay(i)}
            accessibilityRole="button"
            accessibilityLabel={`${say}, ${inr(x.amount)}. ${owe ? 'Pay' : 'Remind'}`}
            style={({ pressed }) => [styles.card, pressed && { opacity: 0.7 }]}>
            {body}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  /** The colour from the very top of the screen (under the clock) down to the tabs. */
  band: { backgroundColor: colors.tabBand, gap: GAP },
  /** Back on the left, the pencil on the right, both on the colour. */
  buttons: { flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: gutter, marginBottom: -4 },
  right: { flexDirection: 'row', gap: 10 },
  row: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, marginHorizontal: 20 },
  left: { flexShrink: 1, minWidth: 0 },
  big: { fontFamily: fonts.poster, fontSize: 36, lineHeight: 38, fontVariant: ['tabular-nums'] },
  facts: { flexDirection: 'row', marginHorizontal: 20 },
  fact: { flex: 1, minWidth: 0 },
  factRule: { paddingLeft: 16, borderLeftWidth: 1.5, borderLeftColor: colors.line },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  num: { fontVariant: ['tabular-nums'] },

  rows: { paddingHorizontal: gutter, gap: 12 },
  none: { paddingHorizontal: gutter, paddingTop: 8 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 76,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: stroke.m,
    borderColor: colors.ink,
    borderRadius: 20,
    backgroundColor: colors.paper,
  },
  cardDone: { opacity: 0.45 },
  rowWho: { flex: 1, minWidth: 0, gap: 2 },
  rowRight: { alignItems: 'flex-end', gap: 6 },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: stroke.s,
    borderColor: colors.line,
    backgroundColor: colors.paper,
  },
  pillGo: { backgroundColor: colors.go },
});
