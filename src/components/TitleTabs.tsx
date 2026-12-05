/**
 * Two page titles side by side that switch the page (the founder's pick, 10 Nov, after Instagram's
 * "Reels  Friends"): the page you're on in ink, the other in grey, both in page-title type. Bills
 * uses it for Bills | Groups. Same height and inset as `TabTop`, so the page below doesn't move.
 */
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors } from '@/theme/tokens';

import { Txt } from './Txt';

export function TitleTabs<K extends string>({
  options,
  value,
  onChange,
  label,
  right,
}: {
  options: [K, string][];
  value: K;
  onChange: (k: K) => void;
  label: string;
  /** A button at the far right, e.g. New group. */
  right?: ReactNode;
}) {
  return (
    <View style={styles.row} accessibilityRole="tablist" accessibilityLabel={label}>
      {options.map(([k, text]) => {
        const on = k === value;
        return (
          <Pressable
            key={k}
            onPress={() => onChange(k)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}>
            <Txt variant="pageTitle" color={on ? colors.ink : colors.inkMuted}>
              {text}
            </Txt>
          </Pressable>
        );
      })}
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 20, paddingLeft: 20, paddingRight: 8, minHeight: 56 },
  right: { marginLeft: 'auto' },
});
