import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BillLine } from '@/components/BillLine';
import { tagAction, tagFor } from '@/components/billTag';
import { Label, Note, SearchField, Tags } from '@/components/ledger/parts';
import { MoveSheet } from '@/components/ledger/sheets';
import { PRICE_TAG_WIDTH, PriceTag, STACK } from '@/components/PriceTag';
import { TitleTabs } from '@/components/TitleTabs';
import { bills, people } from '@/data/mock';
import { NEEDS_YOU } from '@/data/money';
import { FEATURED, billById, needsYouOn, openTagList, useStore } from '@/data/store';
import type { Bill } from '@/data/types';
import { colors, gutter } from '@/theme/tokens';

type Filter = 'all' | 'needs' | 'settled';
/** Height of the floating nav bar, so the list ends just above it. */
const DOCK = 64;
const GAP = 14;
const TILTS = [-1, 1, 0.8, -0.8];

const needsYou = (b: Bill) => NEEDS_YOU.includes(b.status);
const newestFirst = (a: Bill, b: Bill) => b.date.localeCompare(a.date);

/**
 * Bills, on plain white: the page title, search, then All / Needs you / Settled. Groups were the
 * other half of this page (Bills | Groups) until they got a tab of their own (the founder, 21 Nov;
 * `(tabs)/groups`); an old `?page=groups` link goes there.
 * Bills on their own (a group's bills live inside the
 * group and never show here). Order: anything waiting on you first, then by the last thing that
 * happened. The first few (`FEATURED`) are price tags two to a row, white. The rest are line items
 * (`BillLine`), then the settled ones. Hold a bill to move it into a group.
 */
export default function BillsScreen() {
  // The example data changes in place, so this must not be memoised by the React Compiler.
  'use no memo';

  useStore();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // An old link to Groups (`?page=groups`) goes to its tab.
  const { page: asked } = useLocalSearchParams<{ page?: string }>();
  useEffect(() => {
    if (asked === 'groups') router.replace('/groups');
  }, [asked]);
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [moving, setMoving] = useState<Bill | null>(null);

  const query = q.trim().toLowerCase();
  function hit(b: Bill) {
    if (!query) return true;
    const group = b.groupId ? (billById(b.groupId)?.name ?? '') : '';
    return [b.name, group, ...b.people.map((p) => people[p]?.name ?? ''), String(b.total)]
      .join(' ')
      .toLowerCase()
      .includes(query);
  }

  // Bills on their own (never a group's bills) and the open groups, in the order Home shares.
  const openList = openTagList().filter((b) => b.kind !== 'group' && hit(b));
  const done = [
    ...bills.filter((b) => b.kind === 'bill' && !b.groupId && b.status === 'settled'),
  ]
    .filter(hit)
    .sort(newestFirst);
  const openShown =
    filter === 'all'
      ? openList
      : filter === 'needs'
        ? openList.filter(needsYouOn)
        : [];
  const tags = openShown.slice(0, FEATURED);
  const lines = [
    ...openShown.slice(FEATURED),
    ...(filter === 'all' || filter === 'settled' ? done : []),
  ];

  const cols = Math.max(2, Math.floor((width - gutter * 2 + GAP) / (PRICE_TAG_WIDTH + GAP)));
  const tagW = Math.floor((width - gutter * 2 - GAP * (cols - 1)) / cols);

  const allNeeds = bills.filter((b) => b.kind === 'bill' && !b.groupId && needsYou(b)).length;
  const FILTERS: [Filter, string][] = [
    ['all', 'All'],
    ['needs', allNeeds ? `Needs you · ${allNeeds}` : 'Needs you'],
    ['settled', 'Settled'],
  ];

  function grid(list: Bill[]) {
    const rows: Bill[][] = [];
    for (let i = 0; i < list.length; i += cols) rows.push(list.slice(i, i + cols));
    return (
      <View style={styles.grid}>
        {rows.map((r, ri) => (
          <View key={r[0].id} style={styles.gridRow}>
            {r.map((b, ci) => (
              <PriceTag
                key={b.id}
                {...tagFor(b)}
                title={b.name}
                width={tagW}
                tilt={TILTS[(ri * cols + ci) % TILTS.length]}
                onPress={() => router.push(`/bill/${b.id}`)}
                onLongPress={b.kind === 'group' ? undefined : () => setMoving(b)}
                onAction={() => tagAction(b)}
              />
            ))}
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View
        style={{
          flex: 1,
          paddingTop: insets.top + 12,
          paddingBottom: Math.max(insets.bottom, 12) + 6 + DOCK + 12,
        }}>
        <TitleTabs label="Bills" options={[['bills', 'Bills']]} value="bills" onChange={() => undefined} />
        <SearchField value={q} onChange={setQ} placeholder="Search bills" />
        <Tags label="Filter bills" options={FILTERS} value={filter} onChange={setFilter} />

        <ScrollView
          style={{ flex: 1, marginTop: 6 }}
          contentContainerStyle={{ paddingBottom: 16 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled">
          {tags.length ? grid(tags) : null}
          {lines.length ? (
            <View style={{ marginTop: tags.length ? 14 : 4 }}>
              {tags.length ? <Label text="More bills" aside={String(lines.length)} /> : null}
              {/* Cards in their tags' colours, like a bill on a group's page (the founder's call, 27 Oct). */}
              <View style={{ marginTop: 10 }}>
                {lines.map((b) => (
                  <BillLine
                    key={b.id}
                    bill={b}
                    card
                    onLongPress={b.kind === 'group' ? undefined : () => setMoving(b)}
                  />
                ))}
              </View>
            </View>
          ) : null}
          {!tags.length && !lines.length ? (
            <View style={{ marginTop: 24 }}>
              <Note>
                {query
                  ? `Nothing matches “${q.trim()}”.`
                  : filter === 'needs'
                    ? 'Nothing needs you right now.'
                    : filter === 'settled'
                      ? 'Nothing settled yet.'
                      : 'No bills yet.'}
              </Note>
            </View>
          ) : null}
        </ScrollView>
      </View>
      <MoveSheet bill={moving} onClose={() => setMoving(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { paddingHorizontal: gutter, paddingTop: 6, paddingBottom: 6, gap: 22 },
  // Every row keeps the slips' headroom, so a row with a group in it lines up with one without.
  gridRow: { flexDirection: 'row', gap: GAP, alignItems: 'flex-end', paddingTop: STACK },
});
