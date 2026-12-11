/**
 * My share on the tagging screen's top line as a pill with the amount on it, the way the website's
 * bill page has it (the founder, 9 Dec: "the same way as how it's there in Damage web app today";
 * it was a round button with a person on it). A small pie with its slice in lime, then your share
 * so far; tap it for My share, as before. The pill stays round it (his call the same day: "add the
 * button back for this", after "lose the buttons here").
 */
import { Pressable, StyleSheet } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { inr } from '@/lib/format';
import { colors, shadow, stroke } from '@/theme/tokens';

import { Txt } from '../Txt';

export function SharePill({ amount, onPress }: { amount: number; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`My share, ${inr(amount)}`}
      style={({ pressed }) => [styles.pill, pressed && styles.pressed]}>
      <Svg width={18} height={18} viewBox="0 0 24 24">
        <Path d="M12 12V3a9 9 0 0 1 9 9Z" fill={colors.highlight} />
        <Circle cx={12} cy={12} r={9} stroke={colors.ink} strokeWidth={2.4} fill="none" />
        <Path d="M12 3v18M12 12h9" stroke={colors.ink} strokeWidth={2.4} strokeLinecap="round" />
      </Svg>
      <Txt variant="label" style={styles.amount}>
        {inr(amount)}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  /** The top line's round buttons, stretched: 40 tall, the same outline and small hard shadow. */
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingLeft: 11,
    paddingRight: 13,
    borderRadius: 20,
    borderWidth: stroke.s,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    boxShadow: shadow.xs,
  },
  pressed: { transform: [{ translateX: 2 }, { translateY: 2 }], boxShadow: 'none' },
  amount: { fontVariant: ['tabular-nums'] },
});
