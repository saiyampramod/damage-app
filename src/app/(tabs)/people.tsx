import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedRef,
  useAnimatedScrollHandler,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { SearchField, TabTop, Tags } from '@/components/ledger/parts';
import { Coin, CoinStats, ROW } from '@/components/people/Stones';
import { Txt } from '@/components/Txt';
import { chats, sortChats } from '@/data/chats';
import { useStore } from '@/data/store';
import { colors } from '@/theme/tokens';

type Show = 'all' | 'in' | 'out';
const SHOW: [Show, string][] = [
  ['all', 'Everyone'],
  ['in', 'Owe you'],
  ['out', 'You owe'],
];

/** Height of the floating nav bar. */
const DOCK = 64;

/**
 * People: search, Everyone / Owe you / You owe, then everyone as a stack of coins you flip
 * through (`people/Stones`, the founder's sketch, 27 Oct). Always circles. One person in focus at
 * a time, facing you, with their details in the margins; the rest tipped back above and below.
 * The stack runs to the bottom of the screen, behind the nav bar, so nothing is cut off above it.
 * Latest first. Groups are on Bills now; no friend circles.
 *
 * It loops (the founder, 27 Oct: "circular, like infinite"): the list is repeated end to end and
 * you start in the middle copy, so there are people above you from the start. When a flick comes
 * to rest far from the middle it hops back to the same person in the middle copy, which looks
 * identical. Only the coins near the screen are drawn. Fewer than three people don't loop.
 */
export default function PeopleScreen() {
  // The example data changes in place, so this must not be memoised by the React Compiler.
  'use no memo';

  useStore();
  const insets = useSafeAreaInsets();
  const [show, setShow] = useState<Show>('all');
  const [q, setQ] = useState('');
  const [areaH, setAreaH] = useState(0);
  const [focus, setFocus] = useState(0);
  const scrollY = useSharedValue(0);
  const lastIdx = useSharedValue(0);
  const scroller = useAnimatedRef<Animated.ScrollView>();

  const query = q.trim().toLowerCase();
  const list = sortChats(
    chats()
      .filter((c) => c.kind === 'person')
      .filter((c) => !query || c.name.toLowerCase().includes(query))
      .filter((c) => show === 'all' || (show === 'in' ? c.amount >= 0.5 : c.amount <= -0.5)),
    'latest',
  );

  // The loop: the list repeated end to end, starting in the middle copy.
  const N = list.length;
  const loop = N >= 3;
  const cycles = loop ? Math.max(3, Math.ceil(600 / N)) : 1;
  const total = N * cycles;
  const home = loop ? N * Math.floor(cycles / 2) : 0;
  const personAt = (i: number) => list[((i % N) + N) % N];

  // Hop back to the middle copy when a flick stops far from it. Same person, same picture.
  const recenter = (y: number) => {
    if (!loop) return;
    const i = Math.round(y / ROW);
    if (Math.abs(i - home) < N * Math.max(1, Math.floor(cycles / 4))) return;
    const j = home + ((((i - home) % N) + N) % N);
    scroller.current?.scrollTo({ y: j * ROW, animated: false });
    scrollY.set(j * ROW);
    lastIdx.set(j);
    setFocus(j);
  };
  const recenterRef = useRef(recenter);
  recenterRef.current = recenter;
  const callRecenter = useCallback((y: number) => recenterRef.current(y), []);

  // Follows the finger: every coin reads `scrollY`; the one at the front becomes `focus`.
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      const y = e.contentOffset.y;
      scrollY.set(y);
      const i = Math.max(0, Math.round(y / ROW));
      if (i !== lastIdx.get()) {
        lastIdx.set(i);
        scheduleOnRN(setFocus, i);
      }
    },
    onMomentumEnd: (e) => {
      scheduleOnRN(callRecenter, e.contentOffset.y);
    },
  });

  // A new filter or search starts again at the first person, in the middle copy.
  const ready = areaH > 0 && N > 0;
  useEffect(() => {
    if (!ready) return;
    scroller.current?.scrollTo({ y: home * ROW, animated: false });
    scrollY.set(home * ROW);
    lastIdx.set(home);
    setFocus(home);
  }, [show, query, N, home, ready, scroller, scrollY, lastIdx]);

  // The focus line: the middle of what the nav bar leaves visible.
  const dockRoom = Math.max(insets.bottom, 12) + 6 + DOCK;
  const focusY = Math.max(ROW, (areaH - dockRoom) / 2);
  const front = N ? (loop ? personAt(focus) : list[Math.min(focus, N - 1)]) : undefined;
  // Only the coins near the screen: a few above the front one, more below (the stack runs to the bottom).
  const from = Math.max(0, focus - 8);
  const to = Math.min(total - 1, focus + 10);
  const shown: number[] = [];
  for (let i = from; i <= to; i++) shown.push(i);
  const padTop = focusY - ROW / 2;

  const empty = query
    ? `Nobody matches “${q.trim()}”.`
    : show === 'in'
      ? 'Nobody owes you right now.'
      : show === 'out'
        ? 'You don’t owe anyone.'
        : 'Nobody here yet.';

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ paddingTop: insets.top + 12 }}>
        <TabTop title="People" />
        <SearchField value={q} onChange={setQ} placeholder="Search people" />
        <Tags label="Show" options={SHOW} value={show} onChange={setShow} />
      </View>
      {/* Runs to the bottom edge; the nav bar floats over it. */}
      <View style={styles.area} onLayout={(e) => setAreaH(e.nativeEvent.layout.height)}>
        {list.length && areaH ? (
          <>
            <Animated.ScrollView
              ref={scroller}
              onScroll={onScroll}
              scrollEventThrottle={16}
              snapToInterval={ROW}
              decelerationRate="fast"
              contentOffset={{ x: 0, y: home * ROW }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled">
              <View style={{ height: padTop + total * ROW + (areaH - focusY - ROW / 2) }}>
                {shown.map((i) => (
                  <View key={i} style={[styles.place, { top: padTop + i * ROW }]}>
                    <Coin
                      chat={personAt(i)}
                      index={i}
                      scrollY={scrollY}
                      focused={i === focus}
                      onFocusMe={() => scroller.current?.scrollTo({ y: i * ROW, animated: true })}
                    />
                  </View>
                ))}
              </View>
            </Animated.ScrollView>
            {front ? <CoinStats chat={front} focusY={focusY} scrollY={scrollY} /> : null}
          </>
        ) : list.length ? null : (
          <Txt variant="body" color={colors.inkSoft} style={styles.empty}>
            {empty}
          </Txt>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  area: { flex: 1, marginTop: 4 },
  place: { position: 'absolute', left: 0, right: 0 },
  empty: { textAlign: 'center', padding: 24 },
});
