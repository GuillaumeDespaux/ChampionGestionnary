import { router, useGlobalSearchParams, usePathname } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBackend, useBackendCtx, useCalls, useContest, useDevicePref } from '@/lib/BackendContext';
import { strongest } from '@/lib/backend';
import { callFrom, callKey, sinceText, sortCalls } from '@/lib/calls';
import { chronoNow } from '@/lib/clock';
import { getDeviceName } from '@/lib/device';
import type { OrgCall } from '@/lib/types';
import { useArrivalSignal } from '@/lib/useArrivalSignal';
import { C, font, radius, space } from '@/theme/tokens';

import { Icon } from './Icon';
import { Button, useLayout } from './ui';

/** Son des appels sur cet appareil, réglé dans la page « Appels ». */
export const useCallSound = () => useDevicePref('calls.sound', true);

/** L'heure, rafraîchie pour les « il y a 2 min ». */
export function useNow(every = 10_000): number {
  const [now, setNow] = useState(chronoNow);
  useEffect(() => {
    const t = setInterval(() => setNow(chronoNow()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}

export function useTakeCall(contestId: string) {
  const backend = useBackend();
  return async (call: OrgCall) => backend.takeCall(contestId, call, chronoNow(), await getDeviceName());
}

/**
 * Appels de l'équipe, en bas de tous les écrans de l'organisateur, quelle que soit la page.
 * Rien sur l'affichage public : la salle le regarde.
 */
export function CallAlerts({ children }: { children: ReactNode }) {
  const { memberships } = useBackendCtx();
  const hidden = usePathname().endsWith('/public');
  const mine = [...new Set(memberships.map((m) => m.contestId))].filter((id) => strongest(memberships, id)?.role === 'organizer');
  return (
    <View style={{ flex: 1 }}>
      {/* Sa propre zone sûre : sous le bandeau, la page n'ajoute pas une seconde marge en bas. */}
      <SafeAreaProvider style={{ flex: 1 }}>{children}</SafeAreaProvider>
      {!hidden && mine.map((id) => <Alerts key={id} contestId={id} />)}
    </View>
  );
}

function Alerts({ contestId }: { contestId: string }) {
  const calls = useCalls(contestId);
  const [sound] = useCallSound();
  const open = calls && sortCalls(calls).filter((c) => !c.takenAt);
  useArrivalSignal(open ? open.map(callKey) : null, sound);
  return open?.length ? <Bar contestId={contestId} call={open[0]} more={open.length - 1} /> : null;
}

function Bar({ contestId, call, more }: { contestId: string; call: OrgCall; more: number }) {
  const { bottom } = useSafeAreaInsets();
  const { tablet } = useLayout();
  const now = useNow();
  const take = useTakeCall(contestId);
  const contest = useContest(contestId);
  const here = useGlobalSearchParams<{ id?: string }>().id === contestId;
  const path = usePathname();
  const show = () => {
    if (!path.endsWith('/calls')) router.push(`/contest/${contestId}/calls`);
  };
  return (
    <View accessibilityLiveRegion="assertive" style={[st.bar, { paddingBottom: bottom + space.md }, tablet && { flexDirection: 'row', alignItems: 'center', gap: space.lg }]}>
      <Pressable accessibilityRole="button" accessibilityHint="Ouvre la liste des appels" onPress={show} style={[st.text, tablet && { flex: 1 }]}>
        <Icon name="hand" size={28} color="#FFFFFF" />
        <View style={{ flex: 1 }}>
          <Text style={st.title}>{callFrom(call)}</Text>
          {!!call.message && <Text numberOfLines={2} style={st.message}>« {call.message} »</Text>}
          <Text style={st.sub}>
            {[`Appel ${sinceText(call.at, now)}`, more > 0 && `${more} autre${more > 1 ? 's' : ''} en attente`, !here && contest?.name].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </Pressable>
      <Button title="Je m'en occupe" variant="secondary" onPress={() => take(call)} />
    </View>
  );
}

const st = StyleSheet.create({
  bar: { backgroundColor: C.danger, paddingTop: space.md, paddingHorizontal: space.lg, gap: space.md },
  text: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48, borderRadius: radius.md },
  title: { color: '#FFFFFF', fontSize: font.md, lineHeight: 23, fontWeight: '800' },
  message: { color: '#FFFFFF', fontSize: font.md, lineHeight: 23 },
  sub: { color: '#FFFFFF', fontSize: font.sm, lineHeight: 21 },
});
