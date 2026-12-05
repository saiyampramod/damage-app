/**
 * The pay bar and the pay card (the founder, 20 Nov: "make this simple… easy on the eye and a
 * simple payment style… the highlight here would be the option to pay"; the design is the "Simple Pay
 * Pop-up" artifact). One pay card everywhere you pay or collect: a bill's Settle up, Settle up with a
 * person, and every Pay button that leads there.
 *
 * - The round button: Damage's lime button made round, bottom centre (Pay / Collect). Tap it and it
 *   shrinks away while the pop-up fades in over 420ms, rising 48px (closing: 240ms back, then gone).
 * - THE CARDS: one per person you settle with, the full height above the faces, in a paging row you
 *   swipe. THE FACES sit under a white ring that stays put and are driven by the cards' own scroll
 *   (the founder, 14 Nov: "the slide and swipe speed need to match"): one face's width for every
 *   card, natively, so they never drift apart; each face shrinks and drops the further its card is
 *   from the one in view. Drag the faces and the cards follow your finger; tap one and both go.
 * - A CARD is quiet: their face, name and the bill; "You owe Riya" and the amount, big; then one big
 *   button. No picture on top any more (the founder, 21 Nov: "remove the animation on top").
 *   - You owe: the ways to pay as a row of circles above the amount (GPay, PhonePe, Paytm, Any UPI;
 *     an outline each, the picked one lime, remembered while the app is open, `lib/pay` `setUpiApp`),
 *     then Pay ₹671, which opens the picked one, and under it their UPI ID on a pill in their colour,
 *     tap to copy (his call, 21 Nov; it replaced "Opens GPay · Change", Copy / Show QR and "Paid
 *     another way? Mark as paid"). No UPI ID yet: "+ Add Riya's UPI ID", which turns into a field
 *     right there (`saveUpiFor`, kept on this phone). The circles carry the apps' names, not their
 *     logos: their own logo files would have to come from each company. Back from the UPI app the
 *     card asks "Did ₹671 to Riya go through?": Not yet / Yes, paid.
 *   - They owe you: Remind Jay (the share sheet, `nudgeItems`) and "Jay paid me". No QR: you don't
 *     scan your own (the founder, 14 Nov).
 *   - Paid: the tick, "You paid Riya ₹671" / "Jay paid you ₹1,500", and Undo.
 */
import * as Clipboard from 'expo-clipboard';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  BackHandler,
  Easing,
  FlatList,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
  type ListRenderItemInfo,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { people } from '@/data/mock';
import { letterOf, nameOf } from '@/data/quick';
import { saveUpiFor, settle, unsettle, useStore, type Item } from '@/data/store';
import type { PersonId } from '@/data/types';
import { inr } from '@/lib/format';
import { UPI_APPS, UPI_ID, openUpi, setUpiApp, upiApp, upiAppName, type UpiApp } from '@/lib/pay';
import { avatarColor, colors, fonts, radius, shadow, stroke } from '@/theme/tokens';

import { Icon } from '../Icon';
import { showToast } from '../Toast';
import { Txt } from '../Txt';
import { nudgeItems } from '../v2/money';

import { buzz } from './parts';

/**
 * Someone you settle with: which way the money goes, how much (what's left, or what was paid once
 * it's done), and every payment it clears (one on a bill; all of them on Settle up with a person).
 */
export type Settler = {
  person: PersonId;
  way: 'owe' | 'owed';
  amount: number;
  done: boolean;
  items: Item[];
  /** Under their name on the card: the bill's name, or "3 bills". */
  what: string;
  /** Paid through a group's tally, not on this bill: the group's name. Shown as paid, with no Undo here. */
  via?: string;
};
export const kindOf = (s: Settler) => (s.done ? 'paid' : s.way);

// The faces row, as in the founder's quick-view prototype.
const SLOT = 82;
const FACE = 66;
const RING = 78;
const STRIP = SLOT + 18;
const SIDE = 16; // the cards' margin from the screen's edge
const GAP = 16; // between two cards
const OUT = Easing.out(Easing.cubic);
const WEB = Platform.OS === 'web';
const NATIVE = !WEB;
// The web has no snapToInterval: CSS snapping stands in.
const SNAP_X = WEB ? ({ scrollSnapType: 'x mandatory' } as unknown as ViewStyle) : undefined;
const SNAP_AT = WEB ? ({ scrollSnapAlign: 'center' } as unknown as ViewStyle) : undefined;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/* ---------- the round button ---------- */

export function RoundButton({ label, open, onPress }: { label: string; open: boolean; onPress: () => void }) {
  const insets = useSafeAreaInsets();
  const s = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (open)
      Animated.timing(s, {
        toValue: 0,
        duration: 200,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: NATIVE,
      }).start();
    else
      Animated.spring(s, {
        toValue: 1,
        damping: 12,
        stiffness: 200,
        delay: 120,
        useNativeDriver: NATIVE,
      }).start();
  }, [open, s]);
  return (
    <Animated.View
      style={[styles.fabWrap, { bottom: insets.bottom + 26, opacity: s, transform: [{ scale: s }] }]}
      pointerEvents={open ? 'none' : 'auto'}>
      <Pressable
        onPress={() => {
          buzz('tap');
          onPress();
        }}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [styles.fab, pressed && styles.pressed]}>
        <Txt variant="label" style={{ fontSize: 16 }}>
          {label}
        </Txt>
      </Pressable>
    </Animated.View>
  );
}

/**
 * The bar at the bottom of a Settle up (the founder, 21 Nov, from his screenshot): dark, floating,
 * the face, "YOU OWE RIYA" and the amount, and a lime Pay. It opens the pay card. Several people to
 * pay: their faces stacked, "YOU OWE 3 PEOPLE" and the total, and Pay opens the card on the first
 * (swipe the card for the next); the count drops as each is paid. Nothing to pay but money to come:
 * the same with "NETH OWES YOU" and Collect. Nothing open: no bar. It slips away while the card is up.
 */
export function PayBar({ list, open, onPress }: { list: Settler[]; open: boolean; onPress: () => void }) {
  const insets = useSafeAreaInsets();
  const a = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (open)
      Animated.timing(a, {
        toValue: 0,
        duration: 180,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: NATIVE,
      }).start();
    else Animated.spring(a, { toValue: 1, damping: 16, stiffness: 200, delay: 120, useNativeDriver: NATIVE }).start();
  }, [open, a]);
  const owe = list.filter((s) => kindOf(s) === 'owe');
  const rows = owe.length ? owe : list.filter((s) => kindOf(s) === 'owed');
  if (!rows.length) return null;
  const paying = owe.length > 0;
  const total = rows.reduce((t, s) => t + s.amount, 0);
  const who = rows.length === 1 ? nameOf(rows[0].person).toUpperCase() : `${rows.length} PEOPLE`;
  const words = paying ? `YOU OWE ${who}` : `${who} ${rows.length === 1 ? 'OWES' : 'OWE'} YOU`;
  const label = paying ? 'Pay' : 'Collect';
  return (
    <Animated.View
      style={[
        styles.barWrap,
        {
          bottom: insets.bottom + 14,
          opacity: a,
          transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }],
        },
      ]}
      pointerEvents={open ? 'none' : 'box-none'}>
      <Pressable
        onPress={() => {
          buzz('tap');
          onPress();
        }}
        accessibilityRole="button"
        accessibilityLabel={`${words} ${inr(total)}. ${label}`}
        style={({ pressed }) => [styles.bar, pressed && { opacity: 0.92 }]}>
        <View style={styles.barFaces}>
          {rows.slice(0, 3).map((s, i) => (
            <View
              key={s.person}
              style={[
                styles.barFace,
                { backgroundColor: avatarColor(s.person), marginLeft: i ? -16 : 0, zIndex: 3 - i },
              ]}>
              <Txt variant="label">{letterOf(s.person)}</Txt>
            </View>
          ))}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt variant="eyebrow" color={colors.onOwedSoft} numberOfLines={1}>
            {words}
          </Txt>
          <Txt variant="amount" color={colors.onAction} numberOfLines={1} style={{ fontSize: 22, lineHeight: 28 }}>
            {inr(total)}
          </Txt>
        </View>
        <View style={styles.barBtn}>
          <Txt variant="label" style={{ fontSize: 16 }}>
            {label}
          </Txt>
          <Icon name="arrow" size={17} strokeWidth={2.8} color={colors.ink} />
        </View>
      </Pressable>
    </Animated.View>
  );
}

/* ---------- the pop-up ---------- */

export function PayPopup({
  list,
  initialIndex,
  onIndex,
  onClose,
}: {
  list: Settler[];
  initialIndex: number;
  onIndex?: (i: number) => void;
  onClose: () => void;
}) {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  useStore();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const w = WEB ? Math.min(width, 480) : width;
  const cardW = w - SIDE * 2;
  const snap = cardW + GAP;
  const n = list.length;
  const start = clamp(initialIndex, 0, n - 1);

  const [index, setIndex] = useState(start);
  const [pagerH, setPagerH] = useState(0);
  // Per person: back from the UPI app ("Did it go through?"), the QR showing, the last Undo.
  const [asking, setAsking] = useState<Record<string, boolean>>({});
  const [undos, setUndos] = useState<Record<string, () => void>>({});
  // Bumped when a UPI ID is added, so the cards redraw with it.
  const [upiTick, setUpiTick] = useState(0);
  const [app, setApp] = useState<UpiApp>(upiApp());

  const current = useRef(start);
  const pager = useRef<FlatList<Settler>>(null);
  // The cards' scroll: the one position the faces follow, frame by frame.
  const x = useRef(new Animated.Value(start * snap)).current;
  const shown = useRef(new Animated.Value(0)).current;
  const pagerAt = useRef(start * snap);
  const stripDrag = useRef(false);
  // When a drag on the faces last ended: the face under the finger mustn't take it as a tap.
  const dragEnded = useRef(0);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const closing = useRef(false);
  const live = useRef({ snap, n });
  live.current = { snap, n };

  const later = (key: string, fn: () => void, ms: number) => {
    clearTimeout(timers.current[key]);
    timers.current[key] = setTimeout(fn, ms);
  };
  const cancel = (key: string) => clearTimeout(timers.current[key]);

  const land = (to: number) => {
    const i = clamp(to, 0, n - 1);
    if (i === current.current) return;
    current.current = i;
    setIndex(i);
    onIndex?.(i);
  };
  const go = (to: number) => {
    const i = clamp(to, 0, n - 1);
    land(i);
    pager.current?.scrollToOffset({ offset: i * snap, animated: true });
  };
  const settled = () => {
    if (!stripDrag.current) land(Math.round(pagerAt.current / snap));
  };
  const fns = useRef({ go, settled });
  fns.current = { go, settled };

  // The web snaps with CSS; a drag on the faces moves the cards by hand, so it's off meanwhile.
  const webSnap = (on: boolean) => {
    if (!WEB) return;
    const node = (
      pager.current as unknown as {
        getScrollableNode?: () => { style: { scrollSnapType: string } } | null;
      } | null
    )?.getScrollableNode?.();
    if (node) node.style.scrollSnapType = on ? 'x mandatory' : 'none';
  };
  const webSnapRef = useRef(webSnap);
  webSnapRef.current = webSnap;

  const onPagerScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { x } } }], {
        useNativeDriver: NATIVE,
        listener: (e: { nativeEvent: { contentOffset: { x: number } } }) => {
          pagerAt.current = e.nativeEvent.contentOffset.x;
          if (WEB) later('pagerWeb', () => fns.current.settled(), 120);
        },
      }),
    // The handler reads refs only.
    [x], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Drag the faces and the cards move with your finger: one face's width is one card.
  const pan = useMemo(() => {
    let from = 0;
    const at = (dx: number) => {
      const { snap: s, n: count } = live.current;
      return clamp(from - (dx * s) / SLOT, 0, (count - 1) * s);
    };
    const release = (dx: number, vx: number) => {
      stripDrag.current = false;
      dragEnded.current = Date.now();
      fns.current.go(Math.round(at(dx) / live.current.snap - (vx * 120) / SLOT));
      if (WEB) later('snapBack', () => webSnapRef.current(true), 520);
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderGrant: () => {
        from = pagerAt.current;
        stripDrag.current = true;
        cancel('snapBack');
        webSnapRef.current(false);
      },
      onPanResponderMove: (_, g) => pager.current?.scrollToOffset({ offset: at(g.dx), animated: false }),
      onPanResponderRelease: (_, g) => release(g.dx, g.vx),
      onPanResponderTerminate: (_, g) => release(g.dx, g.vx),
      onPanResponderTerminationRequest: () => false,
    });
    // Reads refs only.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The row of faces slides one face for every card.
  const shift = useMemo(
    () =>
      x.interpolate({
        inputRange: [0, snap],
        outputRange: [0, -SLOT],
        extrapolate: 'extend',
      }),
    [x, snap],
  );

  // Open.
  useEffect(() => {
    Animated.timing(shown, {
      toValue: 1,
      duration: 420,
      easing: OUT,
      useNativeDriver: NATIVE,
    }).start();
    const all = timers.current;
    return () => Object.values(all).forEach(clearTimeout);
  }, [shown]);
  // Keep the cards on the person when the size changes.
  useEffect(() => {
    pager.current?.scrollToOffset({
      offset: current.current * snap,
      animated: false,
    });
  }, [snap, pagerH]);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    Animated.timing(shown, {
      toValue: 0,
      duration: 240,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: NATIVE,
    }).start(() => onClose());
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);

  /* What the card's buttons do */
  const act: CardActs = {
    close,
    app,
    async pay(s) {
      const opened = await openUpi(s.person, s.amount, `Damage: ${s.what}`, app);
      if (!opened) {
        const upi = people[s.person]?.upi;
        showToast(`Pay ${nameOf(s.person)} ${inr(s.amount)}${upi ? ` on ${upi}` : ''}, then come back`);
      }
      setAsking((m) => ({ ...m, [s.person]: true }));
    },
    notYet: (s) => setAsking((m) => ({ ...m, [s.person]: false })),
    markPaid(s) {
      const back = settle(s.items.filter((i) => !i.transfer.done));
      setUndos((m) => ({ ...m, [s.person]: back }));
      setAsking((m) => ({ ...m, [s.person]: false }));
      buzz('done');
    },
    remind: (s) => void nudgeItems(s.items),
    undo(s) {
      const back = undos[s.person];
      if (back) back();
      else s.items.forEach((i) => i.transfer.done && unsettle(i));
      setUndos((m) => {
        const next = { ...m };
        delete next[s.person];
        return next;
      });
    },
    async copy(s) {
      const upi = people[s.person]?.upi;
      if (!upi) return;
      await Clipboard.setStringAsync(upi);
      showToast(`Copied ${upi}`);
    },
    addUpi(s, upi) {
      saveUpiFor(s.person, upi);
      setUpiTick((n) => n + 1);
      showToast(`Saved ${upi} for ${nameOf(s.person)}`);
    },
    choose(next) {
      setUpiApp(next);
      setApp(next);
    },
  };

  const renderCard = ({ item, index: i }: ListRenderItemInfo<Settler>) => (
    <View style={[{ width: cardW, height: pagerH, marginRight: GAP }, SNAP_AT]}>
      <Card s={item} width={cardW} height={pagerH} asking={!!asking[item.person] && !item.done} act={act} />
    </View>
  );

  return (
    <View style={[StyleSheet.absoluteFill, styles.layer]}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.veil, { opacity: shown }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
      </Animated.View>

      <Animated.View
        pointerEvents="box-none"
        style={[
          styles.root,
          {
            width: w,
            paddingTop: insets.top + 12,
            opacity: shown,
            transform: [
              {
                translateY: shown.interpolate({
                  inputRange: [0, 1],
                  outputRange: [48, 0],
                }),
              },
            ],
          },
        ]}>
        <View style={{ flex: 1 }} onLayout={(e) => setPagerH(Math.round(e.nativeEvent.layout.height))}>
          {pagerH > 0 ? (
            <Animated.FlatList
              ref={pager}
              data={list}
              keyExtractor={(s: Settler) => s.person}
              renderItem={renderCard}
              extraData={[index, asking, undos, app, upiTick]}
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={snap}
              decelerationRate="fast"
              disableIntervalMomentum
              contentContainerStyle={{
                paddingLeft: SIDE,
                paddingRight: SIDE - GAP,
              }}
              getItemLayout={(_: unknown, i: number) => ({
                length: snap,
                offset: snap * i,
                index: i,
              })}
              initialScrollIndex={start}
              initialNumToRender={3}
              windowSize={5}
              style={SNAP_X}
              scrollEventThrottle={16}
              onScroll={onPagerScroll}
              onScrollEndDrag={() => later('pagerDrag', () => fns.current.settled(), 140)}
              onMomentumScrollBegin={() => cancel('pagerDrag')}
              onMomentumScrollEnd={(e: { nativeEvent: { contentOffset: { x: number } } }) => {
                pagerAt.current = e.nativeEvent.contentOffset.x;
                fns.current.settled();
              }}
            />
          ) : null}
        </View>

        <View style={[styles.stripWrap, { paddingBottom: insets.bottom + 8 }]}>
          <View style={{ width: w, height: STRIP, overflow: 'hidden' }} {...pan.panHandlers}>
            <Animated.View style={[styles.row, { left: (w - SLOT) / 2, transform: [{ translateX: shift }] }]}>
              {list.map((s, i) => (
                <StripFace
                  key={s.person}
                  person={s.person}
                  i={i}
                  x={x}
                  snap={snap}
                  onPress={() => Date.now() - dragEnded.current > 350 && fns.current.go(i)}
                />
              ))}
            </Animated.View>
            <View pointerEvents="none" style={[styles.ring, { left: (w - RING) / 2, top: (STRIP - RING) / 2 }]} />
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

/** One face in the row: smaller and lower the further its card is from the one in view, straight off the cards' scroll. */
function StripFace({
  person,
  i,
  x,
  snap,
  onPress,
}: {
  person: PersonId;
  i: number;
  x: Animated.Value;
  snap: number;
  onPress: () => void;
}) {
  const { scale, translateY } = useMemo(() => {
    const at = [-3, -2, -1, 0, 1, 2, 3].map((k) => (i + k) * snap);
    return {
      scale: x.interpolate({
        inputRange: at,
        outputRange: [0.7, 0.78, 0.9, 1, 0.9, 0.78, 0.7],
        extrapolate: 'clamp',
      }),
      translateY: x.interpolate({
        inputRange: at,
        outputRange: [16, 16, 8, 0, 8, 16, 16],
        extrapolate: 'clamp',
      }),
    };
  }, [i, x, snap]);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={nameOf(person)} style={styles.slot}>
      <Animated.View
        style={[
          styles.face,
          {
            backgroundColor: avatarColor(person),
            transform: [{ translateY }, { scale }],
          },
        ]}>
        <Txt variant="amount" style={{ fontSize: 24, lineHeight: 30 }}>
          {letterOf(person)}
        </Txt>
      </Animated.View>
    </Pressable>
  );
}

/* ---------- one person's card ---------- */

type CardActs = {
  app: UpiApp;
  close: () => void;
  pay: (s: Settler) => void;
  notYet: (s: Settler) => void;
  markPaid: (s: Settler) => void;
  remind: (s: Settler) => void;
  undo: (s: Settler) => void;
  copy: (s: Settler) => void;
  addUpi: (s: Settler, upi: string) => void;
  choose: (app: UpiApp) => void;
};

function Card({
  s,
  width,
  height,
  asking,
  act,
}: {
  s: Settler;
  width: number;
  height: number;
  asking: boolean;
  act: CardActs;
}) {
  const [bodyH, setBodyH] = useState(0);
  // Adding their UPI ID when they haven't (the founder, 21 Nov).
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [bad, setBad] = useState(false);
  const kind = kindOf(s);
  const name = nameOf(s.person);
  const upi = people[s.person]?.upi;
  const via = upiAppName(act.app);
  // What fits between the name and the buttons: a short phone gets a smaller amount.
  const room = bodyH || height * 0.4;
  const big = room >= 210;
  const saveUpi = () => {
    const v = draft.trim();
    if (!UPI_ID.test(v)) return setBad(true);
    act.addUpi(s, v);
    setAdding(false);
  };

  let body: ReactNode;
  let acts: ReactNode;
  if (kind === 'owe' && asking) {
    body = (
      <>
        <Txt variant="eyebrow" color={colors.inkHint}>{`BACK FROM ${via.toUpperCase()}`}</Txt>
        <Txt variant="amount" style={styles.ask}>{`Did ${inr(s.amount)} to ${name} go through?`}</Txt>
      </>
    );
    acts = (
      <View style={styles.two}>
        <Big label="Not yet" onPress={() => act.notYet(s)} />
        <Big label="Yes, paid" lime onPress={() => act.markPaid(s)} />
      </View>
    );
  } else if (kind === 'owe') {
    // The founder, 21 Nov: no picture on top, the ways to pay as circles instead (pick one, then
    // Pay), and under Pay just their UPI ID on a pill in their colour with Copy. Nothing else.
    body = (
      <>
        <View style={styles.apps} accessibilityRole="radiogroup" accessibilityLabel="Pay with">
          {UPI_APPS.map((a) => {
            const on = a.key === act.app;
            return (
              <Pressable
                key={a.key}
                onPress={() => act.choose(a.key)}
                accessibilityRole="radio"
                accessibilityLabel={a.name}
                accessibilityState={{ checked: on }}
                style={({ pressed }) => [styles.app, on && styles.appOn, pressed && { opacity: 0.7 }]}>
                <Txt variant="label" numberOfLines={1} style={styles.appWord}>
                  {a.key === 'any' ? 'Any UPI' : a.name}
                </Txt>
              </Pressable>
            );
          })}
        </View>
        <Txt variant="eyebrow" color={colors.inkHint}>{`YOU OWE ${name.toUpperCase()}`}</Txt>
        <Txt variant="amountLarge" style={big ? styles.amount : styles.amountSmall}>
          {inr(s.amount)}
        </Txt>
      </>
    );
    acts = (
      <>
        <Big label={`Pay ${inr(s.amount)}`} icon="arrow" lime tall onPress={() => act.pay(s)} />
        {upi ? (
          <Pressable
            onPress={() => act.copy(s)}
            accessibilityRole="button"
            accessibilityLabel={`Copy ${upi}`}
            style={({ pressed }) => [
              styles.upiPill,
              { backgroundColor: avatarColor(s.person) },
              pressed && { opacity: 0.8 },
            ]}>
            <Txt variant="label" numberOfLines={1} style={styles.upiText}>
              {upi}
            </Txt>
            <Icon name="copy" size={17} strokeWidth={2.4} color={colors.ink} />
          </Pressable>
        ) : adding ? (
          <>
            <View style={[styles.upiPill, styles.upiEdit, { borderColor: avatarColor(s.person) }]}>
              <TextInput
                value={draft}
                onChangeText={(t) => {
                  setDraft(t);
                  if (bad) setBad(false);
                }}
                onSubmitEditing={saveUpi}
                placeholder="name@bank"
                placeholderTextColor={colors.inkHint}
                autoFocus
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                returnKeyType="done"
                accessibilityLabel={`${name}'s UPI ID`}
                style={styles.upiInput}
              />
              <Pressable
                onPress={saveUpi}
                accessibilityRole="button"
                accessibilityLabel="Save UPI ID"
                hitSlop={6}
                style={styles.upiSave}>
                <Icon name="check" size={16} strokeWidth={3} color={colors.ink} />
              </Pressable>
            </View>
            {bad ? (
              <Txt variant="rowSub" color={colors.outText} style={{ textAlign: 'center' }}>
                That doesn’t look like a UPI ID (name@bank)
              </Txt>
            ) : null}
          </>
        ) : (
          <Pressable
            onPress={() => setAdding(true)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.upiPill, styles.upiAdd, pressed && { opacity: 0.7 }]}>
            <Icon name="plus" size={16} strokeWidth={2.8} color={colors.ink} />
            <Txt variant="label">{`Add ${name}’s UPI ID`}</Txt>
          </Pressable>
        )}
      </>
    );
  } else if (kind === 'owed') {
    body = (
      <>
        <Txt variant="eyebrow" color={colors.inkHint}>{`${name.toUpperCase()} OWES YOU`}</Txt>
        <Txt variant="amountLarge" style={big ? styles.amount : styles.amountSmall}>
          {inr(s.amount)}
        </Txt>
      </>
    );
    acts = (
      <>
        <Big label={`Remind ${name}`} icon="bell" lime tall onPress={() => act.remind(s)} />
        <Big label={`${name} paid me`} onPress={() => act.markPaid(s)} />
      </>
    );
  } else {
    body = (
      <>
        <Tick />
        <Txt variant="amount" color={colors.inText} style={styles.paidWord}>
          Paid
        </Txt>
        <Txt variant="body" color={colors.inkHint}>
          {s.way === 'owe' ? `You paid ${name} ${inr(s.amount)}` : `${name} paid you ${inr(s.amount)}`}
          {s.via ? ` through ${s.via}` : ''}
        </Txt>
      </>
    );
    // Paid through the group: undoing it belongs to the group's Settle up, not this bill's.
    acts = s.via ? null : <Big label="Undo" onPress={() => act.undo(s)} />;
  }

  return (
    <View style={[styles.card, { width, height: height - 8 }]}>
      <View style={styles.top}>
        <View style={[styles.topFace, { backgroundColor: avatarColor(s.person) }]}>
          <Txt variant="lead">{letterOf(s.person)}</Txt>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt variant="card" numberOfLines={1}>
            {name}
          </Txt>
          <Txt variant="rowSub" color={colors.inkHint} numberOfLines={1}>
            {s.what}
          </Txt>
        </View>
        <Pressable
          onPress={act.close}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={6}
          style={styles.close}>
          <Icon name="close" size={16} strokeWidth={3} color={colors.ink} />
        </Pressable>
      </View>
      <View style={styles.body} onLayout={(e) => setBodyH(Math.round(e.nativeEvent.layout.height))}>
        {body}
      </View>
      <View style={styles.acts}>{acts}</View>
    </View>
  );
}

function Tick() {
  return (
    <View style={styles.tick}>
      <Icon name="check" size={34} strokeWidth={3} color={colors.inText} />
    </View>
  );
}

function Big({
  label,
  icon,
  lime,
  tall,
  onPress,
}: {
  label: string;
  icon?: 'arrow' | 'bell';
  lime?: boolean;
  tall?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.big, tall && styles.tall, lime && styles.lime, pressed && styles.pressed]}>
      {icon === 'bell' ? <Icon name="bell" size={18} strokeWidth={2.6} color={colors.ink} /> : null}
      <Txt variant="bodyStrong" style={{ fontSize: tall ? 18 : 16 }}>
        {label}
      </Txt>
      {icon === 'arrow' ? <Icon name="arrow" size={20} strokeWidth={2.8} color={colors.ink} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fabWrap: { position: 'absolute', alignSelf: 'center' },
  barWrap: { position: 'absolute', left: 16, right: 16 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingLeft: 10,
    paddingRight: 10,
    borderRadius: 22,
    backgroundColor: colors.action,
    boxShadow: shadow.m,
  },
  barFaces: { flexDirection: 'row' },
  barFace: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: stroke.s,
    borderColor: colors.action,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 18,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
  },
  fab: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: stroke.m,
    borderColor: colors.ink,
    backgroundColor: colors.brand,
    boxShadow: shadow.s,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    transform: [{ translateX: 3 }, { translateY: 3 }],
    boxShadow: 'none',
  },
  layer: { alignItems: 'center' },
  veil: { backgroundColor: colors.veil },
  root: { flex: 1 },
  card: {
    backgroundColor: colors.paper,
    borderWidth: stroke.l,
    borderColor: colors.ink,
    borderRadius: 28,
    boxShadow: shadow.m,
    overflow: 'hidden',
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingTop: 12,
  },
  topFace: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: stroke.s,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  close: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: stroke.m,
    borderColor: colors.ink,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    minHeight: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    gap: 2,
  },
  amount: { fontSize: 64, lineHeight: 72, letterSpacing: -1 },
  amountSmall: { fontSize: 44, lineHeight: 52 },
  ask: { fontSize: 28, lineHeight: 34, textAlign: 'center', marginTop: 4 },
  paidWord: { fontSize: 32, lineHeight: 38 },
  acts: { gap: 12, paddingHorizontal: 18, paddingBottom: 20 },
  two: { flexDirection: 'row', gap: 12 },
  big: {
    flexGrow: 1,
    flexBasis: 0,
    minHeight: 52,
    paddingHorizontal: 18,
    borderRadius: radius.pill,
    borderWidth: stroke.m,
    borderColor: colors.ink,
    backgroundColor: colors.paper,
    boxShadow: shadow.s,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  tall: { minHeight: 60 },
  lime: { backgroundColor: colors.brand },
  /** The ways to pay, as circles in line (21 Nov): an outline each, the picked one lime. */
  apps: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
    marginBottom: 26,
  },
  app: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: stroke.s,
    borderColor: colors.ink,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  appOn: { borderWidth: stroke.m, backgroundColor: colors.brand, boxShadow: shadow.xs },
  appWord: { fontSize: 11, lineHeight: 14, textAlign: 'center' },
  /** Their UPI ID on a pill in their colour, Copy at its end. */
  upiPill: {
    alignSelf: 'center',
    maxWidth: '100%',
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    borderRadius: radius.pill,
  },
  upiText: { flexShrink: 1, fontSize: 15 },
  upiAdd: { borderWidth: stroke.s, borderColor: colors.ink, borderStyle: 'dashed' },
  upiEdit: { alignSelf: 'stretch', borderWidth: stroke.m, backgroundColor: colors.paper, paddingRight: 6 },
  upiInput: { flex: 1, minWidth: 0, fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink, paddingVertical: 8 },
  upiSave: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  duoFace: {
    position: 'absolute',
    borderWidth: stroke.l,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coin: {
    borderWidth: stroke.m,
    borderColor: colors.ink,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seal: {
    borderWidth: stroke.m,
    borderColor: colors.ink,
    backgroundColor: colors.inText,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tick: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: stroke.l,
    borderColor: colors.inText,
    backgroundColor: colors.inWash,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  stripWrap: { paddingTop: 12 },
  row: { position: 'absolute', top: (STRIP - SLOT) / 2, flexDirection: 'row' },
  slot: {
    width: SLOT,
    height: SLOT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  face: {
    width: FACE,
    height: FACE,
    borderRadius: FACE / 2,
    borderWidth: stroke.m,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    width: RING,
    height: RING,
    borderRadius: RING / 2,
    borderWidth: 3,
    borderColor: colors.paper,
    boxShadow: `0px 0px 0px 2px ${colors.ink}`,
  },
});
