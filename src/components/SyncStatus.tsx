import { useGlobalSearchParams, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { useBackendCtx, useConnection, usePending } from '@/lib/BackendContext';
import { chronoNow } from '@/lib/clock';
import { CallButton } from '@/components/CallButton';
import { useLayout } from '@/components/ui';
import { C } from '@/theme/tokens';

const hour = () => new Date(chronoNow()).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

/**
 * L'heure, à côté de l'état de la synchro : une tablette verrouillée sur l'app n'affiche plus celle d'Android.
 * C'est l'heure commune du chrono, donc la même sur toutes les tablettes.
 */
function HeaderClock() {
  const [time, setTime] = useState(hour);
  useEffect(() => {
    // Le texte ne change qu'une fois par minute : React ne redessine rien entre-temps.
    const t = setInterval(() => setTime(hour()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <Text accessibilityLabel={`Il est ${time}`} maxFontSizeMultiplier={1.3} style={{ color: C.text, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
      {time}
    </Text>
  );
}

/** Droite de l'en-tête : appel à l'organisation (chez le juge, il est à côté de la cloche), synchro puis heure sur tablette, l'heure au-dessus sur téléphone pour laisser la place au titre. */
export function HeaderStatus() {
  const { tablet } = useLayout();
  const { id } = useGlobalSearchParams<{ id?: string }>();
  const path = usePathname();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      {!!id && path.startsWith('/contest/') && !path.endsWith('/judge') && <CallButton contestId={id} />}
      <View style={tablet ? { flexDirection: 'row', alignItems: 'center', gap: 12 } : { flexDirection: 'column-reverse', alignItems: 'flex-end' }}>
        <SyncStatus />
        <HeaderClock />
      </View>
    </View>
  );
}

/** Pastille dans l'en-tête : état de la synchro et nombre d'écritures en attente sur l'appareil. */
function SyncStatus() {
  const { settings, connectionError } = useBackendCtx();
  const pending = usePending();
  const connection = useConnection();
  if (settings.mode === 'local') return <Text style={{ color: C.warningText, fontSize: 14, fontWeight: '600' }}>Démo locale</Text>;
  if (connectionError || connection === 'offline')
    return (
      <Text style={{ color: C.danger, fontSize: 14, fontWeight: '700' }}>
        {pending > 0 ? `Hors ligne · ${pending} en attente` : 'Hors ligne'}
      </Text>
    );
  if (pending > 0)
    return (
      <Text style={{ color: C.warningText, fontSize: 14, fontWeight: '700' }}>
        {pending} en attente
      </Text>
    );
  if (connection === 'connecting') return <Text style={{ color: C.muted, fontSize: 14, fontWeight: '600' }}>Connexion…</Text>;
  return <Text style={{ color: C.success, fontSize: 14, fontWeight: '600' }}>● Synchronisé</Text>;
}
