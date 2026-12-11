/**
 * Total bill on the tagging screen, on the lime top above the tabs, with no box round it (the
 * founder, 9 Dec: "remove the box for the totals and let it be"; it was a ticket with a lime stub,
 * and before that one line in a box): TOTAL BILL over the amount in the poster type, with the group
 * page's down arrow right after it (the founder, 9 Dec: "the down arrow can come next to the bill
 * number"; a "GST 9.9%" label sat on the right, and went: "I don't need to see that"). Tap the
 * amount for the full lines under it: Items, service charge, discount and GST with their rates,
 * what the bill doesn't have saying None. `lead` goes over it (the bill's name) and `aside` on the
 * right, beside both (Who's here's coins); the lines open under all three, the full width.
 */
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { grandTotal, linesTotal, type AddOn, type Receipt } from '@/data/receipt';
import { inr } from '@/lib/format';
import { colors, fonts } from '@/theme/tokens';

import { DashedLine } from '../DashedLine';
import { Icon } from '../Icon';
import { Txt } from '../Txt';

const ORDER: [AddOn, string][] = [
  ['service', 'Service charge'],
  ['discount', 'Discount'],
  ['tax', 'GST'],
];

/** "9.9%", "10%": a rate, or what a fixed amount comes to of the items. */
function pctOf(r: Receipt, k: AddOn): string {
  const items = linesTotal(r);
  const p = r.rates?.[k] ?? (items ? (r[k] / items) * 100 : 0);
  return `${Math.round(p * 10) / 10}%`;
}

/** The full lines, each with a dotted leader; what the bill doesn't have says None. */
function Lines({ r }: { r: Receipt }) {
  const line = (key: string, label: string, amount: string, pct?: string, faint = false) => (
    <View key={key} style={styles.line}>
      <Txt variant="body" color={colors.inkSoft}>
        {label}
      </Txt>
      {pct ? (
        <Txt variant="small" color={colors.inkHint} style={styles.pct}>
          {pct}
        </Txt>
      ) : null}
      <DashedLine kind="dotted" thickness={2} color={colors.chipEdge} style={styles.leader} />
      <Txt variant="label" color={faint ? colors.inkHint : colors.ink} style={styles.num}>
        {amount}
      </Txt>
    </View>
  );
  return (
    <View style={styles.lines}>
      {line('items', 'Items', inr(linesTotal(r)))}
      {ORDER.map(([k, title]) =>
        r[k]
          ? line(k, title, `${k === 'discount' ? '−' : ''}${inr(r[k])}`, pctOf(r, k))
          : line(k, title, 'None', undefined, true),
      )}
    </View>
  );
}

export function TotalLine({ r, lead, aside }: { r: Receipt; lead?: ReactNode; aside?: ReactNode }) {
  'use no memo';
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <View style={styles.left}>
          {lead}
          <Pressable
            onPress={() => setOpen((o) => !o)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityLabel={`Total bill ${inr(grandTotal(r))}. ${open ? 'Hide' : 'Show'} what makes it up`}
            style={({ pressed }) => [styles.total, pressed && { opacity: 0.6 }]}>
            <Txt variant="eyebrow" color={colors.inkSoft}>
              TOTAL BILL
            </Txt>
            <View style={styles.amountRow}>
              <Txt numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.big}>
                {inr(grandTotal(r))}
              </Txt>
              <View style={[styles.arrow, open && { transform: [{ rotate: '180deg' }] }]}>
                <Icon name="down" size={20} strokeWidth={3} color={colors.ink} />
              </View>
            </View>
          </Pressable>
        </View>
        {aside}
      </View>
      {open ? (
        <Animated.View entering={FadeIn.duration(180)} style={styles.opened}>
          <Lines r={r} />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 20 },
  row: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  left: { flexShrink: 1, minWidth: 0 },
  total: { alignSelf: 'flex-start', maxWidth: '100%' },
  amountRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  /** The poster type, as the name; smaller than the group page's so the top stays short (the founder, 9 Dec). */
  big: { flexShrink: 1, fontFamily: fonts.poster, fontSize: 36, lineHeight: 38, color: colors.ink, fontVariant: ['tabular-nums'] },
  /** The group page's arrow: low, its tip on the digits' baseline. */
  arrow: { width: 24, height: 24, marginBottom: 4, alignItems: 'center', justifyContent: 'center' },
  opened: { marginTop: 6 },
  lines: { gap: 6 },
  line: { flexDirection: 'row', alignItems: 'center', minHeight: 24 },
  pct: { marginLeft: 6, fontVariant: ['tabular-nums'] },
  leader: { flex: 1, marginTop: 6, marginHorizontal: 8 },
  num: { fontVariant: ['tabular-nums'] },
});
