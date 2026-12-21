import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable } from 'react-native';

import { Badge, Button, C, Card, Chip, Field, H1, H2, Muted, Row, Screen, T } from '@/components/ui';
import { expectedCodes, homeRoute } from '@/lib/access';
import { useJoin } from '@/lib/useJoin';
import { useBackend, useBackendCtx, useContest } from '@/lib/BackendContext';
import { buildContest, PRESETS, type PresetId } from '@/lib/presets';
import { CONTEST_STATUS_LABELS, newCode, ROLE_LABELS, type Membership } from '@/lib/types';

export default function Home() {
  const backend = useBackend();
  const { settings, connectionError, memberships, addMembership } = useBackendCtx();
  const [code, setCode] = useState('');
  const { join: joinWith, joining } = useJoin();
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [discipline, setDiscipline] = useState('');
  const [tables, setTables] = useState(1);
  const [preset, setPreset] = useState<PresetId>('pizza');
  const [busy, setBusy] = useState(false);

  const join = async () => {
    if (await joinWith(code)) setCode('');
  };

  const create = async () => {
    setBusy(true);
    try {
      const data = buildContest(name.trim(), discipline.trim(), preset, tables);
      const m = await backend.createContest(data, (id) =>
        expectedCodes({ ...data, id }).map((c) => ({ ...c, code: newCode(), createdAt: Date.now() })),
      );
      await addMembership(m);
      setName('');
      setDiscipline('');
      setShowCreate(false);
      router.push(`/contest/${m.contestId}/setup`);
    } catch (e) {
      Alert.alert('Création impossible', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Pressable onPress={() => router.push('/settings')}>
        <Card style={{ borderColor: settings.mode === 'firebase' && !connectionError ? C.success : C.warning }}>
          <T>
            {settings.mode === 'firebase'
              ? connectionError
                ? '⚠️ Firebase : problème de connexion (toucher pour voir)'
                : `🟢 Synchronisé en direct (Firebase : ${settings.firebase.projectId})`
              : '🟠 Mode démo : données sur cet appareil uniquement'}
          </T>
          <Muted>Toucher pour configurer la synchronisation entre appareils</Muted>
        </Card>
      </Pressable>

      <Card>
        <H2>Rejoindre avec un code</H2>
        <Muted>Juge, speaker, accueil, affichage public : scanne le QR code ou tape le code donné par l'organisateur.</Muted>
        <Button title="📷 Scanner un QR code" onPress={() => router.push('/scan')} />
        <Row style={{ alignItems: 'flex-end' }}>
          <Field
            label="Code d'accès"
            value={code}
            onChangeText={(v) => setCode(v.toUpperCase())}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={6}
            placeholder="ABC123"
            style={{ fontSize: 24, letterSpacing: 4, textAlign: 'center' }}
          />
          <Button title={joining ? '…' : 'Rejoindre'} onPress={join} disabled={code.trim().length < 6 || joining} style={{ marginBottom: 12 }} />
        </Row>
      </Card>

      <H1>Mes accès</H1>
      {memberships.length === 0 && <Muted>Aucun accès sur cet appareil pour l'instant.</Muted>}
      {memberships.map((m) => (
        <AccessRow key={m.code} m={m} />
      ))}

      <Button
        title={showCreate ? 'Fermer' : '+ Créer un concours (organisateur)'}
        variant="secondary"
        onPress={() => setShowCreate(!showCreate)}
      />
      {showCreate && (
        <Card>
          <H2>Nouveau concours</H2>
          <Field label="Nom du concours" value={name} onChangeText={setName} placeholder="Championnat régional 2027" />
          <Field label="Discipline / type" value={discipline} onChangeText={setDiscipline} placeholder="Pizza, cuisine…" />
          <Muted>Grille de notation de départ (modifiable ensuite)</Muted>
          <Row wrap>
            {(Object.keys(PRESETS) as PresetId[]).map((k) => (
              <Chip key={k} label={PRESETS[k].label} active={preset === k} onPress={() => setPreset(k)} />
            ))}
          </Row>
          <Muted>Tables de jury (toutes avec la même composition)</Muted>
          <Row wrap>
            <Chip label="Une seule table" active={tables === 1} onPress={() => setTables(1)} />
            {[2, 3, 4].map((n) => (
              <Chip key={n} label={`${n} tables`} active={tables === n} onPress={() => setTables(n)} />
            ))}
          </Row>
          <Muted>Cet appareil deviendra organisateur. Les codes des juges, du speaker et de l'accueil sont créés automatiquement.</Muted>
          <Button title="Créer le concours" onPress={create} disabled={!name.trim() || busy} />
        </Card>
      )}
    </Screen>
  );
}

function AccessRow({ m }: { m: Membership }) {
  const contest = useContest(m.contestId);
  const { removeMembership } = useBackendCtx();
  return (
    <Pressable
      onPress={() => router.push(homeRoute(m.contestId, m.role) as never)}
      onLongPress={() =>
        Alert.alert('Retirer cet accès de la tablette ?', m.label, [
          { text: 'Annuler', style: 'cancel' },
          { text: 'Retirer', style: 'destructive', onPress: () => removeMembership(m.code) },
        ])
      }>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>{contest?.name ?? (contest === null ? 'Concours introuvable' : 'Chargement…')}</H2>
          {contest && (
            <Badge
              label={CONTEST_STATUS_LABELS[contest.status]}
              color={contest.status === 'live' ? C.live : contest.status === 'finished' ? C.success : '#64748B'}
            />
          )}
        </Row>
        <Row>
          <Badge label={ROLE_LABELS[m.role]} color={C.primary} />
          {m.role === 'judge' && <Muted>{m.label}</Muted>}
        </Row>
        <Muted>Appui long pour retirer cet accès de la tablette.</Muted>
      </Card>
    </Pressable>
  );
}
