import { useLocalSearchParams } from 'expo-router';

import { PersonSettle } from '@/components/settle/PersonSettle';

/**
 * A person, what a coin on People opens: their Settle up, which is their page now (the founder,
 * 2 Dec; `settle/PersonSettle`, the same page as `/settle?with=`). `?pay=1` opens the pay card on them.
 */
export default function PersonScreen() {
  const { id = '', pay } = useLocalSearchParams<{ id: string; pay?: string }>();
  return <PersonSettle key={id} person={id} pay={pay === '1'} />;
}
