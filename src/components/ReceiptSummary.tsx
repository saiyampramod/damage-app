import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import { inr, shortDate } from '@/lib/format';
import { colors } from '@/theme/tokens';

import { DashedLine } from './DashedLine';
import { Icon } from './Icon';
import { tornCardPath } from './shapes';
import { Txt } from './Txt';

type Props = {
  comingIn: number;
  goingOut: number;
  date?: Date;
};

const STROKE = 3.5;
const SHADOW = 6;
const TOOTH_DEPTH = 9;
/** Room around the card for the stroke and shadow to draw into. */
const BLEED = 10;

/** One line of a receipt: "Coming to you ……… ₹2,623". Tappable when it opens to more lines. */
export type ReceiptLine = {
  label: string;
  value: string;
  /** Lines that open under it (your share, line by line). */
  detail?: ReactNode;
};

function Line({ label, value, detail }: ReceiptLine) {
  const [open, setOpen] = useState(false);
  const row = (
    <View style={styles.line}>
      <Txt variant="bodyStrong">{label}</Txt>
      {detail ? (
        <View style={[styles.caret, open && { transform: [{ rotate: '180deg' }] }]}>
          <Icon name="down" size={14} strokeWidth={2.8} color={colors.inkSoft} />
        </View>
      ) : null}
      <DashedLine kind="dotted" thickness={2.5} style={styles.leader} />
      <Txt variant="bodyStrong">{value}</Txt>
    </View>
  );
  if (!detail) return row;
  return (
    <>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${label}, ${value}. ${open ? 'Hide' : 'Show'} it line by line`}>
        {row}
      </Pressable>
      {open ? <View style={styles.detail}>{detail}</View> : null}
    </>
  );
}

/**
 * A receipt torn off the roll: a head line, lines with dotted leaders, a dashed rule, then the
 * verdict and its amount, big. Home's "The damage, today" and every Settle up's summary.
 */
export function Receipt({
  title,
  aside,
  lines,
  verdict,
  amount,
  foot,
  accessibilityLabel,
}: {
  title: string;
  aside?: string;
  lines: ReceiptLine[];
  verdict: string;
  amount: string;
  /** A short line under the verdict ("Jay, Neth and Riya owe you"). */
  foot?: ReactNode;
  accessibilityLabel?: string;
}) {
  const [size, setSize] = useState({ w: 0, h: 0 });

  function onLayout(e: LayoutChangeEvent) {
    const { width, height } = e.nativeEvent.layout;
    if (width !== size.w || height !== size.h) setSize({ w: width, h: height });
  }

  const d = size.w ? tornCardPath(size.w, size.h, { depth: TOOTH_DEPTH }) : '';

  return (
    <View
      onLayout={onLayout}
      accessible={!lines.some((l) => l.detail)}
      accessibilityLabel={
        accessibilityLabel ??
        `${lines.map((l) => `${l.label} ${l.value}`).join('. ')}. ${verdict} ${amount}.`
      }>
      {d ? (
        <Svg
          pointerEvents="none"
          width={size.w + BLEED * 2}
          height={size.h + BLEED * 2}
          viewBox={`${-BLEED} ${-BLEED} ${size.w + BLEED * 2} ${size.h + BLEED * 2}`}
          style={styles.bg}>
          <G transform={`translate(${SHADOW} ${SHADOW})`}>
            <Path d={d} fill={colors.summaryShadow} />
          </G>
          <Path
            d={d}
            fill={colors.summaryFill}
            stroke={colors.summaryStroke}
            strokeWidth={STROKE}
            strokeLinejoin="round"
          />
        </Svg>
      ) : null}

      <View style={styles.content}>
        <View style={styles.head}>
          <Txt variant="label">{title}</Txt>
          {aside ? <Txt variant="label">{aside}</Txt> : null}
        </View>
        {lines.map((l) => (
          <Line key={l.label} {...l} />
        ))}
        <DashedLine thickness={3} style={styles.rule} />
        <View style={styles.total}>
          <Txt variant="bodyStrong">{verdict}</Txt>
          <Txt variant="amountLarge">{amount}</Txt>
        </View>
        {foot ? <View style={styles.foot}>{foot}</View> : null}
      </View>
    </View>
  );
}

/** "The damage, today": a receipt torn off the roll, at the top of Home. */
export function ReceiptSummary({ comingIn, goingOut, date = new Date() }: Props) {
  const net = comingIn - goingOut;
  const verdict = net > 0.5 ? 'You’re up' : net < -0.5 ? 'You’re down' : 'All square';
  return (
    <Receipt
      title="The damage, today"
      aside={shortDate(date)}
      lines={[
        { label: 'Coming to you', value: inr(comingIn) },
        { label: 'You owe', value: inr(goingOut) },
      ]}
      verdict={verdict}
      amount={inr(net)}
      accessibilityLabel={`Coming to you ${inr(comingIn)}. You owe ${inr(goingOut)}. ${verdict} ${inr(net)}.`}
    />
  );
}

const styles = StyleSheet.create({
  bg: { position: 'absolute', left: -BLEED, top: -BLEED },
  content: {
    paddingHorizontal: 19,
    paddingTop: 16,
    paddingBottom: 12 + TOOTH_DEPTH,
  },
  head: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  line: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  leader: { flex: 1, marginHorizontal: 8, marginTop: 6 },
  caret: { marginLeft: 6 },
  detail: {
    marginTop: 6,
    marginLeft: 2,
    paddingLeft: 12,
    borderLeftWidth: 2,
    borderLeftColor: colors.hairline,
  },
  foot: { marginTop: 4 },
  rule: { marginTop: 14, marginBottom: 8 },
  total: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
