/**
 * Who's in a group: the sheet the faces on a group's banner open (the founder's pick, 12 Nov, the
 * "Group Page Options" canvas, round 3). Everyone in it in one sideways row, big faces with their
 * names under them, the next one peeking in (`PeekRow`); tap someone to see what's between you
 * (`/person/<id>`; you go to Profile). Then Share link and QR, and Add people, which opens
 * `AddPeopleSheet` (people not in it yet).
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ME } from '@/data/mock';
import { nameOf } from '@/data/quick';
import type { Bill, PersonId } from '@/data/types';
import { colors, gutter, stroke } from '@/theme/tokens';

import { PeekRow } from '../PeekRow';
import { Cta, Face, SheetFoot, SheetHead, SheetNote } from '../receipt/parts';
import { Sheet } from '../Sheet';
import { Txt } from '../Txt';
import { GroupQR, IconButton, shareGroup } from './AddToGroup';

const FACE = 58;
/** Every slot the same width, so the next one can peek in by 30% (the founder's rule). */
const SLOT = 66;

export function WhosInSheet({
  open,
  group,
  onAddPeople,
  onClose,
}: {
  open: boolean;
  group: Bill;
  onAddPeople: () => void;
  onClose: () => void;
}) {
  // The example data changes in place, so this must not be memoised by the React Compiler.
  'use no memo';

  const [qr, setQr] = useState(false);
  const openPerson = (id: PersonId) => {
    onClose();
    if (id === ME) router.push('/dashboard');
    else router.push({ pathname: '/person/[id]', params: { id } });
  };

  return (
    <Sheet open={open} onClose={onClose} label={`Who’s in ${group.name}`}>
      <SheetHead title={`Who’s in · ${group.people.length}`} onClose={onClose} />
      <PeekRow item={SLOT} face={FACE} gap={12} lead={gutter} contentContainerStyle={styles.row}>
        {group.people.map((p) => (
          <Pressable
            key={p}
            onPress={() => openPerson(p)}
            accessibilityRole="button"
            accessibilityLabel={p === ME ? 'You. Opens your profile' : `${nameOf(p)}. See what’s between you`}
            style={({ pressed }) => [styles.person, pressed && { opacity: 0.7 }]}>
            <View>
              <Face id={p} size={FACE} />
              {p === ME ? <View style={styles.meDot} /> : null}
            </View>
            <Txt variant="label" numberOfLines={1} style={styles.name}>
              {p === ME ? 'You' : nameOf(p)}
            </Txt>
          </Pressable>
        ))}
      </PeekRow>
      <SheetNote>Tap someone to see what’s between you. Add people by link or QR, or from your friends.</SheetNote>
      <SheetFoot>
        <IconButton icon="link" label="Share link" onPress={() => shareGroup(group)} />
        <IconButton icon="qr" label="Show the QR" onPress={() => setQr(true)} />
        <Cta label="Add people" onPress={onAddPeople} />
      </SheetFoot>
      {qr ? <GroupQR group={group} onDone={() => setQr(false)} /> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { paddingTop: 6, paddingBottom: 6 },
  person: { width: SLOT, alignItems: 'center', gap: 6 },
  name: { fontSize: 13, maxWidth: SLOT },
  /** You: a small lime dot on your face, as on Who's here. */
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
});
