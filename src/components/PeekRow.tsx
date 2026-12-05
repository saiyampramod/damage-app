/**
 * A sideways-scrolling row where the next item always shows about 30% (the founder's rule,
 * 27 Oct): you see whole items, then a third of the next one, so it's obvious the row scrolls.
 * Every item must be `item` wide. The 30% is of the thing you see (`face`, e.g. the circle),
 * not the slot around it, so a 46 px disc in a 58 px slot still shows 30% of the disc. The row
 * measures itself and sets the gap between items to make the peek land; the gap never goes below
 * `gap`. When everything fits there's nothing to scroll, so it just uses `gap`.
 */
import { Children, useState, type ReactNode } from 'react';
import { ScrollView, type ScrollViewProps } from 'react-native';

/** How much of the next item shows. */
export const PEEK = 0.3;

/**
 * The gap that shows whole items and PEEK of the next one's face, in `avail` width. `face` is the
 * width of the thing you see in each item, one number for all or one per item (Home's faces grow
 * with the money). Takes as many whole items as fit with at least `minGap` between them.
 */
export function peekGap(avail: number, item: number, minGap: number, face: number | number[] = item): number {
  const faceAt = (i: number) => (Array.isArray(face) ? (face[i] ?? item) : face);
  const peekAt = (k: number) => (item - faceAt(k)) / 2 + PEEK * faceAt(k);
  let k = Math.max(1, Math.floor(avail / (item + minGap)));
  while (k > 1 && k * (item + minGap) + peekAt(k) > avail) k -= 1;
  return Math.max(minGap, (avail - peekAt(k) - k * item) / k);
}

type Props = Omit<ScrollViewProps, 'horizontal'> & {
  /** Every item's width. */
  item: number;
  /** Width of the thing you see, centred in the item (a circle in a wider slot): one for all, or one per item. Defaults to `item`. */
  face?: number | number[];
  /** The gap between items when they all fit. */
  gap?: number;
  /** The smallest the gap may get to make the peek land. Defaults to `gap`. */
  minGap?: number;
  /** Room before the first item (and after the last). */
  lead?: number;
  /** Snap item by item. */
  snap?: boolean;
  children: ReactNode;
};

export function PeekRow({
  item,
  face = item,
  gap = 10,
  minGap = gap,
  lead = 0,
  snap = false,
  contentContainerStyle,
  onLayout,
  children,
  ...rest
}: Props) {
  const [w, setW] = useState(0);
  const n = Children.toArray(children).length;
  const avail = w - lead;
  const fits = n * item + (n - 1) * gap <= avail;
  const g = !w || fits ? gap : peekGap(avail, item, minGap, face);
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={snap ? item + g : undefined}
      decelerationRate={snap ? 'fast' : undefined}
      onLayout={(e) => {
        setW(e.nativeEvent.layout.width);
        onLayout?.(e);
      }}
      contentContainerStyle={[contentContainerStyle, { gap: g, paddingLeft: lead, paddingRight: lead }]}
      {...rest}>
      {children}
    </ScrollView>
  );
}
