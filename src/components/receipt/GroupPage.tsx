/**
 * A group (the founder's pick, 12 Nov: round 3, "G", on the "Group Page Options" canvas).
 *
 * On top, the group's poster as a banner in its own colour, scrolling with the page: round Back on
 * the left; on the right everyone in it as faces on a white pill (it opens Who's in,
 * `group/WhosInSheet`: tap someone for what's between you; Share link, QR, Add people), then Group
 * settings (a cog, `/group/new?id=`; it was a pencil until the founder, 12 Nov: "change it to a
 * settings button"). Its name in the poster type on at most two lines, then what the group has
 * spent in all, always (the founder, 27 Nov: "change the number below the group name to always the
 * total group expenditure"; it was where you stand, +₹600 / −₹453), in black like the name (the
 * founder, 27 Nov: "keep the numbers on top in black"; a softer slate and a deep shade of the group's
 * colour were tried). Its arrow opens your part of it (contribution, share, what is open). No Settle up button up here any
 * more (the founder, 27 Nov: "remove the settle up button on the top"): it's at the bottom.
 *
 * Under it, BILLS · N, then the first `EXPANDED` (4) bills as price tags two to a row, as on the Bills tab
 * (`PriceTag`, `tagFor` without the group's own badge, which this page already is; the button on a
 * tag does what it does on Bills), and the rest under MORE BILLS as the Bills tab's cards (`BillLine`
 * `card`: the mini tag, name, date and total, what it means for you and a chevron, a settled one
 * faded; swipe one left for its Settle up). The founder, 27 Nov, with a picture of each: tags "first
 * and then line item format". Hold any of them to move it. With none yet, a dashed Add the first bill.
 *
 * At the bottom, Settle up as Settle up's dark pay bar, full width, with a white "+ Add a bill" just
 * above its right end (the founder, 30 Nov: "settle up button to be similar the reference image. But
 * keep the add bill button"). Pay / Collect opens the pay card right here. Nothing to settle: Add a
 * bill alone. Side by side doesn't fit a phone (a round + beside the bar cut its words to "YOU OWE
 * 2…"); a white Add a bill beside a lime Settle up came before it. The torn receipt that used to sum the group up
 * is gone (the founder wasn't a fan, 12 Nov).
 */
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ME } from '@/data/mock';
import { nameOf } from '@/data/quick';
import { billsIn, leftOn, setGroupPeople, totalsOf, useStore } from '@/data/store';
import type { Bill } from '@/data/types';
import { inr, listNames } from '@/lib/format';
import { backOrHome } from '@/lib/nav';
import { colors, fonts, gutter, shadow, stroke } from '@/theme/tokens';

import { BillLine } from '../BillLine';
import { tagAction, tagFor } from '../billTag';
import { DottedBackground } from '../DottedBackground';
import { AddPeopleSheet } from '../group/AddToGroup';
import { fitSize } from '../group/MiniPoster';
import { MoneyCoins } from '../group/MoneyCoins';
import { posterOf, twoLines } from '../group/posterModel';
import { WhosInSheet } from '../group/WhosInSheet';
import { Icon } from '../Icon';
import { Label } from '../ledger/parts';
import { MoveSheet } from '../ledger/sheets';
import { groupSettlersOf } from '../settle/GroupSettle';
import { buzz } from '../settle/parts';
import { kindOf, type Settler } from '../settle/PayPopup';
import { PRICE_TAG_WIDTH, PriceTag, STACK } from '../PriceTag';
import { showToast } from '../Toast';
import { Txt } from '../Txt';

import { HeadButton } from './parts';

/** The bottom row's height and lift, the same as Settle up's pay bar (10 + its 44 faces + 10; 14 up). */
const DOCK_H = 64;
const DOCK_LIFT = 14;

/** How many of a group's bills show as price tags; the rest are cards under MORE BILLS. */
const EXPANDED = 4;
/** The price tags' grid, as on the Bills tab: the gap between tags, and each one's slight lean. */
const GAP = 14;
const TILTS = [-1, 1, 0.8, -0.8];

/** The coins beside the name: who's in, sized by money. */
const COINS_W = 158;
const COINS_H = 120;

export function GroupPage({ group, autoPay = false }: { group: Bill; autoPay?: boolean }) {
  // The example data changes in place, so this must not be memoised by the React Compiler.
  'use no memo';

  useStore();
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const [moving, setMoving] = useState<Bill | null>(null);
  const [whoOpen, setWhoOpen] = useState(false);
  // Add people; counting up gives the sheet a fresh key each time.
  const [adding, setAdding] = useState(0);
  const [addOpen, setAddOpen] = useState(false);

  const p = posterOf(group);
  const inside = billsIn(group.id);
  const spent = inside.reduce((a, b) => a + b.total, 0);

  // The bills as the Bills tab has them: price tags two to a row, then cards.
  const tags = inside.slice(0, EXPANDED);
  const more = inside.slice(EXPANDED);
  const cols = Math.max(2, Math.floor((screenW - gutter * 2 + GAP) / (PRICE_TAG_WIDTH + GAP)));
  const tagW = Math.floor((screenW - gutter * 2 - GAP * (cols - 1)) / cols);
  const rows: Bill[][] = [];
  for (let i = 0; i < tags.length; i += cols) rows.push(tags.slice(i, i + cols));
  // A bill's tag names its group in the kicker; on the group's own page that says nothing new.
  const tagOf = (b: Bill) => {
    const t = tagFor(b);
    return t.group ? { ...t, group: undefined, kicker: `Bill · ${t.kicker}` } : t;
  };
  // The name: at most two lines, split where they come out most even, each fitted to the room
  // left of the coins.
  const room = screenW - gutter * 2 - 4 - COINS_W - 12;
  const nameMax = Math.min(64, Math.round((screenW - gutter * 2) * 0.19));
  const lines = twoLines(group.name, (t) => t.length);

  // Under the total, only once its arrow is tapped: YOUR PART OF THE GROUP (the founder, 5 Dec:
  // "contribution, your share etc like group info"; it was who you settle with, one line each,
  // after Splitwise's group list, 16 Nov): what you put in, your share, what's still open between
  // you and the group (the same figure as the bar at the bottom). Just those three (the founder,
  // 8 Dec: "reduce to the first three"; the group's average, top payer and how much was settled
  // came and went).
  // Nothing revealed yet: no arrow, and one line says where it stands.
  const between = new Map<string, number>();
  for (const t of group.transfers) {
    const left = leftOn(t);
    if (left < 0.5 || (t.from !== ME && t.to !== ME)) continue;
    const other = t.from === ME ? t.to : t.from;
    between.set(other, (between.get(other) ?? 0) + (t.from === ME ? -left : left));
  }
  const net = [...between.values()].reduce((a, v) => a + v, 0);
  const totals = totalsOf(group);
  const mine = totals.get(ME);
  const info = mine && (mine.paid >= 0.5 || mine.share >= 0.5) ? mine : undefined;
  const [open, setOpen] = useState(false);

  const editGroup = () => router.push({ pathname: '/group/new', params: { id: group.id } });
  const addBill = () => router.push({ pathname: '/add', params: { group: group.id } });
  // Settle up, drawn as Settle up's dark pay bar: who you owe in the group's tally, or who owes
  // you. A tap opens the group's Settle up page, whose own pay bar opens the pay card (the founder,
  // 5 Dec: "I don't want that" when it opened the pay card right here, as it had since 30 Nov).
  const list = groupSettlersOf(group);
  const openSettle = () => router.push({ pathname: '/settle', params: { bill: group.id } });
  const openAdd = () => {
    setWhoOpen(false);
    setAdding((n) => n + 1);
    setAddOpen(true);
  };

  // ?pay=1 (an old link) goes straight to its Settle up, the pay card open on whoever you owe.
  const toPay = group.transfers.filter((t) => t.from === ME).reduce((a, t) => a + leftOn(t), 0);
  const payee = group.transfers.find((t) => t.from === ME && leftOn(t) >= 0.5)?.to;
  const started = useRef(false);
  useEffect(() => {
    if (!autoPay || started.current || toPay < 0.5) return;
    started.current = true;
    router.push(payee ? `/settle?bill=${group.id}&person=${payee}` : `/settle?bill=${group.id}`);
  });

  return (
    <View style={{ flex: 1 }}>
      <DottedBackground />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}
        showsVerticalScrollIndicator={false}>
        <View style={[styles.banner, { backgroundColor: p.tint, paddingTop: insets.top + 8 }]}>
          <View style={styles.bannerTop}>
            <HeadButton icon="back" label="Back" onPress={backOrHome} />
            <HeadButton icon="settings" label="Group settings" onPress={editGroup} />
          </View>
          <View style={styles.nameRow}>
            <View accessible accessibilityRole="header" accessibilityLabel={group.name} style={styles.name}>
              {lines.map((line, i) => {
                const size = fitSize(line, nameMax, room);
                return (
                  <Txt
                    key={i}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.4}
                    style={[styles.nameLine, { fontSize: size, lineHeight: Math.round(size * 0.92) }]}>
                    {line}
                  </Txt>
                );
              })}
            </View>
            {/* Who's in, as coins sized by money; it opens Who's in (the founder, 16 Nov). */}
            <MoneyCoins group={group} width={COINS_W} height={COINS_H} onPress={() => setWhoOpen(true)} />
          </View>
          <View style={styles.bannerFoot}>
            {/* What the group has spent, with an arrow: tap it for your part of it. */}
            <Pressable
              onPress={() => setOpen(!open)}
              disabled={!info}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              accessibilityLabel={`${inr(spent)} spent.${info ? ` ${open ? 'Hide' : 'Show'} your part of it` : ` ${p.say}`}`}
              style={({ pressed }) => [styles.stand, pressed && { opacity: 0.6 }]}>
              {/* Softer than the name on the group's colour, so the name leads (the founder, 27 Nov). */}
              <Txt numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[styles.amount, { color: colors.ink }]}>
                {inr(spent)}
              </Txt>
              {info ? (
                <View style={[styles.arrow, open && { transform: [{ rotate: '180deg' }] }]}>
                  <Icon name="down" size={24} strokeWidth={3} color={colors.ink} />
                </View>
              ) : null}
            </Pressable>
          </View>
          {open && info ? (
            <View style={styles.details}>
              <Txt numberOfLines={1} style={styles.detail}>
                {'Your contribution '}
                <Txt style={styles.detailAmount}>{inr(info.paid)}</Txt>
              </Txt>
              <Txt numberOfLines={1} style={styles.detail}>
                {'Your share '}
                <Txt style={styles.detailAmount}>{inr(info.share)}</Txt>
              </Txt>
              <Txt numberOfLines={1} style={styles.detail}>
                {Math.abs(net) < 0.5 ? 'You’re square' : net > 0 ? 'You get back ' : 'You owe '}
                {Math.abs(net) < 0.5 ? null : (
                  <Txt style={[styles.detailAmount, { color: net > 0 ? colors.inText : colors.outText }]}>
                    {inr(Math.abs(net))}
                  </Txt>
                )}
              </Txt>
            </View>
          ) : !info ? (
            <Txt numberOfLines={1} style={[styles.detail, styles.details]}>
              {p.say}
            </Txt>
          ) : null}
        </View>

        <View style={styles.billsHead}>
          <Txt variant="eyebrow" color={colors.inkHint} accessibilityRole="header">
            {`BILLS · ${inside.length}`}
          </Txt>
        </View>
        {/* The first four as price tags, the rest as cards (the founder, 27 Nov). */}
        {rows.length ? (
          <View style={styles.grid}>
            {rows.map((r, ri) => (
              <View key={r[0].id} style={styles.gridRow}>
                {r.map((b, ci) => (
                  <PriceTag
                    key={b.id}
                    {...tagOf(b)}
                    title={b.name}
                    width={tagW}
                    tilt={TILTS[(ri * cols + ci) % TILTS.length]}
                    onPress={() => router.push(`/bill/${b.id}`)}
                    onLongPress={() => setMoving(b)}
                    onAction={() => tagAction(b)}
                  />
                ))}
              </View>
            ))}
          </View>
        ) : null}
        {more.length ? (
          <View style={styles.more}>
            <Label text="More bills" aside={String(more.length)} />
            <View style={{ marginTop: 10 }}>
              {more.map((b) => (
                <BillLine key={b.id} bill={b} card swipeToSettle onLongPress={() => setMoving(b)} />
              ))}
            </View>
          </View>
        ) : null}
        {!inside.length ? (
          <Pressable
            onPress={addBill}
            accessibilityRole="button"
            style={({ pressed }) => [styles.addCard, pressed && { backgroundColor: colors.pressed }]}>
            <Icon name="plus" size={18} strokeWidth={2.8} color={colors.ink} />
            <Txt variant="label" style={{ fontSize: 15 }}>
              Add the first bill
            </Txt>
          </Pressable>
        ) : null}
      </ScrollView>

      {/* Add a bill and a short Settle up, side by side (the founder, 30 Nov). */}
      <View style={[styles.dock, { bottom: insets.bottom + DOCK_LIFT }]} pointerEvents="box-none">
        <BottomDock list={list} onAdd={addBill} onSettle={openSettle} />
      </View>

      <MoveSheet bill={moving} onClose={() => setMoving(null)} />
      <WhosInSheet open={whoOpen} group={group} onAddPeople={openAdd} onClose={() => setWhoOpen(false)} />
      <AddPeopleSheet
        key={adding}
        open={addOpen}
        group={group}
        onAdd={(ids) => {
          setAddOpen(false);
          setGroupPeople(group, [...group.people, ...ids]);
          showToast(`${listNames(ids.map(nameOf))} added to ${group.name}`);
        }}
        onClose={() => setAddOpen(false)}
      />
    </View>
  );
}

/**
 * The bottom of a group (the founder's pick, 30 Nov, the first of four side-by-side options): Add a
 * bill and Settle up side by side, Add a bill only as wide as its words and Settle up the rest, both at the measurements of Settle up's pay bar
 * (`settle/PayPopup` `PayBar`) so they match across the app: 64 tall, 22 corners, its hard shadow,
 * 14 above the safe area, its type. Add a bill is white with the app's outline. Settle up is that bar
 * shortened: "YOU OWE" (or "OWED TO YOU"), the total, and a round lime arrow the size of the bar's
 * faces; it opens the group's Settle up page. Nothing to settle: Add a bill alone, the whole row.
 */
function BottomDock({ list, onAdd, onSettle }: { list: Settler[]; onAdd: () => void; onSettle: () => void }) {
  const owe = list.filter((s) => kindOf(s) === 'owe');
  const rows = owe.length ? owe : list.filter((s) => kindOf(s) === 'owed');
  const paying = owe.length > 0;
  const total = rows.reduce((t, s) => t + s.amount, 0);
  const who = rows.length === 1 ? nameOf(rows[0].person) : `${rows.length} people`;
  const say = `${paying ? `You owe ${who} ${inr(total)}` : `${who} ${rows.length === 1 ? 'owes' : 'owe'} you ${inr(total)}`}. Settle up`;
  return (
    <View style={styles.dockRow}>
      <Pressable
        onPress={onAdd}
        accessibilityRole="button"
        style={({ pressed }) => [styles.addBtn, !rows.length && { width: '100%' }, pressed && styles.pressed]}>
        <Icon name="plus" size={18} strokeWidth={2.8} color={colors.ink} />
        <Txt variant="label" numberOfLines={1} style={{ fontSize: 16 }}>
          Add a bill
        </Txt>
      </Pressable>
      {rows.length ? (
        <Pressable
          onPress={() => {
            buzz('tap');
            onSettle();
          }}
          accessibilityRole="button"
          accessibilityLabel={say}
          style={({ pressed }) => [styles.settleBtn, pressed && { opacity: 0.92 }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt variant="eyebrow" color={colors.onOwedSoft} numberOfLines={1}>
              {paying ? 'YOU OWE' : 'OWED TO YOU'}
            </Txt>
            <Txt variant="amount" color={colors.onAction} numberOfLines={1} style={{ fontSize: 22, lineHeight: 28 }}>
              {inr(total)}
            </Txt>
          </View>
          <View style={styles.payArrow}>
            <Icon name="arrow" size={20} strokeWidth={2.8} color={colors.ink} />
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    paddingHorizontal: gutter,
    paddingBottom: 20,
    borderBottomWidth: stroke.l,
    borderBottomColor: colors.line,
    marginBottom: 6,
  },
  bannerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  /** The name on the left, the coins in the room beside it. */
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  /**
   * The bottom row, at Settle up's pay bar measurements (`settle/PayPopup`: its sides, 64 tall, 22
   * corners, the hard shadow): Add a bill and Settle up side by side.
   */
  dock: { position: 'absolute', left: gutter, right: gutter },
  dockRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  // Not the same size (the founder, 30 Nov: "Maybe dont keep them the same size"): Add a bill only as
  // wide as its words, Settle up takes the rest, for the money.
  addBtn: {
    paddingHorizontal: 18,
    height: DOCK_H,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 22,
    borderWidth: stroke.m,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    boxShadow: shadow.m,
  },
  settleBtn: {
    flex: 1,
    minWidth: 0,
    height: DOCK_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 16,
    paddingRight: 10,
    borderRadius: 22,
    backgroundColor: colors.action,
    boxShadow: shadow.m,
  },
  /** The lime arrow: the size of the pay bar's faces, so it sits 10 in like they do. */
  payArrow: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** MORE BILLS, under the tags. */
  more: { marginTop: 14 },
  /** The Bills tab's grid of price tags. */
  grid: { paddingHorizontal: gutter, paddingTop: 0, paddingBottom: 6, gap: 22 },
  // Every row keeps the slips' headroom, as on the Bills tab.
  gridRow: { flexDirection: 'row', gap: GAP, alignItems: 'flex-end', paddingTop: STACK },
  /** BILLS · N, on the line Label would draw (its margins). */
  billsHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 24,
    marginBottom: 8,
    marginHorizontal: 20,
    minHeight: 24,
  },
  name: { flex: 1, minWidth: 0, alignItems: 'flex-start' },
  nameLine: { fontFamily: fonts.poster, color: colors.ink },
  bannerFoot: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14 },
  stand: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  // Sits low, on the amount's baseline, like a letter after it (the founder, 16 Nov: "in line with the
  // text"): the chevron's tip lands where the digits end.
  arrow: { width: 28, height: 28, alignSelf: 'flex-end', marginBottom: -2, alignItems: 'center', justifyContent: 'center' },
  details: { marginTop: 10, gap: 6 },
  detail: { fontFamily: fonts.bodyBold, fontSize: 15, lineHeight: 20, color: colors.ink },
  detailAmount: { fontFamily: fonts.bodyHeavy },
  amount: { flexShrink: 1, fontFamily: fonts.poster, fontSize: 52, lineHeight: 50 },
  pressed: { transform: [{ translateX: 2 }, { translateY: 2 }], boxShadow: 'none' },
  addCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 54,
    marginHorizontal: gutter,
    marginTop: 4,
    borderWidth: stroke.s,
    borderStyle: 'dashed',
    borderColor: colors.line,
    borderRadius: 18,
    backgroundColor: colors.paper,
  },
});
