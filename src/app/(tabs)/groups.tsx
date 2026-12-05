import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GroupPosters } from '@/components/group/GroupPosters';
import { Icon } from '@/components/Icon';
import { SearchField, Tags } from '@/components/ledger/parts';
import { TitleTabs } from '@/components/TitleTabs';
import { people } from '@/data/mock';
import { groupList, groupView, useStore } from '@/data/store';
import type { Bill } from '@/data/types';
import { colors } from '@/theme/tokens';

type Filter = 'all' | 'owe' | 'settled';

/**
 * Groups, a tab of its own (the founder, 21 Nov: "remove the dashboard from the nav bar and add
 * group there and move group from the bills part"; it was the second half of Bills). The page title
 * with + (New group) at the top right, search, All · N / You owe · N / Settled, then every group as
 * a poster in a feed that snaps one at a time (`group/GroupPosters`, the founder's pick, 11 Nov): a
 * header strip with faces, then the group's colour with its name set huge, who owes whom and the
 * amount; it bends in under your finger as you scroll. Open ones first, then the settled ones. The
 * feed runs to the bottom edge, behind the nav bar.
 */
export default function GroupsScreen() {
  // The example data changes in place, so this must not be memoised by the React Compiler.
  'use no memo';

  useStore();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');

  const query = q.trim().toLowerCase();
  const hit = (g: Bill) =>
    !query ||
    [g.name, ...g.people.map((p) => people[p]?.name ?? ''), String(g.total)].join(' ').toLowerCase().includes(query);

  const { active, settled } = groupList();
  const owes = (g: Bill) => groupView(g).balance <= -0.5;
  const oweCount = active.filter(owes).length;
  const all = active.length + settled.length;
  const FILTERS: [Filter, string][] = [
    ['all', all ? `All · ${all}` : 'All'],
    ['owe', oweCount ? `You owe · ${oweCount}` : 'You owe'],
    ['settled', 'Settled'],
  ];
  const shown = (
    filter === 'owe' ? active.filter(owes) : filter === 'settled' ? settled : [...active, ...settled]
  ).filter(hit);
  const empty = query
    ? `Nothing matches “${q.trim()}”.`
    : filter === 'owe'
      ? 'You don’t owe any group.'
      : filter === 'settled'
        ? 'No settled groups yet.'
        : 'No groups yet. Make one with the + up top.';

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      {/* The posters run to the bottom edge, behind the nav bar, like People's. */}
      <View style={{ flex: 1, paddingTop: insets.top + 12 }}>
        <TitleTabs
          label="Groups"
          options={[['groups', 'Groups']]}
          value="groups"
          onChange={() => undefined}
          right={
            <Pressable
              onPress={() => router.push('/group/new')}
              accessibilityRole="button"
              accessibilityLabel="New group"
              hitSlop={6}
              style={({ pressed }) => [styles.addBtn, pressed && { opacity: 0.6 }]}>
              <Icon name="plus" size={24} strokeWidth={2.6} color={colors.ink} />
            </Pressable>
          }
        />
        <SearchField value={q} onChange={setQ} placeholder="Search groups" />
        <Tags label="Filter groups" options={FILTERS} value={filter} onChange={setFilter} />
        <View style={{ flex: 1, marginTop: 4 }}>
          <GroupPosters groups={shown} resetKey={`${filter}|${query}`} empty={empty} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  addBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
