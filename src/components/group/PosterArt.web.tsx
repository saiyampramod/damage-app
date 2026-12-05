/**
 * The web build's poster (the build preview): the same layout as `PosterArt.tsx` — the name on at
 * most two lines, a line too long for its width sliding once the feed stops on it — drawn flat
 * with views, without the bend (Skia on the web would need CanvasKit loaded first).
 */
import { useEffect, useMemo } from 'react';
import { Text, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { colors, fonts } from '@/theme/tokens';

import { SLIDE_SPEED, SLIDE_WAIT, twoLines, type Poster } from './posterModel';

export type PosterType = null;
export function usePosterType(): PosterType {
  return null;
}

const PAD = 18;
const LINE = 0.86;

let ctx: CanvasRenderingContext2D | null = null;
function widthAt(text: string, size: number): number {
  if (typeof document === 'undefined') return text.length * size * 0.48;
  ctx = ctx ?? document.createElement('canvas').getContext('2d');
  if (!ctx) return text.length * size * 0.48;
  ctx.font = `${size}px "${fonts.poster}"`;
  return ctx.measureText(text).width || text.length * size * 0.48;
}

function SlideLine({ text, size, width, sliding }: { text: string; size: number; width: number; sliding: boolean }) {
  const loop = width + Math.max(40, size * 0.6);
  const off = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(off);
    if (sliding) {
      off.set(0);
      off.set(
        withDelay(
          SLIDE_WAIT,
          withRepeat(withTiming(loop, { duration: (loop / SLIDE_SPEED) * 1000, easing: Easing.linear }), -1, false),
        ),
      );
    } else {
      off.set(withTiming(0, { duration: 250 }));
    }
  }, [sliding, loop, off]);
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: -off.get() }] }));
  const style = { fontFamily: fonts.poster, fontSize: size, lineHeight: size * LINE, color: colors.ink };
  return (
    <View style={{ overflow: 'hidden', marginRight: -PAD }}>
      <Animated.View style={[{ flexDirection: 'row' }, move]}>
        <Text numberOfLines={1} style={[style, { width: loop }]}>
          {text}
        </Text>
        <Text numberOfLines={1} style={[style, { width: loop }]}>
          {text}
        </Text>
      </Animated.View>
    </View>
  );
}

export function PosterArt({
  poster,
  width: W,
  height: H,
  sliding,
}: {
  poster: Poster;
  width: number;
  height: number;
  type: PosterType;
  live: boolean;
  sliding: boolean;
  fx: SharedValue<number>;
  fy: SharedValue<number>;
  depth: SharedValue<number>;
}) {
  const amtSize = Math.round(Math.max(44, Math.min(60, H * 0.15)));
  const lines = useMemo(() => {
    const avail = H - 20 - amtSize * 0.72 - 14 - 12 - 16 - 16;
    const room = W - PAD * 2;
    const least = Math.max(48, avail * 0.34);
    const texts = twoLines(poster.name, (t) => widthAt(t, 100));
    const sizes = texts.map((t) => Math.max(least, Math.min((100 * room) / widthAt(t, 100), avail * 0.5)));
    const total = sizes.reduce((s, v) => s + v * LINE, 0);
    const k = total > avail ? avail / total : 1;
    return texts.map((text, i) => {
      const size = sizes[i] * k;
      const width = widthAt(text, size);
      return { text, size, width, slides: width > room + 0.5 };
    });
  }, [poster.name, W, H, amtSize]);

  return (
    <View style={{ width: W, height: H, backgroundColor: poster.tint, paddingHorizontal: PAD, paddingTop: 16, paddingBottom: 14 }}>
      {lines.map((l, i) =>
        l.slides ? (
          <SlideLine key={i} text={l.text} size={l.size} width={l.width} sliding={sliding} />
        ) : (
          <Text
            key={i}
            numberOfLines={1}
            style={{ fontFamily: fonts.poster, fontSize: l.size, lineHeight: l.size * LINE, color: colors.ink }}>
            {l.text}
          </Text>
        ),
      )}
      <View style={{ flex: 1 }} />
      <Text style={{ fontFamily: fonts.bodyHeavy, fontSize: 12, lineHeight: 16, letterSpacing: 1.2, color: colors.ink }}>
        {poster.say.toUpperCase()}
      </Text>
      <Text
        style={{
          fontFamily: fonts.poster,
          fontSize: amtSize,
          lineHeight: amtSize,
          marginTop: 6,
          color: poster.amountColor,
        }}>
        {poster.amount}
      </Text>
    </View>
  );
}
