/**
 * The hall of fame on a bill's Settle up (the founder, 12 Nov; since 20 Nov a row of award cards
 * that slides sideways, `AwardCards`, right under who you pay or collect from). Each award is a prize
 * ROSETTE in the winner's colour with the award's drawing in the middle, tilted a little, and
 * beside it the title in the poster type, who won it and why. A list on white with hairlines,
 * like a leaderboard. No colour blocks: those belong to groups (his call).
 */
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, G, Path, Polygon } from 'react-native-svg';

import { letterOf } from '@/data/quick';
import type { PersonId } from '@/data/types';
import { avatarColor, colors, fonts, gutter, shadow, stroke } from '@/theme/tokens';

import { Txt } from '../Txt';

import { whoWords, type Award, type AwardIcon } from './fame';

const ICON: Record<AwardIcon, string[]> = {
  bank: ['M3 10l9-6 9 6', 'M5 10v8', 'M9.5 10v8', 'M14.5 10v8', 'M19 10v8', 'M3 21h18'],
  trophy: ['M8 21h8', 'M12 17v4', 'M7 4h10v5a5 5 0 0 1-10 0z', 'M7 6H4a3 3 0 0 0 3 4', 'M17 6h3a3 3 0 0 1-3 4'],
  crown: ['M3 18h18', 'M4 18l-1-10 5 4 4-7 4 7 5-4-1 10'],
  star: ['M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z'],
  feather: ['M20 4C10 4 5 9 5 19', 'M5 19c6 0 13-4 15-15', 'M9 15l6-6'],
  hourglass: ['M6 3h12', 'M6 21h12', 'M7 3c0 5 10 5 10 9s-10 4-10 9', 'M17 3c0 5-10 5-10 9s10 4 10 9'],
  spoon: ['M8 7a4 5 0 1 0 8 0a4 5 0 1 0 -8 0', 'M12 12v9'],
  equal: ['M5 9h14', 'M5 15h14'],
  check: ['M5 12.5l4.5 4.5L19 7'],
  moon: ['M19 14.5A8 8 0 1 1 9.5 5a6.5 6.5 0 0 0 9.5 9.5z'],
  grid: ['M4 4h6v6H4z', 'M14 4h6v6h-6z', 'M4 14h6v6H4z', 'M14 14h6v6h-6z'],
  tab: ['M6 3h12v18l-3-2-3 2-3-2-3 2z', 'M9 8h6', 'M9 12h6'],
  inbox: ['M12 4v9', 'M8 9.5l4 4 4-4', 'M4.5 14.5V19h15v-4.5'],
  smile: ['M7.5 13.5c1.1 1.8 2.6 2.7 4.5 2.7s3.4-.9 4.5-2.7', 'M9 8.5v1.5', 'M15 8.5v1.5'],
};

/** The wavy badge's outline: 28 points, in and out. */
const BADGE = Array.from({ length: 28 }, (_, i) => {
  const r = i % 2 ? 28.5 : 33;
  const a = (Math.PI * 2 * i) / 28 - Math.PI / 2;
  return `${(40 + r * Math.cos(a)).toFixed(1)},${(36 + r * Math.sin(a)).toFixed(1)}`;
}).join(' ');

export function Rosette({
  color,
  icon,
  tilt,
  size = 74,
}: {
  color: string;
  icon: AwardIcon;
  tilt: number;
  size?: number;
}) {
  return (
    <View style={{ transform: [{ rotate: `${tilt}deg` }] }}>
      <Svg width={size} height={Math.round((size * 90) / 74)} viewBox="0 0 80 98">
        <Path
          d="M27 54L16 94l11-7 9 9 5-38z"
          fill={color}
          stroke={colors.ink}
          strokeWidth={2.5}
          strokeLinejoin="round"
        />
        <Path
          d="M53 54l11 40-11-7-9 9-5-38z"
          fill={color}
          stroke={colors.ink}
          strokeWidth={2.5}
          strokeLinejoin="round"
        />
        <Polygon points={BADGE} fill={color} stroke={colors.ink} strokeWidth={2.5} strokeLinejoin="round" />
        <Circle cx={40} cy={36} r={21} fill={colors.paper} stroke={colors.ink} strokeWidth={2.5} />
        <G transform="translate(28 24)">
          {ICON[icon].map((d) => (
            <Path
              key={d}
              d={d}
              fill="none"
              stroke={colors.ink}
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </G>
      </Svg>
    </View>
  );
}

function Faces({ who }: { who: PersonId[] }) {
  return (
    <View style={styles.faces}>
      {who.slice(0, 5).map((p, i) => (
        <View key={p} style={[styles.face, { backgroundColor: avatarColor(p), marginLeft: i ? -7 : 0 }]}>
          <Txt variant="micro">{letterOf(p)}</Txt>
        </View>
      ))}
    </View>
  );
}

/**
 * The awards as a row of cards that slides sideways (the founder, 20 Nov: "I want this to show as a
 * sliding carousel"): whole cards, then 30% of the next (his rule for every sideways row). Each card
 * is the award's rosette in the winner's colour, the title in the poster type, who won it and why.
 */
export function AwardCards({ awards, everyone }: { awards: Award[]; everyone: number }) {
  const { width } = useWindowDimensions();
  const gap = 12;
  const card = Math.round((width - gutter * 2 - gap) / 1.3);
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={card + gap}
      decelerationRate="fast"
      contentContainerStyle={{ paddingHorizontal: gutter, gap, paddingBottom: 6 }}>
      {awards.map((a, i) => (
        <View
          key={a.key}
          accessible
          accessibilityLabel={`${a.title}: ${whoWords(a.who, everyone)}. ${a.why}`}
          style={[styles.card, { width: card }]}>
          <View style={styles.cardRosette}>
            <Rosette
              color={a.who.length === 1 ? avatarColor(a.who[0]) : colors.brand}
              icon={a.icon}
              tilt={i % 2 ? 6 : -7}
            />
          </View>
          <Txt style={[styles.title, styles.cardTitle]} numberOfLines={2}>
            {a.title}
          </Txt>
          <View style={styles.who}>
            <Faces who={a.who} />
            <Txt variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
              {whoWords(a.who, everyone)}
            </Txt>
          </View>
          <Txt variant="rowSub" color={colors.inkHint}>
            {a.why}
          </Txt>
        </View>
      ))}
    </ScrollView>
  );
}

export function HallOfFame({ awards, everyone }: { awards: Award[]; everyone: number }) {
  if (!awards.length) {
    return (
      <Txt variant="body" color={colors.inkSoft} style={{ marginTop: 16 }}>
        Nothing to hand out on this one yet.
      </Txt>
    );
  }
  return (
    <View>
      {awards.map((a, i) => (
        <View
          key={a.key}
          accessible
          accessibilityLabel={`${a.title}: ${whoWords(a.who, everyone)}. ${a.why}`}
          style={[styles.row, i > 0 && styles.rule]}>
          <Rosette
            color={a.who.length === 1 ? avatarColor(a.who[0]) : colors.brand}
            icon={a.icon}
            tilt={i % 2 ? 6 : -7}
          />
          <View style={styles.words}>
            <Txt style={styles.title}>{a.title}</Txt>
            <View style={styles.who}>
              <Faces who={a.who} />
              <Txt variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
                {whoWords(a.who, everyone)}
              </Txt>
            </View>
            <Txt variant="body" color={colors.inkHint}>
              {a.why}
            </Txt>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 16 },
  rule: { borderTopWidth: 1, borderTopColor: colors.hairline },
  words: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.poster, fontSize: 34, lineHeight: 36, textTransform: 'uppercase', color: colors.ink },
  card: {
    padding: 16,
    borderWidth: stroke.m,
    borderColor: colors.ink,
    borderRadius: 22,
    backgroundColor: colors.paper,
    boxShadow: shadow.s,
  },
  cardRosette: { alignSelf: 'flex-start', marginBottom: 4, marginLeft: -6, marginTop: -6, transform: [{ scale: 0.8 }] },
  cardTitle: { fontSize: 28, lineHeight: 30 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, marginBottom: 2 },
  faces: { flexDirection: 'row' },
  face: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: stroke.s,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

/** An award's title in the poster type (a bill's Settle up uses it on everyone's badge). */
export const posterTitle = styles.title;
