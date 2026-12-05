import { Tabs } from 'expo-router';

import { NavDock } from '@/components/NavDock';
import { colors } from '@/theme/tokens';

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <NavDock {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.page } }}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="people" options={{ title: 'People' }} />
      <Tabs.Screen name="bills" options={{ title: 'Bills' }} />
      {/* Groups has the last spot (the founder, 21 Nov); the Dashboard moved to your profile button. */}
      <Tabs.Screen name="groups" options={{ title: 'Groups' }} />
    </Tabs>
  );
}
