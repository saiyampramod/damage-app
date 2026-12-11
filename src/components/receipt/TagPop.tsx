/**
 * The tagging screen's one bottom bar, like Swiggy's cart bar (the founder, 11 Dec: "remove the item
 * to tag and then when I tag a pop up that shows number of items and the amount", then one bar, then
 * with two Swiggy recordings: "the bar should just be what you are showing when all items are
 * claimed… and it should take you to the settle page. Just one bar like swiggy recording", and "I
 * like how when you scroll down it disappears and only comes back when you scroll up").
 *
 * ONE SLATE BAR, ALWAYS THE SAME: 16 from each side and 14 above the safe area, 3 ITEMS over your
 * share on the left (tap for My share), and a lime SETTLE UP on the right. Tagging only changes the
 * numbers: no bump, no size change ("I don't like that shaking"). Settle up reveals the bill, which
 * puts its Settle up in place of the tagging screen; until it can, the page (`onSettle`) takes you
 * to what's missing and says why.
 *
 * SCROLL DOWN AND IT SLIDES OFF THE BOTTOM; SCROLL UP EVEN A LITTLE AND IT COMES STRAIGHT BACK, as
 * Swiggy's does: by direction, never waiting for the page to stop (the first try shrank it while
 * the page moved and brought it back once it stopped, and read as flicker). It's always there at the
 * very top and the very bottom of the list, and moves smaller than `SLOP` are ignored. With reduce
 * motion on it fades instead of sliding. The page tells it where it is through `ping` (Frame's
 * `onScroll`).
 */
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { inr } from '@/lib/format';
import { colors, radius, shadow } from '@/theme/tokens';

import { Icon } from '../Icon';
import { Txt } from '../Txt';

const BAR_H = 56;
/** Room from the screen's bottom edge, over the safe area. */
const LIFT = 14;
/** How far the page must move one way before the bar goes or comes. */
const SLOP = 8;
/** Within this of the list's top or bottom, the bar is always there. */
const EDGE = 12;
/** Between the words and the button. */
const GAP = 10;
/** How far the phone's larger text setting may grow the bar's words: past this the bar can't hold them. */
const MAX_SCALE = 1.2;

export function TagBar({
  count,
  amount,
  ready,
  onShare,
  onSettle,
  ping,
}: {
  /** How many items you're on. */
  count: number;
  /** Your share so far. */
  amount: number;
  /** Whether Settle up can reveal the bill now (for the screen reader; it's lime either way). */
  ready: boolean;
  /** Opens My share. */
  onShare: () => void;
  /** Reveals the bill, or takes you to what's missing. */
  onSettle: () => void;
  /** The page calls it as it scrolls: how far down it is, and how far it can go. */
  ping: MutableRefObject<(y: number, max: number) => void>;
}) {
  'use no memo';
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [hidden, setHidden] = useState(false);
  // The button's own width, measured, so the words beside it stop short of it (they never share
  // the row by flex: on an iPhone with larger text the button ran off the right edge when they did).
  const [btnW, setBtnW] = useState(130);
  const shown = useRef(true);
  const from = useRef(0);
  // 0 = there, 1 = slid away.
  const h = useSharedValue(0);

  useEffect(() => {
    ping.current = (y, max) => {
      let show: boolean;
      if (y <= EDGE || y >= max - EDGE) show = true;
      else if (y - from.current > SLOP) show = false;
      else if (from.current - y > SLOP) show = true;
      else return;
      from.current = y;
      if (show === shown.current) return;
      shown.current = show;
      setHidden(!show);
      h.value = withTiming(show ? 0 : 1, {
        duration: reduce ? 0 : show ? 220 : 180,
        easing: show ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      });
    };
    return () => {
      ping.current = () => undefined;
    };
  }, [ping, h, reduce]);

  const away = BAR_H + LIFT + insets.bottom + 8;
  const style = useAnimatedStyle(() =>
    reduce ? { opacity: 1 - h.value } : { transform: [{ translateY: h.value * away }] },
  );

  const items = `${count} ${count === 1 ? 'item' : 'items'}`;

  return (
    <Animated.View
      style={[styles.wrap, { bottom: insets.bottom + LIFT }, style]}
      pointerEvents={hidden ? 'none' : 'box-none'}>
      <View style={styles.bar}>
        <Pressable
          onPress={onShare}
          accessibilityRole="button"
          accessibilityLabel={`You're on ${items}, your share ${inr(amount)}. Open My share`}
          style={({ pressed }) => [styles.mine, { marginRight: btnW + GAP }, pressed && styles.pressed]}>
          <Txt variant="eyebrow" color={colors.onOwedSoft} numberOfLines={1} maxFontSizeMultiplier={MAX_SCALE} style={styles.items}>
            {items.toUpperCase()}
          </Txt>
          <Txt variant="card" color={colors.actionOnDark} numberOfLines={1} maxFontSizeMultiplier={MAX_SCALE} style={styles.amount}>
            {inr(amount)}
          </Txt>
        </Pressable>
        <Pressable
          onPress={onSettle}
          accessibilityRole="button"
          accessibilityLabel={ready ? 'Settle up' : 'Settle up: shows what’s still missing'}
          onLayout={(e) => setBtnW(Math.ceil(e.nativeEvent.layout.width))}
          style={({ pressed }) => [styles.btn, pressed && styles.pressed]}>
          <Txt variant="rowTitle" color={colors.onGo} numberOfLines={1} maxFontSizeMultiplier={MAX_SCALE}>
            Settle up
          </Txt>
          <Icon name="arrow" size={17} strokeWidth={2.6} color={colors.onGo} />
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16 },
  bar: {
    height: BAR_H,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 18,
    paddingRight: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.action,
    boxShadow: shadow.s,
  },
  pressed: { opacity: 0.8 },
  mine: { flex: 1, minWidth: 0, justifyContent: 'center', alignSelf: 'stretch' },
  items: { fontSize: 11, lineHeight: 13 },
  amount: { fontSize: 19, lineHeight: 22 },
  // Pinned to the bar's right end at its own width.
  btn: {
    position: 'absolute',
    right: 6,
    top: (BAR_H - 44) / 2,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    backgroundColor: colors.go,
  },
});
