/**
 * Settle up, what you owe: the founder's "Bills and wallets, side by side" (29 Oct), built as it is.
 *
 * - On top, YOU OWE and the total, "to 3 people · 5 bills", and Breakdown, which drops down the
 *   bills behind each amount.
 * - Under it, one page per person you owe: the bill as a slip, then their wallet. Swipe either and
 *   both move; the next person shows 30%.
 * - Drag the bill down into the wallet (or tap it): the wallet lifts to catch it and swallows it,
 *   and that IS the payment (the founder's call, 29 Oct): it's marked paid there and then, the
 *   total rolls down, and the wallet opens flat with the QR on the left and their UPI ID on the
 *   right, Open UPI app to send it, and one Undo button. No Not yet / I've paid.
 *
 * `OweSection` is the part under the top line, so Settle up (`SettleUp`) can stack it with what
 * you're owed and the summaries in one scroll; `OweWallets` is it on its own screen (Pay on a
 * person, across all your bills).
 *
 * Paying someone is the net with them, like Pay everywhere else: what you owe them less what they
 * owe you, and it clears both. `billId` keeps it to one bill or group; `start` opens on a person.
 */
import { useEffect, useState, type RefObject } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  ZoomIn,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { nameOf } from '@/data/quick';
import { ME, people } from '@/data/mock';
import { grandTotal } from '@/data/receipt';
import {
  balances,
  billById,
  clearable,
  coveredByGroup,
  openOn,
  openWith,
  paidOn,
  receiptOf,
  settle,
  total,
  totalsOf,
  useStore,
  type Item,
} from '@/data/store';
import type { Bill, PersonId } from '@/data/types';
import { inr, listNames } from '@/lib/format';
import { openUpi } from '@/lib/pay';
import { avatarColor, colors, gutter, radius, shadow, stroke } from '@/theme/tokens';

import { InviteQR } from '../group/InviteQR';
import { showToast } from '../Toast';
import { Txt } from '../Txt';

import {
  Dots,
  FLAP,
  HINT_H,
  Hint,
  PaidStamp,
  Pages,
  MoneyHead,
  CashNote,
  SLIP_H,
  SettleScreen,
  Wallet,
  buzz,
  usePager,
  useRolled,
  useSizes,
} from './parts';


/** What's open for you on one bill or group. A bill in a group counts too, less what the group covered. */
export const openFor = (bill: Bill): Item[] => (bill.kind === 'bill' ? clearable(bill) : openOn(bill));

/** Pay on a person (across all your bills): the wallets on their own screen. */
export function OweWallets({ billId, start }: { billId?: string; start?: PersonId }) {
  return (
    <SettleScreen>
      <OweSection billId={billId} start={start} />
    </SettleScreen>
  );
}

/**
 * What you owe: the total, then one page per person, bill over wallet. `scroll` is the scroll
 * view it sits in, so dragging a bill down doesn't scroll the page instead.
 */
export function OweSection({
  billId,
  start,
  scroll,
}: {
  billId?: string;
  start?: PersonId;
  scroll?: RefObject<unknown>;
}) {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  useStore();
  const { page, wallet } = useSizes();
  const bill = billId ? billById(billId) : undefined;
  const itemsWith = (p: PersonId): Item[] =>
    bill ? openFor(bill).filter((i) => i.person === p) : openWith(p);
  const owing = (p: PersonId) => Math.max(0, -total(itemsWith(p)));

  // Who's on the screen is fixed when it opens, so someone you've just paid keeps their page (PAID).
  const [list] = useState<PersonId[]>(() => {
    const ids = bill
      ? [...new Set(openFor(bill).filter((i) => i.amount < 0).map((i) => i.person))]
      : balances()
          .filter((b) => b.amount < 0)
          .map((b) => b.person);
    return ids.filter((p) => owing(p) >= 0.5);
  });
  const pager = usePager(list.length, page, Math.max(0, start ? list.indexOf(start) : 0));
  const [openedFor, setOpenFor] = useState<PersonId | null>(null);
  // What each person's bill said when it went in, so the open wallet and PAID keep the amount.
  const [paidAmount, setPaidAmount] = useState<Record<string, number>>({});
  // The bills it was for (the UPI note), and the Undo for each payment made here.
  const [paidFor, setPaidFor] = useState<Record<string, string>>({});
  const [undos, setUndos] = useState<Record<string, () => void>>({});

  const left = list.filter((p) => owing(p) >= 0.5);
  const sum = left.reduce((a, p) => a + owing(p), 0);
  const bills = new Set(left.flatMap((p) => itemsWith(p).map((i) => i.bill.id))).size;
  const shown = useRolled(sum);
  // The card's three numbers, the same as on what you're owed (the founder, 29 Oct).
  const r = bill ? receiptOf(bill.id) : undefined;
  const billTotal = bill ? (bill.kind === 'bill' && r ? grandTotal(r) : bill.total) : 0;
  const share = bill ? (totalsOf(bill).get(ME)?.share ?? 0) : 0;
  const paidHere = bill
    ? bill.transfers
        .filter((t) => t.from === ME && !people[t.to]?.guest && (bill.kind !== 'bill' || !coveredByGroup(bill, t)))
        .reduce((a, t) => a + paidOn(t), 0)
    : Object.values(paidAmount).reduce((a, n) => a + n, 0);
  const paidShown = useRolled(paidHere);

  async function openApp(p: PersonId) {
    const amount = paidAmount[p] ?? owing(p);
    const note = paidFor[p] ?? listNames([...new Set(itemsWith(p).map((i) => i.bill.name))]);
    const opened = await openUpi(p, amount, `Damage: ${note}`);
    const upi = people[p]?.upi;
    showToast(
      opened
        ? `Opened your UPI app with ${inr(amount)} to ${nameOf(p)}`
        : `Pay ${nameOf(p)} ${inr(amount)}${upi ? ` on ${upi}` : ''}, then come back`,
    );
  }

  /** The bill went into their wallet: that's the payment. Marked paid now, with Undo on the wallet. */
  function paid(p: PersonId) {
    const items = itemsWith(p);
    const amount = owing(p);
    setPaidAmount((m) => ({ ...m, [p]: amount }));
    setPaidFor((m) => ({ ...m, [p]: listNames([...new Set(items.map((i) => i.bill.name))]) }));
    const undo = settle(items);
    setUndos((m) => ({ ...m, [p]: undo }));
    setOpenFor(p);
    buzz('done');
    // No toast: the open wallet and its Undo already say it (the founder, 29 Oct).
  }
  function undoPaid(p: PersonId) {
    undos[p]?.();
    setUndos((m) => {
      const c = { ...m };
      delete c[p];
      return c;
    });
    setOpenFor(null);
  }

  return (
    <>
      <MoneyHead
        label="YOU OWE"
        amount={shown}
        lines={
          bill
            ? [
                [bill.kind === 'group' ? 'Spent together' : 'Total bill', inr(billTotal)],
                ['Your share', inr(share)],
                ['Paid', inr(Math.round(paidShown))],
              ]
            : [
                ['People', String(left.length)],
                ['Bills', String(bills)],
                ['Paid', inr(Math.round(paidShown))],
              ]
        }
      />

      {list.length ? (
        <View style={styles.area}>
          <Pages pager={pager} page={page}>
            {list.map((p) => (
              <OwePage
                key={p}
                person={p}
                page={page}
                walletH={wallet}
                amount={openedFor === p || owing(p) < 0.5 ? (paidAmount[p] ?? owing(p)) : owing(p)}
                bills={listNames([...new Set(itemsWith(p).map((i) => i.bill.name))])}
                isOpen={openedFor === p}
                isPaid={owing(p) < 0.5}
                scroll={scroll}
                onDrop={paid}
                onUndo={undos[p] ? () => undoPaid(p) : undefined}
                onOpenApp={() => void openApp(p)}
              />
            ))}
          </Pages>
          <Dots people={list} index={pager.index} onPick={pager.goTo} />
        </View>
      ) : (
        <Txt variant="body" color={colors.inkSoft} style={styles.none}>
          You’re square with everyone here.
        </Txt>
      )}
    </>
  );
}

/** One person: their bill as a slip, then their wallet (closed, open flat, or PAID). */
function OwePage({
  person,
  page,
  walletH,
  amount,
  bills,
  isOpen,
  isPaid,
  scroll,
  onDrop,
  onUndo,
  onOpenApp,
}: {
  person: PersonId;
  page: number;
  walletH: number;
  amount: number;
  bills: string;
  isOpen: boolean;
  isPaid: boolean;
  scroll?: RefObject<unknown>;
  onDrop: (p: PersonId) => void;
  onUndo?: () => void;
  onOpenApp: () => void;
}) {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  const name = nameOf(person);
  // From the slip where it rests to inside the wallet's mouth.
  const drop = SLIP_H + HINT_H + FLAP;
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const gone = useSharedValue(0);

  const fall = () => {
    'worklet';
    tx.set(withTiming(0, { duration: 220 }));
    ty.set(withTiming(drop + 30, { duration: 280 }));
    gone.set(
      withTiming(1, { duration: 280 }, (done) => {
        if (done) scheduleOnRN(onDrop, person);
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
  // Dragging the bill down mustn't scroll the page it sits in.
  if (scroll) pan.blocksExternalGesture(scroll as never);
  const tap = Gesture.Tap().onEnd(() => fall());
  const gesture = Gesture.Exclusive(pan, tap);

  const slipStyle = useAnimatedStyle(() => ({
    opacity: 1 - interpolate(gone.get(), [0.55, 1], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateX: tx.get() },
      { translateY: ty.get() },
      { scale: 1 - gone.get() * 0.5 },
      { rotate: `${tx.get() * 0.04}deg` },
    ],
  }));
  // The wallet lifts to catch the bill as it comes down.
  const liftStyle = useAnimatedStyle(() => {
    const k = interpolate(ty.get(), [0, drop], [0, 1], Extrapolation.CLAMP) * (1 - gone.get());
    return { transform: [{ translateY: -12 * k }, { scale: 1 + 0.04 * k }] };
  });

  const showSlip = !isOpen && !isPaid;
  // The bill comes back where it rests after Undo.
  useEffect(() => {
    if (!showSlip) return;
    tx.set(0);
    ty.set(0);
    gone.set(0);
  }, [showSlip, tx, ty, gone]);
  return (
    <View style={{ width: page }}>
      <View style={styles.slipSlot}>
        {showSlip ? (
          <GestureDetector gesture={gesture}>
            <Animated.View
              style={slipStyle}
              accessible
              accessibilityRole="button"
              accessibilityLabel={`Pay ${name} ${inr(amount)} for ${bills}. Drag your money into ${name}’s wallet, or tap it`}>
              <CashNote dir="to" person={person} amount={inr(amount)} sub={bills} width={page} />
            </Animated.View>
          </GestureDetector>
        ) : (
          <View style={styles.slipGone}>
            <Txt variant="label" color={colors.inkHint} numberOfLines={1}>
              {isPaid ? `${inr(amount)} paid to ${name}` : `${inr(amount)} to ${name}`}
            </Txt>
          </View>
        )}
      </View>
      <Hint
        dir="down"
        text={isPaid ? `${name} is paid` : isOpen ? `Pay ${name} on UPI` : `Drag your money into ${name}’s wallet`}
      />
      {isOpen ? (
        <OpenWallet person={person} page={page} amount={amount} onOpenApp={onOpenApp} onUndo={onUndo} />
      ) : (
        <Animated.View style={liftStyle}>
          <Wallet person={person} width={page} height={walletH} stamp={isPaid ? <PaidStamp /> : null}>
            <Txt variant="title" numberOfLines={1} style={{ fontSize: 18, lineHeight: 23 }}>{`${name}’s wallet`}</Txt>
            <Txt variant="label">{isPaid ? `Paid ${inr(amount)}` : 'Drop the money here'}</Txt>
          </Wallet>
        </Animated.View>
      )}
    </View>
  );
}

/**
 * The wallet opened flat once the bill's in (it's paid): the QR on the left, their UPI ID, the
 * amount and Open UPI app on the right, then Undo. That's all (the founder, 29 Oct).
 */
function OpenWallet({
  person,
  page,
  amount,
  onOpenApp,
  onUndo,
}: {
  person: PersonId;
  page: number;
  amount: number;
  onOpenApp: () => void;
  onUndo?: () => void;
}) {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  const name = nameOf(person);
  const upi = people[person]?.upi;
  return (
    <Animated.View entering={ZoomIn.duration(240)} style={[styles.openWrap, { width: page }]}>
      <View style={[styles.open, { backgroundColor: avatarColor(person) }]}>
        <View style={[styles.openHalf, { gap: 8 }]}>
          <InviteQR code={upi ?? person} size={84} label={`QR code to pay ${name}`} />
          {/* Undo sits on the wallet itself, as on what you're owed (the founder, 29 Oct). */}
          {onUndo ? (
            <Pressable
              onPress={onUndo}
              accessibilityRole="button"
              accessibilityLabel={`Undo: you haven’t paid ${name} yet`}
              style={({ pressed }) => [styles.undoBtn, pressed && { opacity: 0.8 }]}>
              <Txt variant="small">Undo</Txt>
            </Pressable>
          ) : null}
        </View>
        <View style={styles.fold} />
        <View style={[styles.openHalf, styles.openRight]}>
          <Txt variant="eyebrow" color={colors.inkSoft}>
            UPI ID
          </Txt>
          <Txt variant="label" numberOfLines={2} selectable>
            {upi ?? 'No UPI ID yet'}
          </Txt>
          <Txt variant="amount" numberOfLines={1} adjustsFontSizeToFit style={{ marginTop: 2 }}>
            {inr(amount)}
          </Txt>
          <Pressable
            onPress={onOpenApp}
            accessibilityRole="button"
            accessibilityLabel={`Open your UPI app to pay ${name} ${inr(amount)}`}
            style={({ pressed }) => [styles.upiBtn, pressed && { opacity: 0.8 }]}>
            <Txt variant="small" color={colors.onAction}>
              Open UPI app
            </Txt>
          </Pressable>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  totalRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  big: { fontSize: 44, lineHeight: 52 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 38,
    paddingLeft: 14,
    paddingRight: 12,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: radius.pill,
    backgroundColor: colors.paper,
    boxShadow: shadow.xs,
  },
  pillPressed: { transform: [{ translateX: 2 }, { translateY: 2 }], boxShadow: 'none' },
  area: { marginTop: 12 },
  none: { marginHorizontal: gutter, marginTop: 24 },
  // Above the hint and the wallet, so the bill passes over them on its way down.
  slipSlot: { height: SLIP_H, zIndex: 2 },
  slipGone: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  openWrap: { gap: 12, paddingTop: 6 },
  open: {
    flexDirection: 'row',
    padding: 10,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: 22,
    boxShadow: shadow.m,
  },
  openHalf: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center' },
  openRight: { alignItems: 'flex-start', gap: 3, paddingLeft: 10 },
  fold: { width: stroke.s, backgroundColor: colors.line, marginVertical: -10 },
  undoBtn: {
    height: 30,
    paddingHorizontal: 14,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: radius.pill,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upiBtn: {
    marginTop: 6,
    height: 30,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.action,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { flexDirection: 'row', gap: 10 },
  breakdown: {
    position: 'absolute',
    top: -8,
    left: gutter,
    right: gutter,
    zIndex: 10,
    padding: 14,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: radius.l,
    backgroundColor: colors.paper,
    boxShadow: shadow.m,
  },
  bdPerson: { gap: 4 },
  bdRule: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.hairline },
  bdTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bdLine: { flexDirection: 'row', gap: 10, paddingLeft: 38 },
  bdClose: { alignSelf: 'flex-end', marginTop: 10, paddingVertical: 4, paddingHorizontal: 6 },
});
