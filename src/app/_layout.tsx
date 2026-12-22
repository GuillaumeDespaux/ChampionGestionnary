import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { SyncStatus } from '@/components/SyncStatus';
import { VersionCheck } from '@/components/VersionCheck';
import { C } from '@/theme/tokens';
import { BackendProvider } from '@/lib/BackendContext';

export default function RootLayout() {
  return (
    <BackendProvider>
      <StatusBar style="dark" />
      <VersionCheck />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: C.card },
          headerTintColor: C.text,
          contentStyle: { backgroundColor: C.bg },
          headerRight: () => <SyncStatus />,
        }}>
        <Stack.Screen name="index" options={{ title: 'Championnat' }} />
        <Stack.Screen name="settings" options={{ title: 'Synchronisation' }} />
        <Stack.Screen name="scan" options={{ title: 'Scanner un code' }} />
        <Stack.Screen name="contest/[id]/index" options={{ title: 'Concours' }} />
        <Stack.Screen name="contest/[id]/setup" options={{ title: 'Configuration' }} />
        <Stack.Screen name="contest/[id]/judges" options={{ title: 'Juges' }} />
        <Stack.Screen name="contest/[id]/devices" options={{ title: 'Appareils' }} />
        <Stack.Screen name="contest/[id]/participants" options={{ title: 'Participants' }} />
        <Stack.Screen name="contest/[id]/judge" options={{ title: 'Notation' }} />
        <Stack.Screen name="contest/[id]/speaker" options={{ title: 'Écran speaker' }} />
        <Stack.Screen name="contest/[id]/ranking" options={{ title: 'Classement' }} />
        <Stack.Screen name="contest/[id]/public" options={{ title: 'Affichage public' }} />
        <Stack.Screen name="contest/[id]/access" options={{ title: 'Codes d’accès' }} />
      </Stack>
    </BackendProvider>
  );
}
