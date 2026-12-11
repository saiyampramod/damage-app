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
import type { ScanProgress } from '@/data/sync';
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
 *
 * REAL PROGRESS (the founder, 8 Dec: "the loading screen should be representing it or else people
 * will think the app is stuck"): in live mode the reader streams how far it's got (`progress`): each
 * item's name as it's read, then the totals, the check, and a second, careful read when the first
 * didn't add up. The number then sits inside that stage's band (`BANDS`), moving with the items
 * found, never going back; the line under it says the stage ("Found 4 items"), the newest item's
 * name flashes under that, and if it reads again it says why. Without progress it's paced as before.
 * And under it all, a cheeky line that changes every few seconds (`QUIPS`, his: "duhhh the phone's
 * not hanging chill out", "watchu looking at the scan's takes a minute, just like you").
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

/** Where the number may be in each stage: [lowest, highest]. Reading moves up with the items found. */
const BANDS: Record<ScanProgress['stage'], [number, number]> = {
  reading: [8, 70],
  totals: [72, 82],
  checking: [84, 90],
  rechecking: [86, 96],
};

/** The cheeky lines, one every few seconds (the founder's first two, then more in that voice). Each
    fits on one line of a phone, or breaks where it reads well (`\n`), so no word is left alone. */
const QUIPS = [
  'Duhhh, the phone’s not hanging. Chill out.',
  'Watchu looking at?\nScans take a minute. Just like you.',
  'Counting every naan. Yes, even yours.',
  'Reading faster than your friends pay you back.',
  'No, it didn’t crash. Breathe.',
  'Squinting at thermal paper so you don’t have to.',
  'Doing the maths nobody at the table wanted to.',
  'Hunting down whoever ordered the extra mojito.',
  'Patience. The waiter took 40 minutes too.',
  'This receipt has more drama\nthan your group chat.',
  'Still reading. Silently judging your order.',
  'Splitting hairs. And bills.',
];
const QUIP_MS = 3400;

/** What the line under the number says at each stage. */
function stageWords(p: ScanProgress): string {
  const n = p.items.length;
  if (p.stage === 'reading') return n ? `Found ${n} ${n === 1 ? 'item' : 'items'}` : 'Finding the items';
  if (p.stage === 'totals') return 'Spotting GST and service';
  if (p.stage === 'checking') return 'Adding it up';
  return 'Didn’t add up. Reading it again, carefully';
}

/** The lowest the number may be for this much progress. */
function floorOf(p: ScanProgress): number {
  const [lo, hi] = BANDS[p.stage];
  if (p.stage !== 'reading') return lo;
  // Each item found moves it along, quickly at first: 12 items is most of the way.
  return Math.round(lo + (hi - 10 - lo) * (1 - Math.exp(-p.items.length / 5)));
}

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
function usePercent(done: boolean, expectMs: number, onDone: () => void, progress?: ScanProgress | null) {
  const [pct, setPct] = useState(0);
  // The stage band, read by the timer without restarting it.
  const band = useRef<[number, number] | null>(null);
  band.current = progress ? [floorOf(progress), BANDS[progress.stage][1]] : null;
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
        const paced = Math.floor(CEILING * (1 - Math.exp(-(Date.now() - start.current) / tau)));
        const b = band.current;
        // With real progress: never below what's been done, never past the stage's end, never back.
        v = b ? Math.max(now.current, Math.min(b[1], Math.max(b[0], paced))) : paced;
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
function Steps({ pct, progress }: { pct: number; progress?: ScanProgress | null }) {
  const words = progress ? stageWords(progress) : STEPS[pct < 40 ? 0 : pct < 75 ? 1 : 2];
  const newest = progress?.stage === 'reading' ? progress.items[progress.items.length - 1] : undefined;
  return (
    <View style={styles.steps}>
      <View style={styles.stepBox}>
        <Animated.View key={words} entering={FadeIn.duration(220)} exiting={FadeOut.duration(160)} style={styles.step}>
          <Txt variant="body" color={colors.onOwedSoft} style={styles.center}>
            {words}
          </Txt>
        </Animated.View>
      </View>
      <View style={styles.found}>
        {newest ? (
          <Animated.View key={newest + progress!.items.length} entering={FadeIn.duration(200)} exiting={FadeOut.duration(140)}>
            <Txt variant="bodyStrong" color={colors.brand} numberOfLines={1} style={styles.center}>
              + {newest}
            </Txt>
          </Animated.View>
        ) : null}
      </View>
    </View>
  );
}

/** A cheeky line under it all, a new one every few seconds, starting somewhere different each time. */
function Quip() {
  const [i, setI] = useState(() => Math.floor(Math.random() * QUIPS.length));
  useEffect(() => {
    const id = setInterval(() => setI((k) => (k + 1) % QUIPS.length), QUIP_MS);
    return () => clearInterval(id);
  }, []);
  return (
    <View style={styles.quip}>
      <Animated.View key={i} entering={FadeIn.duration(260)} exiting={FadeOut.duration(180)}>
        <Txt variant="body" color={colors.onOwedSoft} style={[styles.center, styles.quipText]}>
          {QUIPS[i]}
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
  progress,
}: {
  /** The reader has answered (or demo mode's moment is up): run to 100 and go. */
  done: boolean;
  /** About how long the work takes, to pace the percentage. */
  expectMs: number;
  onDone: () => void;
  /** How far the reader has really got, when it says (live mode). */
  progress?: ScanProgress | null;
}) {
  const insets = useSafeAreaInsets();
  const pct = usePercent(done, expectMs, onDone, progress);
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
            <Steps pct={pct} progress={progress} />
          </View>
        </View>
      </View>
      <View style={[styles.quipWrap, { bottom: insets.bottom + 44 }]} pointerEvents="none">
        <Quip />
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
  steps: { alignSelf: 'stretch', minWidth: 240 },
  stepBox: { height: 22 },
  step: { ...StyleSheet.absoluteFill, alignItems: 'center' },
  /** The newest item read, in lime, room kept for it so nothing jumps. */
  found: { height: 24, marginTop: 4, alignItems: 'center', paddingHorizontal: gutter },
  quipWrap: { position: 'absolute', left: gutter, right: gutter },
  quip: { minHeight: 40, justifyContent: 'center' },
  quipText: { fontStyle: 'italic' },
});
