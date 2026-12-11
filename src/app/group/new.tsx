import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
  type TextInputInstance,
} from 'react-native';
import Animated, { FadeIn, FadeInLeft, FadeInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DottedBackground } from '@/components/DottedBackground';
import { GroupQR, shareGroup } from '@/components/group/AddToGroup';
import {
  ActionRow,
  Caps,
  ColourDots,
  KindLine,
  MAX_NAME,
  MemberRow,
  NameInput,
  PeoplePick,
  StepButton,
  TintTop,
  WhitePill,
  useTintStyle,
} from '@/components/group/GroupSteps';
import { fitSize } from '@/components/group/MiniPoster';
import { twoLines } from '@/components/group/posterModel';
import { Icon } from '@/components/Icon';
import { BigButton, Cta, SheetFoot, SheetHead, SheetNote } from '@/components/receipt/parts';
import { Sheet } from '@/components/Sheet';
import { showToast } from '@/components/Toast';
import { Txt } from '@/components/Txt';
import { ME, people } from '@/data/mock';
import { LIVE } from '@/data/mode';
import { nameOf } from '@/data/quick';
import { recurringList, saveRecurring } from '@/data/recurring';
import {
  addGroup,
  billById,
  billsIn,
  canLeave,
  deleteGroup,
  deletion,
  editGroup,
  groupColor,
  leaveGroup,
  nextGroupTint,
  setGroupPeople,
  setWho,
  stuckInGroup,
  totalsOf,
  useStore,
} from '@/data/store';
import type { Bill, GroupKind, PersonId } from '@/data/types';
import { inr } from '@/lib/format';
import { backOrHome } from '@/lib/nav';
import { colors, fonts, groupColors, gutter, stroke } from '@/theme/tokens';

/** Edit group's three screens: the settings, the name (and kind and colour), who's in. */
type View_ = 'settings' | 'name' | 'people';

/**
 * Create group and Edit group, drawn like the group's own poster (the founder, 12 Nov).
 *
 * CREATE is two steps ("first group name and then people part with the share QR"):
 * 1. The name. The whole screen is the group's colour; in the middle, NAME YOUR GROUP and the name
 *    typed straight onto it in the poster type, then Trip · Outing · Monthly in its small capitals.
 *    At the bottom, the eight colours (the screen takes the one you tap) and Next (grey until
 *    there's a name).
 * 2. Who's in. The group's banner on top: its name, then Share link and QR code (no faces or
 *    "who's in" line, the founder: "not needed"), and over the bottom of it a white panel with a
 *    sheet's rounded top that is a bill's Add people as it is ("people comes like this"): the round
 *    search bar, Recent and Everyone with tick boxes, and the lime Create group, which makes it and
 *    opens it.
 * Nothing is made until Create group, unless you share the link or show the QR first: those need a
 * real group, so the first tap on either makes it (and Back to the name after that edits it).
 *
 * `?bill=id` (Create new group on a bill's Part of a group): the bill's people are already picked,
 * `?name=` fills in the name, "<BILL> GOES IN IT" sits over the name, Create puts the bill in the
 * new group and goes back to the bill with a toast.
 *
 * EDIT (`?id=group`, the pencil on a group's page) is Group settings, like Splitwise's in Damage's
 * look (the founder, 12 Nov: "something like this but in our style", "at the bottom you need to
 * have delete group"): the group's banner, boxed off with a thick line, where everything about the
 * group changes right there with no other screen ("I should just be able to edit the name here
 * itself, no need another pop-up"): the name in poster type on one line with a small pencil after it
 * (just the symbol). Tap either and the name is a field, with Trip · Outing · Monthly and the eight
 * colours under it (hidden until then; each saved on the tap) and a tick in place of the pencil that
 * closes them again. Then two sections with small titles that stick at the
 * top while you scroll them: Group members (Add people to group, the people panel above with Done,
 * where anyone on one of its bills can't be unticked; Invite via link; Show QR code; everyone in it
 * with what they've paid and where they stand, tap for their page) and Other settings: Leave group
 * (a door symbol; faded, with why, while you're on its bills; not in live mode, the server can't
 * yet) and Delete group (a bin, in red). Delete asks first (`deletion`: its bills stay on their
 * own, go with it once it's all settled, or it waits until it's settled up); Undo on the toast
 * brings it back.
 */
export default function NewGroupScreen() {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  useStore();
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  // `ask=delete`: Settle up's ⋮ → Delete group lands here with its question already open.
  const params = useLocalSearchParams<{ bill?: string; name?: string; id?: string; ask?: string }>();
  const found = params.id ? billById(params.id) : undefined;
  const editing = found?.kind === 'group' ? found : undefined;
  const forBill = !editing && params.bill ? billById(params.bill) : undefined;
  // Someone on one of the group's bills stays in it.
  const stuck = editing ? stuckInGroup(editing) : new Set<PersonId>();

  const tintOf = (g: Bill) => Math.max(0, (groupColors as readonly string[]).indexOf(groupColor(g)));
  const [name, setName] = useState(() => (editing?.name ?? params.name ?? '').slice(0, MAX_NAME));
  const [picked, setPicked] = useState<PersonId[]>(() =>
    editing
      ? editing.people.filter((p) => p !== ME)
      : forBill
        ? forBill.people.filter((p) => p !== ME && !people[p]?.guest)
        : [],
  );
  const [kind, setKind] = useState<GroupKind>(editing?.groupKind ?? 'outing');
  // The group's colour: its own when editing, else the next free one; you can change it.
  const [tint, setTint] = useState(() => (editing ? tintOf(editing) : nextGroupTint()));
  const [q, setQ] = useState('');
  // Create: which step. Edit: which screen.
  const [step, setStep] = useState<0 | 1>(0);
  const [view, setView] = useState<View_>('settings');
  // Made early, by Share link or QR code on step 2 (they need a real group).
  const [madeId, setMadeId] = useState<string | null>(null);
  const [qr, setQr] = useState(false);
  const [askDelete, setAskDelete] = useState(params.ask === 'delete' && !!editing && editing.isOwner !== false);
  const [askLeave, setAskLeave] = useState(false);
  // Group settings: editing the name, kind and colour (else just the name and its pencil).
  const [editOpen, setEditOpen] = useState(false);
  const nameRef = useRef<TextInputInstance>(null);
  const tintStyle = useTintStyle(tint);

  const made = madeId ? billById(madeId) : undefined;
  const group: Bill | undefined = editing ?? made;
  const clean = name.trim();
  const n = picked.length;
  const screen: View_ = editing ? view : step === 0 ? 'name' : 'people';

  /** Back on Edit group's name or people screen: what wasn't saved goes back to the group's. */
  function dropEdits() {
    if (!editing) return;
    setName(editing.name.slice(0, MAX_NAME));
    setKind(editing.groupKind ?? 'outing');
    setTint(tintOf(editing));
    setPicked(editing.people.filter((p) => p !== ME));
  }
  function show(v: View_) {
    setQ('');
    setView(v);
  }
  function go(to: 0 | 1) {
    setQ('');
    setStep(to);
  }
  /** Create: step 2 goes back to the name. Edit: the name and people screens go back to the settings. */
  function back() {
    if (editing && view !== 'settings') {
      dropEdits();
      show('settings');
    } else if (!editing && step === 1) go(0);
    else backOrHome();
  }
  const canGoBackHere = editing ? view !== 'settings' : step === 1;
  // Android's back button does the same, rather than leaving the screen.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!canGoBackHere) return false;
      back();
      return true;
    });
    return () => sub.remove();
  });

  const toggle = (id: PersonId) => {
    if (editing && stuck.has(id) && picked.includes(id)) {
      showToast(`${nameOf(id)} is on a bill in it, so stays`);
      return;
    }
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };

  /** Next on the name. If the group was already made (its link went out), the name goes on it. */
  function next() {
    if (!clean) {
      nameRef.current?.focus();
      return;
    }
    if (made) editGroup(made, { name: clean, groupKind: kind, tint });
    go(1);
  }

  /** The group, made now if it isn't yet (Share link and QR code need a real one). */
  function ensureGroup(): Bill {
    if (group) return group;
    const id = addGroup(clean, kind, picked, tint);
    setMadeId(id);
    return billById(id)!;
  }
  function share() {
    const g = ensureGroup();
    if (!editing) setGroupPeople(g, picked);
    void shareGroup(g);
  }
  function showQr() {
    const g = ensureGroup();
    if (!editing) setGroupPeople(g, picked);
    setQr(true);
  }

  /** Create group: make it (or finish the one Share made) and open it, or go back to the bill. */
  function create() {
    let g: Bill;
    if (made) {
      g = made;
      setGroupPeople(g, picked);
    } else {
      g = billById(addGroup(clean, kind, picked, tint))!;
    }
    if (forBill) {
      const moved = setWho(forBill, g.id, forBill.people);
      showToast(
        moved ? `${forBill.name} is in ${g.name}` : 'Someone joined from the link, so this bill stays out of groups',
      );
      router.back();
    } else router.replace({ pathname: '/bill/[id]', params: { id: g.id } });
  }

  /** Edit group: the name, kind and colour change right on Group settings (no other screen). */
  /** The tick after the name: save it and hide the kind and colours again. */
  function closeEdit() {
    commitName();
    setEditOpen(false);
  }
  function commitName() {
    if (!editing) return;
    if (!clean) {
      setName(editing.name.slice(0, MAX_NAME));
      return;
    }
    if (clean !== editing.name) editGroup(editing, { name: clean, groupKind: kind, tint });
  }
  function pickKind(k: GroupKind) {
    setKind(k);
    if (editing) editGroup(editing, { name: editing.name, groupKind: k, tint });
  }
  function pickTint(i: number) {
    setTint(i);
    if (editing) editGroup(editing, { name: editing.name, groupKind: kind, tint: i });
  }
  /** Done on Edit group's people screen. */
  function savePeople() {
    if (!editing) return;
    setGroupPeople(editing, picked);
    show('settings');
  }

  /** Leave group: asked first, then it goes from your lists, with Undo on the toast. */
  function leave() {
    if (!editing) return;
    const g = editing;
    const undo = leaveGroup(g);
    setAskLeave(false);
    router.dismissAll();
    showToast(`You left ${g.name}`, { undo });
  }

  /** Delete group: asked first, then gone with Undo on the toast. */
  function removeGroup() {
    if (!editing) return;
    const g = editing;
    // A recurring bill in it keeps its people and goes on, on its own.
    const rules = recurringList().filter((r) => r.groupId === g.id);
    rules.forEach((r) => saveRecurring({ ...r, groupId: undefined }));
    const undo = deleteGroup(g);
    setAskDelete(false);
    router.dismissAll();
    showToast(`${g.name} deleted`, {
      undo: () => {
        undo();
        rules.forEach((r) => saveRecurring(r));
      },
    });
  }
  const way = editing ? deletion(editing) : 'bills stay';
  const billCount = editing ? billsIn(editing.id).length : 0;
  const billWords = `${billCount} ${billCount === 1 ? 'bill' : 'bills'}`;
  const deleteNote =
    way === 'settle first'
      ? 'Someone’s already paid through it. Settle it up, then delete it.'
      : way === 'bills go'
        ? `Gone for everyone in it, with its ${billWords}. They’re all settled.`
        : billCount
          ? `Gone for everyone in it. Its ${billWords} stay, each on its own.`
          : 'Gone for everyone in it.';

  /** The name in poster type on at most two lines, each fitted, for a banner. */
  const bannerName = (text: string) => {
    const room = screenW - gutter * 2 - 4;
    const nameMax = Math.min(56, Math.round(room * 0.17));
    return (
      <View accessible accessibilityRole="header" accessibilityLabel={text} style={{ marginTop: 6 }}>
        {twoLines(text, (t) => t.length).map((line, i) => {
          const size = fitSize(line, nameMax, room);
          return (
            <Txt
              key={i}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.4}
              style={[styles.bannerName, { fontSize: size, lineHeight: Math.round(size * 0.92) }]}>
              {line}
            </Txt>
          );
        })}
      </View>
    );
  };

  /**
   * Group settings' name, right there on the banner in poster type on one line, with a small pencil
   * after it (just the symbol, no button; the founder, 12 Nov: no dotted line, no other screen).
   * Tap the name or the pencil to edit: the name becomes a field, Trip · Outing · Monthly and the
   * colours show under it (hidden until then, his call), and the pencil turns into a tick that
   * closes it all again. The name is saved when you're done typing; kind and colour on the tap.
   */
  const inlineName = () => {
    const room = screenW - gutter * 2 - 32;
    const size = fitSize(name || 'Group name', 56, room);
    const lineH = Math.round(size * 1.12);
    if (editOpen) {
      return (
        <View style={styles.nameShow}>
          <TextInput
            ref={nameRef}
            value={name}
            autoFocus
            onChangeText={(t) => setName(t.replace(/\n/g, ' ').slice(0, MAX_NAME))}
            onBlur={commitName}
            onSubmitEditing={commitName}
            returnKeyType="done"
            maxLength={MAX_NAME}
            autoCapitalize="words"
            placeholder="Group name"
            placeholderTextColor={colors.onTintHint}
            accessibilityLabel="Group name"
            style={[styles.nameInput, styles.nameField, { fontSize: size, height: lineH }]}
          />
          <Pressable onPress={closeEdit} hitSlop={10} accessibilityRole="button" accessibilityLabel="Done editing">
            <Icon name="check" size={26} strokeWidth={3} color={colors.ink} />
          </Pressable>
        </View>
      );
    }
    return (
      <Pressable
        onPress={() => setEditOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${name}. Edit the name, kind and colour`}
        style={({ pressed }) => [styles.nameShow, styles.nameFit, { height: lineH }, pressed && { opacity: 0.6 }]}>
        <Txt numberOfLines={1} style={[styles.nameInput, { fontSize: size, lineHeight: lineH, flexShrink: 1 }]}>
          {name}
        </Txt>
        <Icon name="pen" size={22} strokeWidth={2.6} color={colors.ink} />
      </Pressable>
    );
  };

  const deleteSheet = editing ? (
    <Sheet
      open={askDelete}
      onClose={() => setAskDelete(false)}
      label={way === 'settle first' ? 'Settle up first' : `Delete ${editing.name}?`}>
      <SheetHead
        title={way === 'settle first' ? 'Settle up first' : `Delete ${editing.name}?`}
        onClose={() => setAskDelete(false)}
      />
      <SheetNote>{deleteNote}</SheetNote>
      <SheetFoot>
        <BigButton label="Cancel" onPress={() => setAskDelete(false)} />
        {way === 'settle first' ? (
          <BigButton
            label="Settle up"
            lime
            onPress={() => {
              setAskDelete(false);
              router.back();
              router.push({ pathname: '/bill/[id]', params: { id: editing.id, tab: 'settle' } });
            }}
          />
        ) : (
          <BigButton label="Delete" danger onPress={removeGroup} />
        )}
      </SheetFoot>
    </Sheet>
  ) : null;

  /* ---------- Edit group: the settings ---------- */

  if (editing && screen === 'settings') {
    const totals = totalsOf(editing);
    const members = [ME, ...editing.people.filter((p) => p !== ME)];
    return (
      // The status bar sits on the group's colour; the page scrolls under it.
      <Animated.View style={[styles.fill, tintStyle, { paddingTop: insets.top }]}>
        <ScrollView
          style={styles.fill}
          contentContainerStyle={{ flexGrow: 1 }}
          // Each section's title stays at the top while you scroll through it, until the next one
          // pushes it off (the founder, 12 Nov).
          stickyHeaderIndices={[1, 3]}
          showsVerticalScrollIndicator={false}>
          {/* The banner, boxed off with a line under it, as on a group's page. */}
          <View style={styles.boxBanner}>
            <TintTop onBack={back} title="GROUP SETTINGS" />
            {inlineName()}
            {/* Kind and colour, only once you tap the pencil (the founder, 12 Nov). */}
            {editOpen ? (
              <Animated.View entering={FadeIn.duration(180)}>
                <KindLine value={kind} onPick={pickKind} />
                <View style={{ marginTop: 18 }}>
                  <ColourDots value={tint} onPick={pickTint} />
                </View>
              </Animated.View>
            ) : null}
          </View>

          <SectionHead title="Group members" />
          <View style={styles.section}>
            <ActionRow first dashed icon="plus" label="Add people to group" onPress={() => show('people')} />
            <ActionRow icon="link" label="Invite via link" onPress={() => void shareGroup(editing)} />
            <ActionRow icon="qr" label="Show QR code" onPress={() => setQr(true)} />
            {members.map((p) => {
              const t = totals.get(p);
              return (
                <MemberRow
                  key={p}
                  id={p}
                  paid={inr(t?.paid ?? 0)}
                  balance={t?.balance ?? 0}
                  onPress={() => (p === ME ? router.push('/dashboard') : router.push(`/person/${p}`))}
                />
              );
            })}
          </View>

          <SectionHead title="Other settings" />
          <View style={[styles.section, styles.lastSection, { paddingBottom: insets.bottom + 32 }]}>
            {LIVE ? null : (
              <ActionRow
                first
                icon="leave"
                label="Leave group"
                off={!canLeave(editing)}
                note={canLeave(editing) ? undefined : 'You can’t leave while you’re on its bills.'}
                onPress={() => setAskLeave(true)}
              />
            )}
            {editing.isOwner !== false ? (
              <ActionRow first={LIVE} danger icon="trash" label="Delete group" onPress={() => setAskDelete(true)} />
            ) : null}
          </View>
        </ScrollView>
        {deleteSheet}
        <Sheet open={askLeave} onClose={() => setAskLeave(false)} label={`Leave ${editing.name}?`}>
          <SheetHead title={`Leave ${editing.name}?`} onClose={() => setAskLeave(false)} />
          <SheetNote>It goes from your lists. Everyone else in it keeps it.</SheetNote>
          <SheetFoot>
            <BigButton label="Cancel" onPress={() => setAskLeave(false)} />
            <BigButton label="Leave" danger onPress={leave} />
          </SheetFoot>
        </Sheet>
        {qr ? <GroupQR group={editing} onDone={() => setQr(false)} /> : null}
      </Animated.View>
    );
  }

  /* ---------- the name, in the middle of the colour ---------- */

  if (screen === 'name') {
    return (
      <Animated.View style={[styles.fill, tintStyle]}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.fill}>
          <View style={[styles.pad, { paddingTop: insets.top + 4 }]}>
            <TintTop onBack={back} close={!editing} steps={editing ? undefined : 2} step={0} />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.middle}
            showsVerticalScrollIndicator={false}>
            <Animated.View entering={(editing ? FadeInRight : FadeInLeft).duration(220)}>
              {forBill ? (
                <View style={styles.forBill}>
                  <Icon name="bills" size={15} strokeWidth={2.6} color={colors.ink} />
                  <Caps>{`${forBill.name.toUpperCase()} GOES IN IT`}</Caps>
                </View>
              ) : null}
              <Caps>{editing ? 'GROUP NAME' : 'NAME YOUR GROUP'}</Caps>
              <NameInput
                value={name}
                onChange={setName}
                inputRef={nameRef}
                autoFocus={!editing}
                onSubmit={editing ? undefined : next}
              />
              <KindLine value={kind} onPick={setKind} />
            </Animated.View>
          </ScrollView>
          <View style={[styles.pad, styles.foot, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>
            <ColourDots value={tint} onPick={setTint} />
            <StepButton label="Next" arrow ready={!!clean} onPress={next} />
          </View>
        </KeyboardAvoidingView>
      </Animated.View>
    );
  }

  /* ---------- who's in, under the group's banner ---------- */

  return (
    <View style={styles.fill}>
      <DottedBackground />
      <Animated.View style={[styles.banner, tintStyle, { paddingTop: insets.top + 4 }]}>
        <TintTop onBack={back} steps={editing ? undefined : 2} step={1} />
        <Animated.View entering={FadeInRight.duration(220)}>
          {bannerName(clean || 'Your group')}
          <View style={styles.invite}>
            <WhitePill icon="link" label="Share link" onPress={share} />
            <WhitePill icon="qr" label="QR code" onPress={showQr} />
          </View>
        </Animated.View>
      </Animated.View>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.fill, styles.panel]}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}>
          <PeoplePick
            picked={picked}
            onToggle={toggle}
            q={q}
            setQ={setQ}
            noOneHint="Send them the link or the QR code."
          />
        </ScrollView>
        <View style={{ paddingBottom: Math.max(insets.bottom, 12) + 8 }}>
          <SheetFoot>
            {editing ? (
              <Cta label={n ? `Done · ${n + 1} people` : 'Done · just you'} onPress={savePeople} />
            ) : (
              <Cta label={n ? `Create group · ${n + 1} people` : 'Create group · just you'} onPress={create} />
            )}
          </SheetFoot>
        </View>
      </KeyboardAvoidingView>
      {qr && group ? <GroupQR group={group} onDone={() => setQr(false)} /> : null}
    </View>
  );
}

/** A section's title on Group settings: white, a hairline under it, and it sticks at the top while you scroll its section. */
function SectionHead({ title }: { title: string }) {
  return (
    <View style={styles.sectionHead}>
      <Txt variant="section" accessibilityRole="header" style={{ lineHeight: 26 }}>
        {title}
      </Txt>
    </View>
  );
}

/** The panel's rounded top, the same as a sheet's. */
const PANEL_ROUND = 26;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pad: { paddingHorizontal: gutter },
  /** The name sits in the middle of what's left of the screen. */
  middle: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: gutter, paddingVertical: 24 },
  forBill: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 14 },
  foot: { paddingTop: 10, gap: 14 },
  // The colour runs on under the panel's rounded top.
  banner: { paddingHorizontal: gutter, paddingBottom: 18 + PANEL_ROUND },
  bannerName: { fontFamily: fonts.poster, color: colors.ink },
  nameInput: { fontFamily: fonts.poster, color: colors.ink, padding: 0 },
  nameShow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  /** Typing: the field takes the room left by the tick and never pushes it off (a web field has its own width otherwise). */
  nameField: { flex: 1, flexBasis: 0, minWidth: 0 },
  /** Showing (not typing): as wide as the name, so the pencil sits right after it. */
  nameFit: { alignSelf: 'flex-start', maxWidth: '100%' },
  invite: { flexDirection: 'row', gap: 10, marginTop: 16 },
  /** White, with a bill's sheet's rounded, outlined top, over the bottom of the banner. */
  panel: {
    marginTop: -PANEL_ROUND,
    backgroundColor: colors.paper,
    borderWidth: stroke.l,
    borderBottomWidth: 0,
    borderColor: colors.line,
    borderTopLeftRadius: PANEL_ROUND,
    borderTopRightRadius: PANEL_ROUND,
    overflow: 'hidden',
  },
  /** Group settings' banner: the group's colour, boxed off with the page's thick line under it. */
  boxBanner: {
    paddingHorizontal: gutter,
    paddingTop: 4,
    paddingBottom: 20,
    borderBottomWidth: stroke.l,
    borderBottomColor: colors.line,
  },
  sectionHead: {
    height: 46,
    justifyContent: 'flex-end',
    paddingHorizontal: gutter,
    paddingBottom: 8,
    backgroundColor: colors.page,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  section: { backgroundColor: colors.page },
  /** The last section runs to the bottom of the screen. */
  lastSection: { flexGrow: 1 },
  list: { paddingTop: 18, paddingBottom: 24 },
});
