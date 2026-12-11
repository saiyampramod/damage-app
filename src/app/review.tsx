import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { CommonActions } from 'expo-router/react-navigation';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import { DashedLine } from '@/components/DashedLine';
import { Icon } from '@/components/Icon';
import { ItemSheet } from '@/components/receipt/ItemSheet';
import { ReadingScreen } from '@/components/receipt/ReadingScreen';
import { addOnTitle, type LineEdit } from '@/components/receipt/LineSheet';
import { BigButton, BottomBar, Frame } from '@/components/receipt/parts';
import { showToast } from '@/components/Toast';
import { Txt } from '@/components/Txt';
import { messageOf } from '@/data/api';
import { LIVE } from '@/data/mode';
import { groupById } from '@/data/quick';
import {
  emptyReceipt,
  grandTotal,
  linesTotal,
  newLine,
  ofItems,
  sampleRead,
  type AddOn,
  type Line,
  type Receipt,
} from '@/data/receipt';
import { addReceiptBill, billById, editReceipt, receiptOf, renameBill } from '@/data/store';
import { scanReceipt, type ScanProgress } from '@/data/sync';
import { inrExact, shortDate } from '@/lib/format';
import { colors, fonts, gutter, stroke } from '@/theme/tokens';

/** The order a printed bill shows them in: service, then any discount, then GST. */
const ADD_ON_ORDER: AddOn[] = ['service', 'discount', 'tax'];

const num = { fontVariant: ['tabular-nums' as const] };

/** Demo mode reads nothing, so the loading screen stays up this long before the example receipt. */
const DEMO_READ_MS = 2600;
/** Roughly how long the reader on the server takes, so the loading screen's percentage is paced to it. */
const LIVE_READ_MS = 6000;

/**
 * A value on a dotted line as wide as its words: it says the value can be changed. The line is laid
 * over the bottom, so only the words decide the width (a line sized by itself pushed the columns apart).
 */
function Dotted({
  align,
  on = false,
  capped = true,
  children,
}: {
  align: 'flex-start' | 'center' | 'flex-end';
  /** Being typed in: a pale lime wash and a solid line, as on "Check it options". */
  on?: boolean;
  /** Kept to its column's width (a long name ends in "…"). Off for a field: its width widens the column. */
  capped?: boolean;
  children: ReactNode;
}) {
  return (
    <View
      style={[styles.dotted, capped && styles.capped, { alignSelf: align }, on && styles.dottedOn]}>
      {children}
      {on ? (
        <View style={[styles.dots, styles.solid]} />
      ) : (
        <DashedLine kind="dotted" thickness={2} color={colors.inkMuted} style={styles.dots} />
      )}
    </View>
  );
}

/**
 * A field's spare points, so a digit is never clipped. The text sits at its right end and the spare
 * tucks out of sight on the left, so "₹117" reads as one and the dotted line starts at the digits.
 */
const SPARE = 4;

/** What was typed, as a number can be: digits and one point, two places after it at most. */
function cleanNum(text: string) {
  const t = text.replace(/[^0-9.]/g, '');
  const dot = t.indexOf('.');
  if (dot < 0) return t;
  const after = t.slice(dot + 1).replace(/\./g, '');
  return t.slice(0, dot + 1) + after.slice(0, 2);
}

/**
 * An amount as its ₹ field shows it, the same before and while it's typed in ("1011.19", "163.80",
 * no commas). If tapping it changed the text, the phone would drop the select-all, and what you
 * typed would land after the old number.
 */
const fieldAmt = (n: number) => inrExact(n).slice(1).replace(/,/g, '');

/** A number as it's shown in a field: rounded to `places`, no trailing zeros. */
const trimNum = (n: number, places: number) => String(Math.round(n * 10 ** places) / 10 ** places);

/**
 * A number field as wide as its text. Its width comes from a hidden copy of the text, measured,
 * because a field doesn't size itself to what's typed in it on every platform.
 */
function FitField({
  inputRef,
  value,
  label,
  onFocus,
  onChangeText,
  onBlur,
}: {
  inputRef: RefObject<TextInputInstance | null>;
  value: string;
  label: string;
  onFocus: () => void;
  onChangeText: (t: string) => void;
  onBlur: () => void;
}) {
  const [w, setW] = useState(0);
  return (
    <View style={styles.fit}>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.ghostBox}>
        <Txt
          style={[styles.fieldText, styles.numLine, styles.ghost]}
          onLayout={(e) => setW(e.nativeEvent.layout.width)}>
          {value || '0'}
        </Txt>
      </View>
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        onBlur={onBlur}
        keyboardType="decimal-pad"
        selectTextOnFocus
        placeholder="0"
        placeholderTextColor={colors.inkHint}
        accessibilityLabel={label}
        maxLength={9}
        style={[styles.fieldText, styles.field, { width: Math.ceil(w) + SPARE }]}
      />
    </View>
  );
}

type Typing = { k: AddOn; unit: '%' | '₹'; text: string };

/**
 * GST, a service charge or a discount as a line of the receipt (the founder, 5 Dec, from "Check it
 * options": "updateable in both places, % and amount"): its name, the % in the QTY column and the ₹
 * in the AMOUNT column, each typed straight on its dotted line. A % follows the items as they change;
 * a ₹ amount stays put. Nought is a line too ("0%", "₹0"), so adding one is just typing in it.
 */
function AddOnLine({
  k,
  pct,
  amount,
  typing,
  midW,
  amtW,
  onMidWidth,
  onAmtWidth,
  onStart,
  onType,
  onEnd,
}: {
  k: AddOn;
  pct: number;
  amount: number;
  /** What's being typed in this line right now, shown as typed rather than as worked out. */
  typing: Typing | null;
  midW: number;
  amtW: number;
  onMidWidth: (w: number) => void;
  onAmtWidth: (w: number) => void;
  onStart: (unit: '%' | '₹', from: string) => void;
  onType: (unit: '%' | '₹', text: string) => void;
  onEnd: (unit: '%' | '₹') => void;
}) {
  const pctRef = useRef<TextInputInstance>(null);
  const amtRef = useRef<TextInputInstance>(null);
  const title = addOnTitle(k);
  return (
    <View style={styles.sumRow}>
      <Txt variant="lead" numberOfLines={1} style={[styles.itemCol, styles.sumLabel]}>
        {title}
      </Txt>
      <Pressable
        onPress={() => pctRef.current?.focus()}
        accessible={false}
        style={[styles.qtyBox, styles.cell, { width: midW }]}>
        <Dotted align="center" capped={false} on={typing?.unit === '%'}>
          <View style={styles.inline} onLayout={(e) => onMidWidth(e.nativeEvent.layout.width)}>
            <FitField
              inputRef={pctRef}
              value={typing?.unit === '%' ? typing.text : trimNum(pct, 1)}
              label={`${title} percent`}
              onFocus={() => onStart('%', trimNum(pct, 1))}
              onChangeText={(t) => onType('%', t)}
              onBlur={() => onEnd('%')}
            />
            <Txt style={[styles.fieldText, styles.numLine]}>%</Txt>
          </View>
        </Dotted>
      </Pressable>
      <Pressable
        onPress={() => amtRef.current?.focus()}
        accessible={false}
        style={[styles.amtBox, styles.cell, { minWidth: amtW }]}>
        <Dotted align="flex-end" capped={false} on={typing?.unit === '₹'}>
          <View style={styles.inline} onLayout={(e) => onAmtWidth(e.nativeEvent.layout.width)}>
            <Txt style={[styles.fieldText, styles.numLine]}>{k === 'discount' ? '−₹' : '₹'}</Txt>
            <FitField
              inputRef={amtRef}
              value={typing?.unit === '₹' ? typing.text : fieldAmt(amount)}
              label={`${title} in rupees`}
              onFocus={() => onStart('₹', fieldAmt(amount))}
              onChangeText={(t) => onType('₹', t)}
              onBlur={() => onEnd('₹')}
            />
          </View>
        </Dotted>
      </Pressable>
    </View>
  );
}

/** Room kept for the bottom bar, which Android lifts over the keys with the screen. */
const BAR_ROOM = Platform.OS === 'android' ? 100 : 0;

/** Scrolls so a row of the receipt sits above `top` (a point on screen) and below the page's top. */
function keepRowInView(
  sv: ScrollViewInstance | null,
  row: ViewInstance | undefined,
  contentY: number,
  top: number,
) {
  if (!sv || !row) return;
  row.measureInWindow((_x, y, _w, h) => {
    sv.measureInWindow((_sx, svTop) => {
      const over = y + h - (top - 12);
      const under = svTop + 8 - y;
      if (over <= 0 && under <= 0) return;
      const now = contentY - (y - svTop);
      sv.scrollTo({ y: Math.max(0, now + (over > 0 ? over : -under)), animated: true });
    });
  });
}

/**
 * One item in a bill's columns, ITEM | QTY | AMOUNT (the founder's rule, 20 Nov: "always"), on one
 * line, each value on a dotted line; a long name ends in "…" (the founder, 5 Dec, from "Check it
 * options"; "₹180 each" under a line went: "let's lose this"). Picked out in grey while its sheet is open.
 * Every line's columns are as wide as the widest QTY or % (`midW`) and the widest amount (`amtW`),
 * so the columns stay straight and nothing wraps or sticks out.
 */
function ItemRow({
  line,
  picked,
  midW,
  amtW,
  onAmtWidth,
  onPress,
}: {
  line: Line;
  picked: boolean;
  midW: number;
  amtW: number;
  onAmtWidth: (w: number) => void;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Change ${line.name || 'new item'}, ${line.qty}, ${inrExact(line.price)}`}
      style={({ pressed }) => [styles.row, (pressed || picked) && styles.picked]}>
      <View style={styles.itemCol}>
        <Dotted align="flex-start">
          <Txt
            variant="bodyStrong"
            numberOfLines={1}
            color={line.name ? colors.ink : colors.inkHint}
            style={styles.itemName}>
            {line.name || 'New item'}
          </Txt>
        </Dotted>
      </View>
      <View style={[styles.qtyBox, { width: midW }]}>
        <Dotted align="center">
          <Txt variant="bodyStrong" style={num}>
            {line.qty}
          </Txt>
        </Dotted>
      </View>
      <View style={[styles.amtBox, { minWidth: amtW }]}>
        <Dotted align="flex-end">
          <Txt
            variant="bodyStrong"
            numberOfLines={1}
            onLayout={(e) => onAmtWidth(e.nativeEvent.layout.width)}
            style={num}>
            {inrExact(line.price)}
          </Txt>
        </Dotted>
      </View>
    </Pressable>
  );
}

/** The amount column's least width; it widens to the widest amount. */
const AMT_W = 84;
/** The middle column (QTY, and the % of an add-on): its least width; it widens to the widest. */
const MID_W = 54;
/** The space between the middle column and the amounts. */
const COL_GAP = 8;

/** Letters for the receipt's code: no 0/O or 1/I to mix up. */
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * The end of the receipt (the founder's pick, 5 Dec, "Barcode" on "Check it options"; it was a torn
 * zigzag edge): a small barcode under the total and the receipt's code with the date. The bars are
 * drawn from the code, so each receipt's are its own. Decoration: nothing reads it.
 */
function Barcode({ code }: { code: string }) {
  let seed = 7;
  for (const ch of code) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bars: [number, number][] = [];
  let x = 0;
  while (x < 300) {
    const w = next() < 0.5 ? 2 : next() < 0.7 ? 3 : 5;
    bars.push([x, w]);
    x += w + (next() < 0.5 ? 2 : 4);
  }
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.barcode}>
      <Svg width="100%" height={34} viewBox="0 0 300 34" preserveAspectRatio="none">
        {bars.map(([x, w]) => (
          <Rect key={x} x={x} y={0} width={w} height={34} fill={colors.ink} />
        ))}
      </Svg>
      <Txt variant="eyebrow" color={colors.inkSoft} style={styles.code}>
        {`${code} · ${shortDate().toUpperCase()}`}
      </Txt>
    </View>
  );
}

/**
 * Check it: what came off the receipt, to fix before the bill is made. Item, qty and amount in
 * columns (the founder's order, always); tap any line to change it. The subtotal, then GST, service and
 * discount as the receipt showed them, with a clear button to add any that weren't on it (as an
 * amount or a percentage). Create bill opens the bill and asks who's in.
 */
export default function ReviewScreen() {
  const { manual, group, photo, hold, edit } = useLocalSearchParams<{
    manual?: string;
    group?: string;
    photo?: string;
    /**
     * Edit bill (the ⋯ on the tagging screen, the founder, 9 Dec): this bill's name and receipt to
     * change, then Save. Who had what and who paid stay with their lines.
     */
    edit?: string;
    /** Keeps the loading screen up, to look at it (screenshots and the founder's review). */
    hold?: string;
  }>();
  const navigation = useNavigation();
  const typing = manual === '1';
  // Live mode reads the photo on the server; demo mode shows the example receipt.
  const reading = LIVE && !typing && !!photo;
  const target = group ? groupById(group) : undefined;
  const editing = edit ? billById(edit) : undefined;
  const [start] = useState(() => {
    const was = editing ? receiptOf(editing.id) : undefined;
    if (editing && was)
      return {
        name: editing.name,
        receipt: { ...was, lines: was.lines.map((l) => ({ ...l, tags: { ...l.tags } })), rates: { ...was.rates } },
      };
    return typing || LIVE ? { name: '', receipt: emptyReceipt() } : sampleRead();
  });
  const [name, setName] = useState(start.name);
  const [focus, setFocus] = useState(false);
  const [lines, setLines] = useState<Line[]>(start.receipt.lines);
  const [fixed, setFixed] = useState<Record<AddOn, number>>({
    tax: start.receipt.tax,
    service: start.receipt.service,
    discount: start.receipt.discount,
  });
  const [rates, setRates] = useState<Partial<Record<AddOn, number>>>(start.receipt.rates ?? {});
  const [scanning, setScanning] = useState(reading);
  const [scanId, setScanId] = useState<string>();
  /** A line's small sheet is open. */
  const [open, setOpen] = useState(false);
  /** The add-on % or ₹ being typed in, as typed. */
  const [draft, setDraft] = useState<Typing | null>(null);
  /** The keyboard is up (so the room under the receipt stays while you move between fields). */
  const [keysUp, setKeysUp] = useState(false);
  const [lineId, setLineId] = useState<string>();
  const [nonce, setNonce] = useState(0);
  /** How the line's sheet opens: a new line says so, and starts on its name. */
  const [how, setHow] = useState<{ fresh: boolean; start: 'name' | 'amount' }>({
    fresh: false,
    start: 'amount',
  });
  const nameRef = useRef<TextInputInstance>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  /** Each line's row and where it sits in the receipt, to keep the one being changed in sight. */
  const rowRefs = useRef(new Map<string, ViewInstance>());
  const rowY = useRef(new Map<string, number>());
  const receiptY = useRef(0);
  const sumRefs = useRef(new Map<AddOn, ViewInstance>());
  const sumY = useRef(new Map<AddOn, number>());
  /** The widest amount, and the widest QTY or %, so far: every line's columns take them. */
  const [amtW, setAmtW] = useState(AMT_W);
  const fitAmt = (w: number) => setAmtW((a) => (w > a ? Math.ceil(w) : a));
  const [midW, setMidW] = useState(MID_W);
  const fitMid = (w: number) => setMidW((a) => (w > a ? Math.ceil(w) : a));
  const [code] = useState(() => {
    const pick = () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    return `DMG-${pick()}${pick()}${pick()}${pick()}`;
  });
  const { height: screenH } = useWindowDimensions();

  // After a snap, the loading screen (`receipt/ReadingScreen`) is up while the photo is read: in
  // live mode until the reader answers, in demo mode for a moment so it shows at all.
  const [demoWait, setDemoWait] = useState(!LIVE && !typing && !!photo);
  useEffect(() => {
    if (!demoWait || hold) return;
    const id = setTimeout(() => setDemoWait(false), DEMO_READ_MS);
    return () => clearTimeout(id);
  }, [demoWait, hold]);
  const working = !!hold || scanning || demoWait;
  // How far the reader has got, for the loading screen: the server's own progress in live mode;
  // in demo mode the example receipt's lines "found" one by one, then the totals and the check.
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  useEffect(() => {
    if (LIVE || typing || !photo) return;
    const names = start.receipt.lines.map((l) => l.name);
    const steps: ScanProgress[] = [
      ...names.map((_, i): ScanProgress => ({ stage: 'reading', items: names.slice(0, i + 1) })),
      { stage: 'totals', items: names },
      { stage: 'checking', items: names },
    ];
    const gap = DEMO_READ_MS / (steps.length + 1);
    setProgress({ stage: 'reading', items: [] });
    const ids = steps.map((p, i) => setTimeout(() => setProgress(p), gap * (i + 1)));
    return () => ids.forEach(clearTimeout);
  }, [typing, photo, start]);
  // The screen stays up past the work, long enough to show 100%, then goes.
  const [shown, setShown] = useState(working);
  useEffect(() => {
    if (working) setShown(true);
  }, [working]);

  // Demo mode: a photo comes back as the example receipt. Say so, once it's "read".
  useEffect(() => {
    if (!typing && !editing && !LIVE && !shown) showToast('Reading receipts is coming next. These lines are an example.');
  }, [typing, editing, shown]);

  // Live mode: the reader on the server fills Check it from the photo.
  useEffect(() => {
    if (!reading || !photo) return;
    let on = true;
    scanReceipt(photo, (p) => on && setProgress(p))
      .then((got) => {
        if (!on) return;
        const r = got.receipt;
        setScanId(got.scanId);
        setName((n) => n || got.name);
        setLines(r.lines);
        setFixed({ tax: r.tax, service: r.service, discount: r.discount });
        setRates(r.rates ?? {});
        if (!r.lines.length) showToast('Couldn’t find any items on it. Add them here.');
      })
      .catch((e) => {
        // The server's words already say what to do ("enter the items by hand").
        if (on) showToast(messageOf(e));
      })
      .finally(() => {
        if (on) setScanning(false);
      });
    return () => {
      on = false;
    };
  }, [reading, photo]);

  useEffect(() => {
    const up = Keyboard.addListener('keyboardDidShow', () => setKeysUp(true));
    const down = Keyboard.addListener('keyboardDidHide', () => setKeysUp(false));
    return () => {
      up.remove();
      down.remove();
    };
  }, []);

  // Typing in GST, service or discount: keep that line above the keys once they're up.
  const liftKey = draft?.k ?? null;
  useEffect(() => {
    if (!liftKey) return;
    const lift = (keysTop: number) =>
      keepRowInView(
        scrollRef.current,
        sumRefs.current.get(liftKey),
        receiptY.current + (sumY.current.get(liftKey) ?? 0),
        keysTop - BAR_ROOM,
      );
    // Already up (moving from one field to the next): lift now. The web has no keyboard to ask.
    const now = Platform.OS === 'web' ? undefined : Keyboard.metrics();
    if (now) lift(now.screenY);
    const sub = Keyboard.addListener('keyboardDidShow', (e) => lift(e.endCoordinates.screenY));
    return () => sub.remove();
  }, [liftKey]);

  const line = lines.find((l) => l.id === lineId);
  const items = linesTotal({ lines });
  // A percentage follows the items as they change; a fixed amount stays put.
  const amountOf = (k: AddOn) => {
    const rate = rates[k];
    return rate !== undefined ? ofItems({ lines }, rate) : fixed[k];
  };
  const receipt: Receipt = {
    lines,
    tax: amountOf('tax'),
    service: amountOf('service'),
    discount: amountOf('discount'),
    rates,
    paid: {},
  };
  const total = grandTotal(receipt);
  /** An add-on as a percentage of the items: its rate, or what its amount comes to. */
  const pctOf = (k: AddOn) => rates[k] ?? (items ? (amountOf(k) / items) * 100 : 0);
  const meta = [
    shortDate(editing ? new Date(editing.date) : undefined),
    `${lines.length} ${lines.length === 1 ? 'item' : 'items'}`,
    ...(target ? [`into ${target.name}`] : []),
  ].join(' · ');

  function show(id: string, start: 'name' | 'amount' = 'amount', fresh = false) {
    setLineId(id);
    setHow({ fresh, start });
    setNonce((n) => n + 1);
    setOpen(true);
  }
  const close = () => setOpen(false);

  /** A new, empty line at the end, its sheet open on the name. */
  function addLine() {
    const l = newLine('', 1, 0);
    setLines((ls) => [...ls, l]);
    show(l.id, 'name', true);
  }

  /** What's typed in the sheet goes straight onto the line: there's no Save. */
  function changeLine(e: LineEdit) {
    setLines((ls) => ls.map((l) => (l.id === lineId ? { ...l, ...e } : l)));
  }

  /** Done with a line: a new one left empty goes, and names lose stray spaces. */
  function closeLine() {
    close();
    setLines((ls) =>
      ls.flatMap((l) =>
        l.id !== lineId ? [l] : !l.name.trim() && !l.price ? [] : [{ ...l, name: l.name.trim() }],
      ),
    );
  }

  function deleteLine() {
    if (!line) return;
    const before = lines;
    close();
    setLines(lines.filter((l) => l.id !== line.id));
    if (line.name.trim() || line.price) {
      showToast(`Removed ${line.name.trim() || 'the item'}`, { undo: () => setLines(before) });
    }
  }

  /** Keeps the line being changed in sight, above the sheet's top edge (`top`, on screen). */
  function keepInView(top: number) {
    if (!lineId) return;
    const y = receiptY.current + (rowY.current.get(lineId) ?? 0);
    keepRowInView(scrollRef.current, rowRefs.current.get(lineId), y, top);
  }

  /** Starts typing in an add-on's % or ₹, from what it shows (nought starts empty). */
  function startAddOn(k: AddOn, unit: '%' | '₹', from: string) {
    setDraft({ k, unit, text: Number(from) ? from : '' });
  }

  /** A % sets a rate that follows the items; a ₹ amount stays put. Nought takes it off. */
  function typeAddOn(k: AddOn, unit: '%' | '₹', text: string) {
    const t = cleanNum(text);
    setDraft({ k, unit, text: t });
    const v = Number(t || 0);
    setFixed((f) => ({ ...f, [k]: unit === '₹' ? v : 0 }));
    setRates((r) => {
      const next = { ...r };
      if (unit === '%' && v > 0) next[k] = v;
      else delete next[k];
      return next;
    });
  }

  /** Done typing in one: over 100%, or a discount bigger than the items, is brought back. */
  function endAddOn(k: AddOn, unit: '%' | '₹') {
    setDraft((t) => (t && t.k === k && t.unit === unit ? null : t));
    const rate = rates[k];
    if (rate !== undefined && rate > 100) {
      setRates((r) => ({ ...r, [k]: 100 }));
      showToast('That’s more than 100%');
    } else if (k === 'discount' && amountOf('discount') > items) {
      setRates((r) => {
        const next = { ...r };
        delete next.discount;
        return next;
      });
      setFixed((f) => ({ ...f, discount: items }));
      showToast('That’s more than the items');
    }
  }

  /** Everything Create bill and Save need: items, each named, a bill name, add-ons that make sense. */
  function ready(): boolean {
    if (scanning) return false;
    if (!lines.length) {
      addLine();
      return false;
    }
    const nameless = lines.find((l) => !l.name.trim());
    if (nameless) {
      show(nameless.id, 'name');
      showToast('Give it a name');
      return false;
    }
    if (!name.trim()) {
      nameRef.current?.focus();
      showToast('Give the bill a name');
      return false;
    }
    // Leaving a field brings these back too, but Create bill can be tapped with the field still open.
    const over = ADD_ON_ORDER.find((k) => (rates[k] ?? 0) > 100);
    if (over) {
      showToast(`${addOnTitle(over)} can’t be more than 100%`);
      return false;
    }
    if (amountOf('discount') > items) {
      showToast('The discount is more than the items');
      return false;
    }
    return true;
  }

  /** Edit bill: the new name and receipt onto the bill (its tags and who paid kept), then back to it. */
  function save() {
    if (!editing || !ready()) return;
    renameBill(editing, name);
    editReceipt(editing, (r) => {
      r.lines = receipt.lines;
      r.tax = receipt.tax;
      r.service = receipt.service;
      r.discount = receipt.discount;
      r.rates = receipt.rates;
    });
    router.back();
    showToast('Bill saved');
  }

  function create() {
    if (!ready()) return;
    const id = addReceiptBill(
      name.trim(),
      { ...receipt, lines: lines.map((l) => ({ ...l, tags: {} })) },
      target?.id,
      scanId,
    );
    // Straight from here to the new bill, Home never showing (the founder, 21 Nov: "why does the home
    // page come after I click create bill"). iOS closes a stack of full-screen pop-ups (+ screen, camera,
    // this one) by sliding the lowest one down, and only once Home is back on screen can the bill go
    // on top, so Home showed for the length of the slide. So: first the pop-ups lose their slide
    // (`quiet`, read by `_layout`), then, a moment later once that has reached the screen, one reset
    // swaps them all for the bill over Home, which appears without sliding in either (`new`).
    // Without Home underneath (a link straight here), as before.
    const state = navigation.getState();
    const home = state?.routes.find((r) => r.name === '(tabs)');
    if (state && home) {
      for (const r of state.routes) {
        if (r.key !== home.key) navigation.dispatch({ ...CommonActions.setParams({ quiet: '1' }), source: r.key });
      }
      setTimeout(
        () =>
          navigation.dispatch(
            CommonActions.reset({
              ...state,
              index: 1,
              routes: [home, { name: 'bill/[id]', params: { id, invite: '1', new: '1' } }],
            }),
          ),
        60,
      );
    } else {
      router.dismissAll();
      router.push({ pathname: '/bill/[id]', params: { id, invite: '1' } });
    }
  }

  const label = editing
    ? !lines.length
      ? 'Add an item'
      : !name.trim()
        ? 'Name the bill'
        : 'Save'
    : scanning
    ? 'Reading…'
    : !lines.length
      ? 'Add an item'
      : !name.trim()
        ? 'Name the bill'
        : 'Create bill';

  return (
    <Frame
      title={editing ? 'Edit bill' : 'Check it'}
      scrollRef={scrollRef}
      bar={
        <BottomBar>
          <BigButton
            label={editing ? 'Cancel' : typing ? 'Scan instead' : 'Retake'}
            height={54}
            onPress={() => router.back()}
          />
          <BigButton label={label} lime height={54} onPress={editing ? save : create} />
        </BottomBar>
      }
      overlay={
        <>
          <ItemSheet
            key={`line${nonce}`}
            open={open}
            line={line}
            fresh={how.fresh}
            start={how.start}
            onChange={changeLine}
            onDelete={deleteLine}
            onClose={closeLine}
            onTop={keepInView}
          />
          {shown ? (
            <ReadingScreen
              done={!working}
              expectMs={LIVE ? LIVE_READ_MS : DEMO_READ_MS}
              onDone={() => setShown(false)}
              progress={progress}
            />
          ) : null}
        </>
      }>
      <View style={[styles.name, focus && { borderBottomColor: colors.line }]}>
        <TextInput
          ref={nameRef}
          value={name}
          onChangeText={setName}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          placeholder="Name the bill"
          placeholderTextColor={colors.inkMuted}
          maxLength={60}
          autoCapitalize="words"
          returnKeyType="done"
          accessibilityLabel="Bill name"
          style={styles.nameInput}
        />
        <Icon name="pen" size={18} color={colors.inkHint} />
      </View>
      <Txt variant="label" color={colors.inkHint} style={styles.meta}>
        {meta}
      </Txt>

      <View
        style={styles.receipt}
        onLayout={(e) => {
          receiptY.current = e.nativeEvent.layout.y;
        }}>
        <View style={styles.head} accessibilityElementsHidden importantForAccessibility="no">
          <Txt variant="eyebrow" color={colors.inkHint} style={styles.itemCol}>
            ITEM
          </Txt>
          <Txt variant="eyebrow" color={colors.inkHint} style={[styles.qtyCol, { width: midW }]}>
            QTY
          </Txt>
          <Txt
            variant="eyebrow"
            color={colors.inkHint}
            style={[styles.amtCol, { minWidth: amtW }, styles.amt]}>
            AMOUNT
          </Txt>
        </View>
        <DashedLine thickness={stroke.s} style={styles.rule} />
        {scanning ? (
          <Txt variant="label" color={colors.inkHint} accessibilityLiveRegion="polite" style={[styles.hint, { marginVertical: 10 }]}>
            Reading the receipt…
          </Txt>
        ) : null}
        {lines.map((l) => (
          <View
            key={l.id}
            collapsable={false}
            ref={(r) => {
              if (r) rowRefs.current.set(l.id, r);
              else rowRefs.current.delete(l.id);
            }}
            onLayout={(e) => {
              rowY.current.set(l.id, e.nativeEvent.layout.y);
            }}>
            <ItemRow
              line={l}
              picked={open && lineId === l.id}
              midW={midW}
              amtW={amtW}
              onAmtWidth={fitAmt}
              onPress={() => show(l.id)}
            />
          </View>
        ))}
        <Pressable
          onPress={addLine}
          accessibilityRole="button"
          style={({ pressed }) => [styles.add, pressed && styles.pressed]}>
          <Icon name="plus" size={16} strokeWidth={2.8} color={colors.ink} />
          <Txt variant="label">Add an item</Txt>
        </Pressable>
        <Txt variant="small" color={colors.inkHint} style={styles.hint}>
          Tap any line to change it.
        </Txt>

        <DashedLine thickness={stroke.s} style={styles.rule} />
        <View style={styles.sumRow}>
          <Txt variant="lead" style={[styles.itemCol, styles.sumLabel]}>
            Subtotal
          </Txt>
          <View style={[styles.qtyBox, { width: midW }]} />
          <View style={[styles.amtBox, { minWidth: amtW }]}>
            <Txt
              variant="bodyStrong"
              numberOfLines={1}
              onLayout={(e) => fitAmt(e.nativeEvent.layout.width)}
              style={[num, styles.plain]}>
              {inrExact(items)}
            </Txt>
          </View>
        </View>
        {ADD_ON_ORDER.map((k) => (
          <View
            key={k}
            collapsable={false}
            ref={(r) => {
              if (r) sumRefs.current.set(k, r);
              else sumRefs.current.delete(k);
            }}
            onLayout={(e) => {
              sumY.current.set(k, e.nativeEvent.layout.y);
            }}>
            <AddOnLine
              k={k}
              pct={pctOf(k)}
              amount={amountOf(k)}
              typing={draft?.k === k ? draft : null}
              midW={midW}
              amtW={amtW}
              onMidWidth={fitMid}
              onAmtWidth={fitAmt}
              onStart={(unit, from) => startAddOn(k, unit, from)}
              onType={(unit, text) => typeAddOn(k, unit, text)}
              onEnd={(unit) => endAddOn(k, unit)}
            />
          </View>
        ))}

        <DashedLine thickness={stroke.s} style={styles.rule} />
        <View style={styles.total}>
          <Txt variant="bodyStrong" style={{ fontSize: 17 }}>
            Total
          </Txt>
          <Txt style={[styles.totalAmount, num]}>{inrExact(total)}</Txt>
        </View>
        <Barcode code={code} />
      </View>
      {/* Room to lift the last lines clear of the sheet and the keys while something's typed in. */}
      {open || draft || keysUp ? <View style={{ height: screenH * 0.5 }} /> : null}
    </Frame>
  );
}

const styles = StyleSheet.create({
  name: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: gutter,
    borderBottomWidth: stroke.s,
    borderBottomColor: 'transparent',
  },
  nameInput: {
    flex: 1,
    minWidth: 0,
    height: 48,
    padding: 0,
    fontFamily: fonts.display,
    fontSize: 28,
    color: colors.ink,
  },
  meta: { marginTop: 2, marginHorizontal: gutter, fontFamily: fonts.bodyBold, fontSize: 13 },
  receipt: {
    marginTop: 14,
    marginHorizontal: gutter,
    paddingTop: 12,
    paddingHorizontal: 14,
    paddingBottom: 4,
    backgroundColor: colors.paper,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: 18,
  },
  head: { flexDirection: 'row', alignItems: 'center', paddingBottom: 6 },
  /** Three columns on every row, ITEM | QTY | AMOUNT (the founder's order, always). */
  qtyCol: { width: MID_W, textAlign: 'center' },
  itemCol: { flex: 1, minWidth: 0, paddingRight: 8 },
  amtCol: { minWidth: AMT_W, marginLeft: COL_GAP },
  qtyBox: { alignItems: 'center' },
  /** Always a gap before the amount, so a wide % and a wide amount never run together. */
  amtBox: { alignItems: 'flex-end', marginLeft: COL_GAP },
  dotted: { paddingBottom: 4 },
  capped: { maxWidth: '100%' },
  dottedOn: { backgroundColor: colors.highlightSoft },
  dots: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  solid: { height: 2, backgroundColor: colors.line },
  /** A % or ₹ cell: the whole cell is the place to tap, not just the number. */
  cell: { minHeight: 44, justifyContent: 'center' },
  inline: { flexDirection: 'row', alignItems: 'center' },
  fit: { overflow: 'hidden' },
  /** Where a field's hidden copy is measured: wide enough for any number, and never seen. */
  ghostBox: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 300,
    height: 0,
    overflow: 'hidden',
    opacity: 0,
  },
  ghost: { alignSelf: 'flex-start' },
  fieldText: { fontFamily: fonts.bodyHeavy, fontSize: 18, color: colors.ink },
  numLine: { lineHeight: 24 },
  field: { height: 26, padding: 0, textAlign: 'right', marginLeft: -SPARE },
  /** The subtotal sits on the same line as the dotted values, with no line under it. */
  plain: { paddingBottom: 4 },
  sumLabel: { fontSize: 17, lineHeight: 22 },
  amt: { textAlign: 'right' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingVertical: 11,
    marginHorizontal: -6,
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  picked: { backgroundColor: colors.pressed },
  pressed: { backgroundColor: colors.pressed },
  itemName: { fontFamily: fonts.bodyBold },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    marginHorizontal: -6,
    paddingHorizontal: 6,
    borderRadius: 8,
  },
  hint: { marginTop: -2, marginBottom: 8 },
  rule: { marginHorizontal: -14, marginTop: 4, marginBottom: 4 },
  /** Subtotal, GST, service and discount: the same three columns as the items. */
  sumRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  total: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    paddingBottom: 10,
  },
  totalAmount: { fontFamily: fonts.display, fontSize: 30, lineHeight: 40 },
  barcode: { marginTop: 6 },
  code: { marginTop: 4, paddingBottom: 8, textAlign: 'center', letterSpacing: 1.7 },
});
