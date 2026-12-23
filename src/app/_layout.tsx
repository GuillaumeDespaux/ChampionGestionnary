import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { APP_NAME, AppTitle } from '@/components/AppTitle';
import { CallAlerts } from '@/components/CallAlerts';
import { HeaderStatus } from '@/components/SyncStatus';
import { VersionCheck } from '@/components/VersionCheck';
import { C } from '@/theme/tokens';
import { BackendProvider } from '@/lib/BackendContext';

export default function RootLayout() {
  return (
    <BackendProvider>
      <StatusBar style="dark" />
      <VersionCheck />
      <CallAlerts>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: C.card },
            headerTintColor: C.text,
            contentStyle: { backgroundColor: C.bg },
            headerRight: () => <HeaderStatus />,
          }}>
          <Stack.Screen name="index" options={{ title: APP_NAME, headerTitle: () => <AppTitle /> }} />
          <Stack.Screen name="settings" options={{ title: 'Synchronisation' }} />
          <Stack.Screen name="scan" options={{ title: 'Scanner un code' }} />
          <Stack.Screen name="contest/[id]/index" options={{ title: 'Concours' }} />
          <Stack.Screen name="contest/[id]/setup" options={{ title: 'Gestion' }} />
          <Stack.Screen name="contest/[id]/judges" options={{ title: 'Juges' }} />
          <Stack.Screen name="contest/[id]/devices" options={{ title: 'Appareils' }} />
          <Stack.Screen name="contest/[id]/calls" options={{ title: 'Appels' }} />
          <Stack.Screen name="contest/[id]/participants" options={{ title: 'Participants' }} />
          <Stack.Screen name="contest/[id]/judge" options={{ title: 'Notation' }} />
          <Stack.Screen name="contest/[id]/speaker" options={{ title: 'Écran speaker' }} />
          <Stack.Screen name="contest/[id]/ranking" options={{ title: 'Classement' }} />
          <Stack.Screen name="contest/[id]/public" options={{ title: 'Affichage public' }} />
          <Stack.Screen name="contest/[id]/access" options={{ title: 'Codes d’accès' }} />
        </Stack>
      </CallAlerts>
    </BackendProvider>
  );
}
