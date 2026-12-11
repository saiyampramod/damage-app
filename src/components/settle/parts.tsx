/**
 * Settle up with wallets: the founder's two prototypes, "Bills and wallets, side by side" (what
 * you owe) and "Collect what you're owed", built as they are (29 Oct). The one change: the screen
 * is the app's one white, no dotted paper (his rule).
 *
 * The pieces both sides share: the top line, the lime total card, the pay slip, the wallet (a
 * black back, the person's colour in front with stitching and a clasp, their circle on it), the
 * money note, the PAID tag, the dots and a number that rolls when it changes.
 *
 * The sideways rows are one page per person: a slip (or the space for their money) over their
 * wallet, so swiping either one moves both. The next page always shows 30% (the founder's rule,
 * see `PeekRow`).
 */
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line } from 'react-native-svg';

import { PEEK } from '@/components/PeekRow';
import { letterOf, nameOf } from '@/data/quick';
import type { PersonId } from '@/data/types';
import { inr } from '@/lib/format';
import { avatarColor, colors, gutter, radius, shadow, stroke } from '@/theme/tokens';

import { Icon, type IconName } from '../Icon';
import { ShareLine } from '../receipt/parts';
import { Txt } from '../Txt';

/* ---------- sizes ---------- */

/** Between one page and the next. */
export const GAP = 16;
/** The pay slip's height (smaller since 29 Oct, the founder: "reduce the size of the money and wallet"). */
export const SLIP_H = 88;
/** The line between a slip (or the money space) and the wallet (tighter since 29 Oct: the wallet sits higher). */
export const HINT_H = 32;
/** How far the wallet's black back stands up above its front. */
export const FLAP = 30;

/** One page's width (the next page shows 30% of it), the wallet's height, and a smaller set for short phones. */
export function useSizes() {
  const { width, height } = useWindowDimensions();
  const page = Math.min(288, Math.floor((width - gutter - GAP) / (1 + PEEK)));
  const compact = height < 760;
  return { page, width, compact, wallet: compact ? 144 : 156, space: compact ? 150 : 168 };
}

/** A tap you can feel: a medium knock, or the success buzz when money moves. */
export function buzz(kind: 'tap' | 'done' = 'tap') {
  if (Platform.OS === 'web') return;
  if (kind === 'done') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  else void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
}

/* ---------- the screen ---------- */

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** A round button on the top line, the back button's twin (the pencil on Settle up). */
export function HeadRound({
  icon,
  label,
  onPress,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [styles.round, pressed && styles.roundPressed]}>
      <Icon name={icon} size={icon === 'pen' ? 18 : 20} strokeWidth={2.8} color={colors.ink} />
    </Pressable>
  );
}

/**
 * White, a round back button, "Settle up" in the middle and `right` (the pencil) on the right.
 * Settle up scrolls up and down inside it (the summaries are under the wallets, 29 Oct).
 */
export function SettleScreen({ children, right }: { children: ReactNode; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 12) }]}>
      <View style={styles.top}>
        <HeadRound icon="back" label="Back" onPress={goBack} />
        <Txt variant="headerTitle" accessibilityRole="header">
          Settle up
        </Txt>
        {right ?? <View style={styles.roundSpace} />}
      </View>
      {children}
    </View>
  );
}

/** The lime card at the top with the one number. */
export function TotalCard({ children }: { children: ReactNode }) {
  return <View style={styles.total}>{children}</View>;
}

/**
 * The top of both sides, the SAME on each (the founder, 29 Oct): no box, just YOU OWE or YOU'RE
 * OWED and the amount big, centred, with an arrow next to it (no Breakdown pill, his call); tap it
 * and the total, your share and what's been paid or received drop down under it.
 */
export function MoneyHead({
  label,
  amount,
  lines,
}: {
  label: string;
  amount: number;
  lines: [string, string][];
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.head}>
      <Txt variant="eyebrow" color={colors.inkSoft}>
        {label}
      </Txt>
      <Pressable
        onPress={() => setOpen(!open)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${label.toLowerCase()} ${inr(Math.round(amount))}. ${open ? 'Hide' : 'Show'} the breakdown`}
        style={({ pressed }) => [styles.headRow, pressed && { opacity: 0.6 }]}>
        <Txt variant="poster" style={styles.headBig} accessibilityLiveRegion="polite">
          {inr(Math.round(amount))}
        </Txt>
        {/* Hangs off the right of the amount, so the amount itself stays in the middle. */}
        <View style={[styles.headArrow, open && { transform: [{ rotate: '180deg' }] }]}>
          <Icon name="down" size={22} strokeWidth={3} color={colors.ink} />
        </View>
      </Pressable>
      {open ? (
        <View style={styles.lines}>
          {lines.map(([l, v]) => (
            <ShareLine key={l} label={l} value={v} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** A number that rolls to its new value (the total going down as people pay). */
export function useRolled(target: number, ms = 700): number {
  const [shown, setShown] = useState(target);
  const at = useRef(target);
  useEffect(() => {
    const from = at.current;
    if (Math.abs(from - target) < 0.5) {
      at.current = target;
      setShown(target);
      return;
    }
    const t0 = Date.now();
    let raf = 0;
    const tick = () => {
      const k = Math.min(1, (Date.now() - t0) / ms);
      const v = from + (target - from) * (1 - Math.pow(1 - k, 3));
      at.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return shown;
}

/* ---------- the sideways pages ---------- */

export type Pager = {
  ref: RefObject<ScrollViewInstance | null>;
  index: number;
  step: number;
  onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  goTo: (i: number) => void;
};

/** Which page is showing, and a way to slide to another. */
export function usePager(count: number, page: number, start = 0): Pager {
  const ref = useRef<ScrollViewInstance>(null);
  const [index, setIndex] = useState(start);
  const step = page + GAP;
  useEffect(() => {
    if (!start) return;
    const id = requestAnimationFrame(() => ref.current?.scrollTo({ x: start * step, animated: false }));
    return () => cancelAnimationFrame(id);
    // Only where it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return {
    ref,
    index,
    step,
    onScroll: (e) => {
      const i = Math.max(0, Math.min(count - 1, Math.round(e.nativeEvent.contentOffset.x / step)));
      if (i !== index) setIndex(i);
    },
    goTo: (i) => {
      ref.current?.scrollTo({ x: i * step, animated: true });
      setIndex(i);
    },
  };
}

/** One page per person, side by side; the next one shows 30%. */
export function Pages({ pager, page, children }: { pager: Pager; page: number; children: ReactNode }) {
  const { width } = useWindowDimensions();
  return (
    <ScrollView
      ref={pager.ref}
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={pager.step}
      decelerationRate="fast"
      disableIntervalMomentum
      onScroll={pager.onScroll}
      scrollEventThrottle={16}
      style={{ flexGrow: 0 }}
      contentContainerStyle={{
        paddingLeft: gutter,
        paddingRight: Math.max(gutter, width - gutter - page),
        // Room for the wallets' hard shadows, which the row would otherwise cut off.
        paddingBottom: 8,
        gap: GAP,
      }}>
      {children}
    </ScrollView>
  );
}

/** The dots under the wallets (tap one to go to that person), and "Swipe to switch person". */
export function Dots({ people, index, onPick }: { people: PersonId[]; index: number; onPick: (i: number) => void }) {
  if (people.length < 2) return null;
  return (
    <View style={styles.dotsWrap}>
      <View style={styles.dots}>
        {people.map((p, i) => (
          <Pressable
            key={p}
            onPress={() => onPick(i)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Show ${nameOf(p)}`}
            accessibilityState={{ selected: i === index }}>
            <View style={[styles.dot, i === index && styles.dotOn]} />
          </Pressable>
        ))}
      </View>
      <Txt variant="label" color={colors.inkSoft}>
        Swipe to switch person
      </Txt>
    </View>
  );
}

/** "↓ Drag the bill into Riya's wallet", "↑ Pull your money out of Jay's wallet". */
export function Hint({ dir, text }: { dir: 'down' | 'up'; text: string }) {
  return (
    <View style={styles.hint}>
      <View style={{ transform: [{ rotate: dir === 'down' ? '90deg' : '-90deg' }] }}>
        <Icon name="arrow" size={16} strokeWidth={2.8} color={colors.ink} />
      </View>
      <Txt variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
        {text}
      </Txt>
    </View>
  );
}

/* ---------- the things you hold ---------- */

/** Contour rings from the bottom right corner, on the lime of a slip's stub and a money note. */
export function Rings({ w, h }: { w: number; h: number }) {
  const n = Math.ceil(Math.hypot(w, h) / 11);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={w} height={h}>
        {Array.from({ length: n }, (_, i) => (
          <Circle
            key={i}
            cx={w}
            cy={h}
            r={12 + i * 11}
            stroke={colors.ink}
            strokeOpacity={0.28}
            strokeWidth={1.4}
            fill="none"
          />
        ))}
      </Svg>
    </View>
  );
}

/**
 * The bill to pay, as a slip: PAY, who, which bills, then a perforation and a lime stub with the
 * amount and a dot in their colour.
 */
export function PaySlip({
  person,
  amount,
  bills,
  width,
}: {
  person: PersonId;
  amount: string;
  bills: string;
  width: number;
}) {
  const stub = Math.round(width * 0.4);
  const inner = SLIP_H - stroke.m * 2;
  return (
    <View style={[styles.slip, { width }]}>
      <View style={styles.slipClip}>
        <View style={styles.slipLeft}>
          <Txt variant="eyebrow" color={colors.inkSoft}>
            PAY
          </Txt>
          <Txt variant="card" numberOfLines={1} style={styles.slipName}>
            {nameOf(person)}
          </Txt>
          <Txt variant="small" color={colors.inkSoft} numberOfLines={1}>
            {bills}
          </Txt>
        </View>
        <Svg width={3} height={inner}>
          <Line x1={1.5} y1={0} x2={1.5} y2={inner} stroke={colors.ink} strokeWidth={2.5} strokeDasharray="6 4" />
        </Svg>
        <View style={[styles.stub, { width: stub }]}>
          <Rings w={stub} h={inner} />
          <View style={[styles.stubDot, { backgroundColor: avatarColor(person) }]} />
          <Txt variant="amount" numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 21 }}>
            {amount}
          </Txt>
        </View>
      </View>
    </View>
  );
}

/**
 * Money, as a note (the founder, 29 Oct: on BOTH sides you drag money DOWN into a wallet). White
 * paper with a fine frame inside its edge, like a banknote, and slate ink on it: the lime note with
 * rings behind the words read badly, and lime is your own wallet's colour, so money is never lime
 * (his call). Their face where a note has its portrait, TO or FROM and their name, what it's for,
 * and the amount. The same height as a pay slip, so both sides line up.
 */
export function CashNote({
  dir,
  person,
  amount,
  sub,
  width,
}: {
  dir: 'to' | 'from';
  person: PersonId;
  amount: string;
  sub?: string;
  width: number;
}) {
  return (
    <View style={[styles.cash, { width }]}>
      <View style={styles.cashFrame} pointerEvents="none" />
      <View style={styles.cashIn}>
        <View style={[styles.cashFace, { backgroundColor: avatarColor(person) }]}>
          <Txt variant="title" style={{ fontSize: 18, lineHeight: 23 }}>
            {letterOf(person)}
          </Txt>
        </View>
        <View style={styles.cashLeft}>
          <Txt variant="eyebrow" color={colors.inkSoft}>
            {dir === 'to' ? 'TO' : 'FROM'}
          </Txt>
          <Txt variant="card" numberOfLines={1} style={styles.cashName}>
            {nameOf(person)}
          </Txt>
          {sub ? (
            <Txt variant="small" color={colors.inkSoft} numberOfLines={1}>
              {sub}
            </Txt>
          ) : null}
        </View>
        <Txt variant="amount" numberOfLines={1} adjustsFontSizeToFit style={styles.cashAmount}>
          {amount}
        </Txt>
      </View>
    </View>
  );
}

/** What's yours, sticking out of the top of their wallet: YOURS and the amount, on lime. */
export function MoneyNote({ amount, width }: { amount: string; width: number }) {
  return (
    <View style={[styles.note, { width }]}>
      <View style={styles.noteClip}>
        <Rings w={width} h={50} />
        <Txt variant="eyebrow">YOURS</Txt>
        <Txt variant="amount" style={{ fontSize: 20, lineHeight: 24 }}>
          {amount}
        </Txt>
      </View>
    </View>
  );
}

/**
 * Their wallet: a black back standing up behind, the front in their colour with stitching and a
 * white clasp, their circle in the middle, then whatever goes under it (name, a line, a button).
 * `note` sits between the back and the front, so it looks tucked in. `stamp` goes on top.
 */
export function Wallet({
  person,
  width,
  height,
  note,
  stamp,
  children,
}: {
  person: PersonId;
  width: number;
  height: number;
  note?: ReactNode;
  stamp?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={{ width, height: height + FLAP }}>
      <View style={styles.back} />
      {note}
      <View style={[styles.front, { top: FLAP, height, backgroundColor: avatarColor(person) }]}>
        <View style={styles.stitch} pointerEvents="none" />
        <View style={styles.frontIn}>
          <View style={styles.coin}>
            <Txt variant="title" style={{ fontSize: 20, lineHeight: 26 }}>
              {letterOf(person)}
            </Txt>
          </View>
          {children}
        </View>
      </View>
      <View style={[styles.clasp, { top: FLAP + height / 2 - 22 }]} />
      {stamp}
    </View>
  );
}

/** The tag a wallet gets once it's paid. */
export function PaidStamp() {
  return (
    <View style={styles.stampWrap} pointerEvents="none">
      <View style={styles.stamp}>
        <Icon name="check" size={16} strokeWidth={3.2} color={colors.ink} />
        <Txt variant="label" style={{ letterSpacing: 1.5 }}>
          PAID
        </Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  top: {
    height: 56,
    paddingHorizontal: gutter,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  round: {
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
  roundPressed: { transform: [{ translateX: 2 }, { translateY: 2 }], boxShadow: 'none' },
  roundSpace: { width: 40, height: 40 },
  total: {
    marginHorizontal: gutter,
    marginTop: 6,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: radius.l,
    backgroundColor: colors.go,
    boxShadow: shadow.m,
  },
  head: { marginHorizontal: gutter, marginTop: 6, alignItems: 'center' },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  headBig: { fontSize: 44, lineHeight: 52 },
  headArrow: { position: 'absolute', right: -32, width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  lines: { alignSelf: 'stretch', marginTop: 6, marginHorizontal: 24 },
  dotsWrap: { alignItems: 'center', gap: 12, marginTop: 14 },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: stroke.s, borderColor: colors.line },
  dotOn: { width: 28, backgroundColor: colors.ink },
  hint: { height: HINT_H, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  slip: {
    height: SLIP_H,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: radius.m,
    backgroundColor: colors.paper,
    boxShadow: shadow.m,
  },
  slipClip: { flex: 1, flexDirection: 'row', borderRadius: radius.m - stroke.m, overflow: 'hidden' },
  slipLeft: { flex: 1, minWidth: 0, paddingLeft: 16, paddingRight: 10, justifyContent: 'center', gap: 2 },
  slipName: { fontSize: 22, lineHeight: 27 },
  stub: {
    backgroundColor: colors.go,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  stubDot: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: stroke.s,
    borderColor: colors.line,
  },
  cash: {
    height: SLIP_H,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: radius.m,
    backgroundColor: colors.paper,
    boxShadow: shadow.m,
  },
  /** The fine line just inside a note's edge. */
  cashFrame: {
    position: 'absolute',
    top: 5,
    left: 5,
    right: 5,
    bottom: 5,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.m - stroke.m - 5,
  },
  cashIn: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  cashFace: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: stroke.m,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cashLeft: { flex: 1, minWidth: 0, gap: 0 },
  cashName: { fontSize: 20, lineHeight: 24 },
  cashAmount: { fontSize: 24, lineHeight: 30, maxWidth: '45%' },
  note: {
    height: 54,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: 12,
    backgroundColor: colors.go,
    boxShadow: shadow.s,
  },
  noteClip: {
    flex: 1,
    borderRadius: 12 - stroke.m,
    overflow: 'hidden',
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  back: {
    position: 'absolute',
    top: 0,
    left: 22,
    right: 22,
    height: FLAP + 48,
    backgroundColor: colors.ink,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
  },
  front: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: 22,
    boxShadow: shadow.m,
  },
  stitch: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    bottom: 10,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.line,
    borderRadius: 14,
  },
  frontIn: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 24 },
  coin: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: stroke.m,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  clasp: {
    position: 'absolute',
    right: -12,
    width: 30,
    height: 44,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderTopLeftRadius: 14,
    borderBottomLeftRadius: 14,
    borderTopRightRadius: 8,
    borderBottomRightRadius: 8,
    backgroundColor: colors.paper,
    boxShadow: shadow.xs,
  },
  stampWrap: { position: 'absolute', left: 0, right: 0, top: FLAP - 18, alignItems: 'center' },
  stamp: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 36,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: radius.pill,
    backgroundColor: colors.paper,
    boxShadow: shadow.s,
    transform: [{ rotate: '-8deg' }],
  },
});
