/**
 * Home. The damage today, then three rows that slide sideways, each up to 8 and ending on See all:
 * - Bills: bills on their own and recurring bills as price tags. Anything waiting on you first, then
 *   bills and recurring bills take turns (`openTagList` minus groups, the order Bills uses;
 *   recurring ones soonest first). Ends on All bills.
 * - Groups (the founder, 11 Nov: "differentiate the groups and bills section cause groups are
 *   different now"): every open group as a small poster in its own colour (`group/MiniPoster`, the
 *   Groups page's poster cut down), most recent first, two and a peek on screen. Ends on All groups
 *   (Bills → Groups), or Make a group when there are none.
 * - People: the look it had from the start, big round avatars (bigger for more money) with the
 *   amount in white on a black pill and "Jay owes you" under it; everyone you have money open
 *   with, biggest first.
 */
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';

import { CircleButton } from '@/components/CircleButton';
import { Icon } from '@/components/Icon';
import { Logo } from '@/components/Logo';
import { tagAction, tagFor } from '@/components/billTag';
import { BIG_MAX, BIG_WIDTH, BigPerson, SeeAllCard, SeeAllDot } from '@/components/money/PersonCard';
import { PeekRow } from '@/components/PeekRow';
import { AllGroupsCard, MiniPoster, miniHeight } from '@/components/group/MiniPoster';
import { PRICE_TAG_WIDTH, PriceTag, STACK } from '@/components/PriceTag';
import { recurTag } from '@/components/recurTag';
import { ReceiptSummary } from '@/components/ReceiptSummary';
import { Screen } from '@/components/Screen';
import { SectionHeader } from '@/components/SectionHeader';
import { Txt } from '@/components/Txt';
import { needsOk } from '@/data/activity';
import { ME, people } from '@/data/mock';
import { nextDue, recurringList, type Recurring } from '@/data/recurring';
import { monthName, monthOf, monthStats } from '@/data/stats';
import { balances, groupList, groupView, homeTotals, needsYouOn, openTagList, useStore } from '@/data/store';
import type { Bill } from '@/data/types';
import { inr } from '@/lib/format';
import { colors, gutter, radius, stroke } from '@/theme/tokens';

const TILTS = [-2, 2, -1.5, 2, -2, 1.5];
/** Between the group posters. */
const GROUP_GAP = 14;
/**
 * A group's poster on Home: wider than a bill's tag (PRICE_TAG_WIDTH, 170), 214 since the founder's
 * "increase the size horizontally a little more" (21 Nov; it was 186), and as tall as it was then.
 */
const GROUP_W = 214;
const GROUP_H = miniHeight(186);
const GAP = 14;
const FACE_GAP = 6;
/** The See all dot's width, for the 30% peek. */
const SEE_ALL_DOT = 64;
/** How many cards each row shows before See all. */
const MAX = 8;
/** After this many bills or groups, a recurring bill takes a turn (1: they alternate, so a few show). */
const RECUR_EVERY = 1;

type Card = { bill: Bill; rule?: undefined } | { rule: Recurring; bill?: undefined };

/** Waiting on you first; after that bills, with a recurring bill every few. Groups have their own row. */
function homeCards(): { cards: Card[]; needs: number; total: number } {
  const open = openTagList().filter((b) => b.kind !== 'group');
  const waiting = open.filter(needsYouOn);
  const rest = open.filter((b) => !needsYouOn(b));
  const rules = [...recurringList()].sort((a, b) => nextDue(a).getTime() - nextDue(b).getTime());
  const cards: Card[] = waiting.map((bill) => ({ bill }));
  let r = 0;
  rest.forEach((bill, i) => {
    cards.push({ bill });
    if ((i + 1) % RECUR_EVERY === 0 && r < rules.length) cards.push({ rule: rules[r++] });
  });
  while (r < rules.length) cards.push({ rule: rules[r++] });
  return { cards: cards.slice(0, MAX), needs: waiting.length, total: cards.length };
}

export default function HomeScreen() {
  // The example data changes in place, so this must not be memoised by the React Compiler.
  'use no memo';

  useStore(); // settling on a person, group or bill page changes these totals
  const totals = homeTotals();
  const { cards, needs: needsCount, total } = homeCards();
  const moreOpen = total - cards.length;
  const owed = balances();
  const { active: openGroups, settled: settledGroups } = groupList();
  const groupsShown = openGroups.slice(0, MAX);
  const { width: screenW } = useWindowDimensions();
  const now = monthOf(new Date());
  const month = { name: monthName(now), total: monthStats(now).total };
  /** A little bigger than a bill's tag above it (the founder, 12 Nov), and portrait like it. */
  const posterW = Math.min(GROUP_W, Math.floor((screenW - gutter * 2) * 0.63));
  const groupsOwe = openGroups.filter((g) => groupView(g).balance <= -0.5).length;
  const me = people[ME];
  const biggest = Math.max(...owed.map((p) => Math.abs(p.amount)), 1);
  /** Bigger for more money, as it always was: 60 at the least, 84 for the biggest. */
  const faceSize = (amount: number) =>
    Math.max(60, Math.round(BIG_MAX * Math.sqrt(Math.abs(amount) / biggest)));

  return (
    <Screen withNav>
      <View style={styles.header}>
        <Logo />
        <View style={styles.headerRight}>
          <CircleButton
            accessibilityLabel="Activity"
            badge={needsOk()}
            onPress={() => router.push('/activity')}>
            <Icon name="bell" size={20} />
          </CircleButton>
          {/* Your face opens the Dashboard (the founder, 21 Nov: it left the nav bar for here). */}
          <CircleButton
            accessibilityLabel="Your dashboard"
            fill={colors.brand}
            onPress={() => router.push('/dashboard')}>
            <Txt variant="section" style={styles.meLetter}>
              {me?.letter ?? me?.name.charAt(0) ?? '?'}
            </Txt>
          </CircleButton>
        </View>
      </View>

      <View style={styles.summary}>
        <ReceiptSummary comingIn={totals.comingIn} goingOut={totals.goingOut} />
      </View>

      {/* The way to the Dashboard from Home (the founder, 21 Nov): your share this month. */}
      <Pressable
        onPress={() => router.push('/dashboard')}
        accessibilityRole="button"
        accessibilityLabel={`Your ${month.name}: ${inr(month.total)} so far. Opens your dashboard`}
        style={({ pressed }) => [styles.monthBar, pressed && { opacity: 0.7 }]}>
        <Icon name="insights" size={20} strokeWidth={2.4} color={colors.ink} />
        <Txt variant="label" numberOfLines={1} style={{ flex: 1, fontSize: 15 }}>
          {`Your ${month.name}: ${inr(month.total)} so far`}
        </Txt>
        <Icon name="chevron" size={18} strokeWidth={2.6} color={colors.inkSoft} />
      </Pressable>

      <SectionHeader
        title="Bills"
        aside={needsCount ? `${needsCount} need you · See all` : 'See all'}
        onAside={() => router.push('/bills')}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={PRICE_TAG_WIDTH + GAP}
        decelerationRate="fast"
        contentContainerStyle={styles.rail}>
        {cards.map((c, i) => {
          const tilt = TILTS[i % TILTS.length];
          if (c.rule) {
            const r = c.rule;
            return (
              <PriceTag
                key={r.id}
                {...recurTag(r)}
                title={r.name}
                tilt={tilt}
                onPress={() => router.push(`/recurring?id=${r.id}`)}
              />
            );
          }
          const bill = c.bill;
          return (
            <PriceTag
              key={bill.id}
              {...tagFor(bill)}
              title={bill.name}
              tilt={tilt}
              onPress={() => router.push(`/bill/${bill.id}`)}
              onAction={() => tagAction(bill)}
            />
          );
        })}
        <SeeAllCard
          label="All bills"
          sub={moreOpen > 0 ? `${moreOpen} more open` : 'Open and settled'}
          onPress={() => router.push('/bills')}
        />
      </ScrollView>

      <SectionHeader
        title="Groups"
        aside={openGroups.length ? (groupsOwe ? `You owe in ${groupsOwe} · See all` : 'See all') : undefined}
        onAside={openGroups.length ? () => router.push('/groups') : undefined}
      />
      {/* Scrolls like the Bills row above it: the posters are too big for PeekRow's 30%. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={posterW + GROUP_GAP}
        decelerationRate="fast"
        contentContainerStyle={styles.posters}>
        {groupsShown.map((g) => (
          <MiniPoster key={g.id} group={g} width={posterW} height={GROUP_H} />
        ))}
        <AllGroupsCard width={posterW} height={GROUP_H} count={openGroups.length + settledGroups.length} />
      </ScrollView>

      <SectionHeader
        title="People"
        aside={owed.length ? 'Biggest first' : undefined}
      />
      {owed.length ? (
        <PeekRow
          item={BIG_WIDTH}
          face={[...owed.slice(0, MAX).map((p) => faceSize(p.amount)), SEE_ALL_DOT]}
          gap={FACE_GAP}
          minGap={0}
          lead={gutter - 8}
          snap
          contentContainerStyle={styles.faces}>
          {owed.slice(0, MAX).map((p) => (
            <BigPerson key={p.person} id={p.person} amount={p.amount} size={faceSize(p.amount)} />
          ))}
          <SeeAllDot label="Everyone" onPress={() => router.push('/people')} />
        </PeekRow>
      ) : (
        <Txt variant="body" style={{ paddingHorizontal: gutter, marginTop: 12 }}>
          Everyone’s square. Suspicious.
        </Txt>
      )}

    </Screen>
  );
}

const styles = StyleSheet.create({
  /** The way to the Dashboard: the search bar's shape, under the receipt. */
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: gutter,
    marginTop: 14,
    height: 46,
    paddingHorizontal: 18,
    borderWidth: stroke.s,
    borderColor: colors.line,
    borderRadius: radius.pill,
    backgroundColor: colors.paper,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: gutter,
  },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  meLetter: { fontSize: 15, lineHeight: 20 },
  summary: { paddingHorizontal: gutter, marginTop: 18 },
  rail: {
    paddingHorizontal: gutter,
    // Room for a group's stack above its tag (`STACK`), plus the usual gap.
    paddingTop: 10 + STACK,
    paddingBottom: 22,
    gap: GAP,
    alignItems: 'flex-start',
  },
  /** Room underneath for the posters' shadows. */
  posters: {
    paddingHorizontal: gutter,
    paddingTop: 12,
    paddingBottom: 26,
    gap: GROUP_GAP,
    alignItems: 'flex-start',
  },
  /** Side padding and the gap come from PeekRow. */
  faces: {
    paddingTop: 16,
    paddingBottom: 8,
    alignItems: 'flex-start',
  },
});
