import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { ToastHost } from '@/components/Toast';
import { LIVE } from '@/data/mode';
import { loadSession, useSession } from '@/data/session';
import { syncNow, useLiveSync } from '@/data/sync';
import '@/lib/webPage';
import { colors } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync();
// Live mode: read this phone's session while the splash is still up.
loadSession();

/** The longest the web build waits for its first sync before drawing anyway. */
const FIRST_SYNC_WAIT_MS = 8000;

/**
 * The + screen, the camera and Check it: full screens that slide up. `quiet` (set by Create bill on
 * Check it) takes the slide away, so closing them all at once to show the new bill doesn't slide
 * Home into view first (the founder, 21 Nov).
 */
const popUp = ({ route }: { route: { params?: object } }) => ({
  presentation: 'fullScreenModal' as const,
  animation: (route.params as { quiet?: string } | undefined)?.quiet
    ? ('none' as const)
    : ('slide_from_bottom' as const),
});

export default function RootLayout() {
  // Font keys here must match `fonts` in src/theme/tokens.ts.
  // Bricolage Grotesque everywhere (the founder's call, 27 Oct; it was Bowlby One and Rethink Sans).
  // The text weights are cut at the font's text optical size; Display is the ExtraBold cut at a
  // larger optical size (48), tighter and with more character, for headings and big amounts.
  const [loaded, error] = useFonts({
    'BricolageGrotesque-Medium': require('../../assets/fonts/BricolageGrotesque-Medium.ttf'),
    'BricolageGrotesque-Bold': require('../../assets/fonts/BricolageGrotesque-Bold.ttf'),
    'BricolageGrotesque-ExtraBold': require('../../assets/fonts/BricolageGrotesque-ExtraBold.ttf'),
    'BricolageGrotesque-Display': require('../../assets/fonts/BricolageGrotesque-Display.ttf'),
    'BricolageGrotesque-Condensed': require('../../assets/fonts/BricolageGrotesque-Condensed.ttf'),
    'ArchivoExpanded-Black': require('../../assets/fonts/ArchivoExpanded-Black.ttf'),
  });

  // Demo mode is always signed in. Live mode opens the app once you're signed in and named;
  // until then everyone is sent to the sign-in screen.
  const session = useSession();
  const inApp = !LIVE || (session.status === 'signedIn' && !session.needsProfile);
  useLiveSync(session.status === 'signedIn');

  // The web build in live mode opens on whatever address it was given (the website sends people
  // straight to /app/bill/<id>, /app/group/new…), not on Home. A screen drawn before the first
  // sync would show an empty store, and some don't redraw when it lands. So a load that's
  // already signed in waits for that first sync (or a few seconds), once. A phone starts on
  // Home as it always has.
  const [booted, setBooted] = useState(!(LIVE && Platform.OS === 'web'));
  useEffect(() => {
    if (booted || session.status === 'loading') return;
    if (session.status !== 'signedIn') {
      setBooted(true);
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      setBooted(true);
    };
    // The same sync `useLiveSync` starts (it's shared); a failure is its toast, not ours.
    syncNow().catch(() => undefined).finally(finish);
    const t = setTimeout(finish, FIRST_SYNC_WAIT_MS);
    return () => clearTimeout(t);
  }, [booted, session.status]);

  const ready = (loaded || !!error) && session.status !== 'loading' && booted;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.page } }}>
        {/* Live mode: the app, once you're signed in. Demo mode: always. */}
        <Stack.Protected guard={inApp}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="add" options={popUp} />
          <Stack.Screen name="scan" options={popUp} />
          {/* Screens opened from a full-screen one (the + screen, the camera) are full screens too.
              Left as plain pushes, iOS shows them as a pull-down card on top. */}
          <Stack.Screen name="review" options={popUp} />
          <Stack.Screen name="activity" />
          <Stack.Screen name="profile" />
          {/* Your dashboard: from your face on Home, not a tab any more (21 Nov). */}
          <Stack.Screen name="dashboard" />
          <Stack.Screen name="friends" />
          {/* A bill just made on Check it appears at once, over Home (`review.tsx`): sliding in, it
              showed Home under it first. */}
          <Stack.Screen
            name="bill/[id]"
            options={({ route }) => ({
              animation: (route.params as { new?: string } | undefined)?.new ? 'none' : 'default',
            })}
          />
          <Stack.Screen name="person/[id]" />
          <Stack.Screen
            name="group/new"
            options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
          />
          <Stack.Screen
            name="recurring"
            options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
          />
          <Stack.Screen name="settle" />
        </Stack.Protected>
        <Stack.Protected guard={!inApp}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
      </Stack>
      <ToastHost />
    </GestureHandlerRootView>
  );
}
