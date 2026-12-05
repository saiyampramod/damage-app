import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  cancelAnimation,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { Icon, type IconName } from '@/components/Icon';
import { TearTile } from '@/components/TearTile';
import { Txt } from '@/components/Txt';
import { inr } from '@/lib/format';
import { colors, gutter, stroke } from '@/theme/tokens';

/**
 * What you see after you snap the bill, while it's being read (the founder, 5 Dec: "after I take a
 * picture I want there to be a loading screen that uses Damage's logo"; his pick of three, "On your
 * photo", then "just the scanner moving up and down" over drawn bills that "switch through multiple
 * bills, like food, drinks, shopping, gifts, cosmetics, trips, subscriptions", never a real
 * restaurant's name). Dark like the camera, its lime corners, a drawn bill dimmed under the veil,
 * the logo still in the middle with "Reading the bill", and a lime scan line going up and down.
 * Each time the line turns, the next kind of bill fades in. Under the logo, HOW FAR IT'S GOT as a big
 * lime percentage (his call: "a loading percentage also when the AI is working on it"). The reader
 * says nothing about its progress, so the number is paced to how long it usually takes (`expectMs`):
 * quick at first, slowing as it nears 95, never past it on its own; when the work is `done` it runs
 * up to 100, holds a moment, then `onDone` takes the screen away. The line under it follows the number.
 */

type Kind = { title: string; icon: IconName; gst: number; lines: [string, number, number][] };

/** The bills it cycles through: what kind, the GST it carries, and lines as [item, qty, amount]. */
const KINDS: Kind[] = [
  { title: 'Food', icon: 'food', gst: 5, lines: [['Butter chicken', 1, 380], ['Garlic naan', 4, 240], ['Dal makhani', 1, 290], ['Paneer tikka', 1, 320]] },
  { title: 'Drinks', icon: 'drinks', gst: 18, lines: [['Mojito', 3, 540], ['Cold brew', 2, 360], ['Beer pitcher', 1, 650], ['Nachos', 1, 280]] },
  { title: 'Shopping', icon: 'groceries', gst: 12, lines: [['T-shirt', 2, 1198], ['Jeans', 1, 1999], ['Socks', 3, 447], ['Cap', 1, 499]] },
  { title: 'Gifts', icon: 'gift', gst: 5, lines: [['Flowers', 1, 899], ['Chocolates', 2, 700], ['Greeting card', 1, 150], ['Gift wrap', 1, 50]] },
  { title: 'Cosmetics', icon: 'lipstick', gst: 18, lines: [['Lipstick', 1, 799], ['Face serum', 1, 1250], ['Kajal', 2, 398], ['Sunscreen', 1, 549]] },
  { title: 'Trips', icon: 'trip', gst: 5, lines: [['Train tickets', 4, 2640], ['Homestay', 2, 5400], ['Cab', 1, 1150], ['Snacks', 1, 320]] },
  { title: 'Subscriptions', icon: 'repeat', gst: 18, lines: [['Streaming', 1, 649], ['Music', 1, 119], ['Cloud storage', 1, 130], ['Wi-Fi', 1, 999]] },
  { title: 'Movies', icon: 'movie', gst: 18, lines: [['Tickets', 4, 1000], ['Popcorn combo', 2, 760], ['Nachos', 1, 240], ['Cola', 2, 300]] },
];

const STEPS = ['Finding the items', 'Spotting GST and service', 'Adding it up'];

/** One pass of the scan line, top to bottom or back. */
const PASS_MS = 1400;
const CORNER = 40;
const SCAN_H = 44;
/** As wide as the space between the corners, so it reads like the photo of a bill would. */
const BILL_W = 300;
const ZIG = 8;

/** How far the estimate goes on its own, before the reader has answered. */
const CEILING = 95;
/** From wherever it is to 100 once the work is done, then a moment on 100. */
const FINISH_MS = 320;
const HOLD_MS = 260;

/**
 * The percentage: CEILING · (1 − e^(−t/τ)), with τ set so it's at about 85 when `expectMs` is up; then,
 * once `done`, a straight run to 100. Whole numbers only, so it doesn't redraw more than it changes.
 */
function usePercent(done: boolean, expectMs: number, onDone: () => void) {
  const [pct, setPct] = useState(0);
  const now = useRef(0);
  const start = useRef(0);
  const finish = useRef<{ from: number; at: number } | null>(null);
  const latest = useRef(onDone);
  useEffect(() => {
    latest.current = onDone;
  });
  useEffect(() => {
    if (done && !finish.current) finish.current = { from: now.current, at: Date.now() };
  }, [done]);
  useEffect(() => {
    start.current = Date.now();
    const tau = expectMs / 2.2;
    let hold: ReturnType<typeof setTimeout> | undefined;
    const id = setInterval(() => {
      const f = finish.current;
      let v: number;
      if (f) {
        const k = Math.min(1, (Date.now() - f.at) / FINISH_MS);
        v = Math.round(f.from + (100 - f.from) * k);
        if (k >= 1) {
          clearInterval(id);
          hold = setTimeout(() => latest.current(), HOLD_MS);
        }
      } else {
        v = Math.floor(CEILING * (1 - Math.exp(-(Date.now() - start.current) / tau)));
      }
      if (v !== now.current) {
        now.current = v;
        setPct(v);
      }
    }, 40);
    return () => {
      clearInterval(id);
      if (hold) clearTimeout(hold);
    };
  }, [expectMs]);
  return pct;
}

/** The line under the percentage, following it. */
function Steps({ pct }: { pct: number }) {
  const i = pct < 40 ? 0 : pct < 75 ? 1 : 2;
  return (
    <View style={styles.steps}>
      <Animated.View key={i} entering={FadeIn.duration(220)} exiting={FadeOut.duration(160)} style={styles.step}>
        <Txt variant="body" color={colors.onOwedSoft} style={styles.center}>
          {STEPS[i]}
        </Txt>
      </Animated.View>
    </View>
  );
}

/** The torn bottom edge, as wide as the bill. */
function Zigzag({ w }: { w: number }) {
  const teeth = 14;
  const step = w / teeth;
  let d = 'M0 0 ';
  for (let k = 0; k < teeth; k++) d += `L${k * step + step / 2} ${ZIG} L${(k + 1) * step} 0 `;
  return (
    <Svg width={w} height={ZIG} style={styles.zig}>
      <Path d={d + 'Z'} fill={colors.paper} />
    </Svg>
  );
}

/** A made-up bill of one kind: its icon and kind on top, four lines, GST, the total. No shop's name. */
function Bill({ kind }: { kind: Kind }) {
  const sub = kind.lines.reduce((n, l) => n + l[2], 0);
  const gst = Math.round((sub * kind.gst) / 100);
  return (
    <View style={styles.bill}>
      <View style={styles.badge}>
        <Icon name={kind.icon} size={24} strokeWidth={2.4} color={colors.ink} />
      </View>
      <Txt variant="amount" style={styles.center}>
        {kind.title}
      </Txt>
      <View style={styles.fake} />
      <View style={[styles.fake, styles.fakeShort]} />
      <View style={styles.rule} />
      {kind.lines.map(([item, qty, amt]) => (
        <View key={item} style={styles.line}>
          <Txt variant="body" numberOfLines={1} style={styles.item}>
            {item}
          </Txt>
          <Txt variant="body" style={styles.qty}>
            {qty}
          </Txt>
          <Txt variant="body" style={styles.amt}>
            {inr(amt)}
          </Txt>
        </View>
      ))}
      <View style={styles.rule} />
      <View style={styles.line}>
        <Txt variant="body" style={styles.item}>
          Subtotal
        </Txt>
        <Txt variant="body" style={styles.amt}>
          {inr(sub)}
        </Txt>
      </View>
      <View style={styles.line}>
        <Txt variant="body" style={styles.item}>
          GST {kind.gst}%
        </Txt>
        <Txt variant="body" style={styles.amt}>
          {inr(gst)}
        </Txt>
      </View>
      <View style={styles.rule} />
      <View style={styles.line}>
        <Txt variant="bodyStrong" style={styles.item}>
          TOTAL
        </Txt>
        <Txt variant="bodyStrong" style={styles.amt}>
          {inr(sub + gst)}
        </Txt>
      </View>
      <Zigzag w={BILL_W} />
    </View>
  );
}

export function ReadingScreen({
  done,
  expectMs,
  onDone,
}: {
  /** The reader has answered (or demo mode's moment is up): run to 100 and go. */
  done: boolean;
  /** About how long the work takes, to pace the percentage. */
  expectMs: number;
  onDone: () => void;
}) {
  const insets = useSafeAreaInsets();
  const pct = usePercent(done, expectMs, onDone);
  const [box, setBox] = useState(0);
  const [kind, setKind] = useState(0);

  // The scan line, up and down, easing at each end like a scanner turning round.
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withRepeat(withTiming(1, { duration: PASS_MS, easing: Easing.inOut(Easing.quad) }), -1, true));
    return () => cancelAnimation(t);
  }, [t]);

  // Each time the line turns round, the next kind of bill.
  const dir = useSharedValue(1);
  const next = () => setKind((k) => (k + 1) % KINDS.length);
  useAnimatedReaction(
    () => t.get(),
    (cur, prev) => {
      if (prev === null || cur === prev) return;
      const d = cur > prev ? 1 : -1;
      if (d !== dir.get()) {
        dir.set(d);
        scheduleOnRN(next);
      }
    },
  );

  const scan = useAnimatedStyle(() => ({
    transform: [{ translateY: t.get() * Math.max(0, box - SCAN_H) }],
  }));

  return (
    <Animated.View
      exiting={FadeOut.duration(240)}
      style={[StyleSheet.absoluteFill, styles.root]}
      accessibilityViewIsModal>
      <View style={styles.bills} pointerEvents="none">
        <Animated.View key={kind} entering={FadeIn.duration(260)} exiting={FadeOut.duration(200)} style={styles.tilt}>
          <Bill kind={KINDS[kind]} />
        </Animated.View>
      </View>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.veil }]} />
      <View
        style={[styles.frame, { top: insets.top + 70, bottom: insets.bottom + 120 }]}
        onLayout={(e) => setBox(e.nativeEvent.layout.height)}>
        <View style={[styles.corner, styles.cA]} />
        <View style={[styles.corner, styles.cB]} />
        <View style={[styles.corner, styles.cC]} />
        <View style={[styles.corner, styles.cD]} />
        <Animated.View style={[styles.scan, scan]} pointerEvents="none">
          {/* The glow fades away from the line both ways, so it looks the same going up or down. */}
          <Svg width="100%" height={SCAN_H} style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id="glow" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colors.brand} stopOpacity={0} />
                <Stop offset="0.5" stopColor={colors.brand} stopOpacity={0.22} />
                <Stop offset="1" stopColor={colors.brand} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height={SCAN_H} fill="url(#glow)" />
          </Svg>
          <View style={styles.beam} />
        </Animated.View>
        <View style={styles.middle} accessibilityLiveRegion="polite">
          <View style={styles.logo}>
            <TearTile size={96} seam={48} radius={22} strokeWidth={stroke.m} shadowOffset={5} />
          </View>
          <View style={styles.words}>
            <Txt
              variant="amountLarge"
              color={colors.brand}
              accessibilityLabel={`${pct} percent`}
              style={[styles.center, styles.pct]}>
              {pct}%
            </Txt>
            <Txt variant="title" color={colors.onAction} style={styles.center}>
              Reading the bill
            </Txt>
            <Steps pct={pct} />
          </View>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.viewfinder, zIndex: 50 },
  center: { textAlign: 'center' },

  bills: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  tilt: { position: 'absolute', transform: [{ rotate: '-3deg' }] },
  bill: {
    width: BILL_W,
    paddingTop: 30,
    paddingBottom: 30,
    paddingHorizontal: 24,
    backgroundColor: colors.paper,
    gap: 11,
  },
  zig: { position: 'absolute', left: 0, bottom: -ZIG + 0.5 },
  badge: {
    alignSelf: 'center',
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: stroke.m,
    borderColor: colors.line,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** Where a shop's address would be: just a grey bar, nobody's name. */
  fake: { alignSelf: 'center', width: 150, height: 8, borderRadius: 4, backgroundColor: colors.skeleton },
  fakeShort: { width: 96 },
  rule: { borderTopWidth: stroke.s, borderStyle: 'dashed', borderColor: colors.chipEdge, marginVertical: 6 },
  line: { flexDirection: 'row', alignItems: 'center' },
  item: { flex: 1 },
  qty: { width: 30, textAlign: 'center' },
  amt: { width: 80, textAlign: 'right' },

  frame: { position: 'absolute', left: gutter, right: gutter },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: colors.viewfinderGuide },
  cA: { left: 14, top: 14, borderTopWidth: 6, borderLeftWidth: 6, borderTopLeftRadius: 13 },
  cB: { right: 14, top: 14, borderTopWidth: 6, borderRightWidth: 6, borderTopRightRadius: 13 },
  cC: { left: 14, bottom: 14, borderBottomWidth: 6, borderLeftWidth: 6, borderBottomLeftRadius: 13 },
  cD: { right: 14, bottom: 14, borderBottomWidth: 6, borderRightWidth: 6, borderBottomRightRadius: 13 },
  scan: { position: 'absolute', top: 0, left: 30, right: 30, height: SCAN_H, justifyContent: 'center' },
  beam: { height: 3, borderRadius: 2, backgroundColor: colors.brand },

  /** Pushed down by about the percentage's height, so the logo stays clear of the bill's heading. */
  middle: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 26, paddingTop: 54 },
  logo: { transform: [{ rotate: '-6deg' }] },
  words: { alignItems: 'center', gap: 4 },
  pct: { fontVariant: ['tabular-nums'], marginBottom: 2 },
  steps: { height: 22, alignSelf: 'stretch', minWidth: 240 },
  step: { ...StyleSheet.absoluteFill, alignItems: 'center' },
});
