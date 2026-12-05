/**
 * YOUR USUALS on a bill's Items: the lines you nearly always have, from your past bills
 * (`data/usuals`), each with a round tick, so one tap (Tag me on 2) tags you on all of them instead
 * of one by one. The usual ones come first and start ticked; a maybe doesn't. Nothing counts until
 * that tap (the founder's call, 5 Dec), and Not now hides it for this bill.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { each, type Line } from '@/data/receipt';
import type { Usual } from '@/data/usuals';
import { inr } from '@/lib/format';
import { colors, radius, space, stroke } from '@/theme/tokens';
import { Icon } from '../Icon';
import { Txt } from '../Txt';
import { BigButton, Card, CardLabel } from './parts';

export function UsualsCard({
  usuals,
  lines,
  onConfirm,
  onNotNow,
}: {
  usuals: Usual[];
  lines: Line[];
  onConfirm: (picked: Usual[]) => void;
  onNotNow: () => void;
}) {
  const [picked, setPicked] = useState(
    () => new Set(usuals.filter((u) => u.level === 'usual').map((u) => u.lineId)),
  );
  const flip = (id: string) =>
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const chosen = usuals.filter((u) => picked.has(u.lineId));
  // The ones you nearly always have first, then the maybes, each in the bill's order.
  const shown = [
    ...usuals.filter((u) => u.level === 'usual'),
    ...usuals.filter((u) => u.level !== 'usual'),
  ];

  return (
    <Card>
      <View style={styles.head}>
        <CardLabel text="Your usuals" />
        <Pressable onPress={onNotNow} hitSlop={12} accessibilityRole="button">
          <Txt variant="small" color={colors.inkSoft} style={styles.link}>
            Not now
          </Txt>
        </Pressable>
      </View>
      <Txt variant="rowSub" color={colors.inkSoft} style={styles.help}>
        From your past bills. Untick what you didn’t have.
      </Txt>
      {shown.map((u, i) => {
        const l = lines.find((x) => x.id === u.lineId);
        if (!l) return null;
        const on = picked.has(u.lineId);
        return (
          <Pressable
            key={u.lineId}
            onPress={() => flip(u.lineId)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${l.name}, ${u.reason}`}
            style={({ pressed }) => [styles.row, i > 0 && styles.rule, pressed && styles.pressed]}>
            <View style={[styles.tick, on && styles.tickOn]}>
              {on ? <Icon name="check" size={14} strokeWidth={3.4} color={colors.onGo} /> : null}
            </View>
            <View style={styles.words}>
              <Txt variant="rowTitle" numberOfLines={1}>
                {l.name}
              </Txt>
              <Txt variant="rowSub" color={colors.inkSoft} numberOfLines={1}>
                {u.level === 'maybe' ? `Maybe · ${u.times} of ${u.of} times` : u.reason}
              </Txt>
            </View>
            <Txt variant="rowTitle">{inr(u.claim * each(l))}</Txt>
          </Pressable>
        );
      })}
      <BigButton
        label={chosen.length ? `Tag me on ${chosen.length}` : 'Tick what you had'}
        lime
        light
        height={48}
        disabled={!chosen.length}
        onPress={() => onConfirm(chosen)}
        style={styles.button}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  link: { textDecorationLine: 'underline' },
  help: { marginTop: space[1] },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingVertical: space[2],
  },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
  pressed: { backgroundColor: colors.pressed },
  tick: {
    width: 26,
    height: 26,
    borderRadius: radius.pill,
    borderWidth: stroke.s,
    borderColor: colors.chipEdge,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickOn: { backgroundColor: colors.go, borderColor: colors.line },
  words: { flex: 1, minWidth: 0 },
  button: { marginTop: space[3] },
});
