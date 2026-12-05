/**
 * Settle up, what you're owed on one bill or group: the founder's "Collect what you're owed"
 * (29 Oct), built as it is.
 *
 * - On top: YOU'RE OWED and what's still to come in, with Breakdown (the same head as what you
 *   owe, `MoneyHead`). The big number rolls down as people pay.
 * - Under it, one page per person who owes you (the founder's call, 29 Oct): THEIR money, a note
 *   with their name, over YOUR wallet. Swipe either and both move; the next person shows 30%.
 * - Drag their money down into your wallet (or tap it): that IS the payment: it drops in, it's
 *   marked paid in full, the totals roll, and your wallet flips over to its back: PAID, "Jay paid
 *   you ₹1,500" and an Undo button on the wallet, which flips it back and puts their money back.
 *   Both sides drag DOWN into a wallet (what you owe: your money into theirs).
 * - Nudge (on your wallet, for them) shakes it as the reminder goes out.
 *
 * `OwedSection` is the part under the top line, so Settle up (`SettleUp`) can stack it under what
 * you owe, with the summaries, in one scroll.
 */
import { useEffect, useState, type RefObject } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { ME, people } from '@/data/mock';
import { nameOf } from '@/data/quick';
import { grandTotal } from '@/data/receipt';
import {
  billById,
  coveredByGroup,
  itemKey,
  leftOn,
  paidOn,
  receiptOf,
  receive,
  toItem,
  totalsOf,
  useStore,
  wasReminded,
} from '@/data/store';
import type { Bill, PersonId, Transfer } from '@/data/types';
import { inr } from '@/lib/format';
import { colors, gutter, radius, shadow, stroke } from '@/theme/tokens';

import { Icon } from '../Icon';
import { Txt } from '../Txt';
import { nudgeItems } from '../v2/money';

import {
  CashNote,
  Dots,
  FLAP,
  HINT_H,
  Hint,
  MoneyHead,
  PaidStamp,
  Pages,
  SLIP_H,
  SettleScreen,
  Wallet,
  buzz,
  usePager,
  useRolled,
  useSizes,
} from './parts';


/** What you're owed on one bill or group, on its own screen. */
export function OwedWallets({ billId }: { billId: string }) {
  return (
    <SettleScreen>
      <OwedSection billId={billId} />
    </SettleScreen>
  );
}

/** What you're owed: the total, then one page per person, money over wallet. */
export function OwedSection({ billId, scroll }: { billId: string; scroll?: RefObject<unknown> }) {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  useStore();
  const { page, wallet } = useSizes();
  const bill = billById(billId);
  // A bill in a group leaves out what the group already covered.
  const mine = bill
    ? bill.transfers.filter(
        (t) =>
          t.to === ME && !people[t.from]?.guest && (bill.kind !== 'bill' || !coveredByGroup(bill, t)),
      )
    : [];
  // Who's on the screen is fixed when it opens: everyone still to pay you (or, when all have,
  // everyone who did), so someone who pays in full keeps their page.
  const [list] = useState<Transfer[]>(() => {
    const open = mine.filter((t) => !t.done);
    return open.length ? open : mine;
  });
  const pager = usePager(list.length, page, 0);
  const [pulled, setPulled] = useState<Record<string, boolean>>({});
  const [undos, setUndos] = useState<Record<string, () => void>>({});

  const owed = mine.reduce((a, t) => a + leftOn(t), 0);
  const received = mine.reduce((a, t) => a + paidOn(t), 0);
  const owedShown = useRolled(owed);
  const receivedShown = useRolled(received);
  if (!bill) return null;

  const share = totalsOf(bill).get(ME)?.share ?? 0;
  const r = receiptOf(bill.id);
  const billTotal = bill.kind === 'bill' && r ? grandTotal(r) : bill.total;
  const people_ = list.map((t) => t.from);

  /** Your money's out of their wallet: that's the payment, all of what's left, with Undo on the card. */
  function pull(t: Transfer) {
    if (!bill) return;
    const p = t.from;
    const n = leftOn(t);
    const undo = receive(toItem(bill, t), n);
    setPulled((m) => ({ ...m, [p]: true }));
    // Undo puts the money back in their wallet.
    setUndos((u) => ({
      ...u,
      [p]: () => {
        undo();
        setPulled((m) => ({ ...m, [p]: false }));
        setUndos((x) => {
          const c = { ...x };
          delete c[p];
          return c;
        });
      },
    }));
    buzz('done');
    // No toast: the card that lands and its Undo already say it (the founder, 29 Oct).
  }

  return (
    <>
      <MoneyHead
        label="YOU’RE OWED"
        amount={owedShown}
        lines={[
          [bill.kind === 'group' ? 'Spent together' : 'Total bill', inr(billTotal)],
          ['Your share', inr(share)],
          ['Received', inr(Math.round(receivedShown))],
        ]}
      />

      {list.length ? (
        <View style={styles.area}>
          <Pages pager={pager} page={page}>
            {list.map((x) => (
              <OwedPage
                key={`${x.from}:${x.to}`}
                bill={bill}
                t={x}
                page={page}
                walletH={wallet}
                pulled={!!pulled[x.from]}
                undo={undos[x.from]}
                scroll={scroll}
                onPull={() => pull(x)}
              />
            ))}
          </Pages>
          <Dots people={people_} index={pager.index} onPick={pager.goTo} />
        </View>
      ) : (
        <Txt variant="body" color={colors.inkSoft} style={styles.none}>
          Nobody owes you anything on this one.
        </Txt>
      )}
    </>
  );
}

/**
 * One person: their money, a note with their name, over YOUR wallet (one page per person, the
 * founder's call, 29 Oct). Drag it down into your wallet (or tap it) and that's the payment: the
 * note drops in, your wallet flips over to PAID, "Jay paid you ₹1,500" and Undo, which flips it
 * back and puts their money back on top.
 */
function OwedPage({
  bill,
  t,
  page,
  walletH,
  pulled,
  undo,
  scroll,
  onPull,
}: {
  bill: Bill;
  t: Transfer;
  page: number;
  walletH: number;
  pulled: boolean;
  undo?: () => void;
  scroll?: RefObject<unknown>;
  onPull: (p: PersonId) => void;
}) {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  const person = t.from;
  const name = nameOf(person);
  const item = toItem(bill, t);
  // In once you've dragged it (or they'd already paid it all). A part paid before still has the rest.
  const out = pulled || t.done;
  // From the note where it rests to inside your wallet's mouth.
  const drop = SLIP_H + HINT_H + FLAP;

  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const gone = useSharedValue(0);
  const shake = useSharedValue(0);
  useEffect(() => {
    if (out) return;
    tx.set(0);
    ty.set(0);
    gone.set(0);
  }, [out, tx, ty, gone]);

  const fall = () => {
    'worklet';
    tx.set(withTiming(0, { duration: 220 }));
    ty.set(withTiming(drop + 30, { duration: 280 }));
    gone.set(
      withTiming(1, { duration: 280 }, (done) => {
        if (done) scheduleOnRN(onPull, person);
      }),
    );
  };
  const pan = Gesture.Pan()
    .activeOffsetY([-8, 8])
    .failOffsetX([-16, 16])
    .onUpdate((e) => {
      tx.set(e.translationX * 0.6);
      ty.set(Math.max(-20, e.translationY));
    })
    .onEnd(() => {
      if (ty.get() > drop * 0.45) fall();
      else {
        tx.set(withSpring(0));
        ty.set(withSpring(0));
      }
    });
  // Dragging the money down mustn't scroll the page it sits in.
  if (scroll) pan.blocksExternalGesture(scroll as never);
  const tap = Gesture.Tap().onEnd(() => fall());
  const gesture = Gesture.Exclusive(pan, tap);

  const noteStyle = useAnimatedStyle(() => ({
    opacity: 1 - interpolate(gone.get(), [0.55, 1], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateX: tx.get() },
      { translateY: ty.get() },
      { scale: 1 - gone.get() * 0.5 },
      { rotate: `${tx.get() * 0.04}deg` },
    ],
  }));
  // Your wallet lifts to catch the money as it comes down, and shakes on Nudge.
  const walletStyle = useAnimatedStyle(() => {
    const k = interpolate(ty.get(), [0, drop], [0, 1], Extrapolation.CLAMP) * (1 - gone.get());
    return { transform: [{ translateX: shake.get() }, { translateY: -12 * k }, { scale: 1 + 0.04 * k }] };
  });
  // Paid: your wallet turns over to its back (PAID and Undo); Undo turns it back.
  const flip = useSharedValue(t.done ? 1 : 0);
  useEffect(() => {
    flip.set(withTiming(t.done ? 1 : 0, { duration: 520 }));
  }, [t.done, flip]);
  const frontFace = useAnimatedStyle(() => ({
    backfaceVisibility: 'hidden',
    transform: [{ perspective: 1000 }, { rotateY: `${flip.get() * 180}deg` }],
  }));
  const backFace = useAnimatedStyle(() => ({
    backfaceVisibility: 'hidden',
    transform: [{ perspective: 1000 }, { rotateY: `${flip.get() * 180 - 180}deg` }],
  }));

  function nudge() {
    shake.set(
      withSequence(
        withTiming(-9, { duration: 50 }),
        withTiming(9, { duration: 70 }),
        withTiming(-7, { duration: 70 }),
        withTiming(6, { duration: 70 }),
        withTiming(0, { duration: 60 }),
      ),
    );
    buzz();
    void nudgeItems([item]);
  }

  const reminded = wasReminded(itemKey(item));
  return (
    <View style={{ width: page }}>
      <View style={styles.noteSlot}>
        {out ? (
          <View style={styles.noteGone}>
            <Txt variant="label" color={colors.inkHint} numberOfLines={1}>
              {`${inr(paidOn(t))} from ${name}`}
            </Txt>
          </View>
        ) : (
          <GestureDetector gesture={gesture}>
            <Animated.View
              style={noteStyle}
              accessible
              accessibilityRole="button"
              accessibilityLabel={`${name} pays you ${inr(leftOn(t))}. Drag ${name}’s money into your wallet, or tap it`}>
              <CashNote dir="from" person={person} amount={inr(leftOn(t))} sub={bill.name} width={page} />
            </Animated.View>
          </GestureDetector>
        )}
      </View>
      <Hint dir="down" text={t.done ? `${name} has paid you` : `Drag ${name}’s money into your wallet`} />
      <Animated.View style={walletStyle}>
        {/* The front: your wallet, and Nudge for them. */}
        <Animated.View style={frontFace} pointerEvents={t.done ? 'none' : 'auto'}>
          <Wallet person={ME} width={page} height={walletH}>
            <Txt variant="title" numberOfLines={1} style={{ fontSize: 18, lineHeight: 23 }}>
              Your wallet
            </Txt>
            <Pressable
              onPress={nudge}
              accessibilityRole="button"
              accessibilityLabel={reminded ? `Nudge ${name} again` : `Nudge ${name}`}
              style={({ pressed }) => [styles.nudge, pressed && styles.nudgePressed]}>
              <Icon name="bell" size={16} strokeWidth={2.6} color={colors.ink} />
              <Txt variant="label">{reminded ? `Nudge ${name} again` : `Nudge ${name}`}</Txt>
            </Pressable>
          </Wallet>
        </Animated.View>
        {/* The back, once they've paid: PAID, what they paid, and Undo on the wallet itself. */}
        <Animated.View
          style={[styles.back, backFace]}
          pointerEvents={t.done ? 'auto' : 'none'}
          accessibilityElementsHidden={!t.done}>
          <Wallet person={ME} width={page} height={walletH} stamp={<PaidStamp />}>
            <Txt variant="title" numberOfLines={1} style={{ fontSize: 18, lineHeight: 23 }}>
              {`${name} paid you ${inr(paidOn(t))}`}
            </Txt>
            {undo ? (
              <Pressable
                onPress={undo}
                accessibilityRole="button"
                accessibilityLabel={`Undo: ${name} hasn’t paid yet`}
                style={({ pressed }) => [styles.undoBtn, pressed && styles.nudgePressed]}>
                <Txt variant="label">Undo</Txt>
              </Pressable>
            ) : null}
          </Wallet>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  owedLabel: { marginTop: 8 },
  big: { fontSize: 44, lineHeight: 52 },
  rule: { marginTop: 8, marginBottom: 10 },
  cols: { flexDirection: 'row', alignItems: 'stretch' },
  col: { flex: 1, minWidth: 0, gap: 2, paddingHorizontal: 8 },
  colRule: { width: stroke.s, backgroundColor: colors.line },
  area: { marginTop: 12 },
  none: { marginHorizontal: gutter, marginTop: 24 },
  /** The wallet's back, laid exactly over its front. */
  back: { position: 'absolute', left: 0, right: 0 },
  spaceEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: stroke.s,
    borderStyle: 'dashed',
    borderColor: colors.inkHint,
    borderRadius: radius.l,
    backgroundColor: colors.quiet,
  },
  // Above the hint and the wallet, so the money passes over them on its way down.
  noteSlot: { height: SLIP_H, zIndex: 2 },
  noteGone: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  nudge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 16,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: radius.pill,
    backgroundColor: colors.go,
    boxShadow: shadow.xs,
  },
  nudgePressed: { transform: [{ translateX: 2 }, { translateY: 2 }], boxShadow: 'none' },
  card: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: radius.l,
    backgroundColor: colors.paper,
    boxShadow: shadow.m,
  },
  undoBtn: {
    height: 34,
    paddingHorizontal: 16,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: radius.pill,
    backgroundColor: colors.paper,
    boxShadow: shadow.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
