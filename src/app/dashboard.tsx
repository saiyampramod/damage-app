/**
 * Dashboard: your month in bills. Not a tab any more: your profile button on Home opens it, and so
 * does the "Your month" bar under Home's receipt (the founder, 21 Nov: "remove the dashboard from
 * the nav bar… move it to the profile button… and also home page as a link to the dashboard").
 *
 * On top, the same top as Bills and Groups (the page title, here with Back), then you: your face,
 * name and UPI ID, and the Settings bar, which opens what used to be Profile (name, UPI ID, friend
 * code, notifications, sign out: the setting-up stuff, `profile.tsx`). Then ‹ month › and THE
 * SUMMARY (his call: "a summary in a very readable and engaging one"): your share that month, big,
 * how many bills, more or less than the month before, then three facts from the receipts (biggest
 * hit, partner in crime, danger day). Then your spend limit (how much of it you've used, what's left
 * a day), week by week, who you split with most, spend by group, and Finance control (warn at 80%,
 * check big bills, Sunday summary, chase old money). Share my month sends it as text. A bill counts
 * once its damage is revealed. The limit and controls live in `data/limits.ts`.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DottedBackground } from '@/components/DottedBackground';
import { StatusShade } from '@/components/Screen';
import { Icon } from '@/components/Icon';
import { Label } from '@/components/ledger/parts';
import { LimitSheet } from '@/components/money/LimitSheet';
import { BigButton, Face } from '@/components/receipt/parts';
import { Toggle } from '@/components/social/parts';
import { Txt } from '@/components/Txt';
import { controls, daysLeft, setControl } from '@/data/limits';
import { ME, people } from '@/data/mock';
import { nameOf } from '@/data/quick';
import {
  addMonths,
  monthName,
  monthOf,
  monthStats,
  months,
  sameMonth,
  type Month,
} from '@/data/stats';
import { useStore } from '@/data/store';
import { inr } from '@/lib/format';
import { shareText } from '@/lib/pay';
import { backOrHome } from '@/lib/nav';
import { colors, fonts, gutter, radius, shadow, stroke } from '@/theme/tokens';
const WEEK_LABELS = ['1–7', '8–14', '15–21', '22–28', '29+'];

/** ₹1.2k for the small labels over the bars. */
const short = (n: number) => (n >= 1000 ? `₹${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : inr(n));

export default function DashboardScreen() {
  // The example data changes in place, so this must not be memoised by the React Compiler.
  'use no memo';

  useStore();
  const insets = useSafeAreaInsets();
  const all = months();
  const now = monthOf(new Date());
  const [at, setAt] = useState<Month>(now);
  const k = all.findIndex((x) => sameMonth(x, at));
  const prev = k > 0 ? all[k - 1] : undefined;
  const next = k >= 0 && k < all.length - 1 ? all[k + 1] : undefined;

  const s = monthStats(at);
  const me = people[ME];
  const last = monthStats(addMonths(at, -1));
  const diff = s.total - last.total;
  const peak = Math.max(...s.weeks, 1);
  const thisWeek = sameMonth(at, now) ? Math.min(4, Math.floor((new Date().getDate() - 1) / 7)) : -1;
  const name = monthName(at);
  const most = Math.max(...s.withMost.map((w) => w.bills), 1);
  const topGroup = Math.max(...s.byGroup.map((c) => c.total), 1);
  const [sheet, setSheet] = useState<null | 'limit' | 'big'>(null);
  const [sheetKey, setSheetKey] = useState(0);
  const openSheet = (k: 'limit' | 'big') => {
    setSheetKey(sheetKey + 1);
    setSheet(k);
  };

  // The limit, against what you've spent in the month on screen.
  const limit = controls.limit;
  const isNow = sameMonth(at, now);
  const used = limit ? s.total / limit : 0;
  const left = limit ? limit - s.total : 0;
  const days = daysLeft();
  const warn = !!limit && used >= 0.8;
  const limitWords = !limit
    ? ''
    : left < 0
      ? `${inr(-left)} over your limit${isNow ? '. It resets on the 1st.' : ''}`
      : isNow
        ? `${inr(left)} left · ${days} ${days === 1 ? 'day' : 'days'} to go · about ${inr(left / days)} a day`
        : `${inr(left)} under your limit`;

  async function shareMonth() {
    const lines = [
      `My ${name} on Damage: ${inr(s.total)} across ${s.count} ${s.count === 1 ? 'bill' : 'bills'}.`,
      s.biggest ? `Biggest hit: ${s.biggest.bill.name}, ${inr(s.biggest.share)}.` : '',
      s.partner ? `Partner in crime: ${nameOf(s.partner.person)} (${s.partner.bills} bills).` : '',
      s.danger ? `Danger day: ${s.danger.day}.` : '',
    ].filter(Boolean);
    await shareText(lines.join('\n'));
  }

  return (
    <View style={{ flex: 1 }}>
      <DottedBackground />
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 12,
          paddingBottom: Math.max(insets.bottom, 12) + 28,
        }}
        showsVerticalScrollIndicator={false}>
        {/* The top Bills and Groups have: the page title, here with Back. */}
        <View style={styles.top}>
          <Pressable
            onPress={backOrHome}
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={6}
            style={({ pressed }) => [styles.back, pressed && { opacity: 0.6 }]}>
            <Icon name="back" size={24} strokeWidth={2.6} color={colors.ink} />
          </Pressable>
          <Txt variant="pageTitle" accessibilityRole="header">
            Dashboard
          </Txt>
        </View>

        {/* You, and the Settings bar (what used to be Profile). */}
        <View style={styles.me}>
          <Face id={ME} size={52} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt variant="rowTitle" numberOfLines={1} style={{ fontSize: 20, lineHeight: 26 }}>
              {me?.name ?? 'You'}
            </Txt>
            <Txt variant="rowSub" color={colors.inkSoft} numberOfLines={1}>
              {me?.upi ?? 'No UPI ID yet'}
            </Txt>
          </View>
        </View>
        <Pressable
          onPress={() => router.push('/profile')}
          accessibilityRole="button"
          accessibilityLabel="Settings"
          style={({ pressed }) => [styles.settings, pressed && { opacity: 0.7 }]}>
          <Icon name="settings" size={20} strokeWidth={2.4} color={colors.ink} />
          <Txt variant="label" style={{ flex: 1, fontSize: 15 }}>
            Settings
          </Txt>
          <Icon name="chevron" size={18} strokeWidth={2.6} color={colors.inkSoft} />
        </Pressable>

        <View style={styles.months}>
          <Pressable
            onPress={() => prev && setAt(prev)}
            disabled={!prev}
            accessibilityRole="button"
            accessibilityLabel={prev ? `Show ${monthName(prev)}` : 'No earlier months'}
            accessibilityState={{ disabled: !prev }}
            style={[styles.step, !prev && { opacity: 0.3 }]}>
            <Icon name="back" size={20} strokeWidth={2.6} color={colors.ink} />
          </Pressable>
          <Txt variant="rowTitle" accessibilityRole="header" style={{ fontSize: 17 }}>
            {name} {at.y}
          </Txt>
          <Pressable
            onPress={() => next && setAt(next)}
            disabled={!next}
            accessibilityRole="button"
            accessibilityLabel={next ? `Show ${monthName(next)}` : 'This is the latest month'}
            accessibilityState={{ disabled: !next }}
            style={[styles.step, !next && { opacity: 0.3 }]}>
            <Icon name="chevron" size={20} strokeWidth={2.6} color={colors.ink} />
          </Pressable>
        </View>

        {/* The summary: the month at a glance, then three facts from the receipts. */}
        <View style={styles.summary}>
          <Txt variant="eyebrow" color={colors.inkSoft}>
            {`YOUR ${name.toUpperCase()}`}
          </Txt>
          <Txt style={styles.big}>{inr(s.total)}</Txt>
          <Txt variant="label" style={{ fontSize: 15 }}>
            {s.count ? `your share of ${s.count} ${s.count === 1 ? 'bill' : 'bills'}` : 'No bills revealed yet'}
          </Txt>
          {last.total > 0 && s.count && Math.abs(diff) >= 1 ? (
            <View style={styles.versus}>
              <Icon
                name={diff > 0 ? 'upload' : 'down'}
                size={14}
                strokeWidth={3}
                color={diff > 0 ? colors.outText : colors.inText}
              />
              <Txt variant="label" color={diff > 0 ? colors.outText : colors.inText} style={{ fontSize: 13.5 }}>
                {`${inr(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${monthName(addMonths(at, -1))}`}
              </Txt>
            </View>
          ) : null}
          {s.biggest || s.partner || s.danger ? (
            <View style={styles.facts}>
              {s.biggest ? (
                <Fact
                  icon="bolt"
                  label="Biggest hit"
                  value={s.biggest.bill.name}
                  amount={inr(s.biggest.share)}
                  onPress={() => router.push(`/bill/${s.biggest!.bill.id}`)}
                />
              ) : null}
              {s.partner ? (
                <Fact
                  icon="people"
                  label="Partner in crime"
                  value={nameOf(s.partner.person)}
                  amount={`${s.partner.bills} ${s.partner.bills === 1 ? 'bill' : 'bills'}`}
                  onPress={() => router.push(`/person/${s.partner!.person}`)}
                />
              ) : null}
              {s.danger ? (
                <Fact icon="flag" label="Danger day" value={s.danger.day} amount={inr(s.danger.total)} />
              ) : null}
            </View>
          ) : null}
        </View>

        <Label
          text="Spend limit"
          action={{ label: limit ? 'Change' : 'Set one', onPress: () => openSheet('limit') }}
        />
        {limit ? (
          <View
            style={styles.card}
            accessible
            accessibilityLabel={`Spend limit ${inr(limit)} a month. ${inr(s.total)} used, ${Math.round(used * 100)} percent. ${limitWords}`}>
            <View style={styles.limitTop}>
              <Txt style={styles.limitNum}>{inr(s.total)}</Txt>
              <Txt variant="label" color={colors.inkSoft} style={{ fontSize: 14 }}>
                of {inr(limit)} {isNow ? 'this month' : `in ${name}`}
              </Txt>
              <Txt variant="label" style={{ marginLeft: 'auto', fontSize: 14 }}>
                {Math.round(used * 100)}%
              </Txt>
            </View>
            <View style={styles.limitTrack}>
              <View
                style={[
                  styles.limitFill,
                  { width: `${Math.min(1, used) * 100}%` },
                  left < 0 && { backgroundColor: colors.outText },
                ]}
              />
              <View style={styles.mark80} />
            </View>
            <Txt variant="rowSub" color={warn ? colors.outText : colors.inkSoft} style={{ marginTop: 8 }}>
              {limitWords}
            </Txt>
          </View>
        ) : (
          <View style={styles.card}>
            <Txt variant="body" color={colors.inkSoft}>
              Pick how much you want your share of bills to come to in a month. You’ll see how much of
              it is gone and what’s left a day.
            </Txt>
            <View style={{ flexDirection: 'row', marginTop: 12 }}>
              <BigButton label="Set a monthly limit" lime light onPress={() => openSheet('limit')} />
            </View>
          </View>
        )}

        {s.count ? (
          <>
            <Label text="Week by week" />
            <View style={styles.card}>
              <View
                style={styles.chart}
                accessible
                accessibilityLabel={s.weeks
                  .map((w, i) => `Days ${WEEK_LABELS[i]}: ${inr(w)}`)
                  .join('. ')}>
                {s.weeks.map((w, i) => (
                  <View key={i} style={styles.col}>
                    <Txt variant="micro" color={w ? colors.ink : colors.inkHint} style={{ fontSize: 11 }}>
                      {w ? short(w) : '—'}
                    </Txt>
                    <View
                      style={[
                        styles.bar,
                        { height: Math.max(4, Math.round((w / peak) * 110)) },
                        i === thisWeek && styles.barNow,
                        !w && styles.barNone,
                      ]}
                    />
                    <Txt variant="micro" color={i === thisWeek ? colors.ink : colors.inkHint} style={{ fontSize: 11 }}>
                      {WEEK_LABELS[i]}
                    </Txt>
                  </View>
                ))}
              </View>
              {thisWeek >= 0 ? (
                <Txt variant="rowSub" color={colors.inkHint} style={{ marginTop: 10 }}>
                  The lime bar is this week.
                </Txt>
              ) : null}
            </View>

            {s.withMost.length ? (
              <>
                <Label text="Who you split with most" />
                <View style={[styles.card, { paddingVertical: 4 }]}>
                  {s.withMost.map((w, i) => (
                    <Pressable
                      key={w.person}
                      onPress={() => router.push(`/person/${w.person}`)}
                      accessibilityRole="button"
                      accessibilityLabel={`${nameOf(w.person)}, ${w.bills} bills, your share ${inr(w.spent)}`}
                      style={[styles.who, i > 0 && styles.ruled]}>
                      <Face id={w.person} size={34} />
                      <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
                        <View style={styles.whoTop}>
                          <Txt variant="rowTitle" numberOfLines={1} style={{ flex: 1, fontSize: 15 }}>
                            {nameOf(w.person)}
                          </Txt>
                          <Txt variant="label" color={colors.inkSoft} style={{ fontSize: 13 }}>
                            {w.bills} {w.bills === 1 ? 'bill' : 'bills'}
                          </Txt>
                        </View>
                        <View style={styles.track}>
                          <View style={[styles.fill, { width: `${(w.bills / most) * 100}%` }]} />
                        </View>
                      </View>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}

            {s.byGroup.length ? (
              <>
                <Label text="By group" />
                <View style={[styles.card, { paddingVertical: 4 }]}>
                  {s.byGroup.map((c, i) => (
                    <View key={c.name} style={[styles.circleRow, i > 0 && styles.ruled]}>
                      <View style={styles.whoTop}>
                        <Txt variant="rowTitle" numberOfLines={1} style={{ flex: 1, fontSize: 15 }}>
                          {c.name}
                        </Txt>
                        <Txt variant="rowTitle" style={{ fontSize: 15 }}>
                          {inr(c.total)}
                        </Txt>
                      </View>
                      <View style={styles.track}>
                        <View style={[styles.fill, { width: `${(c.total / topGroup) * 100}%` }]} />
                      </View>
                    </View>
                  ))}
                </View>
              </>
            ) : null}

          </>
        ) : (
          <Txt variant="body" color={colors.inkSoft} style={styles.empty}>
            Once a bill’s damage is revealed, your share of it shows up here.
          </Txt>
        )}

        <Label text="Finance control" />
        <View style={[styles.card, { paddingVertical: 2 }]}>
          <ControlRow
            title="Warn me at 80%"
            sub={limit ? `A heads-up once ${inr(limit * 0.8)} of my ${inr(limit)} is gone` : 'Needs a spend limit first'}
            value={controls.warnAt80 && !!limit}
            disabled={!limit}
            onChange={(v) => setControl('warnAt80', v)}
          />
          <ControlRow
            ruled
            title="Check big bills"
            sub={`Ask before I add a bill over ${inr(controls.bigBill)}`}
            value={controls.checkBig}
            onChange={(v) => setControl('checkBig', v)}
            change={{ label: 'Change amount', onPress: () => openSheet('big') }}
          />
          <ControlRow
            ruled
            title="Sunday summary"
            sub="What I spent that week, every Sunday morning"
            value={controls.weekly}
            onChange={(v) => setControl('weekly', v)}
          />
          <ControlRow
            ruled
            title="Chase old money"
            sub="Remind me when someone has owed me for over 2 weeks"
            value={controls.chaseOld}
            onChange={(v) => setControl('chaseOld', v)}
          />
        </View>

        {s.count ? (
          <View style={{ flexDirection: 'row', marginTop: 18, marginHorizontal: gutter }}>
            <BigButton label={`Share my ${name}`} icon="upload" onPress={shareMonth} />
          </View>
        ) : null}
      </ScrollView>
      <LimitSheet
        key={`limit${sheetKey}`}
        open={sheet === 'limit'}
        title="Monthly spend limit"
        note="Your share of bills in a month. Nothing stops a bill going over it: it's a line to watch."
        value={controls.limit}
        picks={[
          ['Tight', 5000],
          ['Steady', 8000],
          ['Easy', 10000],
          ['Big month', 15000],
        ]}
        onSave={(n) => {
          setControl('limit', n);
          setSheet(null);
        }}
        onRemove={
          controls.limit
            ? () => {
                setControl('limit', null);
                setSheet(null);
              }
            : undefined
        }
        onClose={() => setSheet(null)}
      />
      <LimitSheet
        key={`big${sheetKey}`}
        open={sheet === 'big'}
        title="A big bill is over"
        note="Adding a bill bigger than this asks you to check it first."
        value={controls.bigBill}
        picks={[
          ['Strict', 1000],
          ['Usual', 2000],
          ['Relaxed', 5000],
          ['Only huge', 10000],
        ]}
        onSave={(n) => {
          setControl('bigBill', n);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      <StatusShade />
    </View>
  );
}

/** One fact in the summary: a small icon, what it is, the thing, and its number; some open a page. */
function Fact({
  icon,
  label,
  value,
  amount,
  onPress,
}: {
  icon: 'bolt' | 'people' | 'flag';
  label: string;
  value: string;
  amount: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${label}: ${value}, ${amount}`}
      style={({ pressed }) => [styles.fact, pressed && { opacity: 0.7 }]}>
      <View style={styles.factIcon}>
        <Icon name={icon} size={16} strokeWidth={2.4} color={colors.ink} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt variant="micro" color={colors.inkSoft} style={{ letterSpacing: 0.6 }}>
          {label.toUpperCase()}
        </Txt>
        <Txt variant="rowTitle" numberOfLines={1} style={{ fontSize: 16 }}>
          {value}
        </Txt>
      </View>
      <Txt variant="rowTitle" style={{ fontSize: 16 }}>
        {amount}
      </Txt>
    </Pressable>
  );
}

/** One finance control: what it does in a line, a switch, and sometimes a Change link. */
function ControlRow({
  title,
  sub,
  value,
  onChange,
  disabled = false,
  ruled = false,
  change,
}: {
  title: string;
  sub: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  ruled?: boolean;
  change?: { label: string; onPress: () => void };
}) {
  return (
    <View style={[styles.control, ruled && styles.ruled]}>
      <View style={{ flex: 1, minWidth: 0, gap: 2, opacity: disabled ? 0.5 : 1 }}>
        <Txt variant="rowTitle" style={{ fontSize: 15 }}>
          {title}
        </Txt>
        <Txt variant="rowSub" color={colors.inkSoft}>
          {sub}
        </Txt>
        {change ? (
          <Pressable onPress={change.onPress} hitSlop={10} accessibilityRole="button" style={{ alignSelf: 'flex-start' }}>
            <Txt variant="label" style={{ fontSize: 13.5, textDecorationLine: 'underline' }}>
              {change.label}
            </Txt>
          </Pressable>
        ) : null}
      </View>
      <View pointerEvents={disabled ? 'none' : 'auto'} style={disabled ? { opacity: 0.5 } : null}>
        <Toggle value={value} onChange={onChange} label={title} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  months: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: gutter - 6,
    marginTop: 2,
  },
  step: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 8, paddingRight: 8, minHeight: 56 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  me: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: gutter, marginTop: 6 },
  /** The Settings bar: the search bar's shape on Bills and Groups. */
  settings: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: gutter,
    marginTop: 12,
    marginBottom: 8,
    height: 46,
    paddingHorizontal: 18,
    borderWidth: stroke.s,
    borderColor: colors.line,
    borderRadius: radius.pill,
    backgroundColor: colors.paper,
  },
  summary: {
    marginTop: 8,
    marginHorizontal: gutter,
    paddingTop: 16,
    paddingBottom: 8,
    paddingHorizontal: 16,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: 22,
    backgroundColor: colors.highlightSoft,
    boxShadow: shadow.m,
  },
  big: { fontFamily: fonts.display, fontSize: 48, lineHeight: 60 },
  versus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.paper,
  },
  facts: { marginTop: 14, borderTopWidth: stroke.s, borderTopColor: colors.line, borderStyle: 'dashed' },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingVertical: 8 },
  factIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: stroke.s,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    marginHorizontal: gutter,
    padding: 14,
    borderWidth: stroke.s,
    borderColor: colors.line,
    borderRadius: 18,
    backgroundColor: colors.paper,
    boxShadow: shadow.s,
  },
  pressed: { transform: [{ translateX: 2 }, { translateY: 2 }], boxShadow: 'none' },
  chart: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8, height: 160 },
  col: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
  bar: {
    width: '100%',
    maxWidth: 44,
    borderWidth: stroke.s,
    borderColor: colors.line,
    borderRadius: 8,
    backgroundColor: colors.action,
  },
  barNow: { backgroundColor: colors.highlight },
  barNone: { borderColor: colors.hairline, backgroundColor: colors.quiet },
  who: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingVertical: 8 },
  whoTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ruled: { borderTopWidth: 1.5, borderTopColor: colors.hairline },
  track: { height: 8, borderRadius: radius.pill, backgroundColor: colors.quiet, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.action },
  circleRow: { gap: 6, minHeight: 56, paddingVertical: 10, justifyContent: 'center' },
  limitTop: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  limitNum: { fontFamily: fonts.display, fontSize: 26, lineHeight: 36 },
  limitTrack: {
    height: 16,
    marginTop: 8,
    borderWidth: stroke.s,
    borderColor: colors.line,
    borderRadius: radius.pill,
    backgroundColor: colors.quiet,
    overflow: 'hidden',
  },
  limitFill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.highlight },
  /** The 80% line on the limit bar. */
  mark80: {
    position: 'absolute',
    left: '80%',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: colors.line,
  },
  control: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 12 },
  empty: { marginTop: 16, marginHorizontal: gutter, textAlign: 'center' },
});
