/**
 * A person as a coin, big (the founder, 13 Nov, from the "Their coin" design: "I want the name to
 * show up like this in large"). Their own colour with a slate edge and a straight-down hard shadow
 * for the coin's thickness (as on People), a milled ring of dashes inside the edge, a second ring
 * round the face, their initial big in the middle, and round the rim in small capitals the legend:
 * their name (centred at the top), how long you've been splitting, their UPI ID.
 *
 * The legend is laid out a letter at a time round the circle (react-native-svg's TextPath can't
 * stretch text to fit), each letter given room by its rough width, so it fills the rim evenly on
 * the phone and the web alike.
 */
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Text as SvgText } from 'react-native-svg';

import { letterOf } from '@/data/quick';
import type { PersonId } from '@/data/types';
import { avatarColor, colors, fonts } from '@/theme/tokens';

import { Txt } from '../Txt';

/** Roughly how wide each letter of the legend is, as a share of the type size. */
function widthOf(ch: string): number {
  if (ch === ' ' || ch === '.' || ch === 'I' || ch === '1') return 0.4;
  if (ch === '•') return 0.6;
  if (ch === 'M' || ch === 'W' || ch === '@') return 1.02;
  return 0.74;
}

export function PersonCoin({
  id,
  legend,
  size = 232,
}: {
  id: PersonId;
  /** What goes round the rim, e.g. "RIYA • SPLITTING SINCE 22 OCT • RIYA.K@OKICICI • ". */
  legend: string;
  size?: number;
}) {
  const c = size / 2;
  const k = size / 264; // the design was drawn 264 across
  const edge = 3;
  const milled = c - 8 * k - 1.25; // the dashed ring just inside the edge
  const face = c - 37 * k; // the ring round the face
  const textR = 104 * k; // the legend's baseline
  let fs = 13 * k;
  const gap = 2.6 * k; // between letters
  const chars = [...legend];
  // Fit the legend to the rim: spread it out when it's short, shrink it when it's long.
  const room = 2 * Math.PI * textR;
  let natural = chars.reduce((a, ch) => a + widthOf(ch) * fs + gap, 0);
  if (natural > room) {
    fs *= room / natural;
    natural = room;
  }
  const extra = (room - natural) / Math.max(1, chars.length);
  // Start so their name (the legend up to its first " • ") sits centred at the top.
  const lead = [...(legend.split(' • ')[0] ?? '')];
  let at = -lead.reduce((a, ch) => a + widthOf(ch) * fs + gap + extra, 0) / 2;
  const placed = chars.map((ch) => {
    const w = widthOf(ch) * fs + gap + extra;
    const angle = ((at + w / 2) / room) * 360;
    at += w;
    return { ch, angle };
  });

  return (
    <View
      style={[
        styles.coin,
        {
          width: size,
          height: size,
          borderRadius: c,
          borderWidth: edge,
          backgroundColor: avatarColor(id),
          boxShadow: `0px ${Math.round(10 * k)}px 0px ${colors.shade}`,
        },
      ]}>
      <Svg width={size - edge * 2} height={size - edge * 2} viewBox={`${edge} ${edge} ${size - edge * 2} ${size - edge * 2}`} style={StyleSheet.absoluteFill}>
        <Circle cx={c} cy={c} r={milled} fill="none" stroke={colors.line} strokeOpacity={0.55} strokeWidth={2.5} strokeDasharray="5 4" />
        <Circle cx={c} cy={c} r={face} fill="none" stroke={colors.line} strokeWidth={2} />
        {placed.map(({ ch, angle }, i) =>
          ch === ' ' ? null : (
            <SvgText
              key={i}
              x={c}
              y={c - textR}
              fill={colors.ink}
              fontFamily={fonts.bodyHeavy}
              fontSize={fs}
              fontWeight="800"
              textAnchor="middle"
              transform={`rotate(${angle.toFixed(2)} ${c} ${c})`}>
              {ch}
            </SvgText>
          ),
        )}
      </Svg>
      <Txt variant="poster" style={{ fontFamily: fonts.display, fontSize: Math.round(116 * k), lineHeight: Math.round(124 * k) }}>
        {letterOf(id)}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  coin: {
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: colors.line,
    transform: [{ rotate: '-5deg' }],
  },
});
