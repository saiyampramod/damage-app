/**
 * Settle up, for a bill or a group: every Settle up and every Pay opens this, kept to the one bill
 * or group (`/settle?bill=`; `&person=` opens the pay card on them).
 *
 * - A bill: `BillSettle`. A group: `GroupSettle`. Both in the one look every Settle up shares
 *   (`SettlePage`, the founder, 1 Dec): who you owe or who owes you with the round Pay, two tiles,
 *   who's still to settle as faces with + or −, then your items or the group's bills.
 *
 * The drag-into-the-wallet Settle up (29 Oct) is gone from both; `OweWallets` still serves Pay with
 * no bill (`/settle` on its own).
 */
import { billById, useStore } from '@/data/store';
import type { PersonId } from '@/data/types';

import { BillSettle } from './BillSettle';
import { GroupSettle } from './GroupSettle';

export function SettleUp({ billId, start }: { billId: string; start?: PersonId }) {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  useStore();
  const bill = billById(billId);
  if (!bill) return null;
  return bill.kind === 'group' ? <GroupSettle group={bill} start={start} /> : <BillSettle bill={bill} start={start} />;
}
