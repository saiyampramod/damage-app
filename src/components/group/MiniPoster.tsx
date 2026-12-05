/**
 * A group as a small poster, for Home's Groups row (the founder, 11 Nov: "differentiate the groups
 * and bills section cause groups are different now"). Since 21 Nov it is the Groups page's card
 * (`GroupPosters`) at Home's size (his call: "like the style but keep the size the same"): a white
 * strip on top with just who's in (up to three faces and +N; no kind, bills or ⋮, his call), a rule,
 * then the group's colour with its name in Bricolage Grotesque
 * Condensed on at most two lines (shrinking to fit), who owes whom in small capitals and the amount
 * (`posterOf` says all of it). A 2.5px outline and a hard shadow; pressing moves it into its shadow.
 * Static: the bend lives on the Groups page.
 */
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Bill } from '@/data/types';
import { colors, fonts, shadow } from '@/theme/tokens';

import { Icon } from '../Icon';
import { Txt } from '../Txt';
import { posterOf, twoLines } from './posterModel';

/**
 * The size a line of the name fits the width at, never above `max`. On the phone the text shrinks
 * itself (`adjustsFontSizeToFit`); the web build can't, so it measures with a canvas.
 */
let canvas: { font: string; measureText: (t: string) => { width: number } } | null = null;
export function fitSize(text: string, max: number, room: number): number {
  if (typeof document === 'undefined') return max;
  canvas = canvas ?? document.createElement('canvas').getContext('2d');
  if (!canvas) return max;
  canvas.font = `100px "${fonts.poster}"`;
  const w = canvas.measureText(text).width;
  return w > 0 ? Math.min(max, (100 * room) / w) : max;
}

/** The card's height for a given width: portrait, a little taller than a bill's tag beside it. */
export const miniHeight = (width: number) => Math.round(width * 1.3);

export function MiniPoster({
  group,
  width,
  height = miniHeight(width),
}: {
  group: Bill;
  width: number;
  height?: number;
}) {
  // The example data changes in place, so this must not be memoised by the React Compiler.
  'use no memo';
  const p = posterOf(group);
  const nameSize = Math.round(width * 0.24);
  // The small capitals grow with the card, within reason.
  const capSize = Math.min(12, Math.max(9.5, Math.round(width * 0.052)));
  // At most two lines, split where they come out most even, each shrinking to fit on its own
  // (one Text a line, so a long word never breaks in the middle).
  const lines = twoLines(p.name, (t) => t.length);
  const room = width - 24 - 5;
  const amountSize = Math.round(width * 0.17);
  return (
    <Pressable
      onPress={() => router.push(`/bill/${group.id}`)}
      accessibilityRole="button"
      accessibilityLabel={p.label}
      accessibilityHint="Opens the group"
      style={({ pressed }) => [styles.card, { width, height }, pressed && styles.down]}>
      <View style={styles.head}>
        <View style={styles.faces}>
          {p.faces.map((f, k) => (
            <View key={f.id} style={[styles.face, { backgroundColor: f.color }, k > 0 && styles.overlap]}>
              <Txt style={styles.letter}>{f.letter}</Txt>
            </View>
          ))}
          {p.more > 0 ? (
            <View style={[styles.face, styles.overlap, styles.moreFace]}>
              <Txt style={styles.moreText}>+{p.more}</Txt>
            </View>
          ) : null}
        </View>
      </View>
      <View style={[styles.art, { backgroundColor: p.tint }]}>
        {lines.map((line, i) => {
          const size = fitSize(line, nameSize, room);
          return (
            <Txt
              key={i}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.4}
              style={[styles.name, { fontSize: size, lineHeight: Math.round(size * 0.92) }]}>
              {line}
            </Txt>
          );
        })}
        <View style={styles.fill} />
        <Txt
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          style={[styles.say, { fontSize: capSize - 0.5, lineHeight: Math.round(capSize * 1.25) }]}>
          {p.say.toUpperCase()}
        </Txt>
        <Txt
          numberOfLines={1}
          style={[
            styles.amount,
            { fontSize: amountSize, lineHeight: Math.round(amountSize * 1.02), color: p.amountColor },
          ]}>
          {p.amount}
        </Txt>
      </View>
    </Pressable>
  );
}

/** Ends the row: every group, on the Groups tab. With no groups yet, it makes one. */
export function AllGroupsCard({
  width,
  height = miniHeight(width),
  count,
}: {
  width: number;
  height?: number;
  count: number;
}) {
  const none = count === 0;
  return (
    <Pressable
      onPress={() =>
        none ? router.push('/group/new') : router.push('/groups')
      }
      accessibilityRole="button"
      accessibilityLabel={none ? 'Make a group' : `All groups, ${count}`}
      style={({ pressed }) => [styles.all, { width, height }, pressed && { opacity: 0.7 }]}>
      <View style={styles.arrow}>
        <Icon name={none ? 'plus' : 'arrow'} size={20} strokeWidth={2.8} color={colors.ink} />
      </View>
      <Txt variant="rowTitle" style={{ textAlign: 'center' }}>
        {none ? 'Make a group' : 'All groups'}
      </Txt>
      <Txt variant="small" color={colors.inkSoft} style={{ textAlign: 'center' }}>
        {none ? 'Trips, flats, nights out' : `${count} in all`}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 2.5,
    borderColor: colors.line,
    borderRadius: 20,
    boxShadow: shadow.m,
    backgroundColor: colors.paper,
    overflow: 'hidden',
  },
  // Pressed into its shadow.
  down: { transform: [{ translateX: 3 }, { translateY: 3 }], boxShadow: shadow.xs },
  head: {
    paddingHorizontal: 10,
    paddingTop: 9,
    paddingBottom: 8,
    borderBottomWidth: 2.5,
    borderBottomColor: colors.line,
  },
  faces: { flexDirection: 'row' },
  face: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlap: { marginLeft: -7 },
  letter: { fontFamily: fonts.display, fontSize: 10, lineHeight: 13, color: colors.ink },
  moreFace: { backgroundColor: colors.ink },
  moreText: { fontFamily: fonts.bodyHeavy, fontSize: 9, lineHeight: 12, color: colors.paper },
  art: { flex: 1, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10 },
  name: { fontFamily: fonts.poster, color: colors.ink },
  fill: { flex: 1, minHeight: 4 },
  say: { fontFamily: fonts.bodyHeavy, fontSize: 9.5, lineHeight: 12, letterSpacing: 0.8, color: colors.ink },
  amount: { fontFamily: fonts.poster, marginTop: 2 },
  all: {
    borderWidth: 2,
    borderColor: colors.line,
    borderStyle: 'dashed',
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  arrow: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
});
