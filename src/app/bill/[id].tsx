import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { Placeholder } from '@/components/Placeholder';
import { GroupPage } from '@/components/receipt/GroupPage';
import { ItemsPage } from '@/components/receipt/ItemsPage';
import { SettleUp } from '@/components/settle/SettleUp';
import { NEEDS_YOU } from '@/data/money';
import { billById, receiptOf, useStore } from '@/data/store';

/**
 * A group or a bill. Every bill opens the same way: Items | Who paid while it's being tagged and
 * paid for, then Settle up once its damage is revealed, settled or not (`settle/SettleUp`: who you
 * pay or collect from, everyone's share, the bill; a group's is the same page in its colour, at
 * `?tab=settle`). `?invite=1` asks who's in; on a group, `?pay=1` opens the pay card on whoever you
 * owe in it.
 */
export default function BillScreen() {
  // The example data changes in place, so this must not be memoised by the React Compiler.
  'use no memo';

  useStore();
  const {
    id = '',
    pay,
    invite,
    tab,
  } = useLocalSearchParams<{ id: string; pay?: string; invite?: string; tab?: string }>();
  const bill = billById(id);
  // The web build shows the id in the address bar. A bill or group made a moment ago is opened by
  // the phone's own id until the server's arrives (`rekey`): swap that in, so a reload or a copied
  // address still finds it. (A phone never shows the address.)
  const realId = bill?.id;
  useEffect(() => {
    if (Platform.OS === 'web' && realId && realId !== id) router.setParams({ id: realId });
  }, [id, realId]);
  if (!bill) return <Placeholder title="Bill" back points={['This bill isn’t here any more.']} />;
  if (bill.kind === 'group' && tab === 'settle') return <SettleUp key={bill.id} billId={bill.id} />;
  if (bill.kind === 'group')
    return (
      <GroupPage key={bill.id} group={bill} autoPay={pay === '1'} />
    );
  if (!receiptOf(bill.id))
    return <Placeholder title={bill.name} back points={['This bill can’t be opened yet.']} />;
  return NEEDS_YOU.includes(bill.status) ? (
    <ItemsPage key={bill.id} bill={bill} invite={invite === '1'} />
  ) : (
    <SettleUp key={bill.id} billId={bill.id} />
  );
}
