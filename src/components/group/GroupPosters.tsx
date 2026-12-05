/**
 * Bills' Groups page as a feed of posters (the founder's pick, 11 Nov, from the "Groups Stack"
 * artifact; it replaces the coin stack, `GroupStack`). One group a card, snapping one at a time:
 * a white header strip (up to three faces and +N, "Trip · 6 people", "3 bills · ₹18,400 spent",
 * ⋮ for Edit group), then the group's colour with its name set huge, who owes whom and the amount
 * (`PosterArt`, what it says from `posterOf`). No white strip at the bottom, no buttons on it.
 *
 * The cards never move sideways or squash, and the type never moves. The only motion: put your
 * finger on the colour and it bends in right there, letters and all; scroll and the dent rides
 * along under your finger (the finger and the card move together, so it stays on the same spot of
 * the poster); let go and it eases back flat, no bounce. A tap opens the group; a hold doesn't.
 */
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import type { Bill } from '@/data/types';
import { colors, fonts, gutter, stroke } from '@/theme/tokens';

import { Txt } from '../Txt';
import { PosterArt, usePosterType, type PosterType } from './PosterArt';
import { posterOf } from './posterModel';

/** Height of the floating nav bar. */
const DOCK = 64;
/** Space between cards. */
const GAP = 16;
/** The white strip on top of each card. */
const HEAD = 64;
const EDGE = stroke.l;
const ROUND = 28;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function Dots() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      <Circle cx={12} cy={5} r={2} fill={colors.ink} />
      <Circle cx={12} cy={12} r={2} fill={colors.ink} />
      <Circle cx={12} cy={19} r={2} fill={colors.ink} />
    </Svg>
  );
}

function PosterCard({
  group: g,
  index,
  width,
  height,
  type,
  live,
  sliding,
  pressed,
  touching,
  dragging,
}: {
  group: Bill;
  index: number;
  width: number;
  height: number;
  type: PosterType;
  live: boolean;
  sliding: boolean;
  pressed: SharedValue<number>;
  touching: SharedValue<boolean>;
  dragging: SharedValue<boolean>;
}) {
  // The example data changes in place, so this must not be memoised by the React Compiler.
  'use no memo';
  const poster = posterOf(g);
  // The colour fills whatever the header leaves, measured, so it always reaches the bottom edge.
  const [art, setArt] = useState({ w: width - EDGE * 2, h: height - EDGE * 3 - HEAD });
  const artW = art.w;
  const artH = art.h;

  const fx = useSharedValue(artW / 2);
  const fy = useSharedValue(artH / 2);
  const depth = useSharedValue(0);

  // In while your finger is on it (or dragging the feed from it); out smoothly after. No bounce.
  useAnimatedReaction(
    () => pressed.get() === index && (touching.get() || dragging.get()),
    (on, was) => {
      if (on === was) return;
      depth.set(
        withTiming(on ? 1 : 0, { duration: on ? 160 : 420, easing: Easing.out(Easing.cubic) }),
      );
    },
  );

  const letGo = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (letGo.current) clearTimeout(letGo.current);
  }, []);
  const at = (e: GestureResponderEvent) => {
    fx.set(clamp(e.nativeEvent.locationX, 0, artW));
    fy.set(clamp(e.nativeEvent.locationY, 0, artH));
  };
  const onTouchStart = (e: GestureResponderEvent) => {
    if (letGo.current) clearTimeout(letGo.current);
    at(e);
    pressed.set(index);
    touching.set(true);
  };
  // The feed taking over the touch to scroll cancels it; by then `dragging` holds the dent, so
  // wait a moment before letting go in case the drag hasn't been reported yet.
  const onTouchCancel = () => {
    letGo.current = setTimeout(() => touching.set(false), 120);
  };

  return (
    <View style={[styles.lift, { width, height, marginBottom: GAP }]}>
      <Pressable
        onPress={() => router.push(`/bill/${g.id}`)}
        onLongPress={() => {
          if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }}
        delayLongPress={350}
        accessibilityRole="button"
        accessibilityLabel={poster.label}
        accessibilityHint="Opens the group"
        style={styles.card}>
        <View style={styles.head}>
          <View style={styles.faces}>
            {poster.faces.map((f, k) => (
              <View key={f.id} style={[styles.face, { backgroundColor: f.color }, k > 0 && styles.overlap]}>
                <Txt style={styles.letter}>{f.letter}</Txt>
              </View>
            ))}
            {poster.more > 0 ? (
              <View style={[styles.face, styles.overlap, styles.moreFace]}>
                <Txt style={styles.moreText}>+{poster.more}</Txt>
              </View>
            ) : null}
          </View>
          <View style={styles.who}>
            <Txt numberOfLines={1} style={styles.kind}>
              {poster.kindLine}
            </Txt>
            <Txt numberOfLines={1} style={styles.sub}>
              {poster.billsLine}
            </Txt>
          </View>
          <Pressable
            onPress={() => router.push(`/group/new?id=${g.id}`)}
            accessibilityRole="button"
            accessibilityLabel={`Edit ${g.name}`}
            hitSlop={6}
            style={({ pressed: down }) => [styles.dots, down && { opacity: 0.5 }]}>
            <Dots />
          </Pressable>
        </View>
        <View
          style={[styles.art, { backgroundColor: poster.tint }]}
          onLayout={(e) => {
            const { width: w, height: h } = e.nativeEvent.layout;
            if (Math.abs(w - art.w) > 0.5 || Math.abs(h - art.h) > 0.5) setArt({ w, h });
          }}
          onTouchStart={onTouchStart}
          onTouchMove={at}
          onTouchEnd={() => touching.set(false)}
          onTouchCancel={onTouchCancel}>
          <View pointerEvents="none">
            <PosterArt
              poster={poster}
              width={artW}
              height={artH}
              type={type}
              live={live}
              sliding={sliding}
              fx={fx}
              fy={fy}
              depth={depth}
            />
          </View>
        </View>
      </Pressable>
    </View>
  );
}

/**
 * The feed, filling the space it's given down to the bottom edge (the nav bar floats over it).
 * A new `resetKey` (a filter or a search) starts again at the top.
 */
export function GroupPosters({ groups: list, resetKey, empty }: { groups: Bill[]; resetKey: string; empty: string }) {
  // The example data changes in place, so this must not be memoised by the React Compiler.
  'use no memo';
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const [areaH, setAreaH] = useState(0);
  const [focus, setFocus] = useState(0);
  const type = usePosterType();
  const scroller = useAnimatedRef<Animated.ScrollView>();

  /** Which card your finger last came down on, whether it's still down, and whether the feed is being dragged. */
  const pressed = useSharedValue(-1);
  const touching = useSharedValue(false);
  const dragging = useSharedValue(false);
  const lastIdx = useSharedValue(0);

  const dockRoom = Math.max(insets.bottom, 12) + 6 + DOCK;
  const cardW = screenW - gutter * 2;
  // About two thirds of what the nav bar leaves, so the next poster shows well below it.
  const cardH = Math.round(clamp((areaH - dockRoom) * 0.7, 320, 430));
  const step = cardH + GAP;

  // Whether the feed has come to a stop: a long name only slides on the poster it stopped on.
  const [rest, setRest] = useState(true);
  const coasting = useRef(false);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moving = useCallback(() => {
    if (settle.current) clearTimeout(settle.current);
    setRest(false);
  }, []);
  const letGoOfFeed = useCallback(() => {
    if (settle.current) clearTimeout(settle.current);
    // A flick coasts (and snaps) first; a slow release just stops.
    settle.current = setTimeout(() => {
      if (!coasting.current) setRest(true);
    }, 250);
  }, []);
  const coast = useCallback((on: boolean) => {
    coasting.current = on;
    if (!on) setRest(true);
  }, []);
  useEffect(() => () => {
    if (settle.current) clearTimeout(settle.current);
  }, []);

  const onScroll = useAnimatedScrollHandler(
    {
      onScroll: (e) => {
        const i = Math.max(0, Math.round(e.contentOffset.y / step));
        if (i !== lastIdx.get()) {
          lastIdx.set(i);
          scheduleOnRN(setFocus, i);
        }
      },
      onBeginDrag: () => {
        dragging.set(true);
        scheduleOnRN(moving);
      },
      onEndDrag: () => {
        dragging.set(false);
        scheduleOnRN(letGoOfFeed);
      },
      onMomentumBegin: () => {
        scheduleOnRN(coast, true);
      },
      onMomentumEnd: () => {
        scheduleOnRN(coast, false);
      },
    },
    [step],
  );

  const N = list.length;
  useEffect(() => {
    scroller.current?.scrollTo({ y: 0, animated: false });
    lastIdx.set(0);
    setFocus(0);
    // Only a new filter or search starts again at the top.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  return (
    <View style={styles.area} onLayout={(e) => setAreaH(e.nativeEvent.layout.height)}>
      {N && areaH ? (
        <Animated.ScrollView
          ref={scroller}
          onScroll={onScroll}
          scrollEventThrottle={16}
          snapToInterval={step}
          decelerationRate="fast"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingTop: 6, paddingHorizontal: gutter, paddingBottom: dockRoom + 24 }}>
          {list.map((g, i) => (
            <PosterCard
              key={g.id}
              group={g}
              index={i}
              width={cardW}
              height={cardH}
              type={type}
              live={Math.abs(i - focus) <= 1}
              sliding={rest && i === focus}
              pressed={pressed}
              touching={touching}
              dragging={dragging}
            />
          ))}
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
  empty: { textAlign: 'center', padding: 24 },
  // The hard shadow sits on an outer box so the card's clipping can't cut it off.
  lift: { borderRadius: ROUND, boxShadow: `5px 5px 0px ${colors.shade}` },
  card: {
    flex: 1,
    borderRadius: ROUND,
    borderWidth: EDGE,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    overflow: 'hidden',
  },
  head: {
    // The strip's own height plus its bottom rule, so the colour starts right under the rule.
    height: HEAD + EDGE,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 12,
    paddingRight: 6,
    borderBottomWidth: EDGE,
    borderBottomColor: colors.line,
  },
  faces: { flexDirection: 'row' },
  face: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlap: { marginLeft: -8 },
  letter: { fontFamily: fonts.display, fontSize: 12, lineHeight: 15, color: colors.ink },
  moreFace: { backgroundColor: colors.ink },
  moreText: { fontFamily: fonts.bodyHeavy, fontSize: 11, lineHeight: 14, color: colors.paper },
  who: { flex: 1, minWidth: 0 },
  kind: { fontFamily: fonts.bodyHeavy, fontSize: 17, lineHeight: 21, color: colors.ink },
  sub: { fontFamily: fonts.bodyBold, fontSize: 12.5, lineHeight: 16, color: colors.inkSoft },
  dots: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  art: { flex: 1, overflow: 'hidden' },
});
