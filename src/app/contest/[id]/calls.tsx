import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useCallSound, useNow, useTakeCall } from '@/components/CallAlerts';
import { Badge, Button, Card, Empty, Grid, H2, Loading, Muted, NoAccess, Row, Screen, T } from '@/components/ui';
import { useBackend, useCalls, useMyAccess } from '@/lib/BackendContext';
import { callFrom, callKey, callTime, sinceText, sortCalls } from '@/lib/calls';
import { chronoNow } from '@/lib/clock';
import type { OrgCall } from '@/lib/types';
import { font } from '@/theme/tokens';

const HISTORY = 50;

/** Appels de l'équipe : ceux à traiter, puis l'historique. Organisateur seulement. */
export default function Calls() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const backend = useBackend();
  const isOrg = useMyAccess(id)?.role === 'organizer';
  const calls = useCalls(id, isOrg);
  const [log, setLog] = useState<OrgCall[]>([]);
  const [sound, setSound] = useCallSound();
  const take = useTakeCall(id);
  const now = useNow();
  useEffect(() => {
    if (isOrg) return backend.watchCallLog(id, setLog);
  }, [backend, id, isOrg]);

  if (!isOrg) return <NoAccess />;
  if (!calls) return <Loading />;
  const open = sortCalls(calls);
  const past = [...log].sort((a, b) => b.at - a.at).slice(0, HISTORY);
  const by = (c: OrgCall) => (c.takenBy ? ` par la tablette ${c.takenBy}` : '');

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <H2>À traiter ({open.length})</H2>
        <Button title={sound ? 'Son activé' : 'Son coupé'} icon={sound ? 'bell' : 'bellOff'} variant={sound ? 'secondary' : 'ghost'} onPress={() => setSound(!sound)} />
      </Row>
      {!open.length && <Empty icon="hand" title="Aucun appel" text="Juges, accueil et speaker ont un bouton pour t'appeler. L'alerte s'affiche en bas de l'écran, quelle que soit la page ouverte." />}
      <Grid max={2}>
        {open.map((c) => (
          <Card key={callKey(c)} style={{ justifyContent: 'space-between' }}>
            <View style={{ gap: 6 }}>
              <T style={{ fontWeight: '700' }}>{callFrom(c)}</T>
              {!!c.message && <T style={{ fontSize: font.lg, lineHeight: 28 }}>« {c.message} »</T>}
              <Muted>Appel {sinceText(c.at, now)}, à {callTime(c.at)}</Muted>
              <Badge label={c.takenAt ? `Pris en charge à ${callTime(c.takenAt)}${by(c)}` : 'Personne ne s\'en occupe'} tone={c.takenAt ? 'success' : 'danger'} />
            </View>
            <Row wrap>
              {!c.takenAt && <Button title="Je m'en occupe" style={{ flex: 1 }} onPress={() => take(c)} />}
              <Button title="Terminé" icon="check" variant={c.takenAt ? 'success' : 'secondary'} style={{ flex: 1 }} onPress={() => backend.closeCall(id, c, chronoNow())} />
            </Row>
          </Card>
        ))}
      </Grid>
      {past.length > 0 && (
        <Card>
          <H2>Historique</H2>
          {past.map((c) => (
            <View key={callKey(c)}>
              <T style={{ fontWeight: '700' }}>{callFrom(c)}</T>
              {!!c.message && <T>« {c.message} »</T>}
              <Muted>
                {[`Appel à ${callTime(c.at)}`, c.takenAt && `pris en charge à ${callTime(c.takenAt)}${by(c)}`, c.closedAt && `terminé à ${callTime(c.closedAt)}`].filter(Boolean).join(', ')}
              </Muted>
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}
