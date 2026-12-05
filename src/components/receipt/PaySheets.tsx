/** Who paid: pick a payer, then "You paid…" with the amount on the number keys. */
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { nameOf } from '@/data/quick';
import type { PersonId } from '@/data/types';
import { inr } from '@/lib/format';
import { colors, gutter, radius } from '@/theme/tokens';

import { PeopleSticker } from '../ChatRow';
import { Icon } from '../Icon';
import { SearchField } from '../ledger/parts';
import { Sheet } from '../Sheet';
import { Txt } from '../Txt';

import { AmountBox, BigButton, Face, HeadButton, Keypad, SheetHead } from './parts';

/**
 * "Who paid?" (Add another payer): everyone on the bill who hasn't paid yet. The same pop-up as
 * Add people (the founder's call: one look for every pick-people pop-up): a tall sheet, a search
 * bar on top, a grey section label, flat 40 faces with a rule from the name on. Each row has the
 * plain plus instead of a tick, because one tap picks them and opens what they paid. Open it
 * with a fresh `key`.
 */
export function PayerSheet({
  open,
  people,
  onPick,
  onClose,
}: {
  open: boolean;
  people: PersonId[];
  onPick: (p: PersonId) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const find = q.trim().toLowerCase();
  const list = people.filter((p) => !find || nameOf(p).toLowerCase().includes(find));
  return (
    <Sheet open={open} onClose={onClose} label="Who paid?" tall>
      <SheetHead title="Who paid?" onClose={onClose} />
      <SearchField value={q} onChange={setQ} placeholder="Search people" />
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
        <Txt variant="eyebrow" color={colors.inkHint} style={styles.section}>
          {find ? 'PEOPLE' : 'ON THIS BILL'}
        </Txt>
        {list.length || !find ? null : (
          <Txt variant="label" color={colors.inkHint} style={styles.none}>
            Nobody called “{q.trim()}”
          </Txt>
        )}
        {list.map((p, i) => (
          <Pressable
            key={p}
            onPress={() => onPick(p)}
            accessibilityRole="button"
            accessibilityLabel={`Add what ${nameOf(p)} paid`}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.pressed }]}>
            {i ? <View style={styles.rule} /> : null}
            <Face id={p} size={40} />
            <Txt variant="rowTitle" numberOfLines={1} style={{ flex: 1, fontSize: 15.5 }}>
              {nameOf(p)}
            </Txt>
            <View style={styles.plusBtn}>
              <Icon name="plus" size={22} strokeWidth={2.2} color={colors.inkSoft} />
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </Sheet>
  );
}

/**
 * "You paid…": a whole page (the founder's call, after PhonePe): who paid (no bill total, the
 * founder's call), the amount big in the middle, equal-width tags for the full bill, what's left and half,
 * the keys, then Save at the very bottom, just "Save" (the founder, 27 Nov: "move the save button to
 * the bottom and remove the amount text from it"). The amount starts at ₹0 for someone new, never a
 * suggested figure ("no automatic suggestion of an amount, the number field should start with zero");
 * someone who already paid starts from what they paid, in full ink, and the keys edit it.
 * Nobody can have paid more than the bill less what the others paid: past that the amount turns
 * red, one short underlined line in black says "Use max ₹X" (tap it to use that), and Save stays off. Short and
 * on one line, in a space that's always kept, so nothing jumps (the founder's call). Open it with
 * a fresh `key` each time.
 */
export function PaidSheet({
  open,
  person,
  total,
  others,
  start,
  onSave,
  onClose,
  title,
  quick,
  cap,
}: {
  open: boolean;
  person: PersonId;
  /** The whole bill. */
  total: number;
  /** What everyone else has paid already. */
  others: number;
  /** What they've already paid, to edit; 0 (or nothing) starts the field at ₹0. */
  start: number;
  onSave: (n: number) => void;
  onClose: () => void;
  /** In place of "Jay paid…" (Settle up uses it for "Jay owes…", 29 Oct). */
  title?: string;
  /** In place of Full bill / What's left / Half: Settle up's own quick amounts. */
  quick?: { label: string; value: number }[];
  /** The most it can be, in place of the bill less what the others paid. */
  cap?: number;
}) {
  const [amt, setAmt] = useState(start > 0 ? String(Math.round(start)) : '');
  const room = Math.round(total - others);
  const half = Math.round(total / 2);
  const tiles = (quick ?? [
    { label: 'Full bill', value: Math.round(total) },
    ...(room > 0 && room !== Math.round(total) ? [{ label: 'What’s left', value: room }] : []),
    { label: 'Half', value: half },
  ]
    .filter((t) => t.value <= (cap ?? room)))
    // Half can be the same as what's left: show that amount once.
    .filter((t, i, all) => all.findIndex((x) => x.value === t.value) === i)
    .map((t) => ({ ...t, shown: inr(t.value) }));
  const n = Number(amt || 0);
  // The most this person can have paid: the bill less what everyone else already paid.
  const most = cap ?? Math.max(0, room);
  const over = n > most;
  const useMost = () => setAmt(String(most));
  const insets = useSafeAreaInsets();
  // A small phone (an SE) gets a smaller face, amount and keys so it all fits without scrolling.
  const screen = useWindowDimensions();
  const compact = screen.height < 740;
  // Every tag is half the row, so two fill it and one sits centred: never one stretched bar.
  const tagWidth = (screen.width - gutter * 2 - 8) / 2;

  return (
    // A whole page, not a sheet (the founder's call, after PhonePe): who paid on top, the amount
    // big in the middle, the quick amounts as equal-width tags, the keys, then Save at the bottom.
    <Modal visible={open} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View
        style={[styles.page, { paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 12) + 6 }]}
        accessibilityViewIsModal
        accessibilityLabel={title ?? `${nameOf(person)} paid`}>
        <View style={styles.top}>
          <HeadButton icon="back" label="Back" onPress={onClose} />
        </View>
        <View style={styles.who}>
          <PeopleSticker id={person} size={compact ? 52 : 72} />
          <Txt variant="amount" style={styles.whoName}>
            {title ?? `${nameOf(person)} paid…`}
          </Txt>
        </View>
        {/* The money sits in the middle of the page (the founder's call): the space above matches
            the Use max line below, so the amount itself is centred. */}
        <View style={styles.mid}>
          <View style={styles.limitTwin} />
          <AmountBox value={amt} warn={over} big={!compact} />
          {/* Always the same height, so nothing below moves when it shows up. */}
          <View style={styles.limit}>
            {over ? (
              most > 0 ? (
                <Pressable
                  onPress={useMost}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Too much. Use the most, ${inr(most)}`}
                  accessibilityLiveRegion="polite"
                  style={({ pressed }) => [styles.limitLink, pressed && { opacity: 0.7 }]}>
                  <Txt variant="label" style={[styles.limitText, styles.limitUnderline]}>
                    Use max {inr(most)}
                  </Txt>
                </Pressable>
              ) : (
                <Txt variant="label" style={styles.limitText} accessibilityLiveRegion="polite">
                  The bill’s already covered
                </Txt>
              )
            ) : null}
          </View>
        </View>
        {/* Tags, not buttons (the founder's call): round pills on one line, each the same width
            so the row is always symmetrical, right on top of the keys. */}
        {tiles.length ? (
          <View style={styles.tags}>
            {tiles.map((t) => {
              const on = n === t.value;
              return (
                <Pressable
                  key={t.label}
                  onPress={() => setAmt(String(t.value))}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${t.label}, ${t.shown}`}
                  style={({ pressed }) => [styles.tag, { width: tagWidth }, on && styles.tagOn, pressed && { opacity: 0.8 }]}>
                  <Txt variant="label" numberOfLines={1} style={{ fontSize: 13.5 }}>
                    {t.label}
                    <Txt variant="label" color={on ? colors.ink : colors.inkSoft} style={{ fontSize: 13.5 }}>
                      {`  ${t.shown}`}
                    </Txt>
                  </Txt>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        <Keypad value={amt} keyHeight={compact ? 48 : 56} onChange={setAmt} />
        {/* Save, last, at the bottom of the page: just the word (the founder, 27 Nov). */}
        <View style={styles.save}>
          <BigButton
            label="Save"
            lime
            height={compact ? 50 : 56}
            disabled={!n || over}
            onPress={() => (over ? undefined : onSave(n))}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  /** The plus by each name: just the plus, no circle (the same as on Who paid). */
  plusBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  page: { flex: 1, backgroundColor: colors.page },
  top: { flexDirection: 'row', paddingHorizontal: gutter },
  who: { alignItems: 'center', gap: 6, marginTop: 2 },
  whoName: { marginTop: 8 },
  mid: { flex: 1, justifyContent: 'center' },
  limitTwin: { height: 30 },
  tags: { flexDirection: 'row', justifyContent: 'center', gap: 8, paddingHorizontal: gutter, paddingBottom: 12 },
  tag: {
    height: 40,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.chipEdge,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagOn: { backgroundColor: colors.highlight, borderColor: colors.line },
  save: { flexDirection: 'row', paddingHorizontal: gutter, paddingTop: 10 },
  limit: { height: 34, marginTop: -4, alignItems: 'center', justifyContent: 'center' },
  limitLink: { height: 30, paddingHorizontal: 12, justifyContent: 'center' },
  limitText: { fontSize: 13.5, lineHeight: 18 },
  limitUnderline: { textDecorationLine: 'underline' },
  /** The rows, label and empty line are Add people's (WhoPopup), so the two pop-ups match. */
  section: { paddingTop: 16, paddingBottom: 4, paddingHorizontal: 18 },
  none: { paddingHorizontal: 18, paddingVertical: 12, fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8, paddingHorizontal: 18 },
  rule: { position: 'absolute', top: 0, left: 70, right: 0, height: 1, backgroundColor: colors.hairline },
});
