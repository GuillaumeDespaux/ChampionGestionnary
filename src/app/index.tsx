import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable } from 'react-native';

import { Badge, Button, C, Card, Chip, Field, H1, H2, Muted, Row, Screen, T } from '@/components/ui';
import { useBackend, useBackendCtx, useContests } from '@/lib/BackendContext';
import { buildContest, PRESETS, type PresetId } from '@/lib/presets';
import { CONTEST_STATUS_LABELS } from '@/lib/types';

export default function Home() {
  const backend = useBackend();
  const { settings, connectionError } = useBackendCtx();
  const contests = useContests();
  const [name, setName] = useState('');
  const [discipline, setDiscipline] = useState('');
  const [tables, setTables] = useState(1);
  const [preset, setPreset] = useState<PresetId>('pizza');
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    try {
      const id = await backend.createContest(buildContest(name.trim(), discipline.trim(), preset, tables));
      setName('');
      setDiscipline('');
      router.push(`/contest/${id}/setup`);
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
        <H2>Nouveau concours</H2>
        <Field label="Nom du concours" value={name} onChangeText={setName} placeholder="Championnat régional 2027" />
        <Field label="Discipline / type" value={discipline} onChangeText={setDiscipline} placeholder="Danse, gym, cuisine…" />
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
        <Button title="Créer le concours" onPress={create} disabled={!name.trim() || busy} />
      </Card>

      <H1>Concours</H1>
      {contests === undefined && <Muted>Chargement…</Muted>}
      {contests?.length === 0 && <Muted>Aucun concours pour l'instant.</Muted>}
      {contests?.map((c) => (
        <Pressable key={c.id} onPress={() => router.push(`/contest/${c.id}`)}>
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <H2>{c.name}</H2>
              <Badge
                label={CONTEST_STATUS_LABELS[c.status]}
                color={c.status === 'live' ? C.live : c.status === 'finished' ? C.success : '#64748B'}
              />
            </Row>
            <Muted>
              {c.discipline || 'Discipline libre'} · {c.tables.length} table{c.tables.length > 1 ? 's' : ''} ·{' '}
              {c.seats.length} juges par table · {c.roles.map((r) => r.name).join(', ')}
            </Muted>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
