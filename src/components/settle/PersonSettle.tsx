/**
 * A person's page: what a coin on People opens (`/person/<id>`), and Settle up with them
 * (`/settle?with=`), one page (the founder, 2 Dec: "use it as inspo for the people settlement page",
 * the bill's Settle up; the coin stack itself stays, "THE NEXT PAGE WE NEED TO CHANGE"), built the
 * way a bill's and a group's Settle up are (`SettlePage`):
 *
 * - On top: Back, their name over what's open between you ("2 groups open").
 * - Their COIN, as People shows them (the founder's pick, 3 Dec, "Like her coin on People", from the
 *   "Person top options" artifact; the balance and two tiles were "I dont like this at all"): the
 *   coin in the middle, bills together in the left margin and spent together lower in the right
 *   (People's `Stat`, a short bar over each), then what it comes to between you under it, big and
 *   centred ("You owe Riya" red, "Jay owes you" green, "You're square"): the net, one payment clears
 *   everything below. No round button: the pay bar pays. Tried and dropped the same day: the
 *   numbers as pills under it, round the rim, as a line, as two counts, the coin to one side.
 * - The one pay card for all of it (`PayPopup`, the same card as a bill's), from the pay bar; `pay`
 *   (`?pay=1`, Pay on People's coins) opens it straight away.
 * - STILL OPEN · N: every group and bill still open between you, groups first, most money first.
 *   A GROUP is its poster laid on its side (`GroupCard`; the founder, 3 Dec: "like this same but in
 *   horizontal", from the Groups page's poster, and "keep it to similar dimensions" as a bill's
 *   card): the poster's white strip of faces with "3 bills ›", its rule, then the group's colour
 *   with its name in the poster type on one line and, on the right, what's between you on it in the
 *   poster's small capitals over the amount ("YOU OWE RIYA −₹453" red, "RIYA OWES YOU +₹56" green).
 *   A BILL is the Bills tab's card (`BillLine` `card` with `as`, the same as the old person page):
 *   its tag, name, date · total, "−₹250 You owe Sris". Tap either for its Settle up. The prototype
 *   he OK'd is the "Settle up prototype" artifact.
 * - SETTLED: every group and bill you've settled with them, faded ("RIYA PAID YOU ₹600",
 *   "Collected"), the ones settled just now first (from the old person page, 28 Oct).
 * - Nothing open with them: Add friend (or Accept, or Request sent) and Split a bill, as before.
 * - The dark pay bar at the bottom (`usePayCard`).
 *
 * What's between you is fixed when the page opens, so once it's paid the cards stay, faded, "Paid"
 * or "Collected": nothing vanishes (the founder, 12 Nov).
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { together } from '@/data/chats';
import { people } from '@/data/mock';
import { letterOf, nameOf } from '@/data/quick';
import { accept, friendState, sendRequest } from '@/data/social';
import { billsIn, doneWith, itemKey, openWith, settle, settledJustNow, total, useStore, type Item } from '@/data/store';
import type { PersonId } from '@/data/types';
import { inr } from '@/lib/format';
import { avatarColor, colors, fonts, gutter, shadow, stroke } from '@/theme/tokens';

import { BillLine } from '../BillLine';
import { posterOf } from '../group/posterModel';
import { Icon } from '../Icon';
import { signed } from '../money/Signed';
import { EDGE, Stat } from '../people/Stones';
import { Placeholder } from '../Placeholder';
import { showToast } from '../Toast';
import { Txt } from '../Txt';
import { BigButton, BigButtons } from '../v2/parts';

import type { Settler } from './PayPopup';
import { SectionTitle, SettleHead, pageStyles, usePayCard } from './SettlePage';

const count = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : null);
const isGroup = (i: Item) => i.bill.kind === 'group';

export function PersonSettle({ person, pay }: { person: PersonId; pay?: boolean }) {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  useStore();
  const insets = useSafeAreaInsets();
  const name = nameOf(person);
  const [items] = useState(() => openWith(person));
  const net = total(items);
  const cleared = items.length > 0 && openWith(person).length === 0;
  // One pay card for everything between you: the net, and every bill it clears.
  const names = [...new Set(items.map((i) => i.bill.name))];
  const settler: Settler = {
    person,
    way: net < 0 ? 'owe' : 'owed',
    amount: Math.abs(net),
    done: cleared,
    items,
    what: names.length <= 2 ? names.join(' & ') : `${names.length} bills and groups`,
  };
  const canCard = Math.abs(net) >= 0.5;
  const list = canCard ? [settler] : [];
  const card = usePayCard(list, pay ? person : undefined);
  const groups = items.filter((i) => i.bill.kind === 'group').length;
  const open = [count(items.length - groups, 'bill', 'bills'), count(groups, 'group', 'groups')].filter(Boolean);
  const both = together(person);
  const sorted = [...items].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  // Settled with them, minus what's already faded in Still open above (paid on this visit).
  const shown = new Set(items.map(itemKey));
  const done = doneWith(person)
    .filter((i) => !shown.has(itemKey(i)))
    .sort(
      (a, b) =>
        Number(settledJustNow(b.transfer)) - Number(settledJustNow(a.transfer)) ||
        b.bill.date.localeCompare(a.bill.date),
    );
  const friend = friendState(person);

  if (!people[person]) return <Placeholder title="Person" back points={['This person isn’t in your bills.']} />;

  return (
    <View style={pageStyles.screen}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + card.room }}
        showsVerticalScrollIndicator={false}>
        <SettleHead
          title={name}
          sub={cleared ? 'All settled' : open.length ? `${open.join(' · ')} open` : 'Nothing open'}
        />
        <PersonTop person={person} name={name} net={cleared ? 0 : net} bills={both.bills} spent={both.spent} />
        {items.length && !canCard && !cleared ? (
          // Both ways and it evens out: nothing to pay, one tap clears it all.
          <View style={styles.note}>
            <Txt variant="body" color={colors.inkSoft}>
              It evens out: nothing to pay either way.
            </Txt>
            <BigButton lime label="Settle up" onPress={() => settle(openWith(person))} />
          </View>
        ) : null}

        {sorted.length ? (
          <>
            <SectionTitle text="STILL OPEN" aside={cleared ? undefined : `${sorted.length} to settle`} />
            {[...sorted.filter(isGroup), ...sorted.filter((i) => !isGroup(i))].map((i) =>
              isGroup(i) ? (
                <GroupCard key={itemKey(i)} item={i} name={name} paid={cleared} />
              ) : (
                <BillCard key={itemKey(i)} item={i} name={name} paid={cleared} />
              ),
            )}
          </>
        ) : (
          <View style={styles.note}>
            <Txt variant="body" color={colors.inkSoft}>
              {done.length || both.bills ? `Nothing open with ${name}.` : `No bills with ${name} yet.`}
            </Txt>
            <BigButtons>
              {friend === 'friend' ? null : friend === 'outgoing' ? (
                <BigButton label="Request sent" onPress={() => showToast(`Waiting on ${name}`)} />
              ) : (
                <BigButton
                  label={friend === 'incoming' ? 'Accept friend' : 'Add friend'}
                  onPress={() => {
                    if (friend === 'incoming') accept(person);
                    else sendRequest(person);
                    showToast(
                      friendState(person) === 'friend' ? `You and ${name} are friends` : `Request sent to ${name}`,
                    );
                  }}
                />
              )}
              <BigButton lime label="Split a bill" onPress={() => router.push('/add')} />
            </BigButtons>
          </View>
        )}

        {done.length ? (
          <>
            <SectionTitle text="SETTLED" />
            {[...done.filter(isGroup), ...done.filter((i) => !isGroup(i))].map((i, k) =>
              isGroup(i) ? (
                <GroupCard key={`${itemKey(i)}:${k}`} item={i} name={name} paid />
              ) : (
                <BillCard key={`${itemKey(i)}:${k}`} item={i} name={name} paid />
              ),
            )}
          </>
        ) : null}
      </ScrollView>
      {card.layer}
    </View>
  );
}

/** The coin across the page, a little smaller than People's front one. */
const TOP_COIN = 130;

/**
 * On top: their coin in the middle with bills together and spent together in the margins beside
 * it, as on People, then where you stand under it, big.
 */
function PersonTop({
  person,
  name,
  net,
  bills,
  spent,
}: {
  person: PersonId;
  name: string;
  net: number;
  bills: number;
  spent: number;
}) {
  const { width } = useWindowDimensions();
  // Each margin's room: half of what the coin leaves, less the gutter and a gap.
  const room = Math.max(72, (width - TOP_COIN) / 2 - gutter - 10);
  const words = net <= -0.5 ? `You owe ${name}` : net >= 0.5 ? `${name} owes you` : 'You’re square';
  const color = net <= -0.5 ? colors.outText : net >= 0.5 ? colors.inText : colors.inkSoft;
  return (
    <View>
      <View style={styles.lanes}>
        <View style={[styles.coin, { backgroundColor: avatarColor(person) }]} accessibilityElementsHidden>
          <Txt style={styles.coinLetter}>{letterOf(person)}</Txt>
        </View>
        <Stat top={26} side="left" room={room} tilt="0deg" value={String(bills)} label="bills together" />
        <Stat top={84} side="right" room={room} tilt="0deg" value={inr(spent)} label="spent together" />
      </View>
      <View style={styles.stand} accessible accessibilityLabel={`${words}, ${inr(Math.abs(net))}`}>
        <Txt variant="label" color={color}>
          {words}
        </Txt>
        <Txt
          variant="poster"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          style={[pageStyles.num, styles.standNum]}>
          {inr(Math.abs(net))}
        </Txt>
      </View>
    </View>
  );
}

/** What's between you on a group or bill, in words: from your side, or once settled, which way it went. */
function sayOn(item: Item, name: string, paid: boolean) {
  const youPay = item.amount < 0;
  if (paid) return settledJustNow(item.transfer) ? 'Settled just now' : youPay ? `Paid ${name}` : `${name} paid you`;
  return youPay ? `You owe ${name}` : `${name} owes you`;
}

/**
 * A group between you: its poster laid on its side, at about a bill card's height. The poster's
 * white strip (up to three faces and +N, then how many bills), its rule, then the group's colour
 * with its name in the poster type and, on the right, what's between you on it.
 */
function GroupCard({ item, name, paid }: { item: Item; name: string; paid: boolean }) {
  const b = item.bill;
  const p = posterOf(b);
  const n = billsIn(b.id).length;
  const youPay = item.amount < 0;
  const say = sayOn(item, name, paid);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/settle', params: { bill: b.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${b.name}, a group, ${n} bills. ${say}, ${inr(Math.abs(item.amount))}. Open its Settle up`}
      style={({ pressed }) => [styles.group, paid && styles.muted, pressed && styles.down]}>
      <View style={styles.strip}>
        <View style={styles.faces}>
          {p.faces.map((f, k) => (
            <View key={f.id} style={[styles.face, { backgroundColor: f.color }, k > 0 && styles.overlap]}>
              <Txt style={styles.letter}>{f.letter}</Txt>
            </View>
          ))}
          {p.more > 0 ? (
            <View style={[styles.face, styles.overlap, styles.moreFace]}>
              <Txt style={styles.moreText}>+{p.more}</Txt>
            </View>
          ) : null}
        </View>
        <View style={styles.count}>
          <Txt variant="small" color={colors.inkSoft}>
            {n} {n === 1 ? 'bill' : 'bills'}
          </Txt>
          <Icon name="chevron" size={14} strokeWidth={2.8} color={colors.inkSoft} />
        </View>
      </View>
      <View style={[styles.body, { backgroundColor: p.tint }]}>
        <Txt numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.name}>
          {b.name}
        </Txt>
        <View style={styles.right}>
          <Txt numberOfLines={1} style={styles.say}>
            {say.toUpperCase()}
          </Txt>
          <Txt
            numberOfLines={1}
            style={[
              styles.amount,
              {
                color: paid ? colors.inkSoft : youPay ? colors.outText : colors.inText,
              },
            ]}>
            {paid ? inr(Math.abs(item.amount)) : signed(item.amount)}
          </Txt>
        </View>
      </View>
    </Pressable>
  );
}

/** A bill between you: the Bills tab's card, with what's between you on it. */
function BillCard({ item, name, paid }: { item: Item; name: string; paid: boolean }) {
  const youPay = item.amount < 0;
  return (
    <BillLine
      bill={item.bill}
      card
      as={
        paid
          ? {
              value: item.amount,
              label: settledJustNow(item.transfer) ? 'Settled just now' : youPay ? 'Paid' : 'Collected',
              tone: 'done',
              muted: true,
            }
          : {
              value: item.amount,
              label: sayOn(item, name, false),
              tone: youPay ? 'owe' : 'owed',
            }
      }
    />
  );
}

const styles = StyleSheet.create({
  note: { paddingHorizontal: gutter, marginTop: 20, gap: 12 },
  // The coin with a margin either side for the two numbers.
  lanes: { height: TOP_COIN + 24, marginTop: 12 },
  coin: {
    position: 'absolute',
    alignSelf: 'center',
    top: 4,
    width: TOP_COIN,
    height: TOP_COIN,
    borderRadius: TOP_COIN / 2,
    borderWidth: stroke.l,
    borderColor: colors.line,
    // Straight down, as People's coins: it reads as the coin's edge.
    boxShadow: `0px ${EDGE}px 0px ${colors.shade}`,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinLetter: { fontFamily: fonts.display, fontSize: 56, lineHeight: 66, color: colors.ink },
  stand: { alignItems: 'center', paddingHorizontal: gutter, marginTop: 4 },
  standNum: { fontSize: 52, lineHeight: 58 },
  // A group's card: the poster's outline, corners and hard shadow, on the bill cards' line.
  group: {
    marginHorizontal: gutter,
    marginBottom: 14,
    borderWidth: 2.5,
    borderColor: colors.line,
    borderRadius: 18,
    boxShadow: shadow.m,
    backgroundColor: colors.paper,
    overflow: 'hidden',
  },
  muted: { opacity: 0.45 },
  // Pressed into its shadow, as the poster does.
  down: {
    transform: [{ translateX: 3 }, { translateY: 3 }],
    boxShadow: shadow.xs,
  },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderBottomWidth: 2.5,
    borderBottomColor: colors.line,
  },
  faces: { flexDirection: 'row' },
  face: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlap: { marginLeft: -7 },
  letter: {
    fontFamily: fonts.display,
    fontSize: 9.5,
    lineHeight: 12,
    color: colors.ink,
  },
  moreFace: { backgroundColor: colors.ink },
  moreText: {
    fontFamily: fonts.bodyHeavy,
    fontSize: 8.5,
    lineHeight: 11,
    color: colors.paper,
  },
  count: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  body: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingTop: 9,
    paddingBottom: 10,
  },
  name: {
    flex: 1,
    fontFamily: fonts.poster,
    fontSize: 30,
    lineHeight: 33,
    color: colors.ink,
  },
  right: { alignItems: 'flex-end' },
  say: {
    fontFamily: fonts.bodyHeavy,
    fontSize: 9.5,
    lineHeight: 12,
    letterSpacing: 0.9,
    color: colors.ink,
  },
  amount: {
    fontFamily: fonts.poster,
    fontSize: 26,
    lineHeight: 29,
    marginTop: 2,
  },
});
