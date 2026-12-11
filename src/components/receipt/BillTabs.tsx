/**
 * Items | Who paid as TABS LIKE SWIGGY'S (the founder, 9 Dec, with a screen recording of Swiggy's
 * Food / Instamart / Dineout tabs: "do it like that"). They sit at the bottom of the tagging
 * screen's lime top (`tabBand`; it was grey until "can you green lime the grey and put a stroke
 * around the border"). Each tab is a soft trapezoid, its sides leaning in and its top corners
 * round. The one you're on is white and runs into the white page below, curving out into it at
 * both feet; the other is a paler shape on the lime. One slate line, the app's outline, runs along
 * the bottom of the lime and up round the tab you're on; the other tab has no outline, just its
 * paler fill (the founder, 10 Dec: "can I lose the light border for the unselected one"; it had a
 * thin, faint one from 9 Dec, "a thin dull light stroke"). The slate line is the
 * same width all the way, along the lime and round the tab ("keep the strokes uniform").
 * Changing tab, the white one slides across to it, its outline with it. No shadows.
 *
 * It replaced the folder tabs of the same day (`Folder`: outlined, with a hard shadow).
 */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { colors, stroke } from '@/theme/tokens';

import { Icon } from '../Icon';
import { Txt } from '../Txt';

import { Badge } from './parts';

const H = 46; // the tabs' height
const SIDE = 12; // the first tab's foot from the screen's edge, and the last's
const LEAN = 10; // how far each side leans in from foot to top
const ROUND = 14; // the top corners
const FLARE = 12; // how far the white tab curves out into the page at each foot
const SLIDE = { duration: 260, easing: Easing.out(Easing.cubic) };
const LINE = stroke.m; // the outline
/**
 * Where the bottom line runs: its whole width inside the strip, so the white page under the strip
 * can't cover half of it (it did, and that line came out thinner than the tab's).
 */
const BASE = H - LINE / 2;
/** How far the white tab you're on runs past the strip, into the white page under it, so the lime
 * behind the strip can't show through the seam as a faint green line where the strip's edge falls
 * between two screen pixels (the founder, 10 Dec: "what is that green stroke in the tab?"). */
const SEAM = 2;

/**
 * A tab from foot `a` to foot `b`, its top at `top`; `flare` curves its feet out along the bottom.
 * `open` leaves off the bottom, for its outline.
 */
function tabPath(a: number, b: number, top: number, flare: number, open = false): string {
  const tall = BASE - top;
  const at = (y: number) => (LEAN * (BASE - y)) / tall; // how far in the side is at height y
  const f = flare ? Math.min(flare, tall / 2) : 0;
  const start = f ? `M${a - f} ${BASE} Q${a} ${BASE} ${a + at(BASE - f)} ${BASE - f}` : `M${a} ${BASE}`;
  const end = f ? `Q${b} ${BASE} ${b + f} ${BASE}` : '';
  return [
    start,
    `L${a + at(top + ROUND)} ${top + ROUND}`,
    `Q${a + LEAN} ${top} ${a + LEAN + ROUND} ${top}`,
    `L${b - LEAN - ROUND} ${top}`,
    `Q${b - LEAN} ${top} ${b - at(top + ROUND)} ${top + ROUND}`,
    `L${b - at(BASE - f)} ${BASE - f}`,
    end,
    // Down past the strip's bottom (`SEAM`), over the bottom line, to meet the page with no seam.
    open ? '' : `L${b + f} ${H + SEAM} L${a - f} ${H + SEAM} Z`,
  ].join(' ');
}

export function BillTabs<K extends string>({
  steps,
  value,
  onChange,
  label,
}: {
  /** Each tab: its key, its words, whether its step is done (a tick), and a count to show by its
   * words, if any (the founder, 10 Dec: the items number "in the items up there in the tab"). */
  steps: [K, string, boolean, number?][];
  value: K;
  onChange: (k: K) => void;
  label: string;
}) {
  const [width, setWidth] = useState(0);
  const slot = width ? (width - 2 * SIDE) / steps.length : 0;
  const on = Math.max(0, steps.findIndex(([k]) => k === value));
  const reduce = useReducedMotion();

  // The white tab slides to the one you're on.
  const x = useSharedValue(0);
  const placed = useSharedValue(false);
  useEffect(() => {
    if (!slot) return;
    const to = SIDE + on * slot - FLARE;
    if (!placed.value || reduce) {
      x.value = to;
      placed.value = true;
    } else x.value = withTiming(to, SLIDE);
  }, [on, slot, reduce, x, placed]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View
      style={styles.strip}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityRole="tablist"
      accessibilityLabel={label}>
      {slot ? (
        <>
          <Svg width={width} height={H} style={styles.draw} pointerEvents="none">
            {steps.map(([k], i) => {
              const a = SIDE + i * slot;
              const b = a + slot;
              // The paler fill only, no outline ("lose the light border for the unselected one").
              return <Path key={k} d={tabPath(a, b, 6, 0)} fill={colors.tabIdle} />;
            })}
            {/* The bottom of the lime, all the way across; the white tab covers it where it stands. */}
            <Path d={`M0 ${BASE} L${width} ${BASE}`} stroke={colors.line} strokeWidth={LINE} />
          </Svg>
          <Animated.View pointerEvents="none" style={[styles.on, { width: slot + 2 * FLARE }, slide]}>
            <Svg width={slot + 2 * FLARE} height={H + SEAM}>
              <Path d={tabPath(FLARE, FLARE + slot, LINE / 2, FLARE)} fill={colors.paper} />
              <Path
                d={tabPath(FLARE, FLARE + slot, LINE / 2, FLARE, true)}
                fill="none"
                stroke={colors.line}
                strokeWidth={LINE}
                strokeLinejoin="round"
              />
            </Svg>
          </Animated.View>
          {steps.map(([k, text, done, count], i) => {
            const here = i === on;
            return (
              <Pressable
                key={k}
                onPress={() => onChange(k)}
                accessibilityRole="tab"
                accessibilityState={{ selected: here }}
                style={[styles.label, { left: SIDE + i * slot + LEAN, width: slot - 2 * LEAN }]}>
                {done && !here ? (
                  <View style={styles.ok}>
                    <Icon name="check" size={11} strokeWidth={3.6} color={colors.ink} />
                  </View>
                ) : null}
                <Txt variant="rowTitle" color={here ? colors.ink : colors.inkSoft} style={{ fontSize: 15 }}>
                  {text}
                </Txt>
                {/* The same count badge as the tag button's on the top line. */}
                {count != null ? <Badge text={String(count)} /> : null}
              </Pressable>
            );
          })}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { height: H },
  draw: { position: 'absolute', top: 0, left: 0 },
  on: { position: 'absolute', top: 0, left: 0, height: H + SEAM },
  label: {
    position: 'absolute',
    top: 0,
    height: H,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  ok: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.ticked,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
