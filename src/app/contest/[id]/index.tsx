import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Alert, useWindowDimensions, View } from 'react-native';

import { Badge, Button, C, Card, Chip, H1, Muted, Row, Screen, T } from '@/components/ui';
import { useBackend, useContest, useParticipants, useScores } from '@/lib/BackendContext';
import { CONTEST_STATUS_LABELS, type ContestStatus } from '@/lib/types';

export default function ContestHub() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const backend = useBackend();
  const contest = useContest(id);
  const participants = useParticipants(id);
  const scores = useScores(id);
  const { width } = useWindowDimensions();

  if (contest === undefined) return <Screen><Muted>Chargement…</Muted></Screen>;
  if (contest === null) return <Screen><Muted>Concours introuvable.</Muted></Screen>;

  const count = (s: string) => participants.filter((p) => p.status === s).length;
  const tileWidth = width > 700 ? '31%' : '47%';

  const tiles: { title: string; sub: string; href: string; color: string }[] = [
    { title: '🛠  Gestion', sub: 'Critères, tables, juges', href: 'setup', color: C.cardAlt },
    { title: '👥  Participants', sub: 'Arrivées, passages, fin', href: 'participants', color: C.primary },
    { title: '⚖️  Juge', sub: 'Saisir les notes', href: 'judge', color: C.warning },
    { title: '🎤  Speaker', sub: 'Infos en direct', href: 'speaker', color: C.live },
    { title: '🏆  Classement', sub: 'Résultats live (régie)', href: 'ranking', color: C.success },
    { title: '📺  Affichage public', sub: 'Ordre et horaires, sans notes', href: 'public', color: '#7C3AED' },
  ];

  const setStatus = (status: ContestStatus) => backend.updateContest(id, { status });

  return (
    <Screen>
      <Stack.Screen options={{ title: contest.name }} />
      <Row style={{ justifyContent: 'space-between' }}>
        <H1>{contest.name}</H1>
        <Badge
          label={CONTEST_STATUS_LABELS[contest.status]}
          color={contest.status === 'live' ? C.live : contest.status === 'finished' ? C.success : '#64748B'}
        />
      </Row>
      <Muted>{contest.discipline}</Muted>

      <Row wrap>
        {(['draft', 'live', 'finished'] as const).map((s) => (
          <Chip key={s} label={CONTEST_STATUS_LABELS[s]} active={contest.status === s} onPress={() => setStatus(s)} />
        ))}
      </Row>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flexShrink: 1 }}>
            <T style={{ fontWeight: '700' }}>Résultats sur l'écran speaker</T>
            <Muted>
              {contest.resultsPublished
                ? 'Publiés : le speaker voit le classement.'
                : 'Masqués : le speaker ne voit que les infos des participants, aucune note.'}
            </Muted>
          </View>
          <Button
            title={contest.resultsPublished ? 'Masquer' : 'Publier'}
            variant={contest.resultsPublished ? 'secondary' : 'success'}
            onPress={() => backend.updateContest(id, { resultsPublished: !contest.resultsPublished })}
          />
        </Row>
      </Card>

      <Card>
        <Row wrap style={{ justifyContent: 'space-around' }}>
          <Stat label="Inscrits" value={participants.length} />
          <Stat label="Arrivés" value={count('arrived')} />
          <Stat label="En cours" value={count('ongoing')} />
          <Stat label="Terminés" value={count('done')} />
          <Stat label="Notes reçues" value={scores.length} />
        </Row>
      </Card>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {tiles.map((t) => (
          <View key={t.href} style={{ width: tileWidth }}>
            <Card style={{ backgroundColor: t.color, minHeight: 110, justifyContent: 'center' }}>
              <Button
                title={t.title}
                variant="ghost"
                style={{ borderWidth: 0 }}
                onPress={() => router.push(`/contest/${id}/${t.href}` as never)}
              />
              <Muted style={{ textAlign: 'center', color: '#E2E8F0' }}>{t.sub}</Muted>
            </Card>
          </View>
        ))}
      </View>

      <Button
        title="Supprimer ce concours"
        variant="danger"
        onPress={() =>
          Alert.alert('Supprimer ?', `Le concours « ${contest.name} » et toutes ses notes seront effacés.`, [
            { text: 'Annuler', style: 'cancel' },
            {
              text: 'Supprimer',
              style: 'destructive',
              onPress: async () => {
                await backend.deleteContest(id);
                router.back();
              },
            },
          ])
        }
      />
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={{ alignItems: 'center', minWidth: 80, padding: 4 }}>
      <T style={{ fontSize: 28, fontWeight: '800' }}>{value}</T>
      <Muted>{label}</Muted>
    </View>
  );
}
