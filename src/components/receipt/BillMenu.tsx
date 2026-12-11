/**
 * The ⋯ on the tagging screen (the founder, 9 Dec: "keep the tagging thing and my share and next
 * to it add the three dotted lines", after the website's bill page): a small card that drops from
 * the button with Activity, Edit bill and, for the bill's maker only, Delete bill (red, under a
 * hairline). A tap anywhere else closes it.
 *
 * `ActivitySheet` is Activity: what happened on the bill, newest first (`data/billActivity`), each
 * line a face, who and what, and when.
 */
import { ScrollView, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { billActivity } from '@/data/billActivity';
import { ME } from '@/data/mock';
import { nameOf } from '@/data/quick';
import type { Bill } from '@/data/types';
import { shortDate } from '@/lib/format';
import { colors, fonts, radius, shadow, stroke } from '@/theme/tokens';

import { Icon, type IconName } from '../Icon';
import { Sheet } from '../Sheet';
import { Txt } from '../Txt';

import { Face, SheetHead } from './parts';

/** "Wed 2 Dec · 8:24 pm": a bill's night is one evening, so the time says more than "2h". */
export function stamp(at: number): string {
  const d = new Date(at);
  const h = d.getHours();
  const time = `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
  return `${shortDate(d)} · ${time}`;
}

/** Where the card hangs: under the top line (52 tall), its right edge on the buttons' right edge. */
const TOP_LINE = 52;

function Row({
  icon,
  label,
  danger = false,
  onPress,
}: {
  icon: IconName;
  label: string;
  danger?: boolean;
  onPress: () => void;
}) {
  const ink = danger ? colors.outText : colors.ink;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="menuitem"
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.pressed }]}>
      <Icon name={icon} size={20} strokeWidth={2.4} color={ink} />
      <Txt variant="rowTitle" color={ink}>
        {label}
      </Txt>
    </Pressable>
  );
}

export function BillMenu({
  open,
  canDelete,
  onClose,
  onActivity,
  onEdit,
  onDelete,
}: {
  open: boolean;
  canDelete: boolean;
  onClose: () => void;
  onActivity: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const insets = useSafeAreaInsets();
  if (!open) return null;
  const pick = (f: () => void) => () => {
    onClose();
    f();
  };
  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close menu" />
      <Animated.View
        entering={FadeIn.duration(120)}
        exiting={FadeOut.duration(100)}
        accessibilityRole="menu"
        style={[styles.card, { top: insets.top + TOP_LINE + 2 }]}>
        <Row icon="history" label="Activity" onPress={pick(onActivity)} />
        <Row icon="pen" label="Edit bill" onPress={pick(onEdit)} />
        {canDelete ? (
          <>
            <View style={styles.rule} />
            <Row icon="trash" label="Delete bill" danger onPress={pick(onDelete)} />
          </>
        ) : null}
      </Animated.View>
    </View>
  );
}

/** A line of `ActionMenu`. */
export type MenuItem = { icon: IconName; label: string; danger?: boolean; onPress: () => void };

/**
 * The same card as `BillMenu`, with the lines given: Settle up's ⋮ (Reopen bill and Delete bill on a
 * bill, Group settings and Delete group on a group). The red ones go last, under a hairline.
 */
export function ActionMenu({ open, items, onClose }: { open: boolean; items: MenuItem[]; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  if (!open) return null;
  const pick = (f: () => void) => () => {
    onClose();
    f();
  };
  const plain = items.filter((x) => !x.danger);
  const red = items.filter((x) => x.danger);
  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close menu" />
      <Animated.View
        entering={FadeIn.duration(120)}
        exiting={FadeOut.duration(100)}
        accessibilityRole="menu"
        style={[styles.card, { top: insets.top + TOP_LINE + 2 }]}>
        {plain.map((x) => (
          <Row key={x.label} icon={x.icon} label={x.label} onPress={pick(x.onPress)} />
        ))}
        {red.length && plain.length ? <View style={styles.rule} /> : null}
        {red.map((x) => (
          <Row key={x.label} icon={x.icon} label={x.label} danger onPress={pick(x.onPress)} />
        ))}
      </Animated.View>
    </View>
  );
}

export function ActivitySheet({ bill, open, onClose }: { bill: Bill; open: boolean; onClose: () => void }) {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  const list = open ? billActivity(bill) : [];
  return (
    <Sheet open={open} onClose={onClose} label="Activity">
      <SheetHead title="Activity" onClose={onClose} />
      <ScrollView style={styles.list} contentContainerStyle={{ paddingBottom: 16 }}>
        {list.length ? (
          list.map((h, i) => (
            <View key={h.id} style={styles.item}>
              {i ? <View style={styles.itemRule} /> : null}
              <Face id={h.who} size={36} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Txt variant="body" color={colors.inkSoft} style={{ fontFamily: fonts.body }}>
                  <Txt variant="rowTitle" color={colors.ink}>
                    {h.who === ME ? 'You' : nameOf(h.who)}
                  </Txt>{' '}
                  {h.what}
                </Txt>
                <Txt variant="rowSub" color={colors.inkHint}>
                  {stamp(h.at)}
                </Txt>
              </View>
            </View>
          ))
        ) : (
          <Txt variant="body" color={colors.inkSoft} style={styles.empty}>
            Nothing yet. What people do on this bill shows up here.
          </Txt>
        )}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    right: 10,
    width: 216,
    paddingVertical: 6,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: radius.m,
    backgroundColor: colors.paper,
    boxShadow: shadow.s,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 16 },
  rule: { height: 1, marginVertical: 4, marginHorizontal: 12, backgroundColor: colors.hairline },
  list: { maxHeight: 460, paddingHorizontal: 20 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8 },
  itemRule: { position: 'absolute', top: 0, left: 48, right: 0, height: 1, backgroundColor: colors.hairline },
  empty: { paddingVertical: 24, textAlign: 'center' },
});
