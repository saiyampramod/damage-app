/**
 * The look every Settle up shares (the founder, 1 Dec, from a wallet app's home he sent on 30 Nov):
 * a bill's (`BillSettle`) and a group's (`GroupSettle`) are built from these, in this order, so they
 * read alike. A person's (`PersonSettle`) is to move onto them once the founder has seen it.
 *
 * - `SettleHead`: round Back, the title over a line of grey, the pencil when there is one.
 * - `Balance`: who you owe or who owes you ("You owe Riya and Jay", red or green) over the amount,
 *   big, with a round lime button beside it: an arrow when you owe (Pay), a bell when you're owed
 *   (Remind). Both open the pay card. Nothing open: "You're square" and ₹0, no button.
 * - `Tiles` / `Tile`: two outlined tiles with a hard shadow, a label and a number each; yours lime.
 *   Never a number the page already shows (the founder doesn't want a number twice). A tile can be a
 *   button (`onPress`), with no arrow on it (his call, 1 Dec: "remove the arrows but let it be
 *   clickable"): on a bill, Total amount opens the bill as a pop-up and Your share opens your own
 *   card in Everyone's share below.
 * - `StillToSettle`: only the people you still owe or who still owe you (the founder, 1 Dec: "only
 *   the people that are owed or owe money"), as round tags with what's between you under each: − in
 *   red for what you owe them, + in green for what they owe you (his calls: symbols, not "owes" or
 *   "gets"; and always from your side, "why is Kabir in green when I have to pay him?", when it
 *   showed each person's own net, Kabir +₹2,100 for what the whole table owed him). Once paid either
 *   way, their tag moves to the end, faded, and can't be tapped (his call, 1 Dec).
 * - A tag is the way to pay (his calls, 1 Dec: "the peoples tags to be clickable to the pay options",
 *   and no pop-up of their share, "it just leads to the payment screen"): tap one for the pay card
 *   on them.
 * - `SectionTitle`: the small grey capitals over a list.
 * - `usePayCard`: the dark pay bar floating at the bottom (`PayBar`, his call again, 1 Dec: "why have
 *   you not added the black pay pop up in the bottom?") and the pay card it opens (`PayPopup`).
 *
 * No payments list on any of them (the founder, 1 Dec: "I don't want this part").
 */
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ME } from '@/data/mock';
import { letterOf, nameOf } from '@/data/quick';
import type { Bill, PersonId } from '@/data/types';
import { inr, shortDate } from '@/lib/format';
import { avatarColor, colors, gutter, radius, shadow, stroke } from '@/theme/tokens';

import { Icon } from '../Icon';
import { PeekRow } from '../PeekRow';
import { Txt } from '../Txt';

import { HeadRound } from './parts';
import { PayBar, PayPopup, type Settler } from './PayPopup';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** "Sun 8 Nov". */
export const dayOf = (b: Bill) => shortDate(new Date(`${b.date.slice(0, 10)}T12:00:00`));

const who = (p: PersonId) => (p === ME ? 'you' : nameOf(p));
/** "Riya", "Riya and Jay", "Om, Riya and Jay". */
export const listNames = (ids: PersonId[]) =>
  ids.length <= 2
    ? ids.map(who).join(' and ')
    : `${ids.slice(0, -1).map(who).join(', ')} and ${who(ids[ids.length - 1])}`;

/** The pay card's first stop: whoever you owe most, else whoever owes you most. */
export function payHome(list: Settler[]): number {
  const first = (k: 'owe' | 'owed') => list.findIndex((x) => !x.done && x.way === k);
  return first('owe') >= 0 ? first('owe') : Math.max(0, first('owed'));
}

export function SettleHead({ title, sub, onEdit }: { title: string; sub: string; onEdit?: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.head, { paddingTop: insets.top + 8 }]}>
      <HeadRound icon="back" label="Back" onPress={goBack} />
      <View style={styles.headMid}>
        <Txt variant="lead" numberOfLines={1} accessibilityRole="header" style={styles.center}>
          {title}
        </Txt>
        <Txt variant="rowSub" color={colors.inkSoft} numberOfLines={1} style={styles.center}>
          {sub}
        </Txt>
      </View>
      {onEdit ? <HeadRound icon="pen" label="Edit" onPress={onEdit} /> : <View style={styles.roundSpace} />}
    </View>
  );
}

/** Who you owe or who owes you over the amount, with the round Pay (or Remind) beside it. */
export function Balance({ list, onPay }: { list: Settler[]; onPay: () => void }) {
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
  const color = owe.length ? colors.outText : owed.length ? colors.inText : colors.inkSoft;
  return (
    <View style={styles.balance}>
      <View style={{ flex: 1, minWidth: 0 }} accessible accessibilityLabel={`${words}, ${inr(amount)}`}>
        <Txt variant="label" color={color}>
          {words}
        </Txt>
        <Txt
          variant="poster"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          style={[styles.num, styles.big]}>
          {inr(amount)}
        </Txt>
      </View>
      {open.length ? (
        <Pressable
          onPress={onPay}
          accessibilityRole="button"
          accessibilityLabel={owe.length ? `Pay ${inr(amount)}` : 'Remind them'}
          hitSlop={6}
          style={({ pressed }) => [styles.go, pressed && styles.goPressed]}>
          <Icon name={owe.length ? 'arrow' : 'bell'} size={24} strokeWidth={2.8} color={colors.onGo} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function Tiles({ children }: { children: ReactNode }) {
  return <View style={styles.tiles}>{children}</View>;
}

/** A tile: a label and a number. Yours is lime. With `onPress` it's a button (no arrow on it). */
export function Tile({
  label,
  value,
  mine,
  onPress,
}: {
  label: string;
  value: string;
  mine?: boolean;
  onPress?: () => void;
}) {
  const inner = (
    <>
      <Txt variant="small" color={colors.inkSoft} numberOfLines={1}>
        {label}
      </Txt>
      <Txt variant="title" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.num}>
        {value}
      </Txt>
    </>
  );
  if (!onPress) {
    return (
      <View style={[styles.tile, mine && styles.tileMine]} accessible accessibilityLabel={`${label} ${value}`}>
        {inner}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${value}. Show it`}
      style={({ pressed }) => [styles.tile, mine && styles.tileMine, pressed && styles.tilePressed]}>
      {inner}
    </Pressable>
  );
}

/** Where the pay card opens for someone: their place in it, or −1 when there's nothing to pay them. */
function payAt(list: Settler[], person: PersonId): number {
  const at = person === ME ? payHome(list) : list.findIndex((x) => x.person === person && !x.done);
  return at >= 0 && list[at] && !list[at].done ? at : -1;
}

export function SectionTitle({ text, aside }: { text: string; aside?: string }) {
  return (
    <View style={styles.title}>
      <Txt variant="eyebrow" color={colors.inkHint}>
        {text}
      </Txt>
      {aside ? <Txt variant="label">{aside}</Txt> : null}
    </View>
  );
}

export function Face({ id, size = 40 }: { id: PersonId; size?: number }) {
  return (
    <View
      style={[styles.face, { width: size, height: size, borderRadius: size / 2, backgroundColor: avatarColor(id) }]}
      accessibilityElementsHidden
      importantForAccessibility="no">
      <Txt variant={size >= 44 ? 'lead' : size >= 32 ? 'label' : 'micro'}>{letterOf(id)}</Txt>
    </View>
  );
}

/** A tag's cell, a little wider than the face so "−₹12,300" fits on one line. */
const CELL = 80;

/**
 * A person as a tag: their face, name and a number under it. Someone you settle with (or you) is a
 * button that opens the pay card on them; anyone else is just shown.
 */
function PersonTag({
  person,
  value,
  color = colors.ink,
  what,
  done,
  list,
  onPay,
}: {
  person: PersonId;
  value: string;
  color?: string;
  /** Paid either way: faded, and not a button. */
  done?: boolean;
  /** For the screen reader: "share 800", "owes you 800". */
  what: string;
  list: Settler[];
  onPay: (index: number) => void;
}) {
  'use no memo';
  const name = person === ME ? 'You' : nameOf(person);
  const at = payAt(list, person);
  const inner = (
    <>
      <Face id={person} size={56} />
      <Txt variant="label" numberOfLines={1}>
        {name}
      </Txt>
      <Txt variant="label" numberOfLines={1} color={color} style={styles.num}>
        {value}
      </Txt>
    </>
  );
  const words = `${name}, ${what} ${value.replace(/^[+−]/, '')}`;
  if (done) {
    return (
      <View style={[styles.cell, styles.cellDone]} accessible accessibilityLabel={words}>
        {inner}
      </View>
    );
  }
  return at >= 0 ? (
    <Pressable
      onPress={() => onPay(at)}
      accessibilityRole="button"
      accessibilityLabel={`${words}. Settle up`}
      style={({ pressed }) => [styles.cell, pressed && { opacity: 0.7 }]}>
      {inner}
    </Pressable>
  ) : (
    <View style={styles.cell} accessible accessibilityLabel={words}>
      {inner}
    </View>
  );
}

/**
 * Who you still owe (− in red) or who still owes you (+ in green), most money first, the pay card's
 * people (`settlersOf`, `groupSettlersOf`); tap one for the pay card on them. Paid ones go to the end,
 * faded and not tappable. Nobody to settle with at all, no row.
 */
export function StillToSettle({ list, onPay }: { list: Settler[]; onPay: (index: number) => void }) {
  // Redrawn on every store change: the list's payments change in place.
  'use no memo';
  if (!list.length) return null;
  const order = [...list.filter((x) => !x.done), ...list.filter((x) => x.done)];
  return (
    <>
      <SectionTitle text="STILL TO SETTLE" aside="tap to settle" />
      <PeekRow item={CELL} face={56} lead={gutter} contentContainerStyle={styles.faces}>
        {order.map((x) => (
          <PersonTag
            key={x.person}
            person={x.person}
            value={`${x.way === 'owed' ? '+' : '−'}${inr(x.amount)}`}
            color={x.way === 'owed' ? colors.inText : colors.outText}
            what={x.done ? (x.way === 'owed' ? 'paid you' : 'you paid them') : x.way === 'owed' ? 'owes you' : 'you owe them'}
            done={x.done}
            list={list}
            onPay={onPay}
          />
        ))}
      </PeekRow>
    </>
  );
}

/**
 * The pay card and the dark bar that opens it: `layer` goes last on the page (the bar floats at the
 * bottom; the card is mounted while open, runs its own close, then tells us); `room` is the space to
 * leave under the page so its end scrolls clear of the bar. `start` opens the card on them.
 */
export function usePayCard(list: Settler[], start?: PersonId) {
  const home = payHome(list);
  const startAt = start ? list.findIndex((x) => x.person === start) : -1;
  const [pop, setPop] = useState({ open: startAt >= 0, index: startAt >= 0 ? startAt : home });
  const open = (index = home) => setPop({ open: true, index });
  const layer = list.length ? (
    <>
      <PayBar list={list} open={pop.open} onPress={() => open()} />
      {pop.open ? (
        <PayPopup
          list={list}
          initialIndex={pop.index}
          onIndex={(i) => setPop((x) => ({ ...x, index: i }))}
          onClose={() => setPop((x) => ({ ...x, open: false }))}
        />
      ) : null}
    </>
  ) : null;
  return { open, layer, room: list.some((x) => !x.done) ? 110 : 32 };
}

export const pageStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  pad: { paddingHorizontal: gutter },
  num: { fontVariant: ['tabular-nums'] },
});

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: gutter },
  headMid: { flex: 1, minWidth: 0, alignItems: 'center' },
  center: { textAlign: 'center' },
  roundSpace: { width: 40, height: 40 },
  num: { fontVariant: ['tabular-nums'] },
  balance: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: gutter, marginTop: 24 },
  big: { fontSize: 48, lineHeight: 54 },
  go: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.go,
    borderWidth: stroke.m,
    borderColor: colors.ink,
    boxShadow: shadow.s,
  },
  goPressed: { transform: [{ translateX: 3 }, { translateY: 3 }], boxShadow: 'none' },
  tiles: { flexDirection: 'row', gap: 12, paddingHorizontal: gutter, marginTop: 16 },
  // Small boxes (the founder, 5 Dec: "make the boxes smaller"): the label over the number, no
  // more room than they need; it was a 92-tall box with the number at 26.
  tile: {
    flex: 1,
    gap: 2,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: stroke.m,
    borderColor: colors.ink,
    borderRadius: radius.m,
    backgroundColor: colors.paper,
    boxShadow: shadow.s,
  },
  tileMine: { backgroundColor: colors.highlight },
  tilePressed: { transform: [{ translateX: 3 }, { translateY: 3 }], boxShadow: 'none' },
  title: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: gutter,
    paddingTop: 28,
    paddingBottom: 8,
  },
  face: { borderWidth: stroke.s, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  faces: { paddingVertical: 4 },
  cell: { width: CELL, alignItems: 'center', gap: 4 },
  cellDone: { opacity: 0.4 },
});
