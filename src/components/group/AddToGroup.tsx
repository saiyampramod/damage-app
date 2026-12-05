/**
 * A group's people (the founder's calls, 29 Oct):
 * - `AddPeopleSheet`: tap the faces under a group's name or the "+" after them and it opens
 *   straight onto Add people: who's in now as the bill's Who's here row (faces, names under, no
 *   box), the search, then ONLY people not in the group yet, each with the plain + that turns into
 *   a lime tick. At the bottom, three buttons: Share link and QR as small icon-only circles, then
 *   Add, which goes lime once someone is picked. Taking someone out is Edit group's job.
 * - `GroupQR`: the group's QR, from the QR button.
 * There is no separate "Who's in" pop-up any more (the founder, 29 Oct: "the screenshot shouldn't
 * exist"): the faces open Add people too, which shows who's in at the top.
 * No link to copy anywhere: Share link is the one way to send it.
 */
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ME } from '@/data/mock';
import { everyone, nameOf, recentPeople } from '@/data/quick';
import type { Bill, PersonId } from '@/data/types';
import { shareText } from '@/lib/pay';
import { colors, gutter, radius, shadow, stroke } from '@/theme/tokens';

import { Icon, type IconName } from '../Icon';
import { SearchField } from '../ledger/parts';
import { PeekRow } from '../PeekRow';
import { Cta, Face, SheetFoot, SheetHead } from '../receipt/parts';
import { Sheet } from '../Sheet';
import { Txt } from '../Txt';

import { InviteQR, inviteCode, inviteLink } from './InviteQR';

/** Share the group's invite link (the same words as after Create new group). */
export async function shareGroup(group: Bill) {
  await shareText(`Join ${group.name} on Damage: https://${inviteLink(inviteCode(group.id))}`);
}

/** One person the way a bill's Who's here shows them: the face (you with a lime dot), the name under. */
function Person({ id }: { id: PersonId }) {
  return (
    <View style={styles.person}>
      <View>
        <Face id={id} size={FACE} />
        {id === ME ? <View style={styles.meDot} /> : null}
      </View>
      <Txt variant="small" color={colors.inkSoft} numberOfLines={1}>
        {id === ME ? 'You' : nameOf(id)}
      </Txt>
    </View>
  );
}

const FACE = 46;
/** Every slot the same width, so the next one can peek in by 30% (the founder's rule). */
const SLOT = 58;

/** A small round button with just its symbol: Share link and QR, beside Add. */
export function IconButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}>
      <Icon name={icon} size={22} strokeWidth={2.2} color={colors.ink} />
    </Pressable>
  );
}

/**
 * Add people, for a group: who's in first (Who's here's row), the search, then ONLY the people
 * who aren't in it yet (the founder's rule, 28 Oct), each with the plain "+" of every pick-people
 * pop-up; tap it and it turns into a lime tick (tap again to put them back). Open it with a fresh
 * `key`.
 */
export function AddPeopleSheet({
  open,
  group,
  onAdd,
  onClose,
}: {
  open: boolean;
  group: Bill;
  onAdd: (ids: PersonId[]) => void;
  onClose: () => void;
}) {
  // The example data changes in place, so this must not be memoised by the React Compiler.
  'use no memo';

  const [picked, setPicked] = useState<PersonId[]>([]);
  const [q, setQ] = useState('');
  const [qr, setQr] = useState(false);
  const find = q.trim().toLowerCase();
  const out = (p: PersonId) => !group.people.includes(p);
  const recent = recentPeople(8).filter(out);
  const all = [...recent, ...everyone().filter((p) => out(p) && !recent.includes(p))];
  const list = all.filter((p) => !find || nameOf(p).toLowerCase().includes(find));
  const toggle = (p: PersonId) =>
    setPicked((x) => (x.includes(p) ? x.filter((y) => y !== p) : [...x, p]));
  const n = picked.length;

  return (
    <Sheet open={open} onClose={onClose} label="Add people" tall>
      <SheetHead title="Add people" onClose={onClose} />
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
        {/* Who's in now, as a bill's Who's here (no box: it's already in a sheet). */}
        <Txt variant="eyebrow" color={colors.inkHint} style={styles.inLabel}>
          {`WHO’S IN · ${group.people.length}`}
        </Txt>
        <PeekRow item={SLOT} face={FACE} gap={10} lead={gutter} contentContainerStyle={styles.inRow}>
          {group.people.map((p) => (
            <Person key={p} id={p} />
          ))}
        </PeekRow>

        {all.length ? (
          <View style={styles.search}>
            <SearchField value={q} onChange={setQ} placeholder="Search people" />
          </View>
        ) : null}

        {!all.length ? (
          <Txt variant="label" color={colors.inkHint} style={styles.none}>
            Everyone you split with is in it already. Share the link for anyone else.
          </Txt>
        ) : (
          <>
            <Txt variant="eyebrow" color={colors.inkHint} style={styles.section}>
              {find ? 'PEOPLE' : 'NOT IN IT YET'}
            </Txt>
            {list.length ? null : (
              <Txt variant="label" color={colors.inkHint} style={styles.none}>
                Nobody called “{q.trim()}”
              </Txt>
            )}
            {list.map((p, i) => {
              const on = picked.includes(p);
              return (
                <Pressable
                  key={p}
                  onPress={() => toggle(p)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={on ? `${nameOf(p)}, picked. Tap to take back` : `Add ${nameOf(p)}`}
                  style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.pressed }]}>
                  {i ? <View style={styles.rule} /> : null}
                  <Face id={p} size={40} />
                  <Txt variant="rowTitle" numberOfLines={1} style={{ flex: 1, fontSize: 15.5 }}>
                    {nameOf(p)}
                  </Txt>
                  <View style={styles.plusBtn}>
                    {on ? (
                      <View style={styles.tick}>
                        <Icon name="check" size={14} strokeWidth={3.2} color={colors.ink} />
                      </View>
                    ) : (
                      <Icon name="plus" size={22} strokeWidth={2.2} color={colors.inkSoft} />
                    )}
                  </View>
                </Pressable>
              );
            })}
          </>
        )}
      </ScrollView>
      <SheetFoot>
        <IconButton icon="link" label="Share link" onPress={() => shareGroup(group)} />
        <IconButton icon="qr" label="Show the QR" onPress={() => setQr(true)} />
        <Cta
          label={n ? `Add ${n} ${n === 1 ? 'person' : 'people'}` : 'Add'}
          kind={n ? 'lime' : 'grey'}
          onPress={() => (n ? onAdd(picked) : undefined)}
        />
      </SheetFoot>
      {qr ? <GroupQR group={group} onDone={() => setQr(false)} /> : null}
    </Sheet>
  );
}

/** The group's QR, big, to scan and join. */
export function GroupQR({ group, onDone }: { group: Bill; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onDone} statusBarTranslucent>
      <Pressable
        style={[styles.veil, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}
        onPress={onDone}
        accessibilityRole="button"
        accessibilityLabel="Close">
        <Animated.View
          entering={ZoomIn.duration(220)}
          style={styles.card}
          accessibilityViewIsModal
          accessibilityLabel={`Scan to join ${group.name}`}
          onStartShouldSetResponder={() => true}>
          <SheetHead title="Scan to join" onClose={onDone} />
          <View style={styles.qr}>
            <InviteQR code={inviteCode(group.id)} size={200} />
          </View>
          <SheetFoot>
            <Cta label="Done" onPress={onDone} />
          </SheetFoot>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  person: { alignItems: 'center', gap: 5, width: SLOT },
  meDot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 15,
    height: 15,
    borderRadius: 8,
    borderWidth: stroke.s,
    borderColor: colors.line,
    backgroundColor: colors.highlight,
  },
  /** A bill's Who's here Add: a dashed circle the faces' size. */
  inLabel: { paddingTop: 10, paddingHorizontal: gutter },
  /** Side padding and the gap come from PeekRow. */
  inRow: { paddingTop: 10, paddingBottom: 4 },
  search: { marginTop: 10 },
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
  rule: { position: 'absolute', top: 0, left: 70, right: 0, height: 1, backgroundColor: colors.hairline },
  /** The plain "+" of every pick-people pop-up, and the lime tick it turns into. */
  plusBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  tick: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: stroke.s,
    borderColor: colors.line,
    backgroundColor: colors.ticked,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** Share link and QR: small, round, just the symbol, the Add button's height. */
  iconBtn: {
    width: 54,
    height: 54,
    borderRadius: radius.pill,
    borderWidth: stroke.s,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    boxShadow: shadow.s,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { transform: [{ translateX: 2 }, { translateY: 2 }], boxShadow: 'none' },
  veil: { flex: 1, backgroundColor: colors.veil, justifyContent: 'center', paddingHorizontal: gutter },
  card: {
    backgroundColor: colors.paper,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: 24,
    boxShadow: `5px 5px 0px ${colors.shade}`,
    paddingTop: 10,
    paddingBottom: 16,
  },
  qr: {
    alignSelf: 'center',
    marginTop: 6,
    marginBottom: 6,
    borderRadius: 16,
    boxShadow: `3px 3px 0px ${colors.highlight}`,
  },
});
