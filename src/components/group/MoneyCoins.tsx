/**
 * Who's in a group, as coins sized by money (the founder's pick, 16 Nov, from the "Group Banner
 * Options" canvas: "I like this design"). It sits beside the group's name on its banner. Each
 * person is a coin in their own colour with their initial, a slate edge and a straight-down hard
 * shadow for its thickness (as on People), and it's bigger the more money they're up or down in
 * the group (their balance, `totalsOf`). Up to five people, most money first, then the rest as one
 * black "+N" coin (his rule). No caption under it (his call). The cluster is a button: it opens
 * Who's in.
 *
 * The coins are packed, not placed by hand: biggest first in the middle, then each next one
 * touching the ones already down, as close to the middle as it fits, and the whole cluster
 * centred in the space. If they don't fit they all shrink a step and try again.
 */
import { Pressable, StyleSheet, View } from 'react-native';

import { ME } from '@/data/mock';
import { letterOf, nameOf } from '@/data/quick';
import { totalsOf } from '@/data/store';
import type { Bill, PersonId } from '@/data/types';
import { listNames } from '@/lib/format';
import { avatarColor, colors, fonts, stroke } from '@/theme/tokens';

import { Txt } from '../Txt';

/** People shown as their own coin before a "+N". */
const MOST = 5;
/** Biggest and smallest coin, as a share of the space's height. */
const BIG = 0.66;
const SMALL = 0.3;
/** How far coins may tuck into each other (negative overlaps). */
const GAP = -6;

type Coin = { key: string; d: number; id?: PersonId; more?: number };
type Placed = Coin & { x: number; y: number };

/** Pack circles of the given diameters into w × h; null when they don't fit. */
function pack(coins: Coin[], w: number, h: number, edge: number): Placed[] | null {
  const placed: Placed[] = [];
  const cx = w / 2;
  const cy = (h - edge) / 2;
  for (const c of coins) {
    const r = c.d / 2;
    if (!placed.length) {
      placed.push({ ...c, x: cx, y: cy });
      continue;
    }
    let best: { x: number; y: number; dist: number } | null = null;
    for (const o of placed) {
      const reach = o.d / 2 + r + GAP;
      for (let a = 0; a < 360; a += 10) {
        const x = o.x + reach * Math.cos((a * Math.PI) / 180);
        const y = o.y + reach * Math.sin((a * Math.PI) / 180);
        if (x < r || x > w - r || y < r || y > h - edge - r) continue;
        const clear = placed.every((q) => Math.hypot(q.x - x, q.y - y) >= q.d / 2 + r + GAP - 0.01);
        if (!clear) continue;
        // Wider than tall: sideways counts for less, so the cluster spreads across the space.
        const dist = Math.hypot((x - cx) * 0.6, y - cy);
        if (!best || dist < best.dist) best = { x, y, dist };
      }
    }
    if (!best) return null;
    placed.push({ ...c, x: best.x, y: best.y });
  }
  // Centre the cluster in the space.
  const left = Math.min(...placed.map((p) => p.x - p.d / 2));
  const right = Math.max(...placed.map((p) => p.x + p.d / 2));
  const top = Math.min(...placed.map((p) => p.y - p.d / 2));
  const bottom = Math.max(...placed.map((p) => p.y + p.d / 2));
  const dx = (w - (right - left)) / 2 - left;
  const dy = (h - edge - (bottom - top)) / 2 - top;
  return placed.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }));
}

export function MoneyCoins({
  group,
  width,
  height,
  onPress,
}: {
  group: Bill;
  width: number;
  height: number;
  onPress: () => void;
}) {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  const totals = totalsOf(group);
  const money = (id: PersonId) => Math.abs(totals.get(id)?.balance ?? 0);
  const everyone = [...group.people].sort((a, b) => money(b) - money(a));
  const shown = everyone.slice(0, MOST);
  const rest = everyone.length - shown.length;
  const top = Math.max(1, ...shown.map(money));
  const allEven = shown.every((id) => money(id) < 0.5);

  let scale = 1;
  let placed: Placed[] | null = null;
  const edge = 4;
  while (!placed && scale > 0.3) {
    const big = height * BIG * scale;
    const small = height * SMALL * scale;
    const coins: Coin[] = shown.map((id) => ({
      key: id,
      id,
      d: allEven ? (big + small) / 2 : small + (big - small) * Math.sqrt(money(id) / top),
    }));
    if (rest > 0) coins.push({ key: 'more', more: rest, d: Math.max(small, 30) });
    placed = pack(coins, width, height, edge);
    scale *= 0.92;
  }

  const names = listNames(everyone.map((id) => (id === ME ? 'you' : nameOf(id))));
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Who’s in: ${names}. The bigger the coin, the more money they have to settle.`}
      accessibilityHint="Opens everyone in the group"
      hitSlop={4}
      style={({ pressed }) => [{ width, height }, pressed && styles.pressed]}>
      {(placed ?? []).map((c) => (
        <View
          key={c.key}
          style={[
            styles.coin,
            {
              left: c.x - c.d / 2,
              top: c.y - c.d / 2,
              width: c.d,
              height: c.d,
              borderRadius: c.d / 2,
              backgroundColor: c.id ? avatarColor(c.id) : colors.action,
              boxShadow: `0px ${c.d > height * 0.4 ? 4 : 3}px 0px ${colors.shade}`,
            },
          ]}>
          <Txt
            style={{
              fontFamily: fonts.bodyHeavy,
              fontSize: Math.round(c.d * (c.more ? 0.34 : 0.4)),
              lineHeight: Math.round(c.d * 0.5),
              color: c.id ? colors.ink : colors.onAction,
            }}>
            {c.id ? letterOf(c.id) : `+${c.more}`}
          </Txt>
        </View>
      ))}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  coin: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: stroke.s,
    borderColor: colors.line,
  },
  pressed: { opacity: 0.85 },
});
