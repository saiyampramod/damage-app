/**
 * The bill as a pop-up (the founder, 1 Dec: "on clicking the total amount the entire bill with its
 * line items should show up as a pop up"; the look is his 24 Nov one, when it opened from the logo's
 * tile). Tap a bill's Total amount on its Settle up and the screen dims to the veil, THE BILL in
 * white over it, and the receipt on a LIME card in the app's outline and hard shadow, springing up
 * from slightly small. Close it with the round × in its top right corner (the pay card's, the
 * founder, 1 Dec: "add an x button here"), a tap outside it, or Android back. A long receipt scrolls
 * inside it while the × stays put.
 *
 * Pieces: `PopupHead` (the bill's name and one line under it) and `PaidBy` (each payer and what
 * they put in); the receipt itself is the page's (`BillSettle` `BillLines`).
 */
import { useEffect, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ME } from '@/data/mock';
import { letterOf, nameOf } from '@/data/quick';
import type { PersonId } from '@/data/types';
import { inr } from '@/lib/format';
import { avatarColor, colors, gutter, shadow, stroke } from '@/theme/tokens';

import { Icon } from '../Icon';
import { Txt } from '../Txt';

export function BillPopup({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal visible={open} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      {open ? (
        <Card title={title} onClose={onClose}>
          {children}
        </Card>
      ) : null}
    </Modal>
  );
}

function Card({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const grow = useSharedValue(reduce ? 1 : 0.92);
  useEffect(() => {
    if (!reduce) grow.set(withSpring(1, { damping: 14, stiffness: 220 }));
  }, [grow, reduce]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: grow.get() }] }));

  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable
        style={[StyleSheet.absoluteFill, styles.veil]}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Close the bill"
      />
      <View style={styles.middle} pointerEvents="box-none">
        <Animated.View
          style={[styles.wrap, pop, { maxHeight: height - insets.top - insets.bottom - 64 }]}
          accessibilityViewIsModal>
          <Txt variant="eyebrow" color={colors.paper} style={styles.title} accessibilityRole="header">
            {title}
          </Txt>
          <View style={styles.card}>
            <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
              {children}
            </ScrollView>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={6}
              style={({ pressed }) => [styles.close, pressed && { opacity: 0.7 }]}>
              <Icon name="close" size={16} strokeWidth={3} color={colors.ink} />
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

/** The top of the card: the bill's or group's name, and one line (when, how many). */
export function PopupHead({ name, sub }: { name: string; sub: string }) {
  return (
    <View style={styles.head}>
      <Txt variant="title" numberOfLines={2}>
        {name}
      </Txt>
      <Txt variant="rowSub" color={colors.inkSoft}>
        {sub}
      </Txt>
    </View>
  );
}

/** A titled part of the card under a dashed rule. */
function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <View style={popupStyles.dashed} />
      <Txt variant="eyebrow" color={colors.inkSoft} style={styles.partTitle}>
        {title}
      </Txt>
      {children}
    </>
  );
}

/** A small face. You are lime everywhere else, which would vanish on the lime card, so here you're white. */
function Face({ id }: { id: PersonId }) {
  return (
    <View
      style={[styles.face, { backgroundColor: id === ME ? colors.paper : avatarColor(id) }]}>
      <Txt variant="micro">{letterOf(id)}</Txt>
    </View>
  );
}

/** PAID BY: everyone who put money in, most first, with what they put in. */
export function PaidBy({ rows }: { rows: { person: PersonId; amount: number }[] }) {
  if (!rows.length) return null;
  return (
    <Part title="PAID BY">
      {[...rows]
        .sort((a, b) => b.amount - a.amount)
        .map((x) => (
          <View
            key={x.person}
            style={styles.row}
            accessible
            accessibilityLabel={`${nameOf(x.person)} paid ${inr(x.amount)}`}>
            <Face id={x.person} />
            <Txt variant="body" numberOfLines={1} style={{ flex: 1 }}>
              {nameOf(x.person)}
            </Txt>
            <Txt variant="body" style={styles.num}>
              {inr(x.amount)}
            </Txt>
          </View>
        ))}
    </Part>
  );
}

/** The receipt's own pieces on lime: a dashed rule in ink, and softer ink for what isn't the point. */
export const popupStyles = StyleSheet.create({
  dashed: {
    borderTopWidth: stroke.s,
    borderTopColor: colors.ink,
    borderStyle: 'dashed',
    marginVertical: 10,
  },
});

const styles = StyleSheet.create({
  veil: { backgroundColor: colors.veil },
  middle: { flex: 1, justifyContent: 'center', paddingHorizontal: gutter },
  wrap: { width: '100%', maxWidth: 460, alignSelf: 'center' },
  title: { marginBottom: 10, marginLeft: 2 },
  card: {
    flexShrink: 1,
    borderWidth: stroke.l,
    borderColor: colors.ink,
    borderRadius: 22,
    backgroundColor: colors.brand,
    boxShadow: shadow.m,
    overflow: 'hidden',
  },
  body: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 18 },
  head: { marginBottom: 12, paddingRight: 48 },
  // The pay card's ×: a white circle with the app's outline.
  close: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: stroke.m,
    borderColor: colors.ink,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  partTitle: { marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40, paddingVertical: 4 },
  face: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: stroke.s,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  num: { fontVariant: ['tabular-nums'] },
});
