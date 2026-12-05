/**
 * Settle up (the founder's calls, 29 Oct):
 * - `?bill=` (a bill or a group; `side=` from older links is ignored): Settle up for it
 *   (`components/settle/SettleUp`: `BillSettle`, or `GroupSettle` in the group's colour): who you
 *   pay or collect from, everyone's share, then the bill or the bills. `&person=` opens the pay card
 *   on that person.
 * - `?with=`: Settle up with one person (their page's Settle up and Pay, the founder, 13 Nov): their
 *   name, every bill and group still open between you both ways, and Settle up fixed at the
 *   bottom (`PersonSettle`). No wallets there.
 * - no `bill`: Pay across all your bills (People's coins), what you owe as wallets (`OweWallets`),
 *   `&person=` opening on them.
 */
import { useLocalSearchParams } from 'expo-router';

import { OweWallets } from '@/components/settle/OweWallets';
import { PersonSettle } from '@/components/settle/PersonSettle';
import { SettleUp } from '@/components/settle/SettleUp';

export default function SettleWallets() {
  const params = useLocalSearchParams<{
    side?: string;
    bill?: string;
    person?: string;
    with?: string;
    pay?: string;
  }>();
  const { bill, person } = params;
  // `&pay=1` (Pay on a person's page or People's coins) opens the pay card on them straight away.
  if (params.with) return <PersonSettle key={params.with} person={params.with} pay={params.pay === '1'} />;
  if (bill) return <SettleUp key={bill} billId={bill} start={person} />;
  return <OweWallets start={person} />;
}
