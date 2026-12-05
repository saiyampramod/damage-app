/**
 * Groups as a stack of squishy faces you flip through and poke (the founder, 10 Nov: his sketch,
 * then "something inspired by this", a feed of illustrated faces you poke). The same stack as
 * People (`people/Stones`): snapping, loop and tilt, with a bigger coin.
 *
 * Each group is a big plain white coin with a thin grey dashed edge (no fill colour, no shadow),
 * its name in the middle, everyone in it as name tags with a hard shadow on the rim (you first;
 * more than six, the first five and a black +N), and a FACE: brows and eyes above the name, a
 * mouth under it, drawn in ink like the clip's characters. The face says how the money stands:
 * happy when you get money back, guilty (eyes sliding away, worried brows, a wobbly mouth) when
 * you owe, curious (one brow up, an "o") while nothing's split, calm (eyes shut, a small smile)
 * once it's settled or square.
 *
 * Poke it: press the front coin and it squashes under your finger, eyes squeezed shut; let go and
 * it wobbles back like jelly and the name tags bounce out and settle, one after another. Hold it
 * (a medium tap on the phone) and it squashes further; on letting go a happy or calm face gets
 * heart eyes for a moment, a guilty or curious one keeps its eyes squeezed a little longer.
 * A quick tap still opens the group; a held poke doesn't. Flicking through stretches the coins
 * with the speed, like jelly, and they settle when the stack stops.
 */
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { ME, people } from '@/data/mock';
import { letterOf } from '@/data/quick';
import { groupView } from '@/data/store';
import type { Bill } from '@/data/types';
import { inr } from '@/lib/format';
import { avatarColor, colors, fonts, stroke } from '@/theme/tokens';

import { EDGE, FRONT_GAP, GAP, ROW, SCALE, TILT } from '../people/Stones';
import { Txt } from '../Txt';

/** The coin in focus: bigger than a person's. */
const COIN = 240;
/** A person's name tag on the rim. */
const DOT = 48;
/** The name tags' hard shadow, down and right. */
const DOT_SHADOW = 3;
/** Where their centres sit from the coin's centre: a little inside its edge. */
const RIM = COIN / 2 - 10;
/** How far they reach past the coin's edge, shadow included, and how far they bounce. */
const BOUNCE = 8;
const OUT = RIM + DOT / 2 + DOT_SHADOW + BOUNCE - COIN / 2;
/** The group's name, in the middle, between the eyes and the mouth. */
const NAME_W = COIN - 84;
const NAME_MAX = 28;
/** More than this many in a group: the first five and a +N. */
const MAX_DOTS = 6;
/** Height of the floating nav bar. */
const DOCK = 64;
/** How hard a flick stretches the coins, and the most it ever does. */
const STRETCH = 0.004;
const STRETCH_MAX = 0.14;

const STEPS = SCALE.map((_, i) => i);
/** How tall each one looks once tipped, the tags on the rim included. */
const SEEN = SCALE.map((sc, i) => (COIN + OUT * 2) * sc * Math.cos((TILT[i] * Math.PI) / 180) + EDGE);
/** Where each step's centre sits from the focus line, so neighbours never overlap. */
const AT = SEEN.reduce<number[]>((acc, h, i) => {
  acc.push(i === 0 ? 0 : acc[i - 1] + SEEN[i - 1] / 2 + (i === 1 ? FRONT_GAP : GAP) + h / 2);
  return acc;
}, []);

const haptic = (style: Haptics.ImpactFeedbackStyle) => {
  if (Platform.OS !== 'web') Haptics.impactAsync(style);
};

/** Everyone in a group, you first, accounts only. */
const membersOf = (g: Bill) => [ME, ...g.people.filter((p) => p !== ME && !people[p]?.guest)];

type Mood = 'happy' | 'guilty' | 'curious' | 'calm';
type Eyes = 'open' | 'squeeze' | 'hearts';

function moodOf(g: Bill): Mood {
  const v = groupView(g);
  if (v.settled) return 'calm';
  if (v.balance >= 0.5) return 'happy';
  if (v.balance <= -0.5) return 'guilty';
  if (v.open || !v.bills.length) return 'curious';
  return 'calm';
}

/** What a screen reader says for a group, since the page shows only the coin. */
function spoken(g: Bill, everyone: number) {
  const v = groupView(g);
  const n = v.bills.length;
  const where = v.settled
    ? 'settled'
    : v.balance >= 0.5
      ? `you get back ${inr(v.balance)}`
      : v.balance <= -0.5
        ? `you owe ${inr(v.balance)}`
        : !n
          ? 'no bills yet'
          : v.open
            ? `${inr(v.spent)}, not tagged yet`
            : 'all square';
  return `${g.name}, ${everyone} people, ${n} ${n === 1 ? 'bill' : 'bills'}, ${where}`;
}

/* ---------- the face ---------- */

/** Eye centres, brows and mouth, on the 240 coin. */
const EL = 94;
const ER = 146;
const EY = 76;
const MY = 182;

const BROWS: Record<Mood | 'squeeze', [string, string]> = {
  happy: ['M82 58 Q94 47 106 55', 'M134 55 Q146 47 158 58'],
  guilty: ['M82 58 Q94 56 106 49', 'M134 49 Q146 56 158 58'],
  curious: ['M82 52 Q94 41 106 49', 'M134 57 Q146 54 158 57'],
  calm: ['M84 57 Q94 52 104 56', 'M136 56 Q146 52 156 57'],
  squeeze: ['M82 52 Q94 56 106 61', 'M134 61 Q146 56 158 52'],
};

const MOUTH: Record<Mood | 'squeeze' | 'hearts', string> = {
  happy: `M102 ${MY - 6} Q120 ${MY + 10} 138 ${MY - 6}`,
  guilty: `M102 ${MY} q4.5 -5 9 0 t9 0 t9 0 t9 0`,
  curious: '',
  calm: `M110 ${MY - 3} Q120 ${MY + 4} 130 ${MY - 3}`,
  squeeze: '',
  hearts: `M98 ${MY - 8} Q120 ${MY + 14} 142 ${MY - 8}`,
};

const heart = (cx: number) =>
  `M${cx} ${EY + 8} C${cx - 13} ${EY - 1} ${cx - 7} ${EY - 12} ${cx} ${EY - 4} C${cx + 7} ${EY - 12} ${cx + 13} ${EY - 1} ${cx} ${EY + 8} Z`;

function Face({ mood, eyes }: { mood: Mood; eyes: Eyes }) {
  const ink = colors.ink;
  const brows = BROWS[eyes === 'squeeze' ? 'squeeze' : mood];
  const mouth = MOUTH[eyes === 'open' ? mood : eyes];
  // Where the pupils look: away when you owe.
  const px = mood === 'guilty' ? 4 : 0;
  const py = mood === 'guilty' ? 1.5 : 0;
  const ry = mood === 'curious' ? 9 : 7.5;
  return (
    <Svg width={COIN} height={COIN}>
      {brows.map((d) => (
        <Path key={d} d={d} fill="none" stroke={ink} strokeWidth={5} strokeLinecap="round" />
      ))}
      {eyes === 'hearts'
        ? [EL, ER].map((cx) => (
            <Path key={cx} d={heart(cx)} fill={colors.outText} stroke={ink} strokeWidth={2} strokeLinejoin="round" />
          ))
        : eyes === 'squeeze'
          ? [
              <Path key="l" d={`M${EL - 8} ${EY - 7} L${EL + 6} ${EY} L${EL - 8} ${EY + 7}`} fill="none" stroke={ink} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />,
              <Path key="r" d={`M${ER + 8} ${EY - 7} L${ER - 6} ${EY} L${ER + 8} ${EY + 7}`} fill="none" stroke={ink} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />,
            ]
          : mood === 'calm'
            ? [EL, ER].map((cx) => (
                <Path key={cx} d={`M${cx - 11} ${EY} Q${cx} ${EY + 8} ${cx + 11} ${EY}`} fill="none" stroke={ink} strokeWidth={3.5} strokeLinecap="round" />
              ))
            : [EL, ER].map((cx) => (
                <G key={cx}>
                  <Ellipse cx={cx} cy={EY} rx={11} ry={ry} fill={colors.paper} stroke={ink} strokeWidth={2.5} />
                  <Circle cx={cx + px} cy={EY + py} r={4.6} fill={ink} />
                  <Circle cx={cx + px - 1.6} cy={EY + py - 1.8} r={1.5} fill={colors.paper} />
                </G>
              ))}
      {mouth ? (
        <Path d={mouth} fill="none" stroke={ink} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        // "o": surprised while poked, curious while nothing's split.
        <Ellipse cx={120} cy={MY} rx={eyes === 'squeeze' ? 4 : 5} ry={eyes === 'squeeze' ? 5 : 6.5} fill={ink} />
      )}
    </Svg>
  );
}

/* ---------- a name tag on the rim ---------- */

const placeAt = (a: number) => ({
  left: COIN / 2 + RIM * Math.cos(a) - DOT / 2,
  top: COIN / 2 + RIM * Math.sin(a) - DOT / 2,
});

/** A tag bounces out from the middle and back each time `bump` changes, a beat after the one before. */
function Tag({
  a,
  bump,
  order,
  style,
  children,
}: {
  a: number;
  bump: number;
  order: number;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const pop = useSharedValue(0);
  useEffect(() => {
    if (!bump) return;
    pop.set(
      withDelay(
        order * 45,
        withSequence(withTiming(1, { duration: 90 }), withSpring(0, { damping: 4, stiffness: 240 })),
      ),
    );
  }, [bump, order, pop]);
  const move = useAnimatedStyle(() => ({
    transform: [
      { translateX: Math.cos(a) * BOUNCE * pop.get() },
      { translateY: Math.sin(a) * BOUNCE * pop.get() },
    ],
  }));
  return (
    <Animated.View pointerEvents="none" style={[styles.dot, placeAt(a), style, move]}>
      {children}
    </Animated.View>
  );
}

/* ---------- a group's coin ---------- */

function GroupCoin({
  group: g,
  index,
  scrollY,
  vel,
  focused,
  onFocusMe,
}: {
  group: Bill;
  index: number;
  scrollY: SharedValue<number>;
  vel: SharedValue<number>;
  focused: boolean;
  onFocusMe: () => void;
}) {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  const { width } = useWindowDimensions();
  const settled = g.status === 'settled';
  const mood = moodOf(g);
  const everyone = membersOf(g);
  const dots = everyone.length > MAX_DOTS ? everyone.slice(0, MAX_DOTS - 1) : everyone;
  const extra = everyone.length - dots.length;
  const count = dots.length + (extra > 0 ? 1 : 0);
  // Round the rim, evenly spaced, starting half a step right of the top so none sits on a brow.
  const angle = (k: number) => ((-90 + 180 / count + (k * 360) / count) * Math.PI) / 180;
  // As big as the name allows without breaking a word: its longest word sets the size.
  const longest = Math.max(...g.name.split(/\s+/).map((w) => w.length), 1);
  const nameSize = Math.min(NAME_MAX, Math.floor(NAME_W / (longest * 0.6)));

  const [eyes, setEyes] = useState<Eyes>('open');
  const [bump, setBump] = useState(0);
  const squish = useSharedValue(0);
  const held = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const pressIn = () => {
    if (!focused) return;
    held.current = false;
    if (timer.current) clearTimeout(timer.current);
    squish.set(withSpring(1, { damping: 14, stiffness: 420 }));
    setEyes('squeeze');
    haptic(Haptics.ImpactFeedbackStyle.Light);
  };
  const longPress = () => {
    held.current = true;
    squish.set(withSpring(1.4, { damping: 10, stiffness: 200 }));
    haptic(Haptics.ImpactFeedbackStyle.Medium);
  };
  const pressOut = () => {
    if (!focused) return;
    // Let go: it wobbles back like jelly, and the tags bounce.
    squish.set(withSpring(0, { damping: 4.5, stiffness: 260, mass: 0.9 }));
    setBump((b) => b + 1);
    if (held.current) {
      const love = mood === 'happy' || mood === 'calm';
      setEyes(love ? 'hearts' : 'squeeze');
      timer.current = setTimeout(() => setEyes('open'), love ? 1100 : 600);
    } else {
      setEyes('open');
    }
  };

  // The slot is ROW tall; the coin is moved from the slot's centre to its place in the stack.
  const coin = useAnimatedStyle(() => {
    const d = (index * ROW - scrollY.get()) / ROW;
    const a = Math.abs(d);
    const y = interpolate(a, STEPS, AT, Extrapolation.EXTEND);
    const q = squish.get();
    const st = Math.min(STRETCH_MAX, Math.abs(vel.get()) * STRETCH);
    return {
      transform: [
        { perspective: 1000 },
        { translateY: (d < 0 ? -y : y) - d * ROW },
        { rotateX: `${interpolate(a, STEPS, TILT, Extrapolation.CLAMP) * (d < 0 ? 1 : -1)}deg` },
        { scale: interpolate(a, STEPS, SCALE, Extrapolation.CLAMP) },
        // Squashed under a finger, stretched by a flick.
        { scaleX: 1 + 0.07 * q - st * 0.5 },
        { scaleY: 1 - 0.09 * q + st },
      ],
    };
  });

  return (
    <View style={[styles.slot, { width }]}>
      <Animated.View style={[styles.coinWrap, coin, settled && styles.faded]}>
        <Pressable
          onPressIn={pressIn}
          onPressOut={pressOut}
          onLongPress={focused ? longPress : undefined}
          delayLongPress={280}
          onPress={focused ? () => router.push(`/bill/${g.id}`) : onFocusMe}
          accessibilityRole="button"
          accessibilityLabel={spoken(g, everyone.length)}
          accessibilityHint={focused ? 'Opens the group. Hold to poke it' : 'Brings it to the front'}
          style={styles.coin}>
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width={COIN} height={COIN}>
              <Circle
                cx={COIN / 2}
                cy={COIN / 2}
                r={COIN / 2 - 0.75}
                fill="none"
                stroke={colors.inkMuted}
                strokeWidth={1.5}
                strokeDasharray="5 5"
              />
            </Svg>
          </View>
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Face mood={mood} eyes={eyes} />
          </View>
          <Txt
            style={[styles.name, { fontSize: nameSize, lineHeight: Math.round(nameSize * 1.17) }]}
            numberOfLines={3}
            adjustsFontSizeToFit
            minimumFontScale={0.7}>
            {g.name}
          </Txt>
          {dots.map((p, k) => (
            <Tag key={p} a={angle(k)} bump={bump} order={k} style={{ backgroundColor: avatarColor(p) }}>
              <Txt style={styles.dotLetter}>{letterOf(p)}</Txt>
            </Tag>
          ))}
          {extra > 0 ? (
            <Tag a={angle(dots.length)} bump={bump} order={dots.length} style={styles.more}>
              <Txt style={styles.moreText}>+{extra}</Txt>
            </Tag>
          ) : null}
        </Pressable>
      </Animated.View>
    </View>
  );
}

/**
 * The stack itself, filling the space it's given down to the bottom edge (the nav bar floats over
 * it). It loops like People's: the list repeated end to end, starting in the middle copy, hopping
 * back to the same group in the middle when a flick stops far from it. Fewer than three don't loop.
 * A new `resetKey` (a filter or a search) starts again at the first group.
 */
export function GroupStack({ groups: list, resetKey, empty }: { groups: Bill[]; resetKey: string; empty: string }) {
  // The example data changes in place, so this must not be memoised by the React Compiler.
  'use no memo';
  const insets = useSafeAreaInsets();
  const [areaH, setAreaH] = useState(0);
  const [focus, setFocus] = useState(0);
  const scrollY = useSharedValue(0);
  const lastIdx = useSharedValue(0);
  /** How far the stack moved since the last frame: what stretches the coins. */
  const vel = useSharedValue(0);
  const lastY = useSharedValue(0);
  const scroller = useAnimatedRef<Animated.ScrollView>();

  const N = list.length;
  const loop = N >= 3;
  const cycles = loop ? Math.max(3, Math.ceil(600 / N)) : 1;
  const total = N * cycles;
  const home = loop ? N * Math.floor(cycles / 2) : 0;
  const groupAt = (i: number) => list[((i % N) + N) % N];

  const jumpTo = (j: number) => {
    lastY.set(j * ROW);
    vel.set(0);
    scroller.current?.scrollTo({ y: j * ROW, animated: false });
    scrollY.set(j * ROW);
    lastIdx.set(j);
    setFocus(j);
  };

  const recenter = (y: number) => {
    if (!loop) return;
    const i = Math.round(y / ROW);
    if (Math.abs(i - home) < N * Math.max(1, Math.floor(cycles / 4))) return;
    jumpTo(home + ((((i - home) % N) + N) % N));
  };
  const recenterRef = useRef(recenter);
  recenterRef.current = recenter;
  const callRecenter = useCallback((y: number) => recenterRef.current(y), []);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      const y = e.contentOffset.y;
      const d = y - lastY.get();
      lastY.set(y);
      // A jump (the loop hopping back) isn't a flick.
      vel.set(Math.abs(d) > 80 ? 0 : d);
      scrollY.set(y);
      const i = Math.max(0, Math.round(y / ROW));
      if (i !== lastIdx.get()) {
        lastIdx.set(i);
        scheduleOnRN(setFocus, i);
      }
    },
    onEndDrag: () => {
      vel.set(withSpring(0, { damping: 8, stiffness: 180 }));
    },
    onMomentumEnd: (e) => {
      vel.set(withSpring(0, { damping: 6, stiffness: 180 }));
      scheduleOnRN(callRecenter, e.contentOffset.y);
    },
  });

  const ready = areaH > 0 && N > 0;
  useEffect(() => {
    if (!ready) return;
    jumpTo(home);
    // jumpTo only touches refs and shared values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey, N, home, ready]);

  // The focus line: the middle of what the nav bar leaves visible.
  const dockRoom = Math.max(insets.bottom, 12) + 6 + DOCK;
  const focusY = Math.max(ROW, (areaH - dockRoom) / 2);
  const from = Math.max(0, focus - 8);
  const to = Math.min(total - 1, focus + 10);
  const shown: number[] = [];
  for (let i = from; i <= to; i++) shown.push(i);
  const padTop = focusY - ROW / 2;

  return (
    <View style={styles.area} onLayout={(e) => setAreaH(e.nativeEvent.layout.height)}>
      {N && areaH ? (
        <Animated.ScrollView
          ref={scroller}
          onScroll={onScroll}
          scrollEventThrottle={16}
          snapToInterval={ROW}
          decelerationRate="fast"
          contentOffset={{ x: 0, y: home * ROW }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled">
          <View style={{ height: padTop + total * ROW + (areaH - focusY - ROW / 2) }}>
            {shown.map((i) => (
              <View key={i} style={[styles.place, { top: padTop + i * ROW }]}>
                <GroupCoin
                  group={groupAt(i)}
                  index={i}
                  scrollY={scrollY}
                  vel={vel}
                  focused={i === focus}
                  onFocusMe={() => scroller.current?.scrollTo({ y: i * ROW, animated: true })}
                />
              </View>
            ))}
          </View>
        </Animated.ScrollView>
      ) : N ? null : (
        <Txt variant="body" color={colors.inkSoft} style={styles.empty}>
          {empty}
        </Txt>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  area: { flex: 1 },
  place: { position: 'absolute', left: 0, right: 0 },
  empty: { textAlign: 'center', padding: 24 },
  slot: { height: ROW, alignItems: 'center', justifyContent: 'center' },
  coinWrap: { width: COIN, height: COIN },
  faded: { opacity: 0.5 },
  coin: {
    width: COIN,
    height: COIN,
    borderRadius: COIN / 2,
    // No fill colour and no shadow (the founder, 10 Nov): just the thin dashed edge.
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
    backfaceVisibility: 'hidden',
  },
  name: { width: NAME_W, fontFamily: fonts.display, textAlign: 'center', color: colors.ink },
  dot: {
    position: 'absolute',
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    borderWidth: stroke.m,
    borderColor: colors.line,
    boxShadow: `${DOT_SHADOW}px ${DOT_SHADOW}px 0px ${colors.shade}`,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotLetter: { fontFamily: fonts.display, fontSize: 20, lineHeight: 24, color: colors.ink },
  more: { backgroundColor: colors.ink },
  moreText: { fontFamily: fonts.bodyHeavy, fontSize: 15, lineHeight: 18, color: colors.paper },
});
