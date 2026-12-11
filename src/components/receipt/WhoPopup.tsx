/**
 * "Who's in?": pops up once a bill is made (and from Add on Who's here). Add people, or make it
 * part of a group; or share it with the QR or Share link (the one place to share a bill: the page
 * has no Share link of its own, and there's no link to copy, the founder's call). Plus the sheet
 * behind each of the two.
 */
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ME } from '@/data/mock';
import { SAME_ORIGIN, serverOrigin } from '@/data/mode';
import { everyone, groupPeople, nameOf, openGroups, recentPeople } from '@/data/quick';
import { billById } from '@/data/store';
import { idle } from '@/data/sync';
import type { Bill, PersonId } from '@/data/types';
import { shareText } from '@/lib/pay';
import { colors, gutter, radius, shadow, stroke } from '@/theme/tokens';

import { InviteQR, inviteCode, inviteLink } from '../group/InviteQR';
import { Icon } from '../Icon';
import { GroupFan, SearchField } from '../ledger/parts';
import { PeekRow } from '../PeekRow';
import { Sheet } from '../Sheet';
import { Txt } from '../Txt';

import { IconButton } from '../group/AddToGroup';

import { Cta, Face, SheetFoot, SheetHead } from './parts';

/**
 * The bill's link. On the web build the website serves (at /app) it's the website's own guest
 * link, `/bills/<id>`, where anyone can tag what they had with no account. Elsewhere it's a
 * placeholder until the backend hands out real share links.
 */
const billLink = (bill: Bill) =>
  SAME_ORIGIN ? `${serverOrigin()}/bills/${bill.id}` : `https://${inviteLink(inviteCode(bill.id))}`;

export async function shareBill(bill: Bill) {
  // A bill made a moment ago may still be on its way to the server: wait for its real id
  // (`rekey` swaps it in on the same object), but never long.
  if (SAME_ORIGIN) await Promise.race([idle(), new Promise((r) => setTimeout(r, 4000))]);
  await shareText(`Tag what you had on ${bill.name}: ${billLink(bill)}`);
}

/** Everyone on it, as a group's Who's in has them: 58 faces in 66 slots, the next one peeking in. */
const FACE = 58;
const SLOT = 66;
/** Between the QR and the two tiles beside it, and between the tiles. */
const MID_GAP = 12;
/** How much of that row the QR takes. */
const QR_SHARE = 0.48;

export function WhoPopup({
  bill,
  onPeople,
  onGroup,
  onDone,
}: {
  bill: Bill;
  onPeople: () => void;
  onGroup: () => void;
  onDone: () => void;
}) {
  // The example data changes in place, so this must not be memoised by the React Compiler.
  'use no memo';

  const insets = useSafeAreaInsets();
  const group = bill.groupId ? billById(bill.groupId) : undefined;
  const others = bill.people.filter((p) => p !== ME);
  // The QR's card takes just under half the row, so "Part of a group" fits beside it on one line,
  // and stands as tall as the two tiles; the code fills its width (a frame 10 in, a 2.5 outline).
  const [midW, setMidW] = useState(0);
  const qrW = midW ? Math.round((midW - MID_GAP) * QR_SHARE) : 150;
  const qrSize = qrW - 2 * (10 + stroke.m);

  return (
    <Modal transparent visible animationType="fade" onRequestClose={onDone} statusBarTranslucent>
      {/* Scrolls when the card is taller than the screen (a small phone, big text). */}
      <ScrollView
        style={styles.veil}
        contentContainerStyle={[
          styles.center,
          { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 },
        ]}
        showsVerticalScrollIndicator={false}>
        <Animated.View
          entering={ZoomIn.duration(220)}
          style={styles.card}
          accessibilityViewIsModal
          accessibilityLabel="Who’s in?">
          <SheetHead title="Who’s in?" onClose={onDone} />
          {/* The founder's sketch, 9 Dec: everyone's names on top; the QR on the left with Add people
              and Part of a group stacked beside it; a round Share link next to Done. */}
          {group ? (
            <Txt variant="eyebrow" color={colors.inkHint} numberOfLines={1} style={styles.inGroup}>
              {`In ${group.name}`.toUpperCase()}
            </Txt>
          ) : null}
          {/* Everyone on it, one sideways row with their names ("the name scrolling carousel… instead
              of the SJRNA"; it was a strip of stacked faces). */}
          <PeekRow item={SLOT} face={FACE} gap={10} lead={gutter} style={styles.people}>
            {bill.people.map((p) => (
              <View key={p} style={styles.person}>
                <View>
                  <Face id={p} size={FACE} />
                  {p === ME ? <View style={styles.meDot} /> : null}
                </View>
                <Txt variant="label" color={colors.inkSoft} numberOfLines={1}>
                  {p === ME ? 'You' : nameOf(p)}
                </Txt>
              </View>
            ))}
          </PeekRow>
          {/* A rule between each part, with room round it (the founder: "give it space", "give it
              line breaks"). */}
          <View style={styles.split} />
          <View style={styles.middle} onLayout={(e) => setMidW(e.nativeEvent.layout.width)}>
            <View style={[styles.qr, { width: qrW }]}>
              <InviteQR code={inviteCode(bill.id)} size={qrSize} label="QR code to join the bill" style={styles.qrFill} />
            </View>
            <View style={styles.stack}>
              <Pressable
                onPress={onPeople}
                accessibilityRole="button"
                accessibilityState={{ selected: others.length > 0 && !group }}
                style={({ pressed }) => [
                  styles.tile,
                  others.length > 0 && !group && { backgroundColor: colors.go },
                  pressed && styles.pressed,
                ]}>
                <Icon name="peoplePlus" size={28} strokeWidth={2.2} color={colors.ink} />
                <Txt variant="rowTitle" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.tileText}>
                  Add people
                </Txt>
              </Pressable>
              <Pressable
                onPress={onGroup}
                accessibilityRole="button"
                accessibilityState={{ selected: !!group }}
                style={({ pressed }) => [
                  styles.tile,
                  !!group && { backgroundColor: colors.go },
                  pressed && styles.pressed,
                ]}>
                <View style={styles.fan}>
                  <GroupFan tones={['owe', 'owe', 'owe']} />
                </View>
                <Txt variant="rowTitle" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.tileText}>
                  Part of a group
                </Txt>
              </Pressable>
            </View>
          </View>
          <View style={[styles.split, styles.splitFoot]} />
          <SheetFoot>
            <IconButton icon="link" label="Share link" onPress={() => shareBill(bill)} />
            {/* Nobody added yet: closing is the least important thing here, so it isn't lime (the
                founder's call). */}
            {others.length ? (
              <Cta label="Done" onPress={onDone} />
            ) : (
              <Cta label="Skip for now" kind="grey" onPress={onDone} />
            )}
          </SheetFoot>
        </Animated.View>
      </ScrollView>
    </Modal>
  );
}

/**
 * Add people (everyone you split with, the ones you split with lately first), or Part of a group
 * (pick one; its people come with it, untick anyone who wasn't there). A search bar on top finds
 * people by name (and groups, on Part of a group); whoever is ticked stays ticked while you
 * search. Part of a group starts with Create new group when `onNewGroup` is given (the bill's
 * page passes it: the new group opens with the bill's people and the bill goes in it). Open it
 * with a fresh `key`.
 */
export function WhoSheet({
  open,
  mode,
  bill,
  onDone,
  onClose,
  onNewGroup,
}: {
  open: boolean;
  mode: 'people' | 'group';
  bill: Bill;
  onDone: (groupId: string | undefined, ids: PersonId[]) => void;
  onClose: () => void;
  /** Create new group, with what was typed in the search as its name. */
  onNewGroup?: (name: string) => void;
}) {
  const [gid, setGid] = useState<string | undefined>(bill.groupId);
  const [ppl, setPpl] = useState<PersonId[]>(bill.people);
  const [q, setQ] = useState('');
  const find = q.trim().toLowerCase();
  const hit = (name: string) => !find || name.toLowerCase().includes(find);
  const group = gid ? billById(gid) : undefined;
  const recent = recentPeople(8);
  const members = group ? groupPeople(group).filter((p) => p !== ME) : [];
  const list = (
    group
      ? [...members, ...everyone().filter((p) => !members.includes(p))]
      : [...recent, ...everyone().filter((p) => !recent.includes(p))]
  ).filter((p) => hit(nameOf(p)));
  const groups = openGroups().filter((g) => hit(g.name));

  function pickGroup(id: string) {
    if (gid === id) return setGid(undefined);
    const g = billById(id);
    setGid(id);
    if (g) setPpl(groupPeople(g));
  }
  function toggle(p: PersonId) {
    setPpl(ppl.includes(p) ? ppl.filter((x) => x !== p) : [...ppl, p]);
  }

  const n = ppl.length;
  const can = mode === 'group' ? !!group : n > 1;
  const label =
    mode === 'group'
      ? group
        ? `Done · ${group.name}`
        : 'Pick a group'
      : n > 1
        ? `Done · ${n} people`
        : 'Pick at least one person';

  const groupRows = (
    <>
      <Txt variant="eyebrow" color={colors.inkHint} style={styles.section}>
        GROUPS
      </Txt>
      {onNewGroup ? (
        <Pressable
          onPress={() => onNewGroup(q.trim())}
          accessibilityRole="button"
          accessibilityLabel={find ? `Create a new group called ${q.trim()}` : 'Create new group'}
          style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.pressed }]}>
          <View style={styles.newGroup}>
            <Icon name="plus" size={20} strokeWidth={2.6} color={colors.ink} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt variant="rowTitle" numberOfLines={1} style={{ fontSize: 15.5 }}>
              {find ? `Create “${q.trim()}”` : 'Create new group'}
            </Txt>
            <Txt variant="rowSub" color={colors.inkHint}>
              This bill goes in it
            </Txt>
          </View>
          <Icon name="chevron" size={18} strokeWidth={2.6} color={colors.inkHint} />
        </Pressable>
      ) : null}
      {groups.length || !find || onNewGroup ? null : (
        <Txt variant="label" color={colors.inkHint} style={styles.none}>
          No group called “{q.trim()}”
        </Txt>
      )}
      {groups.map((g, i) => {
        const on = gid === g.id;
        return (
          <Pressable
            key={g.id}
            onPress={() => pickGroup(g.id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${g.name}, ${groupPeople(g).length} people`}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.pressed }]}>
            {i || onNewGroup ? <View style={styles.rule} /> : null}
            <GroupFan tones={['owe', 'owe', 'owe']} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt variant="rowTitle" numberOfLines={1} style={{ fontSize: 15.5 }}>
                {g.name}
              </Txt>
              <Txt variant="rowSub" color={colors.inkHint}>
                {groupPeople(g).length} people
              </Txt>
            </View>
            <View style={[styles.box, styles.round, on && { backgroundColor: colors.ticked }]}>
              {on ? <Icon name="check" size={14} strokeWidth={3.2} color={colors.ink} /> : null}
            </View>
          </Pressable>
        );
      })}
    </>
  );
  const peopleRows = (
    <>
      <Txt variant="eyebrow" color={colors.inkHint} style={styles.section}>
        {group ? 'WHO’S IN IT' : find ? 'PEOPLE' : 'RECENT'}
      </Txt>
      {list.length || !find ? null : (
        <Txt variant="label" color={colors.inkHint} style={styles.none}>
          Nobody called “{q.trim()}”
        </Txt>
      )}
      {list.map((p, i) => {
        const on = ppl.includes(p);
        return (
          <Pressable
            key={p}
            onPress={() => toggle(p)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={nameOf(p)}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.pressed }]}>
            {i ? <View style={styles.rule} /> : null}
            <Face id={p} size={40} />
            <Txt variant="rowTitle" numberOfLines={1} style={{ flex: 1, fontSize: 15.5 }}>
              {nameOf(p)}
            </Txt>
            <View style={[styles.box, on && { backgroundColor: colors.ticked }]}>
              {on ? <Icon name="check" size={14} strokeWidth={3.2} color={colors.ink} /> : null}
            </View>
          </Pressable>
        );
      })}
    </>
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      label={mode === 'group' ? 'Part of a group' : 'Add people'}
      tall>
      <SheetHead title={mode === 'group' ? 'Part of a group' : 'Add people'} onClose={onClose} />
      <SearchField
        value={q}
        onChange={setQ}
        placeholder={mode === 'group' ? 'Search groups and people' : 'Search people'}
      />
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
        {mode === 'group' ? (
          <>
            {groupRows}
            {group ? peopleRows : null}
          </>
        ) : (
          peopleRows
        )}
      </ScrollView>
      <SheetFoot>
        <Cta
          label={label}
          kind={can ? 'lime' : 'grey'}
          onPress={() => (can ? onDone(group?.id, ppl) : undefined)}
        />
      </SheetFoot>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  veil: { flex: 1, backgroundColor: colors.veil },
  center: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: gutter },
  card: {
    backgroundColor: colors.paper,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: 24,
    boxShadow: `5px 5px 0px ${colors.shade}`,
    paddingTop: 12,
    paddingBottom: 24,
  },
  pressed: { transform: [{ translateX: 2 }, { translateY: 2 }], boxShadow: 'none' },
  people: { marginTop: 12 },
  /** The line between the popup's parts. */
  split: { height: 1.5, backgroundColor: colors.chipEdge, marginHorizontal: gutter, marginVertical: 22 },
  /** The buttons bring 10 of their own above them. */
  splitFoot: { marginBottom: 10 },
  middle: { flexDirection: 'row', gap: MID_GAP, marginHorizontal: gutter },
  stack: { flex: 1, gap: MID_GAP },
  tile: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 12,
    justifyContent: 'space-between',
    borderWidth: stroke.s,
    borderColor: colors.line,
    borderRadius: radius.m,
    backgroundColor: colors.paper,
    boxShadow: shadow.s,
  },
  inGroup: { marginHorizontal: gutter, marginTop: 6, marginBottom: 4 },
  tileText: { fontSize: 16 },
  /** The three fanned tags, a little smaller to fit a half-height tile. */
  fan: { width: 44, height: 38, marginLeft: -4, marginTop: -6, transform: [{ scale: 0.9 }], transformOrigin: 'top left' },
  person: { alignItems: 'center', gap: 6, width: SLOT },
  meDot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: stroke.s,
    borderColor: colors.line,
    backgroundColor: colors.highlight,
  },
  qr: { borderRadius: 16, boxShadow: `3px 3px 0px ${colors.highlight}` },
  qrFill: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  section: { paddingTop: 16, paddingBottom: 4, paddingHorizontal: 18 },
  none: { paddingHorizontal: 18, paddingVertical: 12, fontSize: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingVertical: 8,
    paddingHorizontal: 18,
  },
  rule: {
    position: 'absolute',
    top: 0,
    left: 70,
    right: 0,
    height: 1,
    backgroundColor: colors.hairline,
  },
  box: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: stroke.s,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  round: { borderRadius: 13 },
  newGroup: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: stroke.s,
    borderStyle: 'dashed',
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
