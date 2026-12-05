/**
 * A group as one row on Bills' Groups page (the founder's call, 10 Nov). From the left: a lime tag
 * that says how many bills are in it ("3 bills", the only place the count shows, so it's never said
 * twice), the name with everyone in it as circles under it, and on the right where it stands:
 *
 * - split, money still moving: what it means for you, +₹ green "you get back" or −₹ red "you owe";
 * - nothing split yet (its bills are still being tagged): the group's total, "Not tagged yet";
 * - split and square: the total, "You’re square";
 * - all paid up: the total, faded, with a tick and "Settled" (the tag fades too).
 *
 * A white card with a light edge and no shadow. Tap to open the group.
 */
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ME, people } from '@/data/mock';
import { groupView } from '@/data/store';
import type { Bill } from '@/data/types';
import { inr } from '@/lib/format';
import { colors, fonts, gutter, radius, stroke } from '@/theme/tokens';

import { Icon } from '../Icon';
import { PersonSticker } from '../ledger/parts';
import { WayAmount } from '../money/Signed';
import { Txt } from '../Txt';

/** Faces under the name before the rest become "+N". */
const FACES = 4;
const FACE = 24;
export const GROUP_ROW_HEIGHT = 84;

export function GroupRow({ group }: { group: Bill }) {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  const v = groupView(group);
  const n = v.bills.length;
  const billWord = n === 1 ? 'bill' : 'bills';
  // You first (always lime), then everyone else in it, accounts only.
  const everyone = [ME, ...group.people.filter((p) => p !== ME && !people[p]?.guest)];
  const shown = everyone.slice(0, FACES);
  const extra = everyone.length - shown.length;
  const money = !v.settled && Math.abs(v.balance) >= 0.5;
  const status = v.settled
    ? 'Settled'
    : !n
      ? 'No bills yet'
      : v.open
        ? 'Not tagged yet'
        : 'You’re square';
  const a11y = money
    ? `${group.name}, ${n} ${billWord}, ${v.balance > 0 ? 'you get back' : 'you owe'} ${inr(v.balance)}`
    : `${group.name}, ${n} ${billWord}, ${inr(v.spent)}, ${status}`;

  return (
    <Pressable
      onPress={() => router.push(`/bill/${group.id}`)}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.pressed : colors.paper }]}>
      <View style={[styles.tag, v.settled && styles.faded]}>
        <View style={styles.hole} />
        <Txt style={styles.count}>{n}</Txt>
        <Txt style={styles.word}>{billWord}</Txt>
      </View>

      <View style={styles.text}>
        <Txt variant="rowTitle" numberOfLines={1} color={v.settled ? colors.inkMuted : colors.ink}>
          {group.name}
        </Txt>
        <View style={styles.faces}>
          {shown.map((p, i) => (
            <View key={p} style={{ marginLeft: i ? -6 : 0 }}>
              <PersonSticker id={p} size={FACE} ring />
            </View>
          ))}
          {extra > 0 ? (
            <View style={styles.more}>
              <Txt style={styles.moreText}>+{extra}</Txt>
            </View>
          ) : null}
        </View>
      </View>

      <View style={styles.right}>
        {money ? (
          <WayAmount value={v.balance} bill plainWords size={17} />
        ) : (
          <>
            <Txt style={[styles.total, v.settled && { color: colors.inkHint }]}>{inr(v.spent)}</Txt>
            <View style={styles.status}>
              {v.settled ? <Icon name="check" size={12} strokeWidth={3.2} color={colors.inkSoft} /> : null}
              <Txt variant="small" color={v.open && !v.settled ? colors.ink : colors.inkSoft}>
                {status}
              </Txt>
            </View>
          </>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    height: GROUP_ROW_HEIGHT,
    marginHorizontal: gutter,
    paddingLeft: 14,
    paddingRight: 16,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.chipEdge,
  },
  tag: {
    width: 40,
    height: 52,
    paddingTop: 8,
    borderRadius: 10,
    borderWidth: stroke.s,
    borderColor: colors.line,
    backgroundColor: colors.tagGroup,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-5deg' }],
  },
  faded: { opacity: 0.5 },
  hole: {
    position: 'absolute',
    top: 5,
    alignSelf: 'center',
    width: 12,
    height: 6,
    borderRadius: 3,
    borderWidth: stroke.s,
    borderColor: colors.line,
    backgroundColor: colors.paper,
  },
  count: { fontFamily: fonts.display, fontSize: 17, lineHeight: 20, color: colors.ink },
  word: { fontFamily: fonts.bodyHeavy, fontSize: 9.5, lineHeight: 11, color: colors.ink },
  text: { flex: 1, minWidth: 0, gap: 5 },
  faces: { flexDirection: 'row', alignItems: 'center' },
  more: {
    height: FACE,
    minWidth: FACE,
    marginLeft: -6,
    paddingHorizontal: 5,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.avatarRing,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreText: { fontFamily: fonts.bodyHeavy, fontSize: 10, lineHeight: 12, color: colors.paper },
  right: { alignItems: 'flex-end', gap: 2, flexShrink: 0 },
  total: { fontFamily: fonts.bodyHeavy, fontSize: 17, lineHeight: 21, color: colors.ink, fontVariant: ['tabular-nums'] },
  status: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
