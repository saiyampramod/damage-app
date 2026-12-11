/**
 * Payments: the clock button on Settle up (the founder, 12 Dec: "we should have a payments recorded
 * activities symbol", and "right now no activity is being logged": the server has no activity feed
 * yet, so the bill's Activity comes up empty in live mode). This is built from the payments
 * themselves, the bill's or the group's ledger rows, which the server does send, so it shows in
 * live mode too: RECORDED, every payment marked so far (a part payment as what's come in, "₹500 of
 * ₹1,500"), then STILL OPEN, what's left to pay between people. On a group, Recorded takes the
 * payments made through the group and those made on its bills one by one (each says which), and
 * Still open is the group's own tally (its bills' open payments are squared in it). Each payment
 * marked paid says when (`paidAt`, the server's own time for it; the founder, 12 Dec: "add a server
 * with time stamp of payment"), newest first; one marked before the server kept times, or a part
 * payment, has none. Demo mode has no times.
 */
import { ScrollView, StyleSheet, View } from 'react-native';

import { ME } from '@/data/mock';
import { nameOf } from '@/data/quick';
import { billsIn, leftOn, paidOn } from '@/data/store';
import type { Bill, PersonId, Transfer } from '@/data/types';
import { inr } from '@/lib/format';
import { colors, fonts } from '@/theme/tokens';

import { stamp } from '../receipt/BillMenu';
import { SheetHead } from '../receipt/parts';
import { Sheet } from '../Sheet';
import { Txt } from '../Txt';

import { Face } from './SettlePage';

type Pay = Transfer & { where?: string };

/** A bill's payments; a group's: through the group, then on each of its bills. */
export function paymentsOf(source: Bill): { recorded: Pay[]; open: Pay[] } {
  if (source.kind !== 'group')
    return {
      recorded: source.transfers.filter((t) => paidOn(t) >= 0.5),
      open: source.transfers.filter((t) => leftOn(t) >= 0.5 && !t.done),
    };
  const onBills = billsIn(source.id).flatMap((b) =>
    b.transfers.filter((t) => paidOn(t) >= 0.5).map((t) => ({ ...t, where: `on ${b.name}` })),
  );
  return {
    recorded: [
      ...source.transfers.filter((t) => paidOn(t) >= 0.5).map((t) => ({ ...t, where: 'through the group' })),
      ...onBills,
    ],
    open: source.transfers.filter((t) => leftOn(t) >= 0.5 && !t.done),
  };
}

const who = (p: PersonId, start: boolean) => (p === ME ? (start ? 'You' : 'you') : nameOf(p));

export function PaymentsSheet({ source, open, onClose }: { source: Bill; open: boolean; onClose: () => void }) {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  const got = open ? paymentsOf(source) : { recorded: [], open: [] };
  // Newest first; ones with no time after, in their own order.
  const recorded = [...got.recorded].sort((a, b) => (b.paidAt ?? 0) - (a.paidAt ?? 0));
  const still = got.open;
  const line = (t: Pay, i: number, kind: 'paid' | 'owes') => {
    const part = kind === 'paid' && !t.done;
    const words =
      kind === 'paid' ? `${who(t.from, true)} paid ${who(t.to, false)}` : `${who(t.from, true)} ${t.from === ME ? 'owe' : 'owes'} ${who(t.to, false)}`;
    const amount = kind === 'paid' ? (part ? `${inr(paidOn(t))} of ${inr(t.amount)}` : inr(t.amount)) : inr(leftOn(t));
    return (
      <View key={`${kind}-${i}`} style={styles.item} accessible accessibilityLabel={`${words} ${amount}${t.where ? `, ${t.where}` : ''}${kind === 'paid' && t.paidAt ? `, ${stamp(t.paidAt)}` : ''}`}>
        {i ? <View style={styles.rule} /> : null}
        <Face id={t.from} size={36} />
        <View style={styles.words}>
          <Txt variant="rowTitle" numberOfLines={1}>
            {words}
          </Txt>
          {t.where || (kind === 'paid' && t.paidAt) ? (
            <Txt variant="rowSub" color={colors.inkHint} numberOfLines={1}>
              {[t.where, kind === 'paid' && t.paidAt ? stamp(t.paidAt) : ''].filter(Boolean).join(' · ')}
            </Txt>
          ) : null}
        </View>
        <Txt
          variant="label"
          color={kind === 'owes' ? colors.inkSoft : colors.ink}
          numberOfLines={1}
          style={styles.num}>
          {amount}
        </Txt>
      </View>
    );
  };
  return (
    <Sheet open={open} onClose={onClose} label="Payments">
      <SheetHead title="Payments" onClose={onClose} />
      <ScrollView style={styles.list} contentContainerStyle={{ paddingBottom: 16 }}>
        <Txt variant="eyebrow" color={colors.inkHint} style={styles.title}>
          RECORDED
        </Txt>
        {recorded.length ? (
          recorded.map((t, i) => line(t, i, 'paid'))
        ) : (
          <Txt variant="body" color={colors.inkSoft} style={[styles.empty, { fontFamily: fonts.body }]}>
            No payments recorded yet.
          </Txt>
        )}
        {still.length ? (
          <>
            <Txt variant="eyebrow" color={colors.inkHint} style={[styles.title, { marginTop: 18 }]}>
              STILL OPEN
            </Txt>
            {still.map((t, i) => line(t, i, 'owes'))}
          </>
        ) : null}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { maxHeight: 480, paddingHorizontal: 20 },
  title: { marginBottom: 4 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8 },
  rule: { position: 'absolute', top: 0, left: 48, right: 0, height: 1, backgroundColor: colors.hairline },
  words: { flex: 1, minWidth: 0, gap: 2 },
  num: { fontVariant: ['tabular-nums'] },
  empty: { paddingVertical: 12 },
});
