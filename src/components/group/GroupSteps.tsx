/**
 * The pieces of Create group and Edit group, drawn like the group's own poster (the founder,
 * 12 Nov: "something on these lines", the banner on a group's page, "and I get an option for
 * colours"; first the name, then the people with the share and QR).
 *
 * - `TintTop`: white round buttons on the group's colour, and two short bars for where you are.
 * - `NameInput`: the name typed straight onto the colour in the poster type, as big as it fits.
 * - `KindLine`: Trip · Outing · Monthly in the poster's small capitals; the one picked is in ink
 *   and underlined, the others faded.
 * - `ColourDots`: the eight colours; the one picked gets a ring. The whole screen takes it.
 * - `FacesPill` / `WhitePill`: the white pill with an edge and a small shadow from the group page
 *   (everyone's faces, Share link, QR code).
 * - `PeoplePick`: the same as a bill's Add people: the round search bar, Recent and Everyone A–Z
 *   with tick boxes that go lime.
 * - `StepButton`: the one black button at the bottom; grey until the step has an answer.
 */
import { router } from 'expo-router';
import { useEffect, useState, type ReactNode, type Ref } from 'react';
import { Pressable, StyleSheet, TextInput, View, useWindowDimensions, type TextInputInstance } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { ME } from '@/data/mock';
import { everyone, nameOf, recentPeople } from '@/data/quick';
import type { GroupKind, PersonId } from '@/data/types';
import { inr } from '@/lib/format';
import { colors, fonts, groupColors, gutter, radius, shadow, stroke } from '@/theme/tokens';

import { Icon, type IconName } from '../Icon';
import { PersonSticker, SearchField } from '../ledger/parts';
import { Face, HeadButton } from '../receipt/parts';
import { Txt } from '../Txt';
import { KIND_ICON } from './kinds';

export const MAX_NAME = 40;

export const KINDS: [GroupKind, string][] = [
  ['trip', 'Trip'],
  ['outing', 'Outing'],
  ['monthly', 'Monthly'],
];

/* ---------- the colour screen ---------- */

/** The group's colour behind everything, easing to a new one when you pick it. */
export function useTintStyle(tint: number) {
  const c = useSharedValue<string>(groupColors[tint]);
  useEffect(() => {
    c.set(withTiming(groupColors[tint], { duration: 260 }));
  }, [tint, c]);
  return useAnimatedStyle(() => ({ backgroundColor: c.get() }));
}

/** White round buttons on the colour, and where you are as two short bars. */
export function TintTop({
  onBack,
  close = false,
  step,
  steps,
  title,
  right,
}: {
  onBack: () => void;
  close?: boolean;
  step?: number;
  steps?: number;
  /** In small capitals in the middle, when there are no step bars. */
  title?: string;
  right?: ReactNode;
}) {
  return (
    <View style={styles.top}>
      <HeadButton icon={close ? 'close' : 'back'} label={close ? 'Close' : 'Back'} onPress={onBack} />
      {title && !steps ? <Caps>{title}</Caps> : null}
      {steps ? (
        <View style={styles.bars} accessibilityLabel={`Step ${(step ?? 0) + 1} of ${steps}`}>
          {Array.from({ length: steps }, (_, i) => (
            <View key={i} style={[styles.bar, i <= (step ?? 0) && styles.barOn]} />
          ))}
        </View>
      ) : null}
      {right ?? <View style={{ width: 40 }} />}
    </View>
  );
}

/** The poster's small capitals ("YOU OWE JAY AND RIYA"), for a line on the colour. */
export function Caps({ children, color = colors.ink }: { children: ReactNode; color?: string }) {
  return <Txt style={[styles.caps, { color }]}>{children}</Txt>;
}

/** How big the name is drawn: as big as the poster's, smaller as it gets longer. */
function nameSize(len: number): number {
  if (len <= 9) return 88;
  if (len <= 14) return 76;
  if (len <= 22) return 62;
  return 52;
}

/** The name, typed straight onto the colour in the poster type. */
export function NameInput({
  value,
  onChange,
  onSubmit,
  inputRef,
  autoFocus,
}: {
  value: string;
  onChange: (t: string) => void;
  onSubmit?: () => void;
  inputRef?: Ref<TextInputInstance>;
  autoFocus?: boolean;
}) {
  const { width } = useWindowDimensions();
  const placeholder = 'Goa trip 2026';
  const shown = value || placeholder;
  const size = nameSize(shown.length);
  const lh = Math.round(size * 0.95);
  // A first guess at how many lines it wraps to (condensed type runs about 0.36 of its size a
  // letter), then the real height once the field has measured itself.
  const perLine = Math.max(1, Math.floor((width - gutter * 2) / (size * 0.36)));
  const guess = Math.min(3, Math.max(1, Math.ceil(shown.length / perLine))) * lh;
  const [measured, setMeasured] = useState<number | null>(null);
  const height = Math.max(lh, measured ?? guess) + 8;
  return (
    <TextInput
      ref={inputRef}
      value={value}
      onChangeText={(t) => onChange(t.replace(/\n/g, ' ').slice(0, MAX_NAME))}
      onContentSizeChange={(e) => setMeasured(Math.round(e.nativeEvent.contentSize.height))}
      onSubmitEditing={onSubmit}
      submitBehavior={onSubmit ? 'submit' : 'blurAndSubmit'}
      returnKeyType={onSubmit ? 'next' : 'done'}
      autoFocus={autoFocus}
      multiline
      scrollEnabled={false}
      placeholder={placeholder}
      placeholderTextColor={colors.onTintHint}
      maxLength={MAX_NAME}
      autoCapitalize="words"
      accessibilityLabel="Group name"
      style={[styles.name, { fontSize: size, lineHeight: lh, height }]}
    />
  );
}

/** Trip · Outing · Monthly in small capitals; the one picked in ink and underlined. */
export function KindLine({ value, onPick }: { value: GroupKind; onPick: (k: GroupKind) => void }) {
  return (
    <View style={styles.kinds} accessibilityRole="radiogroup" accessibilityLabel="What kind of group">
      {KINDS.map(([k, label]) => {
        const on = value === k;
        const ink = on ? colors.ink : colors.onTintHint;
        return (
          <Pressable
            key={k}
            onPress={() => onPick(k)}
            hitSlop={8}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={label}
            style={({ pressed }) => [styles.kind, pressed && { opacity: 0.6 }]}>
            <View style={styles.kindRow}>
              <Icon name={KIND_ICON[k]} size={17} strokeWidth={2.6} color={ink} />
              <Caps color={ink}>{label.toUpperCase()}</Caps>
            </View>
            <View style={[styles.kindLine, on && { backgroundColor: colors.ink }]} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** The eight colours; the one picked has a ring round it and a tick. */
export function ColourDots({ value, onPick }: { value: number; onPick: (i: number) => void }) {
  return (
    <View style={styles.dots} accessibilityRole="radiogroup" accessibilityLabel="Group colour">
      {groupColors.map((c, i) => {
        const on = value === i;
        return (
          <Pressable
            key={c}
            onPress={() => onPick(i)}
            hitSlop={4}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`Colour ${i + 1} of ${groupColors.length}`}
            style={({ pressed }) => [styles.dotSlot, pressed && { transform: [{ scale: 0.9 }] }]}>
            <View style={[styles.dotRing, on && styles.dotRingOn]}>
              <View style={[styles.dot, { backgroundColor: c }, on && styles.dotOn]}>
                {on ? <Icon name="check" size={16} strokeWidth={3.2} color={colors.ink} /> : null}
              </View>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Faces on the white pill, as on a group's page. A chevron when it opens something. */
export function FacesPill({ ids, onPress, label }: { ids: PersonId[]; onPress?: () => void; label: string }) {
  const shown = ids.slice(0, 4);
  const more = ids.length - shown.length;
  const inner = (
    <>
      <View style={styles.faces}>
        {shown.map((id, i) => (
          <View key={id} style={{ marginLeft: i ? -9 : 0 }}>
            <PersonSticker id={id} size={30} ring />
          </View>
        ))}
        {more > 0 ? (
          <View style={[styles.more, { marginLeft: -9 }]}>
            <Txt variant="micro" color={colors.onAction}>
              +{more}
            </Txt>
          </View>
        ) : null}
      </View>
      {onPress ? <Icon name="chevron" size={16} strokeWidth={3} color={colors.ink} /> : null}
    </>
  );
  return onPress ? (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => [styles.pill, styles.facesPill, pressed && styles.pressed]}>
      {inner}
    </Pressable>
  ) : (
    <View accessible accessibilityLabel={label} style={[styles.pill, styles.facesPill, { paddingRight: 6 }]}>
      {inner}
    </View>
  );
}

/** A white pill with an edge and a small shadow: Share link, QR code. */
export function WhitePill({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.pill, styles.whitePill, pressed && styles.pressed]}>
      <Icon name={icon} size={18} strokeWidth={2.6} color={colors.ink} />
      <Txt variant="label" style={{ fontSize: 15 }}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** The one button at the bottom. Grey until the step has an answer. */
export function StepButton({
  label,
  onPress,
  ready = true,
  arrow = false,
}: {
  label: string;
  onPress: () => void;
  ready?: boolean;
  arrow?: boolean;
}) {
  const ink = ready ? colors.onAction : colors.onQuiet;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !ready }}
      style={({ pressed }) => [styles.btn, !ready && styles.btnQuiet, pressed && ready && { opacity: 0.85 }]}>
      <Txt variant="lead" color={ink} numberOfLines={1} style={{ fontFamily: fonts.bodyHeavy }}>
        {label}
      </Txt>
      {arrow ? <Icon name="arrow" size={18} strokeWidth={2.8} color={ink} /> : null}
    </Pressable>
  );
}

/* ---------- who's in ---------- */

/**
 * Who's in, the same as a bill's Add people (the founder, 12 Nov: "people comes like this"): "Add
 * people", the round search bar, then Recent and Everyone A–Z as rows with a tick box that goes
 * lime. It sits on a white panel with the sheet's rounded top, over the group's banner.
 */
export function PeoplePick({
  picked,
  onToggle,
  q,
  setQ,
  noOneHint,
}: {
  picked: PersonId[];
  onToggle: (id: PersonId) => void;
  q: string;
  setQ: (t: string) => void;
  /** What to do about someone who isn't on Damage yet. */
  noOneHint: string;
}) {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  const query = q.trim().toLowerCase();
  const row = (id: PersonId, i: number) => {
    const on = picked.includes(id);
    return (
      <Pressable
        key={id}
        onPress={() => onToggle(id)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on }}
        accessibilityLabel={nameOf(id)}
        style={({ pressed }) => [styles.person, pressed && { backgroundColor: colors.pressed }]}>
        {i ? <View style={styles.personRule} /> : null}
        <Face id={id} size={40} />
        <Txt variant="rowTitle" numberOfLines={1} style={{ flex: 1, fontSize: 15.5 }}>
          {nameOf(id)}
        </Txt>
        <View style={[styles.box, on && { backgroundColor: colors.ticked }]}>
          {on ? <Icon name="check" size={14} strokeWidth={3.2} color={colors.ink} /> : null}
        </View>
      </Pressable>
    );
  };

  let list: ReactNode;
  if (query) {
    const hits = everyone().filter((id) => nameOf(id).toLowerCase().includes(query));
    list = hits.length ? (
      <>
        <Section text="PEOPLE" />
        {hits.map(row)}
      </>
    ) : (
      <View style={styles.none}>
        <Txt variant="label" color={colors.inkHint}>
          Nobody called “{q.trim()}” on Damage. {noOneHint}
        </Txt>
        <Pressable
          onPress={() => router.push({ pathname: '/friends', params: { add: '1' } })}
          accessibilityRole="button"
          hitSlop={8}
          style={({ pressed }) => [{ alignSelf: 'flex-start', marginTop: 8 }, pressed && { opacity: 0.6 }]}>
          <Txt variant="label" style={styles.link}>
            Add a friend by code
          </Txt>
        </Pressable>
      </View>
    );
  } else {
    const recent = recentPeople(5);
    const rest = everyone().filter((id) => !recent.includes(id) && id !== ME);
    list = (
      <>
        <Section text="RECENT" />
        {recent.map(row)}
        <Section text="EVERYONE" />
        {rest.map(row)}
      </>
    );
  }

  return (
    <View>
      <Txt variant="card" accessibilityRole="header" style={styles.panelTitle}>
        Add people
      </Txt>
      <SearchField value={q} onChange={setQ} placeholder="Search people" />
      {list}
    </View>
  );
}

/**
 * A line on Group settings that does something: Add people, Invite via link, Show the QR code, and
 * at the bottom Leave group and Delete group (red, no chevron: they ask first). `note` goes under
 * it; `off` fades it and does nothing (Leave group while you're on its bills).
 */
export function ActionRow({
  icon,
  label,
  onPress,
  dashed = false,
  first = false,
  danger = false,
  off = false,
  note,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  dashed?: boolean;
  first?: boolean;
  danger?: boolean;
  off?: boolean;
  note?: string;
}) {
  const ink = danger ? colors.outText : colors.ink;
  return (
    <Pressable
      onPress={off ? undefined : onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      accessibilityLabel={note ? `${label}. ${note}` : label}
      style={({ pressed }) => [styles.person, pressed && !off && { backgroundColor: colors.pressed }]}>
      {first ? null : <View style={styles.personRule} />}
      <View style={[styles.actionIcon, dashed && styles.actionDashed, danger && { borderColor: ink }, off && styles.off]}>
        <Icon name={icon} size={19} strokeWidth={2.6} color={ink} />
      </View>
      <View style={[{ flex: 1, minWidth: 0, gap: 2 }, off && styles.off]}>
        <Txt variant="rowTitle" numberOfLines={1} color={ink} style={{ fontSize: 16 }}>
          {label}
        </Txt>
        {note ? (
          <Txt variant="rowSub" color={colors.inkSoft}>
            {note}
          </Txt>
        ) : null}
      </View>
      {danger || off ? null : <Icon name="chevron" size={18} strokeWidth={2.6} color={colors.inkHint} />}
    </Pressable>
  );
}

/**
 * Someone in the group on Group settings: their face and name, what they've paid in it, and where
 * they stand, the amount in ink with "gets back" or "owes" in green or red under it (amounts stay
 * black here; only the words take the colour). Tap for their page.
 */
export function MemberRow({
  id,
  paid,
  balance,
  onPress,
}: {
  id: PersonId;
  paid: string;
  balance: number;
  onPress: () => void;
}) {
  const me = id === ME;
  const square = Math.abs(balance) < 0.5;
  const words = square ? 'square' : balance > 0 ? (me ? 'you get back' : 'gets back') : me ? 'you owe' : 'owes';
  const tone = square ? colors.inkHint : balance > 0 ? colors.inText : colors.outText;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${me ? 'You' : nameOf(id)}, ${words}${square ? '' : ` ${inr(balance)}`}`}
      style={({ pressed }) => [styles.person, pressed && { backgroundColor: colors.pressed }]}>
      <View style={styles.personRule} />
      <Face id={id} size={40} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Txt variant="rowTitle" numberOfLines={1} style={{ fontSize: 15.5 }}>
          {me ? 'You' : nameOf(id)}
        </Txt>
        <Txt variant="rowSub" color={colors.inkHint} numberOfLines={1}>
          Paid {paid}
        </Txt>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 1 }}>
        <Txt variant="micro" color={tone} style={{ fontSize: 12 }}>
          {words}
        </Txt>
        {square ? null : <Txt variant="rowTitle">{inr(balance)}</Txt>}
      </View>
    </Pressable>
  );
}

function Section({ text }: { text: string }) {
  return (
    <Txt variant="eyebrow" color={colors.inkHint} style={styles.section}>
      {text}
    </Txt>
  );
}

const styles = StyleSheet.create({
  top: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bars: { flexDirection: 'row', gap: 6 },
  bar: { width: 26, height: 5, borderRadius: 3, backgroundColor: colors.onTintHint },
  barOn: { backgroundColor: colors.ink },
  caps: { fontFamily: fonts.bodyHeavy, fontSize: 13, lineHeight: 17, letterSpacing: 1 },
  name: {
    fontFamily: fonts.poster,
    color: colors.ink,
    padding: 0,
    marginTop: 6,
    textAlignVertical: 'top',
  },
  kinds: { flexDirection: 'row', gap: 20, marginTop: 18 },
  kind: { gap: 5 },
  kindRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  kindLine: { height: 2.5, borderRadius: 2, backgroundColor: 'transparent' },
  dots: { flexDirection: 'row', justifyContent: 'space-between' },
  dotSlot: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  dotRing: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: stroke.m,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotRingOn: { borderColor: colors.line },
  dot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: stroke.s,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The picked one: a white gap inside the ring, like the faces on the pill.
  dotOn: { borderColor: colors.paper, width: 32, height: 32, borderRadius: 16 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.pill,
    borderWidth: stroke.s,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    boxShadow: shadow.xs,
  },
  facesPill: { gap: 6, height: 46, paddingLeft: 6, paddingRight: 9, alignSelf: 'flex-start' },
  whitePill: { gap: 8, height: 44, paddingHorizontal: 16 },
  pressed: { transform: [{ translateX: 2 }, { translateY: 2 }], boxShadow: 'none' },
  faces: { flexDirection: 'row', alignItems: 'center' },
  more: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: colors.paper,
    backgroundColor: colors.action,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btn: {
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.action,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
  },
  btnQuiet: { backgroundColor: colors.quiet },
  panelTitle: { paddingHorizontal: gutter, lineHeight: 30, marginBottom: 2 },
  section: { paddingTop: 16, paddingBottom: 4, paddingHorizontal: 18 },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingVertical: 8,
    paddingHorizontal: 18,
  },
  personRule: { position: 'absolute', top: 0, left: 70, right: 0, height: 1, backgroundColor: colors.hairline },
  actionIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: stroke.s,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionDashed: { borderStyle: 'dashed' },
  off: { opacity: 0.45 },
  /** The tick box of a bill's Add people: square-ish, lime once ticked. */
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
  none: { paddingHorizontal: 18, paddingVertical: 12 },
  link: { textDecorationLine: 'underline' },
});
