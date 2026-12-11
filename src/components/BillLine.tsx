/**
 * A bill as a line item, for everything on Bills after the first few price tags: the small price
 * tag (`MiniTag`: its colour says where it stands, a ₹ on it), the name, then the date and total
 * (never the group's badge or name, the founder's call, 29 Oct), and on the right the same amount
 * and words its price tag would show. Tap to open, hold to move it into a group.
 *
 * A person's page uses the same line for what's between you and them (the founder: "the bill
 * should look the same as in Bills"): `as` swaps in that amount, its words and its tag colour,
 * and a group gets its own badge and "Group · 4 bills".
 *
 * `card` (Bills' MORE BILLS, the founder's call, 27 Oct): a card like a bill on a group's page
 * (outline, hard shadow, a chevron), lime like the price tags with the tag's icon badge (8 Dec). A
 * bill's card names both its numbers (the founder, 8 Dec: "I am confused with the info here"; option
 * 1 of the "Bill Card Options" artifact): "27 Nov · Bill ₹6,200" under the name, and on the right what
 * it means for you, the words first ("Jay owes you") and your amount under them, green or red; with
 * no money of yours to move, just the words ("Tag your items", a tick and "Settled"). A settled one
 * is the lime washed out, never faded. A person's page uses the same cards (the founder, 28 Oct:
 * "the same as the more bills section").
 *
 * A group's card is a stack (the founder, 27 Oct): two more cards behind it, EXACTLY its size, each
 * shifted a step so their edges show (a pale lime one, then a white one), like a deck. Where they
 * show is still the founder's pick (28 Oct): see `STEP`.
 *
 * `swipeToSettle` (a group's page, the founder, 16 Nov): swipe a card left and it slides aside to
 * show "Settle up" underneath it on lime, a block the card's height with the card's outline,
 * corners and hard shadow (the founder, 16 Nov: "add a lime background behind the settle up"); tap
 * it for that bill's Settle up (`/settle?bill=`). Only a bill whose damage is revealed has one, so
 * a bill still being tagged doesn't swipe. One card open at a time; tapping the card closes it.
 */
import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import { billsIn, groupColor } from '@/data/store';
import type { Bill } from '@/data/types';
import { inr, shortDate } from '@/lib/format';
import { colors, fonts, gutter, shadow, stroke } from '@/theme/tokens';

import { BillIcon } from './BillIcon';
import { miniTone, tagFor } from './billTag';
import { GroupBadge } from './group/GroupBadge';
import { Icon } from './Icon';
import { KIND_ICON } from './group/kinds';
import { BillTag, type MiniTone } from './ledger/parts';
import { Signed, signed, wayColor } from './money/Signed';
import { Txt } from './Txt';

/**
 * How far each slip behind a group's card peeks out to the left of the one in front. The stack fits the
 * same box as any other card: the back slip sits on the cards' left line, the group's card steps in two
 * steps, and nothing hangs past either edge (27 Oct). Only the slips' outlines show, and the group's
 * card gives the two steps back from its own padding, so its icon and name line up with the cards
 * above and below (the founder, 28 Oct).
 */
const STEP = 3;
/** A card's padding on the left. */
const CARD_PAD = 12;
/** Room for the card's hard shadow inside the swipe's clipping box (`shadow.s` is 3px). */
const SHADOW = 4;
/** How far a card slides aside to show "Settle up" under it. */
const SETTLE_W = 112;
/** The gap between the slid card and the lime "Settle up" under it. */
const SETTLE_GAP = 8;

/** The one card swiped open right now, so opening another closes it. */
let openCard: SwipeableMethods | null = null;

export type LineAs = { value?: number; label: string; tone: MiniTone; muted?: boolean };

export function BillLine({
  bill,
  first = false,
  card = false,
  onLongPress,
  as,
  swipeToSettle = false,
}: {
  bill: Bill;
  first?: boolean;
  /** Draw it as a card in its tag's colour, with a chevron (Bills). */
  card?: boolean;
  onLongPress?: () => void;
  /** What to show in place of the bill's own tag: an amount with someone, its words, its colour. */
  as?: LineAs;
  /** A card only: swipe left to show "Settle up" under it (a group's page). */
  swipeToSettle?: boolean;
}) {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  const swipe = useRef<SwipeableMethods>(null);
  // A swipe isn't a tap. On a phone the swipe takes the touch from the card by itself; in a
  // browser the click still lands when the mouse comes up, so a drag marks itself from its start
  // until the card has come to rest, open or shut, and the card ignores a press in between (and
  // doesn't look pressed while it slides).
  const dragged = useRef(false);
  const [sliding, setSliding] = useState(false);
  // Steady callbacks: the swipe rebuilds its gesture whenever one changes, which mid-drag would
  // drop the drag.
  const startDrag = useCallback(() => {
    dragged.current = true;
    setSliding(true);
  }, []);
  // The browser's click comes a moment after the card settles, so the mark outlives it a little.
  const atRest = useCallback(() => {
    setSliding(false);
    setTimeout(() => {
      dragged.current = false;
    }, 300);
  }, []);
  // Open, a tap on the card only shuts it (the swipe sees to that on a phone; this covers the web).
  const isOpen = useRef(false);
  const willOpen = useCallback(() => {
    isOpen.current = true;
    if (openCard && openCard !== swipe.current) openCard.close();
    openCard = swipe.current;
  }, []);
  // The swipe shuts on the tap's way down, before the browser's click: hold "open" through it.
  const willClose = useCallback(() => {
    setTimeout(() => {
      isOpen.current = false;
    }, 300);
  }, []);
  const closed = useCallback(() => {
    if (openCard === swipe.current) openCard = null;
    atRest();
  }, [atRest]);
  const own = tagFor(bill);
  const t = as
    ? {
        ...own,
        value: as.value,
        label: as.label,
        muted: as.muted ?? false,
        amount: as.value === undefined ? inr(bill.total) : signed(as.value),
      }
    : own;
  const tone = as ? as.tone : miniTone(bill);
  const isGroup = bill.kind === 'group';
  // A group as a plain line carries its own badge. On Bills a group's own card has no badge (the
  // founder, 27 Oct): the stack already says "group". A BILL never carries its group's badge or
  // name (the founder, 29 Oct): a bill in a group shows its date and total like any other.
  const badge =
    isGroup && !card
      ? { name: bill.name, color: groupColor(bill), icon: KIND_ICON[bill.groupKind ?? 'outing'] }
      : undefined;
  const date = shortDate(new Date(`${bill.date}T12:00:00`));
  const sub = isGroup ? `Group · ${billsIn(bill.id).length} bills` : `${date} · ${inr(bill.total)}`;
  // A bill's card says which number is which (the founder, 8 Dec): "27 Nov · Bill ₹6,200".
  const billCard = card && !isGroup;
  const day = date.replace(/^\S+ /, '');
  const words = t.label ? t.label[0].toUpperCase() + t.label.slice(1) : '';
  // Like its tag: only what you owe is red; money coming back stays black (no green on bills).
  const coloured = t.value !== undefined && !t.muted && t.value <= -0.5;
  // A card reads like the bill's price tag (the founder, 8 Dec: "I want these also to match how the
  // big bills are shown"): lime, the tag's white icon badge in place of the small ₹ tag, and the
  // number red when you owe, green when it's coming back, as the tag has it.
  const tagWay = card && t.value !== undefined && !t.muted && Math.abs(t.value) >= 0.5;
  // On a white or lime card the second line takes the softer ink, not the light grey, so it reads.
  const filled = card;
  const inner = (
    <>
      {card && !isGroup ? (
        <View style={[styles.badge, t.muted && styles.badgeOff]}>
          <BillIcon name={own.icon ?? 'receipt'} size={22} color={colors.ink} strokeWidth={2.1} />
        </View>
      ) : (
        <BillTag tone={tone} />
      )}
      <View style={styles.text}>
        <Txt variant="rowTitle" color={t.muted && !card ? colors.inkMuted : colors.ink} numberOfLines={1}>
          {bill.name}
        </Txt>
        <View style={styles.sub}>
          {badge ? <GroupBadge group={badge} size={16} /> : null}
          <Txt
            variant="rowSub"
            color={filled ? colors.inkSoft : colors.inkHint}
            numberOfLines={1}
            style={{ flexShrink: 1 }}>
            {billCard ? (
              <>
                {day} · Bill{' '}
                <Txt variant="rowSub" color={colors.ink} style={styles.total}>
                  {inr(bill.total)}
                </Txt>
              </>
            ) : (
              sub
            )}
          </Txt>
        </View>
      </View>
      <View style={styles.right}>
        {billCard ? (
          tagWay ? (
            // What it means for you, then your amount under it: the words say which way.
            <>
              <Txt variant="small" color={colors.ink} numberOfLines={1}>
                {words}
              </Txt>
              <Txt variant="rowTitle" color={wayColor(t.value!)}>
                {inr(Math.abs(t.value!))}
              </Txt>
            </>
          ) : (
            // Nothing of yours to pay or collect: just what it's waiting on, or that it's done.
            <View style={styles.state}>
              {t.muted ? <Icon name="check" size={14} strokeWidth={3} color={colors.ink} /> : null}
              <Txt variant="label" color={colors.ink} numberOfLines={1}>
                {words}
              </Txt>
            </View>
          )
        ) : tagWay ? (
          <Txt variant="rowTitle" color={wayColor(t.value!)}>
            {signed(t.value!)}
          </Txt>
        ) : coloured ? (
          <Signed value={t.value!} />
        ) : (
          <Txt variant="rowTitle" color={t.muted && !card ? colors.inkMuted : colors.ink}>
            {t.amount}
          </Txt>
        )}
        {billCard ? null : (
          <Txt variant="small" color={colors.inkSoft} numberOfLines={1}>
            {t.label}
          </Txt>
        )}
      </View>
    </>
  );
  const a11y = billCard
    ? `${bill.name}, ${day}, bill ${inr(bill.total)}. ${words}${tagWay ? ` ${inr(Math.abs(t.value!))}` : ''}`
    : `${bill.name}, ${sub}. ${t.amount}, ${t.label}`;

  if (card) {
    // Lime like every price tag. A settled one is the lime washed out, its words at full strength:
    // faded to half they were hard to read (the founder, 8 Dec: "improve the readability").
    const fill = t.muted ? colors.priceTagSettled : colors.priceTag;
    const edge = colors.line;
    // A bill has a Settle up once its damage is revealed, settled or not.
    const canSwipe = swipeToSettle && !isGroup && (bill.status === 'wait' || bill.status === 'settled');
    const settleUp = () => {
      swipe.current?.close();
      router.push({ pathname: '/settle', params: { bill: bill.id } });
    };
    const card_ = (
      <Pressable
        onPress={() => {
          if (dragged.current) return;
          if (isOpen.current) swipe.current?.close();
          else router.push(`/bill/${bill.id}`);
        }}
        onLongPress={onLongPress}
        delayLongPress={450}
        accessibilityRole="button"
        accessibilityLabel={a11y}
        accessibilityHint={canSwipe ? 'Swipe left to settle up' : undefined}
        style={({ pressed }) => [
          styles.card,
          { backgroundColor: fill },
          isGroup && { paddingLeft: CARD_PAD - STEP * 2 },
          t.muted && styles.cardOff,
          pressed && !t.muted && !sliding && styles.cardPressed,
        ]}>
        {inner}
        <Icon name="chevron" size={18} strokeWidth={2.6} color={colors.inkSoft} />
      </Pressable>
    );
    return (
      <View style={[styles.cardSlot, isGroup && { paddingLeft: STEP * 2 }]}>
        {isGroup ? (
          // The stack: two slips the card's size behind it, the back one on the left line.
          <>
            <View
              pointerEvents="none"
              style={[styles.slip, { left: 0, right: STEP * 2, borderColor: edge, backgroundColor: colors.paper }]}
            />
            <View
              pointerEvents="none"
              style={[
                styles.slip,
                { left: STEP, right: STEP, borderColor: edge, backgroundColor: t.muted ? colors.paper : colors.tagGroupSlip },
              ]}
            />
          </>
        ) : null}
        {canSwipe ? (
          <Swipeable
            ref={swipe}
            friction={1}
            overshootRight={false}
            rightThreshold={SETTLE_W / 3}
            containerStyle={styles.swipeBox}
            onSwipeableWillOpen={willOpen}
            onSwipeableWillClose={willClose}
            onSwipeableClose={closed}
            onSwipeableOpen={atRest}
            onSwipeableOpenStartDrag={startDrag}
            onSwipeableCloseStartDrag={startDrag}
            renderRightActions={() => (
              <Pressable
                onPress={settleUp}
                accessibilityRole="button"
                accessibilityLabel={`Settle up ${bill.name}`}
                style={styles.settle}>
                {({ pressed }) => (
                  <View style={[styles.settleFill, pressed && styles.cardPressed]}>
                    <Txt style={styles.settleText}>Settle up</Txt>
                  </View>
                )}
              </Pressable>
            )}>
            {card_}
          </Swipeable>
        ) : (
          card_
        )}
      </View>
    );
  }

  return (
    <Pressable
      onPress={() => router.push(`/bill/${bill.id}`)}
      onLongPress={onLongPress}
      delayLongPress={450}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.pressed }]}>
      {first ? null : <View style={styles.rule} />}
      {inner}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 72,
    paddingVertical: 12,
    paddingHorizontal: gutter,
  },
  rule: {
    position: 'absolute',
    top: 0,
    left: 70,
    right: 0,
    height: 1,
    backgroundColor: colors.hairline,
  },
  /** The card: a bill on a group's page, in its tag's colour. */
  cardSlot: { marginHorizontal: gutter, marginBottom: 12 },
  /** A card behind a group's card: the same size and shape, only shifted left. */
  slip: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderWidth: stroke.s,
    borderRadius: 18,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 72,
    paddingVertical: 12,
    paddingLeft: CARD_PAD,
    paddingRight: 10,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: 18,
    boxShadow: shadow.m,
  },
  /** Settled: the washed-out lime (its fill) and the tag's smaller shadow; never faded, so it reads. */
  cardOff: { boxShadow: shadow.xs },
  /** The tag's icon badge: white, the app's outline and a small hard shadow. */
  badge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: stroke.m,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    boxShadow: shadow.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeOff: { boxShadow: 'none' },
  /** The bill's total on a card, in full ink after the softer "27 Nov · Bill". */
  total: { fontFamily: fonts.bodyHeavy },
  /** A card's words with nothing to pay: a tick before "Settled". */
  state: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  /** The swipe clips what slides past the card's edges; this keeps the hard shadow inside it. */
  swipeBox: { marginRight: -SHADOW, marginBottom: -SHADOW, paddingRight: SHADOW, paddingBottom: SHADOW },
  /** Under the card, on its right: lime, the card's height, outline, corners and shadow. */
  settle: { width: SETTLE_W, paddingLeft: SETTLE_GAP, paddingRight: SHADOW, paddingBottom: SHADOW },
  settleFill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.go,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: 18,
    boxShadow: shadow.m,
  },
  settleText: { fontFamily: fonts.bodyHeavy, fontSize: 16, lineHeight: 20, color: colors.onGo },
  cardPressed: { transform: [{ translateX: 2 }, { translateY: 2 }], boxShadow: 'none' },
  text: { flex: 1, minWidth: 0, gap: 3 },
  sub: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  right: { alignItems: 'flex-end', gap: 1, maxWidth: 130 },
});
