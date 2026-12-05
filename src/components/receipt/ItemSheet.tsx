/**
 * Check it's small sheet for one line of the receipt (the founder's pick, 5 Dec: "Small sheet", C on
 * the "Check it options" artifact). The receipt stays on screen with the line picked out, dimmed only
 * lightly, and a short white sheet rides up over the keys: the name, − n + and the amount, and
 * Delete item and a lime Done. What you type shows on the receipt as you type it, so Done only
 * closes it, as ✕ or a tap outside do (the founder asked for Done, 5 Dec). Grey and white only (he found the big "Edit item" card "too big"). Tapping a
 * line starts on its amount with the number keys up; a new line starts on its name.
 */
import { useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import type { Line } from '@/data/receipt';
import { colors, fonts, softShadow } from '@/theme/tokens';

import { Icon } from '../Icon';
import { Txt } from '../Txt';

import type { LineEdit } from './LineSheet';
import { BigButton } from './parts';

const IN = { duration: 260, easing: Easing.bezier(0.2, 0.8, 0.2, 1) };
const OUT = { duration: 180, easing: Easing.in(Easing.quad) };
/** Close to the curve the iOS keyboard moves on, so the sheet rides up with it (as `Sheet` does). */
const KEYS = Easing.bezier(0.38, 0.7, 0.125, 1);

/** The amount as it's shown in the field: no trailing zeros, empty for nothing. */
const shown = (n: number) => (n ? String(Math.round(n * 100) / 100) : '');
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Open it with a fresh `key` each time. */
export function ItemSheet({
  open,
  line,
  fresh = false,
  start = 'amount',
  onChange,
  onDelete,
  onClose,
  onTop,
}: {
  open: boolean;
  line?: Line;
  /** Just added: its title says so. */
  fresh?: boolean;
  /** The field it opens on, with its keys up: the amount, or the name for a new line. */
  start?: 'name' | 'amount';
  /** Every change, as it's typed. */
  onChange: (e: LineEdit) => void;
  onDelete: () => void;
  onClose: () => void;
  /** Where the sheet's top edge sits on screen once it's up, so the line can be kept above it. */
  onTop?: (y: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  /** How much of the bottom of the screen the keyboard covers right now (iOS). */
  const kb = useSharedValue(0);
  const [mounted, setMounted] = useState(open);
  const live = useRef(open);
  const [name, setName] = useState(line?.name ?? '');
  const [qty, setQty] = useState(line?.qty ?? 1);
  const [amt, setAmt] = useState(shown(line?.price ?? 0));
  const [at, setAt] = useState<'name' | 'amt' | null>(null);
  const amtRef = useRef<TextInputInstance>(null);
  const head = useRef<ViewInstance>(null);
  const topCb = useRef(onTop);
  const price = Number(amt || 0);

  useEffect(() => {
    topCb.current = onTop;
  });
  /** The sheet's top edge on screen: its head, less the padding above it. */
  const report = () => head.current?.measureInWindow((_x, y) => topCb.current?.(y - PAD_TOP));

  useEffect(() => {
    live.current = open;
  }, [open]);

  // iOS says where the keyboard is going and how long it takes: move with it. (Android lays the
  // screen out around the keyboard itself.) Once it's there, say where the sheet ended up.
  useEffect(() => {
    if (!mounted) return;
    const subs = [Keyboard.addListener('keyboardDidShow', () => live.current && report())];
    if (Platform.OS === 'ios') {
      const move = (to: number, ms: number) =>
        kb.set(withTiming(to, { duration: reduce ? 0 : ms || 250, easing: KEYS }));
      const up = Keyboard.metrics();
      if (up) kb.set(up.height);
      subs.push(
        Keyboard.addListener('keyboardWillShow', (e) => {
          if (live.current) move(e.endCoordinates.height, e.duration);
        }),
        Keyboard.addListener('keyboardWillHide', (e) => move(0, e.duration)),
      );
    }
    return () => subs.forEach((s) => s.remove());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, reduce, kb]);

  useEffect(() => {
    if (open) {
      setMounted(true);
      p.set(
        withTiming(1, reduce ? { duration: 0 } : IN, (done) => {
          if (done) scheduleOnRN(report);
        }),
      );
    } else {
      p.set(
        withTiming(0, reduce ? { duration: 0 } : OUT, (done) => {
          if (done) scheduleOnRN(setMounted, false);
        }),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, reduce, p]);

  function close() {
    Keyboard.dismiss();
    onClose();
  }

  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      Keyboard.dismiss();
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [open, onClose]);

  function typeName(v: string) {
    setName(v);
    onChange({ name: v, qty, price });
  }

  /** Digits and one point, two places after it at most. */
  function typeAmt(v: string) {
    let t = v.replace(/[^0-9.]/g, '');
    const dot = t.indexOf('.');
    if (dot >= 0)
      t =
        t.slice(0, dot + 1) +
        t
          .slice(dot + 1)
          .replace(/\./g, '')
          .slice(0, 2);
    setAmt(t);
    onChange({ name, qty, price: Number(t || 0) });
  }

  /** One more or one less at the same price each, so the amount follows. */
  function step(by: number) {
    const q = Math.min(99, Math.max(1, qty + by));
    const each = qty ? price / qty : 0;
    const next = round2(each * q);
    setQty(q);
    setAmt(shown(next));
    onChange({ name, qty: q, price: next });
  }

  const veil = useAnimatedStyle(() => ({ opacity: p.get() }));
  const rest = Math.max(insets.bottom, 12) + 4;
  const stage = useAnimatedStyle(() => ({ bottom: kb.get() }));
  // Over the keyboard the room for the home bar isn't needed, so it closes up.
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - p.get()) * 320 }],
    paddingBottom: Math.max(rest - kb.get(), 14),
  }));

  if (!mounted) return null;

  const stepBtn = (sign: 'minus' | 'plus', can: boolean, by: number, label: string) => (
    <Pressable
      onPress={() => step(by)}
      disabled={!can}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !can }}
      style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}>
      <Icon name={sign} size={17} strokeWidth={3} color={can ? colors.ink : colors.inkMuted} />
    </Pressable>
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={open ? 'box-none' : 'none'}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.veil, veil]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
      </Animated.View>
      <Animated.View style={[styles.stage, stage]} pointerEvents="box-none">
        <Animated.View
          accessibilityViewIsModal
          accessibilityLabel={fresh ? 'New item' : `Edit ${line?.name || 'item'}`}
          style={[styles.panel, slide]}>
          <View ref={head} collapsable={false} style={styles.head}>
            <Txt variant="eyebrow" color={colors.inkSoft}>
              {fresh ? 'NEW ITEM' : 'EDIT ITEM'}
            </Txt>
            <Pressable
              onPress={close}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Close"
              style={({ pressed }) => [styles.x, pressed && styles.pressed]}>
              <Icon name="close" size={17} strokeWidth={2.8} color={colors.inkSoft} />
            </Pressable>
          </View>
          <TextInput
            value={name}
            onChangeText={typeName}
            onFocus={() => setAt('name')}
            onBlur={() => setAt((a) => (a === 'name' ? null : a))}
            autoFocus={start === 'name'}
            placeholder="What was it?"
            placeholderTextColor={colors.inkHint}
            accessibilityLabel="Item name"
            maxLength={60}
            autoCapitalize="sentences"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => amtRef.current?.focus()}
            style={[styles.field, styles.name, at === 'name' && styles.on]}
          />
          <View style={styles.row}>
            <View style={styles.stepper}>
              {stepBtn('minus', qty > 1, -1, 'One less')}
              <Txt variant="bodyStrong" style={styles.stepN} accessibilityLabel={`${qty} of it`}>
                {qty}
              </Txt>
              {stepBtn('plus', qty < 99, 1, 'One more')}
            </View>
            <Pressable
              onPress={() => amtRef.current?.focus()}
              accessible={false}
              style={[styles.field, styles.amtBox, at === 'amt' && styles.on]}>
              <Txt variant="bodyStrong" color={colors.inkSoft}>
                ₹
              </Txt>
              <TextInput
                ref={amtRef}
                value={amt}
                onChangeText={typeAmt}
                onFocus={() => setAt('amt')}
                onBlur={() => setAt((a) => (a === 'amt' ? null : a))}
                autoFocus={start === 'amount'}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.inkHint}
                accessibilityLabel="Amount"
                maxLength={10}
                style={styles.amtInput}
              />
            </Pressable>
          </View>
          <View style={styles.foot}>
            <Pressable
              onPress={() => {
                Keyboard.dismiss();
                onDelete();
              }}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={`Delete ${name || 'this item'}`}
              style={({ pressed }) => [styles.del, pressed && styles.pressed]}>
              <Icon name="trash" size={18} strokeWidth={2.4} color={colors.outText} />
              <Txt variant="label" color={colors.outText} style={styles.delText}>
                Delete item
              </Txt>
            </Pressable>
            <BigButton label="Done" lime light height={44} onPress={close} style={styles.done} />
          </View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const FIELD_H = 46;
const PAD_TOP = 14;

const styles = StyleSheet.create({
  veil: { backgroundColor: colors.veilLight },
  stage: { position: 'absolute', top: 0, left: 0, right: 0, justifyContent: 'flex-end' },
  panel: {
    gap: 10,
    paddingTop: PAD_TOP,
    paddingHorizontal: 16,
    backgroundColor: colors.paper,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    boxShadow: softShadow.sheet,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 32,
  },
  x: {
    width: 36,
    height: 36,
    marginRight: -8,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { backgroundColor: colors.pressed },
  /** A field: a light grey box with a thin edge; the one being typed in turns white with an ink edge. */
  field: {
    height: FIELD_H,
    borderWidth: 1.5,
    borderColor: colors.chipEdge,
    borderRadius: 10,
    backgroundColor: colors.field,
  },
  on: { backgroundColor: colors.paper, borderColor: colors.line },
  name: {
    paddingHorizontal: 12,
    paddingVertical: 0,
    fontFamily: fonts.bodyHeavy,
    fontSize: 16,
    color: colors.ink,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepper: {
    height: FIELD_H,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: colors.chipEdge,
    borderRadius: 10,
    backgroundColor: colors.field,
  },
  stepBtn: {
    width: 34,
    height: 38,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepN: { minWidth: 22, textAlign: 'center' },
  amtBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12 },
  amtInput: {
    flex: 1,
    minWidth: 0,
    height: FIELD_H - 4,
    padding: 0,
    textAlign: 'right',
    fontFamily: fonts.bodyHeavy,
    fontSize: 17,
    color: colors.ink,
  },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  done: { flex: 0, minWidth: 108, paddingHorizontal: 24 },
  del: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    marginLeft: -6,
    paddingHorizontal: 6,
    borderRadius: 8,
  },
  delText: { fontSize: 15 },
});
