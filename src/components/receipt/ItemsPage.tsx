/**
 * A bill made from a receipt, before the damage is revealed. Two tabs under its name, both open
 * at any time: Items (who's here with Add, which opens Who's in? and its Share link; the total; then each item with the faces of who
 * had it) and Who paid (add it at the start of the night or at the end, until it adds up to the
 * bill). The bar shows what's still missing; "What's the damage?" locks the bill and it opens
 * as Settle up, which is only ever about who owes whom.
 */
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { ME } from '@/data/mock';
import { nameOf } from '@/data/quick';
import {
  evenAmong,
  grandTotal,
  leftOf,
  paidSoFar,
  paidUp,
  plus,
  toTag,
  whoHad,
  without,
  withUnits,
  type Line,
  type Tags,
} from '@/data/receipt';
import {
  billById,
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
import { colors, fonts, gutter, stroke, type as typeScale } from '@/theme/tokens';
import { PeekRow } from '@/components/PeekRow';

import { PeopleSticker } from '../ChatRow';
import { DashedLine } from '../DashedLine';
import { Icon } from '../Icon';
import { Label } from '../ledger/parts';
import { showToast } from '../Toast';
import { Txt } from '../Txt';

import { MyShareSheet, NeedsTaggingSheet } from './InfoSheets';
import { ItemCard } from './ItemCard';
import { LineSheet, type LineEdit } from './LineSheet';
import {
  BottomBar,
  Card,
  CardLabel,
  Cta,
  Face,
  Frame,
  GroupBadge,
  HeadButton,
  StepTabs,
} from './parts';
import { PaidSheet, PayerSheet } from './PaySheets';
import { SplitSheet, UnitsSheet } from './SplitSheet';
import { UsualsCard } from './UsualsCard';
import { WhoPopup, WhoSheet } from './WhoPopup';

type Step = 'items' | 'paid';
type Open = 'split' | 'units' | 'line' | 'needs' | 'mine' | 'payer' | 'paid' | 'who' | null;

/** The bill's name in display type, and the group it's in. */
function NameBlock({ bill }: { bill: Bill }) {
  'use no memo';
  const group = bill.groupId ? billById(bill.groupId) : undefined;
  return (
    <View style={styles.name}>
      <Txt style={styles.nameText} accessibilityRole="header">
        {bill.name}
      </Txt>
      {group ? <GroupBadge name={group.name} /> : null}
    </View>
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

  const r = receiptOf(bill.id);
  if (!r) return null;

  const line = r.lines.find((l) => l.id === lineId);
  const left = toTag(r);
  const total = grandTotal(r);
  const covered = paidSoFar(r);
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
      const y = listY.current + (ys.current[id] ?? 0);
      scroll.current?.scrollTo({ y: Math.max(0, y - 140), animated: true });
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

  // The bar says what's still missing, whichever tab you're on: items to tag, then who paid.
  const paidLabel = !covered
    ? 'Add who paid'
    : gap > 0
      ? `${inr(gap)} left to cover`
      : `${inr(-gap)} over the bill`;
  let bar;
  if (paidUp(r) && itemsDone)
    // Only the bill's maker (or whoever reopened it) reveals it; live mode knows who, demo mode is you.
    bar = (bill.canReveal ?? bill.isOwner) === false ? <Cta kind="grey" label="Waiting on the bill’s maker to reveal it" onPress={() => undefined} /> : <Cta label="What’s the damage?" icon="bills" onPress={() => revealDamage(bill)} />;
  else if (view === 'paid' && !paidUp(r))
    bar = <Cta kind="grey" label={paidLabel} onPress={paidHint} />;
  else if (left.length)
    bar = (
      <Cta
        kind="grey"
        label={`${left.length} ${left.length === 1 ? 'item' : 'items'} to tag`}
        onPress={() => jump(left[0].id)}
      />
    );
  else bar = <Cta label="Who paid?" icon="arrow" onPress={() => setView('paid')} />;

  const steps: [Step, string, boolean][] = [
    ['items', 'Items', itemsDone],
    ['paid', 'Who paid', paidUp(r)],
  ];

  return (
    <Frame
      title={view === 'paid' ? 'Who paid' : 'Items'}
      scrollRef={scroll}
      right={
        <>
          <HeadButton
            icon="tag"
            label={left.length ? `${left.length} items need tagging` : 'Every item is tagged'}
            count={left.length}
            onPress={() => show('needs')}
          />
          <HeadButton icon="user" label="My share" onPress={() => show('mine')} />
        </>
      }
      bar={<BottomBar>{bar}</BottomBar>}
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
      <NameBlock bill={bill} />
      <StepTabs steps={steps} value={view} onChange={setView} label="Bill steps" />

      {view === 'items' ? (
        <>
          <Card>
            <CardLabel text="Who’s here" />
            <PeekRow item={PERSON_W} face={46} gap={10} lead={2} contentContainerStyle={styles.people}>
              {bill.people.map((p) => (
                <View key={p} style={styles.person}>
                  <View>
                    <Face id={p} size={46} />
                    {p === ME ? <View style={styles.meDot} /> : null}
                  </View>
                  <Txt variant="small" color={colors.inkSoft} numberOfLines={1}>
                    {nameOf(p)}
                  </Txt>
                </View>
              ))}
              <Pressable
                onPress={() => setPopup(true)}
                accessibilityRole="button"
                accessibilityLabel="Add people or make it part of a group"
                style={styles.person}>
                <View style={styles.addBig}>
                  <Icon name="peoplePlus" size={20} color={colors.ink} />
                </View>
                <Txt variant="small" color={colors.inkSoft}>
                  Add
                </Txt>
              </Pressable>
            </PeekRow>
          </Card>
          <View style={styles.total}>
            <Icon name="bills" size={18} color={colors.ink} />
            <Txt variant="label" style={styles.totalLabel}>
              TOTAL BILL
            </Txt>
            <DashedLine kind="dotted" thickness={2} style={styles.leader} />
            <Txt variant="bodyStrong">{inr(total)}</Txt>
          </View>
          {usual.usuals.length ? (
            <UsualsCard
              key={usual.usuals.map((u) => u.lineId).join(',')}
              usuals={usual.usuals}
              lines={r.lines}
              onConfirm={takeUsuals}
              onNotNow={usual.notNow}
            />
          ) : null}
          <Label
            text={`Items · ${r.lines.length}`}
            aside={left.length ? `${left.length} to tag` : 'All tagged'}
          />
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
          <Label text="Who paid?" aside={`Bill total ${inr(total)}`} />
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
          {payers.length ? (
            <View style={styles.balance}>
              <View style={styles.balanceLeft}>
                {gap === 0 ? (
                  <Icon name="check" size={15} strokeWidth={3.2} color={colors.inText} />
                ) : null}
                <Txt
                  variant="label"
                  color={gap === 0 ? colors.inText : gap < 0 ? colors.outText : colors.ink}>
                  {gap === 0
                    ? 'Balance reached'
                    : gap > 0
                      ? `${inr(gap)} left`
                      : `${inr(-gap)} over`}
                </Txt>
              </View>
              <Txt variant="label" color={colors.inkHint} style={{ fontFamily: fonts.bodyBold }}>
                <Txt variant="label">{inr(covered)}</Txt> / {inr(total)}
              </Txt>
            </View>
          ) : null}
        </>
      )}
    </Frame>
  );
}

/** One person in the Who's row: every slot the same width, so the next one can peek in by 30%. */
const PERSON_W = 58;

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
  name: { marginHorizontal: 20, gap: 6, alignItems: 'flex-start' },
  nameText: { ...typeScale.amount, lineHeight: 36 },
  /** Side padding and the gap come from PeekRow. */
  people: { paddingTop: 10, paddingBottom: 2 },
  person: { alignItems: 'center', gap: 5, width: PERSON_W },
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
  addBig: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: stroke.s,
    borderStyle: 'dashed',
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wide: { flexDirection: 'row', marginTop: 12, marginHorizontal: gutter },
  total: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    marginHorizontal: gutter,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderWidth: stroke.s,
    borderColor: colors.line,
    borderRadius: 16,
    backgroundColor: colors.paper,
  },
  totalLabel: { fontSize: 13, letterSpacing: 0.8 },
  leader: { flex: 1, marginTop: 6, marginHorizontal: 4 },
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
  balance: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 10,
    marginHorizontal: 20,
  },
  balanceLeft: { flexDirection: 'row', alignItems: 'center', gap: 5 },
});
