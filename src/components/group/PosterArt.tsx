/**
 * The coloured half of a group's poster, drawn with Skia so it can bend (the founder's pick,
 * 11 Nov, from the "Groups Stack" artifact): the group's colour, its name set huge in Bricolage
 * Grotesque Condensed on at most two lines (`twoLines`), each line fitted to the width; the
 * who-owes line in small capitals; the amount at the bottom.
 *
 * A name too long to fit its line at a readable size keeps that size and SLIDES: once the feed
 * has stopped on this group (`sliding`), after a short pause, the line runs right to left as a
 * loop (the founder, 11 Nov: "if it's long let it be sliding when it stops on that group").
 *
 * The poster is drawn once into an image (and each sliding line into a strip of its own), and a
 * shader shows them bent in under your finger (`fx`, `fy` in points, `depth` 0–1): the colour gives
 * way and pulls what's around it inward, letters and all, with a soft light on the rim. Never dark.
 * `live` posters (the one in view and its neighbours) get the images; the rest draw flat.
 * The web build uses `PosterArt.web.tsx`.
 */
import {
  Canvas,
  Fill,
  FilterMode,
  Glyphs,
  Group,
  ImageShader,
  MipmapMode,
  Shader,
  Skia,
  Text,
  drawAsImage,
  useTypeface,
  type SkFont,
  type SkImage,
  type SkTypeface,
} from '@shopify/react-native-skia';
import { useEffect, useMemo, useState } from 'react';
import { PixelRatio } from 'react-native';
import {
  Easing,
  cancelAnimation,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { colors, posterFaces } from '@/theme/tokens';

import { SLIDE_SPEED, SLIDE_WAIT, twoLines, type Poster } from './posterModel';

/** The two cuts the poster needs: condensed for the name and amount, ExtraBold for the small line. */
export type PosterType = { cond: SkTypeface; heavy: SkTypeface } | null;

/** Load the poster's fonts once, for the whole list. */
export function usePosterType(): PosterType {
  const cond = useTypeface(posterFaces.condensed);
  const heavy = useTypeface(posterFaces.heavy);
  return useMemo(() => (cond && heavy ? { cond, heavy } : null), [cond, heavy]);
}

const PAD = 18;
const LINE = 0.86;

const BEND = Skia.RuntimeEffect.Make(`
uniform shader image;
uniform shader strip0;
uniform shader strip1;
uniform float2 uRes;
uniform float2 uF;
uniform float uD;
uniform float uS;
// A sliding line: its band on the poster (top, height), its loop length, how far it has run,
// and whether it slides at all.
uniform float2 uBand0;
uniform float2 uBand1;
uniform float2 uLoop;
uniform float2 uOff;
uniform float2 uOn;

// How far in the surface is pushed at p: a soft round dent under the finger.
float dent(float2 p) {
  float2 d = p - uF;
  return exp(-dot(d, d) / (uS * uS));
}

half4 over(half4 under, half4 top) {
  return half4(top.rgb + under.rgb * (1.0 - top.a), 1.0);
}

half4 main(float2 p) {
  float g = dent(p);
  // What's around the finger is pulled in toward it.
  float2 q = clamp(p + (p - uF) * (0.55 * uD * g), float2(0.5), uRes - float2(0.5));
  half4 c = image.eval(q);
  if (uOn.x > 0.5 && q.y >= uBand0.x && q.y < uBand0.x + uBand0.y) {
    c = over(c, strip0.eval(float2(mod(q.x - ${PAD}.0 + uOff.x, uLoop.x), q.y - uBand0.x)));
  }
  if (uOn.y > 0.5 && q.y >= uBand1.x && q.y < uBand1.x + uBand1.y) {
    c = over(c, strip1.eval(float2(mod(q.x - ${PAD}.0 + uOff.y, uLoop.y), q.y - uBand1.x)));
  }
  // Light from the top left: the far wall of the dent lifts, the near wall deepens, gently.
  float h = -30.0 * uD * g;
  float hx = -30.0 * uD * dent(p + float2(1.0, 0.0));
  float hy = -30.0 * uD * dent(p + float2(0.0, 1.0));
  float3 n = normalize(float3(h - hx, h - hy, 1.0));
  float3 L = normalize(float3(-0.5, -0.65, 0.75));
  float diff = max(dot(n, L), 0.0) / L.z;
  float shade = clamp(1.0 + (diff - 1.0) * 0.55, 0.86, 1.16);
  return half4(min(c.rgb * half(shade), half3(1.0)), 1.0);
}
`)!;

type Line = {
  text: string;
  font: SkFont;
  base: number;
  /** Too long for the width at a readable size: it slides. */
  slides: boolean;
  /** For a sliding line: its band on the poster, and its loop (the line plus a gap). */
  top: number;
  height: number;
  loop: number;
  cap: number;
};

type Laid = {
  lines: Line[];
  amtFont: SkFont;
  amtBase: number;
  sayFont: SkFont;
  sayGlyphs: { id: number; pos: { x: number; y: number } }[];
};

const advance = (font: SkFont, text: string) =>
  font.getGlyphWidths(font.getGlyphIDs(text)).reduce((a, w) => a + w, 0);
const capOf = (font: SkFont, ch: string, size: number) => {
  const r = font.measureText(ch);
  return r.y < 0 ? -r.y : size * 0.72;
};

/** Where everything goes on a W × H poster. */
function layout(p: Poster, W: number, H: number, type: NonNullable<PosterType>): Laid {
  const amtSize = Math.round(Math.max(44, Math.min(60, H * 0.15)));
  const amtFont = Skia.Font(type.cond, amtSize);
  const amtBase = H - 20;
  const sayBase = amtBase - capOf(amtFont, '8', amtSize) - 14;
  const avail = sayBase - 12 - 16 - 16;
  const room = W - PAD * 2;

  const f100 = Skia.Font(type.cond, 100);
  const texts = twoLines(p.name, (t) => advance(f100, t));
  // Each line fitted to the width, up to half the room; never smaller than a third of it, or
  // the name stops reading as a poster. A line that would have to go smaller slides instead.
  const least = Math.max(48, avail * 0.34);
  const fitted = texts.map((t) => Math.min((100 * room) / (advance(f100, t) || 1), avail * 0.5));
  const sizes = fitted.map((s) => Math.max(s, least));
  const total = sizes.reduce((s, v) => s + v * LINE, 0);
  const k = total > avail ? avail / total : 1;
  let top = 16;
  const lines = texts.map((text, i) => {
    const size = sizes[i] * k;
    const font = Skia.Font(type.cond, size);
    const cap = capOf(font, 'H', size);
    const base = top + cap;
    const width = advance(font, text);
    const slides = width > room + 0.5;
    // The band reaches a little above the caps and below the baseline for descenders.
    const bandTop = Math.max(0, base - cap - size * 0.12);
    const line: Line = {
      text,
      font,
      base,
      slides,
      top: bandTop,
      height: Math.min(H - bandTop, cap + size * 0.42),
      loop: width + Math.max(40, size * 0.6),
      cap,
    };
    top += size * LINE;
    return line;
  });

  // The who-owes line: 12px capitals, spaced 1.2.
  const sayFont = Skia.Font(type.heavy, 12);
  const ids = sayFont.getGlyphIDs(p.say.toUpperCase());
  const widths = sayFont.getGlyphWidths(ids);
  let x = PAD;
  const sayGlyphs = ids.map((id, i) => {
    const g = { id, pos: { x, y: sayBase } };
    x += widths[i] + 1.2;
    return g;
  });
  return { lines, amtFont, amtBase, sayFont, sayGlyphs };
}

/** The flat poster. `still` leaves out the sliding lines (they're drawn over it as strips). */
function Flat({ poster, laid, still }: { poster: Poster; laid: Laid; still?: boolean }) {
  return (
    <Group>
      <Fill color={poster.tint} />
      {laid.lines.map((l, i) =>
        still && l.slides ? null : (
          <Text key={i} x={PAD} y={l.base} text={l.text} font={l.font} color={colors.ink} />
        ),
      )}
      <Glyphs x={0} y={0} font={laid.sayFont} glyphs={laid.sayGlyphs} color={colors.ink} />
      <Text x={PAD} y={laid.amtBase} text={poster.amount} font={laid.amtFont} color={poster.amountColor} />
    </Group>
  );
}

const SAMPLING = { filter: FilterMode.Linear, mipmap: MipmapMode.None };

export function PosterArt({
  poster,
  width: W,
  height: H,
  type,
  live,
  sliding,
  fx,
  fy,
  depth,
}: {
  poster: Poster;
  width: number;
  height: number;
  type: PosterType;
  live: boolean;
  /** The feed has stopped on this poster: a long name may slide. */
  sliding: boolean;
  fx: SharedValue<number>;
  fy: SharedValue<number>;
  depth: SharedValue<number>;
}) {
  const laid = useMemo(
    () => (type && W > 0 && H > 0 ? layout(poster, W, H, type) : null),
    // The poster object is new on every render; these are what change the drawing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [type, W, H, poster.name, poster.say, poster.amount, poster.amountColor, poster.tint],
  );
  const slide = laid ? laid.lines.filter((l) => l.slides) : [];

  // Draw it once, at the screen's resolution, to bend: the poster, and each sliding line's strip.
  const [images, setImages] = useState<{ base: SkImage; strips: SkImage[] } | null>(null);
  useEffect(() => {
    if (!live || !laid) {
      setImages(null);
      return;
    }
    let gone = false;
    const pd = Math.min(3, PixelRatio.get());
    const px = (v: number) => Math.max(1, Math.round(v * pd));
    const jobs = [
      drawAsImage(
        <Group transform={[{ scale: pd }]}>
          <Flat poster={poster} laid={laid} still />
        </Group>,
        { width: px(W), height: px(H) },
      ),
      ...laid.lines
        .filter((l) => l.slides)
        .map((l) =>
          drawAsImage(
            <Group transform={[{ scale: pd }]}>
              <Text x={0} y={l.base - l.top} text={l.text} font={l.font} color={colors.ink} />
            </Group>,
            { width: px(l.loop), height: px(l.height) },
          ),
        ),
    ];
    Promise.all(jobs).then(
      ([base, ...strips]) => {
        if (gone) return;
        setImages(base && strips.every(Boolean) ? { base, strips: strips as SkImage[] } : null);
      },
      () => {
        if (!gone) setImages(null);
      },
    );
    return () => {
      gone = true;
    };
    // poster's drawn fields are all in laid's deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, laid, W, H]);

  // The slide: a pause, then a steady loop. Leaving finishes the lap it's on, so nothing jumps.
  const off0 = useSharedValue(0);
  const off1 = useSharedValue(0);
  const loop0 = slide[0]?.loop ?? 1;
  const loop1 = slide[1]?.loop ?? 1;
  useEffect(() => {
    const run = (off: SharedValue<number>, loop: number, on: boolean) => {
      cancelAnimation(off);
      if (on) {
        off.set(0);
        off.set(
          withDelay(
            SLIDE_WAIT,
            withRepeat(withTiming(loop, { duration: (loop / SLIDE_SPEED) * 1000, easing: Easing.linear }), -1, false),
          ),
        );
      } else if (off.get() > 0) {
        const left = ((loop - off.get()) / SLIDE_SPEED) * 1000;
        off.set(withTiming(loop, { duration: left, easing: Easing.linear }, () => off.set(0)));
      }
    };
    run(off0, loop0, sliding && slide.length > 0);
    run(off1, loop1, sliding && slide.length > 1);
    // slide's length and loops come from laid.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sliding, laid]);

  const b0 = slide[0];
  const b1 = slide[1];
  // Plain numbers only: the worklet below can't carry the fonts on the lines.
  const t0 = b0?.top ?? 0;
  const h0 = b0?.height ?? 0;
  const t1 = b1?.top ?? 0;
  const h1 = b1?.height ?? 0;
  const on0 = b0 ? 1 : 0;
  const on1 = b1 ? 1 : 0;
  const uniforms = useDerivedValue(() => {
    const d = Math.max(0, depth.get());
    return {
      uRes: [W, H],
      uF: [fx.get(), fy.get()],
      uD: d,
      uS: 46 + 22 * d,
      uBand0: [t0, h0],
      uBand1: [t1, h1],
      uLoop: [loop0, loop1],
      uOff: [off0.get(), off1.get()],
      uOn: [on0, on1],
    };
  }, [W, H, t0, h0, t1, h1, on0, on1, loop0, loop1]);

  const base = images?.base;
  const s0 = images?.strips[0] ?? base;
  const s1 = images?.strips[1] ?? base;
  return (
    <Canvas style={{ width: W, height: H }}>
      {base && s0 && s1 ? (
        <Fill>
          <Shader source={BEND} uniforms={uniforms}>
            <ImageShader image={base} fit="fill" rect={{ x: 0, y: 0, width: W, height: H }} tx="clamp" ty="clamp" sampling={SAMPLING} />
            <ImageShader
              image={s0}
              fit="fill"
              rect={{ x: 0, y: 0, width: b0?.loop ?? W, height: b0?.height ?? H }}
              tx="decal"
              ty="decal"
              sampling={SAMPLING}
            />
            <ImageShader
              image={s1}
              fit="fill"
              rect={{ x: 0, y: 0, width: b1?.loop ?? W, height: b1?.height ?? H }}
              tx="decal"
              ty="decal"
              sampling={SAMPLING}
            />
          </Shader>
        </Fill>
      ) : laid ? (
        <Flat poster={poster} laid={laid} />
      ) : (
        <Fill color={poster.tint} />
      )}
    </Canvas>
  );
}
