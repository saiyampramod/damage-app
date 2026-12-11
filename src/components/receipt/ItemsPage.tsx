/**
 * A bill made from a receipt, before the damage is revealed. Two tabs under its name, both open
 * at any time: Items (who's here with Add, which opens Who's in? and its Share link; the total; then each item with the faces of who
 * had it) and Who paid (add it at the start of the night or at the end, until it adds up to the
 * bill). The bar shows what's still missing; "What's the damage?" locks the bill and it opens
 * as Settle up, which is only ever about who owes whom.
 */
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';

import { ME } from '@/data/mock';
import { nameOf } from '@/data/quick';
import {
  evenAmong,
  grandTotal,
  had,
  leftOf,
  paidSoFar,
  paidUp,
  plus,
  shares,
  toTag,
  whoHad,
  without,
  withUnits,
  type Line,
  type Tags,
} from '@/data/receipt';
import {
  billById,
  canDeleteBill,
  editReceipt,
  receiptOf,
  revealDamage,
  setPaid,
  setWho,
  useStore,
} from '@/data/store';
import type { Bill, PersonId } from '@/data/types';
import { useUsuals, withYourUsual, type Usual } from '@/data/usuals';
import { inr } from '@/lib/format';
import { colors, fonts, gutter, radius, stroke } from '@/theme/tokens';

import { fitSize } from '../group/MiniPoster';
import { MoneyCoins } from '../group/MoneyCoins';
import { twoLines } from '../group/posterModel';

import { PeopleSticker } from '../ChatRow';
import { Icon } from '../Icon';
import { showToast } from '../Toast';
import { Txt } from '../Txt';

import { ActivitySheet, BillMenu } from './BillMenu';
import { DeleteBillSheet } from './DeleteBill';
import { SharePill } from './SharePill';
import { BillTabs } from './BillTabs';
import { TagBar } from './TagPop';
import { TotalLine } from './TotalLine';
import { MyShareSheet, NeedsTaggingSheet } from './InfoSheets';
import { ItemCard } from './ItemCard';
import { LineSheet, type LineEdit } from './LineSheet';
import {
  Card,
  Frame,
  GroupBadge,
  HeadButton,
  SplitBar,
} from './parts';
import { PaidSheet, PayerSheet } from './PaySheets';
import { SplitSheet, UnitsSheet } from './SplitSheet';
import { UsualsCard } from './UsualsCard';
import { WhoPopup, WhoSheet } from './WhoPopup';

type Step = 'items' | 'paid';
type Open = 'split' | 'units' | 'line' | 'needs' | 'mine' | 'payer' | 'paid' | 'who' | 'menu' | 'activity' | 'delete' | null;

/** One gap down the top of the page: name, total, tabs, then the first label under them. */
const GAP = 16;
/** Room for the coins to tumble (the founder, 9 Dec: "why are they straight… make it big"; at 60 tall
 * they lined up in a row). Near the group page's 158 × 120. */
const COINS_W = 150;
const COINS_H = 116;
/** The name's size: as big as fits on one line up to `NAME_MAX`; past `NAME_MIN` it takes two. */
const NAME_MAX = 40;
const NAME_MIN = 28;
/** The poster type's width per letter, for where it can't be measured (native). */
const POSTER_EM = 0.33;

/**
 * The bill's name in the group page's poster type (the founder, 9 Dec: "move it like the Don Julio
 * group"), but no bigger than the top needs (the same evening: "so much space is wasted in the
 * green, can we make that text smaller and move it up"): one line when it fits in the room left of
 * Who's here's coins, else two; the group it's in under it. It sits over the total (`TotalLine`
 * `lead`), the coins beside both.
 */
export function NameBlock({ bill }: { bill: Bill }) {
  'use no memo';
  const group = bill.groupId ? billById(bill.groupId) : undefined;
  const { width: screenW } = useWindowDimensions();
  const room = screenW - 40 - COINS_W - 12;
  const fit = (t: string) =>
    typeof document === 'undefined'
      ? Math.min(NAME_MAX, room / Math.max(1, t.length * POSTER_EM))
      : fitSize(t, NAME_MAX, room);
  const lines = fit(bill.name) >= NAME_MIN ? [bill.name] : twoLines(bill.name, (t) => t.length);
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={bill.name} style={styles.name}>
      {lines.map((line, i) => {
        const size = Math.floor(fit(line));
        return (
          <Txt
            key={i}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.4}
            style={[styles.nameLine, { fontSize: size, lineHeight: Math.round(size * 0.92) }]}>
            {line}
          </Txt>
        );
      })}
      {group ? <GroupBadge name={group.name} /> : null}
    </View>
  );
}

/**
 * WHO'S HERE as the group page's cluster of coins (`group/MoneyCoins`), on the right of the total
 * (the founder, 9 Dec: "I want the name tag to move where the gst is"; it sat beside the name, and
 * before that was a row of faces under the tabs): bigger the bigger their share so far. A button:
 * it opens Who's in? (add people, or make it part of a group), as Add did.
 */
function WhosHere({ bill, share, onPeople }: { bill: Bill; share: (id: PersonId) => number; onPeople: () => void }) {
  return (
    <MoneyCoins
      group={bill}
      width={COINS_W}
      height={COINS_H}
      onPress={onPeople}
      sizeBy={share}
      say="The bigger the coin, the bigger their share so far."
      plus
    />
  );
}

export function ItemsPage({ bill, invite = false }: { bill: Bill; invite?: boolean }) {
  // The example data changes in place, so this must not be memoised by the React Compiler.
  'use no memo';

  useStore();
  const [view, setView] = useState<Step>('items');
  const [open, setOpen] = useState<Open>(null);
  const [whoMode, setWhoMode] = useState<'people' | 'group'>('people');
  const [popup, setPopup] = useState(invite);
  const [lineId, setLineId] = useState<string>();
  const [payer, setPayer] = useState<PersonId>(ME);
  const [nonce, setNonce] = useState(0);
  const [openItem, setOpenItem] = useState<string>();
  const [armed, setArmed] = useState<{ id: string; p: PersonId }>();
  const [flash, setFlash] = useState<string>();
  const scroll = useRef<ScrollViewInstance>(null);
  const listY = useRef(0);
  const ys = useRef<Record<string, number>>({});
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (f: () => void, ms: number) => timers.current.push(setTimeout(f, ms));
  const usual = useUsuals(bill);
  // The page tells the bottom bar where it is as it scrolls, so it can slide away going down.
  const scrollPing = useRef<(y: number, max: number) => void>(() => undefined);

  const r = receiptOf(bill.id);
  if (!r) return null;

  const line = r.lines.find((l) => l.id === lineId);
  const left = toTag(r);
  const total = grandTotal(r);
  const covered = paidSoFar(r);
  /** Your share so far, for the pill on the top line (the same rule as My share). */
  const shareOf = shares(r, bill.people).total;
  const mine = shareOf[ME] ?? 0;
  /** How many items you're on, for the pop-up as you tag. */
  const myItems = r.lines.filter((l) => had(l, ME)).length;
  const gap = Math.round(total - covered);
  const payers = bill.people.filter((p) => (r.paid[p] ?? 0) > 0);
  const itemsDone = !left.length;

  /** Open a sheet. Each opening starts fresh from the bill as it is now. */
  function show(kind: Open, id?: string) {
    if (id !== undefined) setLineId(id);
    setNonce((n) => n + 1);
    setOpen(kind);
  }
  const close = () => setOpen(null);
  const change = (l: Line, t: Tags) => editReceipt(bill, () => Object.assign(l, t));

  /** Scroll to an item and wash it lime for a moment. */
  function jump(id: string) {
    setOpen(null);
    setView('items');
    later(() => {
      // The list starts at the top of the scroll now (everything above it is frozen in `head`), so
      // the item lands just under the frozen part.
      const y = listY.current + (ys.current[id] ?? 0);
      scroll.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
      setFlash(id);
      later(() => setFlash((f) => (f === id ? undefined : f)), 1300);
    }, 60);
  }

  function me(l: Line) {
    if (l.qty > 1 && leftOf(l) > 1e-6) show('units', l.id);
    else change(l, plus(l, ME));
  }

  /** Your usuals, confirmed: you on each, as a tap would put you there, with Undo. */
  function takeUsuals(picked: Usual[]) {
    const before = new Map<string, Tags>();
    editReceipt(bill, (x) => {
      for (const u of picked) {
        const l = x.lines.find((y) => y.id === u.lineId);
        const after = l ? withYourUsual(l, u.claim) : null;
        if (!l || !after) continue;
        before.set(l.id, { mode: l.mode, tags: { ...l.tags } });
        Object.assign(l, after);
      }
    });
    const n = before.size;
    if (!n) return;
    showToast(`Tagged you on ${n} ${n === 1 ? 'item' : 'items'}`, {
      undo: () =>
        editReceipt(bill, (x) =>
          before.forEach((t, id) => {
            const l = x.lines.find((y) => y.id === id);
            if (l) Object.assign(l, t);
          }),
        ),
    });
  }

  /** First tap arms the face ("Remove?"); a second tap within a moment takes them off. */
  function face(l: Line, p: PersonId) {
    if (armed?.id === l.id && armed.p === p) {
      setArmed(undefined);
      change(l, without(l, p));
      return;
    }
    setArmed({ id: l.id, p });
    later(() => setArmed((a) => (a?.id === l.id && a.p === p ? undefined : a)), 2600);
  }

  function saveLine(e: LineEdit) {
    if (!line) return;
    close();
    editReceipt(bill, () => {
      const moved = e.qty !== line.qty;
      Object.assign(line, e);
      // A new count: whoever had it shares it evenly again.
      if (moved) Object.assign(line, evenAmong(line, whoHad(line)));
    });
  }

  function deleteLine() {
    if (!line) return;
    const gone = line;
    const at = r!.lines.indexOf(gone);
    close();
    editReceipt(bill, (x) => x.lines.splice(at, 1));
    showToast(`Removed ${gone.name}`, {
      undo: () => editReceipt(bill, (x) => x.lines.splice(at, 0, gone)),
    });
  }


  function addPayer() {
    show('payer');
  }
  function pickPayer(p: PersonId) {
    setPayer(p);
    show('paid');
  }
  function paidHint() {
    if (!covered) return showToast('Tap + by whoever paid');
    showToast(
      gap > 0
        ? `Who paid has to come to ${inr(total)}. Add another payer or change an amount.`
        : `That’s ${inr(-gap)} more than the bill. Tap a payer to fix it.`,
    );
  }

  function who(mode: 'people' | 'group') {
    setPopup(false);
    setWhoMode(mode);
    show('who');
  }
  function whoDone(groupId: string | undefined, ids: PersonId[]) {
    if (!setWho(bill, groupId, ids))
      showToast('Someone joined from the link, so this bill stays out of groups');
    close();
    setPopup(true);
  }

  // One bar at the bottom (`TagPop` `TagBar`), always the same, like Swiggy's cart bar: how many
  // items you're on and your share, and Settle up. Settle up reveals the bill, which puts its Settle
  // up in place of this page; until it can, it takes you to what's missing and says why (the
  // founder, 11 Dec: "it should take you to the settle page… just one bar").
  const canReveal = (bill.canReveal ?? bill.isOwner) !== false;
  const paid = paidUp(r);
  const ready = itemsDone && paid && canReveal;
  function settle() {
    if (!itemsDone) {
      jump(left[0].id);
      return showToast(`Tag ${left.length} more ${left.length === 1 ? 'item' : 'items'} first`);
    }
    if (!paid) {
      setView('paid');
      return paidHint();
    }
    if (!canReveal) return showToast('Waiting on the bill’s maker to reveal it');
    revealDamage(bill);
  }

  const steps: [Step, string, boolean, number?][] = [
    // How many items, on the tab (the founder, 10 Dec: an ITEMS · 5 · 1 to tag line sat under the tabs:
    // "don't need this, show the items number… in the items up there in the tab"). What's left to
    // tag is the tag button's count on the top line.
    ['items', 'Items', itemsDone, r.lines.length],
    ['paid', 'Who paid', paidUp(r)],
  ];

  return (
    <Frame
      title={view === 'paid' ? 'Who paid' : 'Items'}
      titleLeft
      head={
        // FROZEN: the lime top, the tabs and the step's own header stay put while only the list under
        // them scrolls (the founder, 10 Dec: "can we freeze the scroll at the items level", then
        // "FREEZE THIS" over the whole lime top down to ITEMS · 5).
        <View style={styles.head}>
          {/* The lime sheet under the white top line: the name over the total with who's here beside
              both, then the tabs, the one you're on white into the page. */}
          <View style={styles.band}>
            <TotalLine
              r={r}
              lead={<NameBlock bill={bill} />}
              aside={<WhosHere bill={bill} share={(id) => shareOf[id] ?? 0} onPeople={() => setPopup(true)} />}
            />
            <BillTabs steps={steps} value={view} onChange={setView} label="Bill steps" />
          </View>
          {view === 'items' ? null : (
            <>
              {/* What's been paid so far, big, over a bar of it: a slice per payer in their colour, the
                  rest striped (items' `SplitBar`). The founder, 9 Dec: "add a line bar on top with the
                  total amount", then "I want the 4200 to be big and highlighted… and remove the who paid
                  text"; it was a WHO PAID? label, and a "Balance reached ₹4,200 / ₹4,200" line under the
                  payers. Red once it's more than the bill. Where it stands sits on the same line, on the
                  right ("make this slightly better"): "All paid" in green, what's to go, or what's
                  over in red. */}
              <View
                accessible
                accessibilityRole="header"
                accessibilityLabel={`Paid so far: ${inr(covered)} of ${inr(total)}. ${
                  !payers.length
                    ? 'Nobody yet'
                    : gap === 0
                      ? 'All paid'
                      : gap > 0
                        ? `${inr(gap)} to go`
                        : `${inr(-gap)} over`
                }`}
                style={styles.paidHead}>
                <Txt numberOfLines={1} style={[styles.paidBig, gap < 0 && { color: colors.outText }]}>
                  {inr(covered)}
                </Txt>
                <Txt variant="label" color={colors.inkHint} style={styles.paidOf}>{`of ${inr(total)}`}</Txt>
                {payers.length ? (
                  // Text alone (no tick), so it sits on the same baseline as "of ₹4,200".
                  <Txt
                    variant="label"
                    numberOfLines={1}
                    color={gap === 0 ? colors.inText : gap < 0 ? colors.outText : colors.ink}
                    style={styles.paidSay}>
                    {gap === 0 ? 'All paid' : gap > 0 ? `${inr(gap)} to go` : `${inr(-gap)} over`}
                  </Txt>
                ) : null}
              </View>
              <View style={styles.paidBar}>
                <SplitBar qty={total} slices={payers.map((p): [PersonId, number] => [p, r.paid[p] ?? 0])} />
              </View>
            </>
          )}
        </View>
      }
      scrollRef={scroll}
      right={
        <>
          <HeadButton
            icon="tag"
            label={left.length ? `${left.length} items need tagging` : 'Every item is tagged'}
            count={left.length}
            onPress={() => show('needs')}
          />
          <SharePill amount={mine} onPress={() => show('mine')} />
          <HeadButton icon="more" label="More options" onPress={() => show('menu')} bare />
        </>
      }
      onScroll={(y, max) => scrollPing.current(y, max)}
      bar={
        <TagBar
          count={myItems}
          amount={mine}
          ready={ready}
          onShare={() => show('mine')}
          onSettle={settle}
          ping={scrollPing}
        />
      }
      overlay={
        <>
          {line ? (
            <SplitSheet
              key={`split${nonce}`}
              open={open === 'split'}
              line={line}
              people={bill.people}
              onDone={(t) => {
                change(line, t);
                close();
              }}
              onClose={close}
            />
          ) : null}
          {line ? (
            <UnitsSheet
              key={`units${nonce}`}
              open={open === 'units'}
              line={line}
              onPick={(n) => {
                change(line, withUnits(line, ME, n));
                close();
              }}
              onClose={close}
            />
          ) : null}
          {line ? (
            <LineSheet
              key={`line${nonce}`}
              open={open === 'line'}
              line={line}
              onSave={saveLine}
              onDelete={r.lines.length > 1 ? deleteLine : undefined}
              onClose={close}
            />
          ) : null}
          <NeedsTaggingSheet open={open === 'needs'} lines={left} onJump={jump} onClose={close} />
          <MyShareSheet open={open === 'mine'} receipt={r} people={bill.people} onClose={close} />
          <ActivitySheet bill={bill} open={open === 'activity'} onClose={close} />
          <DeleteBillSheet bill={bill} open={open === 'delete'} onClose={close} />
          <BillMenu
            open={open === 'menu'}
            canDelete={canDeleteBill(bill)}
            onClose={close}
            onActivity={() => show('activity')}
            onEdit={() => router.push({ pathname: '/review', params: { edit: bill.id } })}
            onDelete={() => show('delete')}
          />
          <PayerSheet
            key={`payer${nonce}`}
            open={open === 'payer'}
            people={bill.people.filter((p) => !payers.includes(p))}
            onPick={pickPayer}
            onClose={close}
          />
          <PaidSheet
            key={`paid${nonce}`}
            open={open === 'paid'}
            person={payer}
            total={total}
            others={covered - (r.paid[payer] ?? 0)}
            // What they already paid, or ₹0: no suggested amount (the founder, 27 Nov).
            start={r.paid[payer] ?? 0}
            onSave={(n) => {
              setPaid(bill, payer, n);
              close();
            }}
            onClose={close}
          />
          <WhoSheet
            key={`who${nonce}`}
            open={open === 'who'}
            mode={whoMode}
            bill={bill}
            onDone={whoDone}
            onClose={() => {
              close();
              setPopup(true);
            }}
            onNewGroup={(name) => {
              close();
              router.push({ pathname: '/group/new', params: name ? { bill: bill.id, name } : { bill: bill.id } });
            }}
          />
          {popup ? (
            <WhoPopup
              bill={bill}
              onPeople={() => who('people')}
              onGroup={() => who('group')}
              onDone={() => setPopup(false)}
            />
          ) : null}
        </>
      }>
      <View style={[styles.page, view === 'items' && styles.listTop]}>
      {view === 'items' ? (
        <>
          {usual.usuals.length ? (
            <UsualsCard
              key={usual.usuals.map((u) => u.lineId).join(',')}
              usuals={usual.usuals}
              lines={r.lines}
              onConfirm={takeUsuals}
              onNotNow={usual.notNow}
            />
          ) : null}
          <View onLayout={(e) => (listY.current = e.nativeEvent.layout.y)}>
            {r.lines.map((l) => (
              <View key={l.id} onLayout={(e) => (ys.current[l.id] = e.nativeEvent.layout.y)}>
                <ItemCard
                  line={l}
                  people={bill.people}
                  open={openItem === l.id}
                  armed={armed?.id === l.id ? armed.p : undefined}
                  flash={flash === l.id}
                  onEdit={() => show('line', l.id)}
                  onSplit={() => show('split', l.id)}
                  onMe={() => me(l)}
                  onFace={(p) => face(l, p)}
                  onToggle={() => setOpenItem(openItem === l.id ? undefined : l.id)}
                />
              </View>
            ))}
          </View>
        </>
      ) : (
        <>
          {payers.length ? (
            // Once someone's paid: just the payers (tap to change, ✕ to take them off), then Add
            // another payer, which opens the payer sheet (the founder's design). The row reads
            // like a person: a dashed plus the size of a sticker and the words in full ink, not
            // the old small grey link (the founder found that too dull).
            <Card bare style={styles.payCard}>
              {payers.map((p, i) => (
                <View key={p} style={styles.whoRow}>
                  {i > 0 ? <View style={styles.whoRule} /> : null}
                  <Pressable
                    onPress={() => pickPayer(p)}
                    accessibilityRole="button"
                    accessibilityLabel={`Amount ${nameOf(p)} paid, ${inr(r.paid[p])}`}
                    style={({ pressed }) => [styles.whoBody, pressed && { opacity: 0.7 }]}>
                    <PeopleSticker id={p} index={i} />
                    <Txt variant="rowTitle" numberOfLines={1} style={{ flex: 1 }}>
                      {p === ME ? 'You' : nameOf(p)}
                    </Txt>
                    <Txt variant="rowTitle">{inr(r.paid[p])}</Txt>
                  </Pressable>
                  <Pressable
                    onPress={() => setPaid(bill, p, 0)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${nameOf(p)} as payer`}
                    style={styles.remove}>
                    <Icon name="close" size={16} strokeWidth={2.6} color={colors.inkHint} />
                  </Pressable>
                </View>
              ))}
              {payers.length < bill.people.length ? (
                <Pressable
                  onPress={addPayer}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.whoRow, pressed && { backgroundColor: colors.pressed }]}>
                  <View style={styles.whoRule} />
                  <View style={styles.whoBody}>
                    <View style={styles.addSticker}>
                      <Icon name="plus" size={22} strokeWidth={2.4} color={colors.ink} />
                    </View>
                    <Txt variant="rowTitle" style={{ flex: 1 }}>
                      Add another payer
                    </Txt>
                  </View>
                </Pressable>
              ) : null}
            </Card>
          ) : (
            // Nobody yet: everyone on the bill is listed, each with a plain plus by their name so
            // it's clear you add what they paid (the founder's call; no "Tap whoever paid" line).
            <Card bare style={styles.payCard}>
              {bill.people.map((p, i) => (
                <Pressable
                  key={p}
                  onPress={() => pickPayer(p)}
                  accessibilityRole="button"
                  accessibilityLabel={`Add what ${nameOf(p)} paid`}
                  style={({ pressed }) => [styles.whoRow, pressed && { backgroundColor: colors.pressed }]}>
                  {i > 0 ? <View style={styles.whoRule} /> : null}
                  <View style={styles.whoBody}>
                    <PeopleSticker id={p} index={i} />
                    <Txt variant="rowTitle" numberOfLines={1} style={{ flex: 1 }}>
                      {p === ME ? 'You' : nameOf(p)}
                    </Txt>
                    <View style={styles.plusBtn}>
                      <Icon name="plus" size={22} strokeWidth={2.2} color={colors.inkSoft} />
                    </View>
                  </View>
                </Pressable>
              ))}
            </Card>
          )}
        </>
      )}
      </View>
    </Frame>
  );
}

/** One person in the Who's row: every slot the same width, so the next one can peek in by 30%. */

const styles = StyleSheet.create({
  /** Who paid's people, the same as a person on People: sticker, name, a rule from the name on. */
  whoRow: { flexDirection: 'row', alignItems: 'center', minHeight: 74 },
  whoRule: { position: 'absolute', top: 0, left: 64, right: -gutter, height: 1, backgroundColor: colors.hairline },
  whoBody: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  /** The plus by each name on Who paid: just the plus, no circle (the founder's call). Tap the row to add what they paid. */
  plusBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  /** Add another payer: a dashed plus the size of a person's sticker. */
  addSticker: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: stroke.s,
    borderStyle: 'dashed',
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { gap: 6, alignItems: 'flex-start', marginBottom: GAP },
  nameLine: { fontFamily: fonts.poster, color: colors.ink },
  /**
   * The lime top as a SHEET under a white top line, its top corners the app's sheet corner (the
   * founder, 10 Dec, picked "D, rounded sheet" of four ways to mark the break between the top line and
   * the name; the top line was lime too, then a light rule sat between them for a day). One gap
   * (`GAP`) over the name and between the name, the total and the tabs ("spacing is poor at top").
   */
  band: {
    backgroundColor: colors.tabBand,
    marginTop: 4,
    paddingTop: GAP,
    gap: GAP,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
  },
  /** Items has no header under the tabs: the list starts a gap below them. */
  listTop: { paddingTop: GAP },
  /** The frozen top, on white under the lime (the step's header sits on it). */
  head: { backgroundColor: colors.paper },
  /** Under the tabs, white, the step you're on. */
  page: { backgroundColor: colors.paper },
  wide: { flexDirection: 'row', marginTop: 12, marginHorizontal: gutter },
  payCard: { paddingTop: 4, paddingBottom: 4 },
  payBody: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  remove: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** On the payers' edge (gutter), so the number, the bar and the faces line up. */
  paidHead: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: GAP, marginHorizontal: gutter, marginBottom: 10 },
  paidOf: { flexShrink: 1 },
  paidSay: { marginLeft: 'auto' },
  /** The total's poster type, a step bigger: the one number on this tab. */
  paidBig: { fontFamily: fonts.poster, fontSize: 44, lineHeight: 46, color: colors.ink, fontVariant: ['tabular-nums'] },
  paidBar: { marginHorizontal: gutter, marginBottom: 8 },
});
