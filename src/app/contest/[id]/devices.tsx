import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';

import { Badge, Button, Card, Empty, Grid, H2, Loading, Muted, NoAccess, Row, Screen, T } from '@/components/ui';
import { useBackend, useContest, useMyAccess } from '@/lib/BackendContext';
import { compareVersions } from '@/lib/compareVersions';
import { findJudge, judgeName } from '@/lib/judges';
import { ACCESS_ORDER, ROLE_LABELS, type BlockedDevice, type Device } from '@/lib/types';
import { APP_VERSION } from '@/lib/version';
import { C, font } from '@/theme/tokens';

const time = (at: number) =>
  new Date(at).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Tablettes connectées au concours : l'organisateur peut les déconnecter ou les bloquer à distance. */
export default function Devices() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const backend = useBackend();
  const contest = useContest(id);
  const isOrg = useMyAccess(id)?.role === 'organizer';
  const [devices, setDevices] = useState<Device[]>([]);
  const [blocked, setBlocked] = useState<BlockedDevice[]>([]);

  useEffect(() => {
    if (!isOrg) return;
    const stops = [backend.watchDevices(id, setDevices), backend.watchBlocked(id, setBlocked)];
    return () => stops.forEach((s) => s());
  }, [backend, id, isOrg]);

  if (!isOrg) return <NoAccess />;
  if (!contest) return <Loading />;
  if (backend.kind === 'local')
    return (
      <Screen>
        <Empty icon="tablet" title="Un seul appareil en mode démo" text="La liste se remplit quand plusieurs tablettes sont reliées par Firebase." />
      </Screen>
    );

  const mine = backend.deviceUid();
  const who = (d: Device) => {
    const j = findJudge(contest, d.judgeId);
    return j ? judgeName(j) : ROLE_LABELS[d.role];
  };
  const title = (d: { device: string }) => (d.device ? `Tablette ${d.device}` : 'Tablette sans numéro');
  const sorted = [...devices].sort(
    (a, b) => ACCESS_ORDER.indexOf(a.role) - ACCESS_ORDER.indexOf(b.role) || a.device.localeCompare(b.device, 'fr', { numeric: true }),
  );
  const team = devices.filter((d) => d.role !== 'organizer');

  const wanted = contest.minVersion && compareVersions(contest.minVersion, APP_VERSION) > 0 ? contest.minVersion : APP_VERSION;
  const isOld = (d: Device) => compareVersions(d.version, wanted) < 0;
  const old = devices.filter(isOld).length;

  const disconnect = (d: Device) =>
    Alert.alert(
      `Déconnecter ${title(d)} ?`,
      `Elle est utilisée par : ${who(d)}. Les notes qu'elle n'a pas encore envoyées seront perdues.\n\nBloquer : pour une tablette perdue ou volée, elle ne pourra plus revenir, même avec un badge.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Bloquer',
          style: 'destructive',
          onPress: () => backend.disconnect(id, [d], { uid: d.uid, device: d.device, label: who(d), at: Date.now() }),
        },
        { text: 'Déconnecter', onPress: () => backend.disconnect(id, [d]) },
      ],
    );

  const disconnectAll = () =>
    Alert.alert(
      'Déconnecter toute l\'équipe ?',
      `${team.length} appareil${team.length > 1 ? 's' : ''} sur ${devices.length}. Les organisateurs restent connectés et les badges restent valables : chacun scanne à nouveau le sien pour revenir. Vérifie avant que toutes les tablettes affichent « Synchronisé ».`,
      [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Déconnecter', style: 'destructive', onPress: () => backend.disconnect(id, team) },
      ],
    );

  return (
    <Screen>
      <Card>
        <T style={{ fontWeight: '700' }}>Version de l'app : {APP_VERSION} sur cet appareil</T>
        <Muted>
          {old === 0
            ? 'Toutes les tablettes connectées sont à jour.'
            : `${old} tablette${old > 1 ? 's' : ''} à mettre à jour avant le concours.`}
          {contest.minVersion ? ` Version demandée : ${contest.minVersion} ou plus récente.` : ''}
        </Muted>
        {(!contest.minVersion || compareVersions(contest.minVersion, APP_VERSION) < 0) && (
          <Button
            fit
            title={`Demander la version ${APP_VERSION} partout`}
            variant="secondary"
            onPress={() => backend.updateContest(id, { minVersion: APP_VERSION })}
          />
        )}
      </Card>
      <Grid max={3}>
      {sorted.map((d) => (
        <Card key={d.uid} style={{ justifyContent: 'space-between' }}>
          <Row style={{ alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '700', fontSize: font.lg }}>{title(d)}</T>
              <T>{who(d)}</T>
              <T style={isOld(d) && { color: C.danger, fontWeight: '700' }}>
                {d.version ? `Version ${d.version}` : 'Version ancienne (avant 1.1.0)'}
                {isOld(d) ? ' · à mettre à jour' : ''}
              </T>
              <Muted>Dernière activité : {time(d.lastSeenAt ?? d.joinedAt)}</Muted>
            </View>
            <Badge label={d.uid === mine ? 'Cet appareil' : ROLE_LABELS[d.role]} tone={d.uid === mine ? 'success' : 'primary'} />
          </Row>
          {d.uid !== mine && <Button title="Déconnecter" variant="danger" onPress={() => disconnect(d)} />}
        </Card>
      ))}
      </Grid>
      {team.length > 0 && <Button fit title="Déconnecter toute l'équipe" variant="secondary" onPress={disconnectAll} />}

      {blocked.length > 0 && <H2>Bloqués</H2>}
      <Grid max={3}>
      {blocked.map((b) => (
        <Card key={b.uid}>
          <T style={{ fontWeight: '700' }}>{title(b)}</T>
          <Muted>
            {b.label} · bloquée le {time(b.at)}
          </Muted>
          <Button title="Débloquer" variant="secondary" onPress={() => backend.unblock(id, b.uid)} />
        </Card>
      ))}
      </Grid>
    </Screen>
  );
}
