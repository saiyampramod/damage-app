/**
 * People as a stack of coins you flip through (the founder's sketch and clip, 27 Oct). Everyone
 * is a circle, never another shape (the founder's rule): a disc in their colour with their initial,
 * outlined, with a straight-down edge under it.
 *
 * The list snaps one person at a time. The one in front faces you, full size. The rest tip back
 * partway into round ellipses, smaller the further they are, all in full colour, packed close
 * above and below with clear space between every pair: the spacing is worked out from how tall
 * each tipped coin looks (`SEEN`, `AT`), so nothing ever overlaps. Tilt, size and place follow the
 * scroll. The person's details sit in the side margins (`CoinStats`), never on a coin.
 *
 * Nothing here is drawn to a bitmap (no `Smooth`, no rasterising) and nothing is ever scaled above
 * its drawn size, so the letters stay sharp at every angle.
 */
import { router } from 'expo-router';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';

import type { Chat } from '@/data/chats';
import { ME, bills } from '@/data/mock';
import { letterOf } from '@/data/quick';
import { inr } from '@/lib/format';
import { avatarColor, colors, fonts, gutter, radius, stroke } from '@/theme/tokens';

import { wayColor } from '../money/Signed';
import { Txt } from '../Txt';

/** The coin in focus. */
export const COIN = 160;
/** How far you scroll to move one person: the list snaps by this. */
export const ROW = 120;
/** The coin's edge under it: a straight-down hard shadow, so a tipped coin shows its thickness. */
export const EDGE = 6;
/** Clear space between two coins, at rest. Nothing ever touches. */
export const GAP = 10;
/** A little more around the front coin, so even halfway through a flip the two coins changing places stay apart. */
export const FRONT_GAP = 32;

/**
 * The stack, by steps from the front (the founder's clip, 27 Oct): how big, how far tipped back.
 * Full colour all the way down; only size and tilt change.
 */
export const SCALE = [1, 0.76, 0.66, 0.6, 0.56, 0.52, 0.5];
export const TILT = [0, 50, 56, 60, 62, 64, 65];
const STEPS = SCALE.map((_, i) => i);
/** How tall each one looks once tipped: what the spacing is built from. */
const SEEN = SCALE.map((sc, i) => COIN * sc * Math.cos((TILT[i] * Math.PI) / 180) + EDGE);
/** Where each step's centre sits from the focus line, so neighbours sit GAP apart and never overlap. */
const AT = SEEN.reduce<number[]>((acc, h, i) => {
  acc.push(i === 0 ? 0 : acc[i - 1] + SEEN[i - 1] / 2 + (i === 1 ? FRONT_GAP : GAP) + h / 2);
  return acc;
}, []);

export function Coin({
  chat: c,
  index,
  scrollY,
  focused,
  onFocusMe,
}: {
  chat: Chat;
  index: number;
  scrollY: SharedValue<number>;
  focused: boolean;
  onFocusMe: () => void;
}) {
  const { width } = useWindowDimensions();
  const id = c.id;

  // The slot is ROW tall; the coin is moved from the slot's centre to its place in the stack.
  const coin = useAnimatedStyle(() => {
    const d = (index * ROW - scrollY.get()) / ROW;
    const a = Math.abs(d);
    const at = interpolate(a, STEPS, AT, Extrapolation.EXTEND);
    return {
      transform: [
        { perspective: 1000 },
        { translateY: (d < 0 ? -at : at) - d * ROW },
        { rotateX: `${interpolate(a, STEPS, TILT, Extrapolation.CLAMP) * (d < 0 ? 1 : -1)}deg` },
        { scale: interpolate(a, STEPS, SCALE, Extrapolation.CLAMP) },
      ],
    };
  });

  return (
    <View style={[styles.slot, { width }]}>
      <Animated.View style={[styles.coinWrap, coin]}>
        <Pressable
          onPress={focused ? () => router.push(`/person/${id}`) : onFocusMe}
          accessibilityRole="button"
          accessibilityLabel={c.name}
          accessibilityHint={focused ? 'Opens their page' : 'Brings them to the front'}
          style={[styles.coin, { backgroundColor: avatarColor(id) }]}>
          <Txt style={styles.letter}>{letterOf(id)}</Txt>
        </Pressable>
      </Animated.View>
    </View>
  );
}

/* ---------- the stats in the margins ---------- */

export const short = (n: number) =>
  n >= 100000 ? `₹${(n / 100000).toFixed(n >= 1000000 ? 0 : 1).replace(/\.0$/, '')}L` : inr(n);

/** Bills you've been on with them, ever, and groups you're both in. */
function together(id: string) {
  const mine = (b: { people: string[] }) => b.people.includes(id) && b.people.includes(ME);
  return {
    bills: bills.filter((b) => b.kind === 'bill' && mine(b)).length,
    groups: bills.filter((b) => b.kind === 'group' && mine(b)).length,
  };
}

export function hash(s: string): number {
  let n = 0;
  for (const ch of s) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return n;
}

/**
 * The person in front's details, in the side margins beside their coin, never on a coin:
 * their name, bills together, groups together, where you stand, and Nudge or Pay. Which side gets
 * which, a little height and a little tilt are picked from their id, so every person's layout
 * looks thrown but stays put. Each piece has its own lane on its side, with room between lanes
 * larger than the shake, so nothing can overlap. They fade while you scroll and come back with
 * the next person's numbers as the coin settles.
 */
export function CoinStats({
  chat: c,
  focusY,
  scrollY,
}: {
  chat: Chat;
  /** The focus line, from the top of the list area. */
  focusY: number;
  scrollY: SharedValue<number>;
}) {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  const { width } = useWindowDimensions();
  const n = c.amount;
  const owed = n >= 0.5;
  const owe = n <= -0.5;
  const t = together(c.id);
  const h = hash(c.id);
  // One side has the name, bills and groups; the other the money and the button. Which is which,
  // per person.
  const flip = h % 2 === 1;
  const a: 'left' | 'right' = flip ? 'right' : 'left';
  const b: 'left' | 'right' = flip ? 'left' : 'right';
  // Up to 8px of shake per piece; lanes are at least 20px apart.
  const shake = (k: number) => ((h >> (k * 3)) & 7) - 3.5;
  const lane = (y: number, k: number) => focusY + y + shake(k) * 2;
  const tilt = (k: number) => `${shake(k + 4) * 0.6}deg`;
  // The margin beside the coin: never wider than that.
  const room = (width - COIN) / 2 - gutter - 8;

  const fade = useAnimatedStyle(() => {
    const f = scrollY.get() / ROW;
    const off = Math.abs(f - Math.round(f));
    return { opacity: interpolate(off, [0, 0.3], [1, 0], Extrapolation.CLAMP) };
  });

  return (
    <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, fade]}>
      <View pointerEvents="none" style={[styles.piece, at(a), { top: lane(-118, 0), maxWidth: room, transform: [{ rotate: tilt(0) }] }]}>
        <View style={styles.bar} />
        <Txt style={[styles.name, a === 'right' && styles.right]} numberOfLines={1} adjustsFontSizeToFit>
          {c.name}
        </Txt>
      </View>
      <Stat side={a} top={lane(-44, 1)} room={room} tilt={tilt(1)} value={String(t.bills)} label={t.bills === 1 ? 'bill together' : 'bills together'} />
      <Stat side={a} top={lane(40, 2)} room={room} tilt={tilt(2)} value={String(t.groups)} label={t.groups === 1 ? 'group together' : 'groups together'} />
      <Stat
        side={b}
        top={lane(-92, 3)}
        room={room}
        tilt={tilt(3)}
        value={owed || owe ? short(Math.abs(n)) : 'Square'}
        label={owed ? 'owes you' : owe ? 'you owe' : 'all paid up'}
        color={owed || owe ? wayColor(n) : colors.ink}
      />
      {owed || owe ? (
        <View style={[styles.piece, at(b), { top: lane(30, 4), transform: [{ rotate: tilt(4) }] }]}>
          <View style={[styles.bar, b === 'right' && { alignSelf: 'flex-end' }]} />
          <Pressable
            // Pay opens Settle up with them and its pay card (the founder, 20 Nov); Nudge opens the person.
            onPress={() => router.push(owe ? `/settle?with=${c.id}&pay=1` : `/person/${c.id}`)}
            accessibilityRole="button"
            accessibilityLabel={`${owed ? 'Nudge' : 'Pay'} ${c.name}`}
            style={({ pressed }) => [styles.act, pressed && { opacity: 0.85 }]}>
            <Txt variant="label" color={colors.onAction}>
              {owed ? 'Nudge' : 'Pay'}
            </Txt>
          </Pressable>
        </View>
      ) : null}
    </Animated.View>
  );
}

export const at = (side: 'left' | 'right') =>
  side === 'right' ? { right: gutter, alignItems: 'flex-end' as const } : { left: gutter };

export function Stat({
  top,
  side,
  room,
  tilt,
  value,
  label,
  color = colors.ink,
}: {
  top: number;
  side: 'left' | 'right';
  room: number;
  tilt: string;
  value: string;
  label: string;
  color?: string;
}) {
  const right = side === 'right';
  return (
    <View
      accessible
      pointerEvents="none"
      accessibilityLabel={`${label}: ${value}`}
      style={[styles.piece, at(side), { top, maxWidth: room, transform: [{ rotate: tilt }] }]}>
      <View style={styles.bar} />
      <Txt style={[styles.value, { color }, right && styles.right]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Txt>
      <Txt variant="small" color={colors.inkSoft} style={right ? styles.right : null} numberOfLines={2}>
        {label}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { height: ROW, alignItems: 'center', justifyContent: 'center' },
  coinWrap: { width: COIN, height: COIN },
  coin: {
    width: COIN,
    height: COIN,
    borderRadius: COIN / 2,
    borderWidth: stroke.l,
    borderColor: colors.line,
    // Straight down: on a tipped coin it reads as the coin's edge.
    boxShadow: `0px ${EDGE}px 0px ${colors.shade}`,
    alignItems: 'center',
    justifyContent: 'center',
    backfaceVisibility: 'hidden',
  },
  letter: { fontFamily: fonts.display, fontSize: 72, lineHeight: 84, color: colors.ink },
  piece: { position: 'absolute' },
  bar: { width: 26, height: 4, borderRadius: 2, backgroundColor: colors.ink, marginBottom: 6 },
  name: { fontFamily: fonts.display, fontSize: 22, lineHeight: 28, color: colors.ink },
  value: { fontFamily: fonts.display, fontSize: 24, lineHeight: 30 },
  right: { textAlign: 'right' },
  act: {
    height: 44,
    paddingHorizontal: 20,
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.action,
  },
});
