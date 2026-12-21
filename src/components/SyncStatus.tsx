import { Text } from 'react-native';

import { useBackendCtx, usePending } from '@/lib/BackendContext';

import { C } from '@/theme/tokens';

/** Pastille dans l'en-tête : état de la synchro et nombre d'écritures en attente sur l'appareil. */
export function SyncStatus() {
  const { settings, connectionError } = useBackendCtx();
  const pending = usePending();
  if (settings.mode === 'local') return <Text style={{ color: C.warningText, fontSize: 14, fontWeight: '600' }}>Démo locale</Text>;
  if (connectionError) return <Text style={{ color: C.danger, fontSize: 14, fontWeight: '700' }}>Hors ligne</Text>;
  if (pending > 0)
    return (
      <Text style={{ color: C.warningText, fontSize: 14, fontWeight: '700' }}>
        {pending} en attente
      </Text>
    );
  return <Text style={{ color: C.success, fontSize: 14, fontWeight: '600' }}>● Synchronisé</Text>;
}
