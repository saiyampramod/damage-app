/**
 * Settle up for a bill on its own, in the Mirror look (`SettleSheet`; the founder, 11 Dec):
 *
 * - THE SHEET, frozen on top, the lime run up under the clock: round Back, then the clock (Payments,
 *   `PaymentsSheet`) and the ⋮ (Reopen bill, `ReopenSheet`, when it can be; Delete bill for its
 *   maker, `DeleteBillSheet`, which says why once money has moved), the name, where you stand over the amount, the coins
 *   (they open the pay card), then Total (opens THE BILL as a pop-up, `BillPopup`: every line as
 *   ITEM | QTY | AMOUNT, the add-ons, the total and who paid) and Your share (opens your card).
 * - Its tabs: TO SETTLE, who you still pay or collect from, a card each with Pay or Remind (tap one
 *   for the pay card on them), then the ones already paid, faded; EVERYONE, a card each, you first:
 *   their face, name and how many items, and what's still open for them, red with "To pay" or green
 *   with "To collect", or Paid / Collected / Square. Tap a card to open it: their items as
 *   ITEM | QTY | AMOUNT (his rule, always), "shared by 4" under a shared one, GST and the rest as
 *   their part, then their share.
 * - The dark pay bar floating at the bottom (`usePayCard`), which opens the pay card too.
 *
 * Replaced (11 Dec): the white top with the name over the date, the balance with the round Pay, the
 * two tiles and Still to settle's faces. Before that (1 Dec): the logo's tile on top, the hall of
 * fame cards (`fame.ts`, `HallOfFame`) and the rows of who you pay.
 */
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ME } from '@/data/mock';
import { nameOf } from '@/data/quick';
import { breakdown, grandTotal, linesTotal, shares, units, whoHad, type Receipt } from '@/data/receipt';
import {
  billById,
  canDeleteBill,
  canReopen,
  coveredByGroup,
  leftOn,
  paidBack,
  receiptOf,
  reopenBill,
  shareOn,
  toItem,
  totalsOf,
  useStore,
} from '@/data/store';
import type { Bill, PersonId } from '@/data/types';
import { inr } from '@/lib/format';
import { colors, stroke } from '@/theme/tokens';

import { Icon } from '../Icon';
import { BillTabs } from '../receipt/BillTabs';
import { ActionMenu, type MenuItem } from '../receipt/BillMenu';
import { DeleteBillSheet } from '../receipt/DeleteBill';
import { ReopenSheet } from '../receipt/InfoSheets';
import { showToast } from '../Toast';
import { Txt } from '../Txt';

import { BillPopup, PaidBy, PopupHead, popupStyles } from './BillPopup';
import type { Settler } from './PayPopup';
import { PaymentsSheet } from './PaymentsSheet';
import { Face, dayOf, pageStyles, usePayCard } from './SettlePage';
import { SettleRows, SettleSheet } from './SettleSheet';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

/**
 * Everyone you settle with on this bill, most money first, never what a group covered. Guests too
 * (the founder, 21 Nov, Sunday brunch: Ananya, a guest, paid the bill, and with guests left out the
 * page had nobody to pay and no Pay at all). A guest stays out of Home's and People's totals; on
 * the bill's own Settle up the money is real either way.
 */
export function settlersOf(bill: Bill): Settler[] {
  const order = (p: PersonId) => bill.people.indexOf(p);
  const group = bill.groupId ? billById(bill.groupId) : undefined;
  return (
    bill.transfers
      .filter((t) => t.from === ME || t.to === ME)
      .map((t) => {
        // Paid through the bill's group (the group's tally squared the two of you): it shows as paid,
        // "through Flat bills", never vanishes (the founder, 27 Nov: "if I paid 800 why only Neth owes
        // me 200?" when Jay and Riya had paid through the group and their rows were simply gone).
        const via = group && coveredByGroup(bill, t) ? group.name : undefined;
        return {
          person: t.from === ME ? t.to : t.from,
          way: t.from === ME ? ('owe' as const) : ('owed' as const),
          amount: t.done || via ? t.amount : leftOn(t),
          done: t.done || !!via,
          via,
          items: [toItem(bill, t)],
          what: bill.name,
        };
      })
      // Still to pay first, paid ones after (the founder, 21 Nov: "move them to the side and the pending
      // ones come first"); then most money first, as Home's People row (ties in the bill's order).
      .sort((a, b) => Number(a.done) - Number(b.done) || b.amount - a.amount || order(a.person) - order(b.person))
  );
}

/** A line of someone's summary: an item, or GST and the like (`soft`). */
type Line = { key: string; name: string; hint: string; qty: string; amount: number; soft?: boolean };

const FRACTIONS: [number, string][] = [
  [1 / 2, '½'],
  [1 / 3, '⅓'],
  [2 / 3, '⅔'],
  [1 / 4, '¼'],
  [3 / 4, '¾'],
  [1 / 5, '⅕'],
  [2 / 5, '⅖'],
  [3 / 5, '⅗'],
  [4 / 5, '⅘'],
  [1 / 6, '⅙'],
  [1 / 8, '⅛'],
];

/** How much of a line someone had: 1, 2, ½, ⅓… */
function qtyText(u: number): string {
  if (Math.abs(u - Math.round(u)) < 0.01) return String(Math.round(u));
  const f = FRACTIONS.find(([v]) => Math.abs(v - u) < 0.01);
  return f ? f[1] : String(Math.round(u * 100) / 100);
}

/**
 * What someone had line by line (GST and the rest after), and their share: the share the bill's
 * payments were worked out from (`shareOn`, the server's numbers), so it always agrees with what
 * they pay. When that's a rupee off the receipt's own lines, a Rounding line says so, so the lines
 * still add up to it.
 */
function summaryOf(bill: Bill, r: Receipt | undefined, p: PersonId) {
  const sh = r ? shares(r, bill.people) : undefined;
  const had = sh?.lines[p] ?? [];
  const rows = r ? breakdown(r, bill.people, p).rows : [];
  const lines: Line[] = had.map((x, i) => {
    const n = whoHad(x.line).length;
    return {
      key: x.line.id,
      name: x.line.name,
      hint: x.line.mode === 'even' && n > 1 ? `shared by ${n}` : '',
      qty: qtyText(x.units),
      amount: rows[i]?.value ?? Math.round(x.value),
    };
  });
  for (const x of rows.slice(had.length)) {
    lines.push({ key: x.label, name: x.label.replace(' share', ''), hint: '', qty: '', amount: x.value, soft: true });
  }
  const share = r ? shareOn(bill, p, r) : (totalsOf(bill).get(p)?.share ?? 0);
  const shown = lines.reduce((a, x) => a + x.amount, 0);
  if (r && Math.round(share) !== Math.round(shown))
    lines.push({ key: 'rounding', name: 'Rounding', hint: '', qty: '', amount: Math.round(share) - Math.round(shown), soft: true });
  return { lines, share };
}

const minus = (n: number) => `${n < 0 ? '−' : ''}${inr(n)}`;

export function BillSettle({ bill, start }: { bill: Bill; start?: PersonId }) {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  useStore();
  const insets = useSafeAreaInsets();
  const [reopen, setReopen] = useState(false);
  const [opened, setOpened] = useState<PersonId[]>([]);
  const [showBill, setShowBill] = useState(false);
  const [sheet2, setSheet2] = useState<'menu' | 'payments' | 'delete' | null>(null);
  const [tab, setTab] = useState<'settle' | 'everyone'>('settle');
  const scroll = useRef<ScrollViewInstance>(null);
  const list = settlersOf(bill);
  const pay = usePayCard(list, start);
  const r = receiptOf(bill.id);
  const total = r ? grandTotal(r) : bill.total;
  const mine = summaryOf(bill, r, ME);
  const order = [ME, ...bill.people.filter((p) => p !== ME)].filter((p) => bill.people.includes(p));
  const toggle = (p: PersonId) => setOpened((o) => (o.includes(p) ? o.filter((x) => x !== p) : [...o, p]));
  const stands = order.map((p) => ({ p, ...standOn(bill, p) }));
  const openCount = list.filter((x) => !x.done).length;
  // Your share: Everyone, with your own card (first) open.
  function showMine() {
    setOpened((o) => (o.includes(ME) ? o : [...o, ME]));
    setTab('everyone');
    scroll.current?.scrollTo({ y: 0, animated: true });
  }

  function doReopen() {
    setReopen(false);
    if (reopenBill(bill)) {
      showToast('Tagging is open again');
      router.replace(`/bill/${bill.id}`);
    }
  }

  const menu: MenuItem[] = [
    ...(canReopen(bill) ? [{ icon: 'pen' as const, label: 'Reopen bill', onPress: () => setReopen(true) }] : []),
    ...(canDeleteBill(bill)
      ? [{ icon: 'trash' as const, label: 'Delete bill', danger: true, onPress: () => setSheet2('delete') }]
      : []),
  ];

  const sheet = (
    <SettleSheet
      bill={bill}
      list={list}
      onBack={goBack}
      onPayments={() => setSheet2('payments')}
      onMenu={menu.length ? () => setSheet2('menu') : undefined}
      onCoins={() => pay.open()}
      facts={[
        { label: 'TOTAL', value: inr(total), onPress: () => setShowBill(true) },
        { label: 'YOUR SHARE', value: inr(mine.share), onPress: showMine },
      ]}>
      <BillTabs
        steps={[
          ['settle', 'To settle', openCount === 0 && list.length > 0, openCount || undefined],
          ['everyone', 'Everyone', false],
        ]}
        value={tab}
        onChange={setTab}
        label="Settle up"
      />
    </SettleSheet>
  );
  const cards = (
    <View style={pageStyles.pad}>
      {stands.map((x) => (
        <ShareCard
          key={x.p}
          person={x.p}
          summary={x.p === ME ? mine : summaryOf(bill, r, x.p)}
          stand={x}
          open={opened.includes(x.p)}
          onToggle={() => toggle(x.p)}
        />
      ))}
    </View>
  );

  return (
    <View style={pageStyles.screen}>
      {/* FROZEN: the sheet and its tabs stay put; only the list under them scrolls. */}
      <View style={styles.frozen}>{sheet}</View>
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: 16, paddingBottom: insets.bottom + pay.room }}
        showsVerticalScrollIndicator={false}>
        {tab === 'settle' ? <SettleRows list={list} onPay={pay.open} /> : cards}
      </ScrollView>

      <BillPopup open={showBill} title="THE BILL" onClose={() => setShowBill(false)}>
        <PopupHead name={bill.name} sub={`${dayOf(bill)} · ${bill.people.length} people`} />
        {r ? <BillLines r={r} /> : null}
        <View style={popupStyles.dashed} />
        <View style={styles.billTotal}>
          <Txt variant="amount">Total</Txt>
          <Txt variant="amount" style={pageStyles.num}>
            {inr(total)}
          </Txt>
        </View>
        <PaidBy
          rows={
            r
              ? bill.people.filter((p) => (r.paid[p] ?? 0) >= 0.5).map((p) => ({ person: p, amount: r.paid[p] ?? 0 }))
              : bill.payer
                ? [{ person: bill.payer, amount: total }]
                : []
          }
        />
      </BillPopup>
      {pay.layer}
      <ReopenSheet open={reopen} paid={paidBack(bill)} onReopen={doReopen} onClose={() => setReopen(false)} />
      <PaymentsSheet source={bill} open={sheet2 === 'payments'} onClose={() => setSheet2(null)} />
      <DeleteBillSheet bill={bill} open={sheet2 === 'delete'} onClose={() => setSheet2(null)} />
      <ActionMenu open={sheet2 === 'menu'} items={menu} onClose={() => setSheet2(null)} />
    </View>
  );
}

/** The receipt's lines as ITEM | QTY | AMOUNT, then the subtotal and whatever the bill added or took off. */
function BillLines({ r }: { r: Receipt }) {
  const rate = (k: 'tax' | 'service' | 'discount') => (r.rates?.[k] ? ` ${r.rates[k]}%` : '');
  const extras = [
    r.service >= 0.5 ? { label: `Service charge${rate('service')}`, value: inr(r.service) } : null,
    r.discount >= 0.5 ? { label: `Discount${rate('discount')}`, value: `−${inr(r.discount)}` } : null,
    r.tax >= 0.5 ? { label: `GST${rate('tax')}`, value: inr(r.tax) } : null,
  ].filter((x): x is { label: string; value: string } => !!x);
  return (
    <>
      <View style={styles.line} accessibilityElementsHidden importantForAccessibility="no">
        <Txt variant="eyebrow" color={colors.inkSoft} style={styles.name}>
          ITEM
        </Txt>
        <Txt variant="eyebrow" color={colors.inkSoft} style={styles.qty}>
          QTY
        </Txt>
        <Txt variant="eyebrow" color={colors.inkSoft} style={styles.amount}>
          AMOUNT
        </Txt>
      </View>
      {r.lines.map((l) => (
        <View key={l.id} style={styles.line} accessible accessibilityLabel={`${l.name}, ${l.qty}, ${inr(l.price)}`}>
          <Txt variant="body" style={styles.name} numberOfLines={2}>
            {l.name}
          </Txt>
          <Txt variant="body" style={[styles.qty, pageStyles.num]}>
            {units(l.qty)}
          </Txt>
          <Txt variant="body" style={[styles.amount, pageStyles.num]}>
            {inr(l.price)}
          </Txt>
        </View>
      ))}
      <View style={popupStyles.dashed} />
      <View style={styles.sum}>
        <Txt variant="body" color={colors.inkSoft}>
          Subtotal
        </Txt>
        <Txt variant="body" color={colors.inkSoft} style={pageStyles.num}>
          {inr(linesTotal(r))}
        </Txt>
      </View>
      {extras.map((x) => (
        <View key={x.label} style={styles.sum}>
          <Txt variant="body" color={colors.inkSoft}>
            {x.label}
          </Txt>
          <Txt variant="body" color={colors.inkSoft} style={pageStyles.num}>
            {x.value}
          </Txt>
        </View>
      ))}
    </>
  );
}

/**
 * Where someone stands on the bill: what they still have to pay and to collect (a payment the
 * bill's group already squared counts as paid), and whether they paid or collected any.
 */
function standOn(bill: Bill, p: PersonId) {
  const group = bill.groupId ? billById(bill.groupId) : undefined;
  const open = (t: Bill['transfers'][number]) =>
    !t.done && !(group && (t.from === ME || t.to === ME || group.status === 'settled') && coveredByGroup(bill, t));
  const outs = bill.transfers.filter((t) => t.from === p);
  const ins = bill.transfers.filter((t) => t.to === p);
  const sum = (ts: typeof outs) => ts.reduce((a, t) => a + leftOn(t), 0);
  return {
    pay: sum(outs.filter(open)),
    collect: sum(ins.filter(open)),
    paidOut: outs.reduce((a, t) => a + t.amount, 0),
    collected: ins.reduce((a, t) => a + t.amount, 0),
  };
}

/** Someone's card in Everyone's share: who, what's open for them, and their items when opened. */
function ShareCard({
  person,
  summary,
  stand,
  open,
  onToggle,
}: {
  person: PersonId;
  summary: ReturnType<typeof summaryOf>;
  stand: ReturnType<typeof standOn>;
  open: boolean;
  onToggle: () => void;
}) {
  const name = person === ME ? 'You' : nameOf(person);
  const items = summary.lines.filter((x) => !x.soft).length;
  const sub = `${items} ${items === 1 ? 'item' : 'items'}`;
  const [amount, color, pill] =
    stand.pay >= 0.5
      ? [stand.pay, colors.outText, 'To pay']
      : stand.collect >= 0.5
        ? [stand.collect, colors.inText, 'To collect']
        : stand.paidOut >= 0.5
          ? [stand.paidOut, colors.inkSoft, 'Paid']
          : stand.collected >= 0.5
            ? [stand.collected, colors.inkSoft, 'Collected']
            : [summary.share, colors.inkSoft, 'Square'];
  return (
    <View style={styles.card}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${sub}. ${pill} ${inr(amount)}`}
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.cardTop, pressed && { opacity: 0.7 }]}>
        <Face id={person} size={44} />
        <View style={styles.cardWho}>
          <View style={styles.cardName}>
            <Txt variant="title" numberOfLines={1} style={{ flexShrink: 1 }}>
              {name}
            </Txt>
            <View style={{ transform: [{ rotate: open ? '-90deg' : '90deg' }] }}>
              <Icon name="chevron" size={16} strokeWidth={2.8} color={colors.inkSoft} />
            </View>
          </View>
          <Txt variant="rowSub" color={colors.inkSoft} numberOfLines={1}>
            {sub}
          </Txt>
        </View>
        <View style={styles.cardRight}>
          <Txt variant="card" color={color} numberOfLines={1} style={pageStyles.num}>
            {inr(amount)}
          </Txt>
          <View style={styles.pill}>
            <Txt variant="label">{pill}</Txt>
          </View>
        </View>
      </Pressable>
      {open ? (
        <View style={styles.cardBody}>
          <View style={styles.head} accessibilityElementsHidden importantForAccessibility="no">
            <Txt variant="micro" color={colors.inkHint} style={styles.name}>
              ITEM
            </Txt>
            <Txt variant="micro" color={colors.inkHint} style={styles.qty}>
              QTY
            </Txt>
            <Txt variant="micro" color={colors.inkHint} style={styles.amount}>
              AMOUNT
            </Txt>
          </View>
          {summary.lines.map((x) => {
            const ink = x.soft ? colors.inkSoft : colors.ink;
            return (
              <View
                key={x.key}
                style={styles.row}
                accessible
                accessibilityLabel={`${x.name}${x.qty ? `, ${x.qty}` : ''}, ${inr(x.amount)}`}>
                <View style={styles.name}>
                  <Txt variant="body" color={ink}>
                    {x.name}
                  </Txt>
                  {x.hint ? (
                    <Txt variant="small" color={colors.inkHint}>
                      {x.hint}
                    </Txt>
                  ) : null}
                </View>
                <Txt variant="body" color={ink} style={[styles.qty, pageStyles.num]}>
                  {x.qty}
                </Txt>
                <Txt variant="body" color={ink} style={[styles.amount, pageStyles.num]}>
                  {minus(x.amount)}
                </Txt>
              </View>
            );
          })}
          <View style={styles.total}>
            <Txt variant="lead">{person === ME ? 'Your share' : 'Their share'}</Txt>
            <Txt variant="lead" style={pageStyles.num}>
              {inr(summary.share)}
            </Txt>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  /** The frozen top, on white under the sheet. */
  frozen: { backgroundColor: colors.paper },
  card: {
    marginBottom: 12,
    borderWidth: stroke.m,
    borderColor: colors.ink,
    borderRadius: 20,
    backgroundColor: colors.paper,
    overflow: 'hidden',
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 84,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  cardWho: { flex: 1, minWidth: 0, gap: 2 },
  cardName: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardRight: { alignItems: 'flex-end', gap: 6 },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.chipEdge,
    backgroundColor: colors.inset,
  },
  cardBody: {
    paddingHorizontal: 14,
    paddingBottom: 12,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    paddingTop: 8,
  },
  total: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: stroke.s,
    borderTopColor: colors.ink,
  },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
  name: { flex: 1, minWidth: 0 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 5 },
  sum: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  billTotal: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  qty: { width: 34, textAlign: 'center' },
  amount: { minWidth: 64, textAlign: 'right' },
});
