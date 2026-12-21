import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Alert, Pressable, useWindowDimensions, View } from 'react-native';

import { Icon, type IconName } from '@/components/Icon';
import { Badge, Button, Card, H1, H2, Muted, NavCard, NoAccess, Progress, Row, Screen, Segmented, T } from '@/components/ui';
import { useBackend, useBackendCtx, useContest, useMyAccess, useParticipants, useScores } from '@/lib/BackendContext';
import { ranking } from '@/lib/scoring';
import { CONTEST_STATUS_LABELS, type ContestStatus } from '@/lib/types';
import { C, font } from '@/theme/tokens';

export default function ContestHub() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const backend = useBackend();
  const contest = useContest(id);
  const access = useMyAccess(id);
  const isOrg = access?.role === 'organizer';
  const participants = useParticipants(id);
  const scores = useScores(id, undefined, isOrg);
  const { width } = useWindowDimensions();
  const { removeMembership } = useBackendCtx();

  if (!isOrg) return <NoAccess />;

  if (contest === undefined) return <Screen><Muted>Chargement…</Muted></Screen>;
  if (contest === null) return <Screen><Muted>Concours introuvable.</Muted></Screen>;

  const count = (s: string) => participants.filter((p) => p.status === s).length;
  const wide = width > 700;
  const done = count('done');
  const active = participants.length - count('withdrawn');

  const sections: { title: string; tiles: Tile[] }[] = [
    {
      title: 'Préparer',
      tiles: [
        { icon: 'settings', title: 'Gestion', sub: 'Grille, tables, juges', href: 'setup' },
        { icon: 'key', title: "Codes d'accès", sub: "Inviter l'équipe", href: 'access' },
      ],
    },
    {
      title: 'Pendant le concours',
      tiles: [
        { icon: 'users', title: 'Participants', sub: 'Arrivées et passages', href: 'participants' },
        { icon: 'star', title: 'Juge', sub: 'Saisir les notes', href: 'judge' },
        { icon: 'mic', title: 'Speaker', sub: 'Infos en direct', href: 'speaker' },
        { icon: 'monitor', title: 'Affichage public', sub: 'Ordre et horaires', href: 'public' },
      ],
    },
  ];

  const setStatus = (status: ContestStatus) => backend.updateContest(id, { status });

  return (
    <Screen>
      <Stack.Screen options={{ title: contest.name }} />
      <Card>
        <H1>{contest.name}</H1>
        {!!contest.discipline && <Muted>{contest.discipline}</Muted>}
        <Segmented
          options={(['draft', 'live', 'finished'] as const).map((key) => ({ key, label: CONTEST_STATUS_LABELS[key] }))}
          value={contest.status}
          onChange={setStatus}
        />
        <Row style={{ alignItems: 'flex-start' }}>
          <Stat label="Inscrits" value={count('registered')} />
          <Stat label="Arrivés" value={count('arrived')} />
          <Stat label="En cours" value={count('ongoing')} />
          <Stat label="Terminés" value={done} />
        </Row>
        <Progress value={done} max={active} tone="success" />
        <Muted>
          {active === 0
            ? "Ajoute des participants pour commencer."
            : `${done} passage${done > 1 ? 's' : ''} terminé${done > 1 ? 's' : ''} sur ${active} · ${scores.length} note${scores.length > 1 ? 's' : ''} reçue${scores.length > 1 ? 's' : ''}`}
        </Muted>
      </Card>

      {sections.map((sec) => (
        <View key={sec.title} style={{ gap: 12 }}>
          <H2>{sec.title}</H2>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {sec.tiles.map((t) => (
              <Pressable
                key={t.href}
                accessibilityRole="button"
                accessibilityLabel={`${t.title}, ${t.sub}`}
                onPress={() => router.push(`/contest/${id}/${t.href}` as never)}
                style={({ pressed }) => ({ flexGrow: 1, flexBasis: wide ? '22%' : '45%', opacity: pressed ? 0.7 : 1 })}>
                <Card style={{ flex: 1, gap: 6 }}>
                  <Icon name={t.icon} size={28} color={C.primary} />
                  <T style={{ fontWeight: '700' }}>{t.title}</T>
                  <Muted>{t.sub}</Muted>
                </Card>
              </Pressable>
            ))}
          </View>
        </View>
      ))}

      <H2>Résultats</H2>
      <NavCard
        icon="trophy"
        title="Classement"
        sub="Visible par l'organisateur seulement"
        onPress={() => router.push(`/contest/${id}/ranking` as never)}
      />
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T style={{ fontWeight: '700', flexShrink: 1 }}>Classement sur l'écran speaker</T>
          <Badge label={contest.resultsPublished ? 'Publié' : 'Masqué'} tone={contest.resultsPublished ? 'success' : 'neutral'} />
        </Row>
        <Muted>
          {contest.resultsPublished
            ? 'Le speaker voit le classement tel qu\'il était à la publication. Pour le mettre à jour, masque-le puis publie-le à nouveau.'
            : 'Le speaker ne voit aucune note tant que tu ne publies pas.'}
        </Muted>
        <Button
          title={contest.resultsPublished ? 'Masquer le classement' : 'Publier le classement'}
          variant={contest.resultsPublished ? 'secondary' : 'success'}
          onPress={() =>
            backend.updateContest(
              id,
              contest.resultsPublished
                ? { resultsPublished: false, publishedResults: [] }
                : {
                    resultsPublished: true,
                    // Copie figée du classement : le speaker la lit sans jamais avoir accès aux notes.
                    publishedResults: ranking(contest, participants, scores)
                      .filter((r) => r.complete)
                      .map((r) => ({
                        rank: r.rank ?? 0,
                        bib: r.participant.bib,
                        name: r.participant.name,
                        club: r.participant.club,
                        category: r.participant.category,
                        total: Math.round((r.total ?? 0) * 100) / 100,
                      })),
                  },
            )
          }
        />
      </Card>

      <Button
        title="Supprimer ce concours"
        variant="ghost"
        icon="trash"
        onPress={() =>
          Alert.alert('Supprimer ?', `Le concours « ${contest.name} » et toutes ses notes seront effacés.`, [
            { text: 'Annuler', style: 'cancel' },
            {
              text: 'Supprimer',
              style: 'destructive',
              onPress: async () => {
                await backend.deleteContest(id);
                await removeMembership(access.code);
                router.back();
              },
            },
          ])
        }
      />
    </Screen>
  );
}

interface Tile {
  icon: IconName;
  title: string;
  sub: string;
  href: string;
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <T style={{ fontSize: font.xl, lineHeight: 32, fontWeight: '800' }}>{value}</T>
      <Muted style={{ fontSize: font.xs }}>{label}</Muted>
    </View>
  );
}
