import { Text } from 'react-native';

import { useBackendCtx, usePending } from '@/lib/BackendContext';

import { C } from './ui';

/** Pastille dans l'en-tête : état de la synchro et nombre d'écritures en attente sur l'appareil. */
export function SyncStatus() {
  const { settings, connectionError } = useBackendCtx();
  const pending = usePending();
  if (settings.mode === 'local') return <Text style={{ color: C.warning, fontSize: 13 }}>Démo locale</Text>;
  if (connectionError) return <Text style={{ color: C.danger, fontSize: 13 }}>⚠️ Connexion</Text>;
  if (pending > 0)
    return (
      <Text style={{ color: C.warning, fontSize: 13, fontWeight: '700' }}>
        ⏳ {pending} en attente d'envoi
      </Text>
    );
  return <Text style={{ color: C.success, fontSize: 13 }}>● Synchronisé</Text>;
}
