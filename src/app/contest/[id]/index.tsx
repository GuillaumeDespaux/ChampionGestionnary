import { router, useLocalSearchParams } from 'expo-router';
import { Alert, Pressable, View } from 'react-native';

import { GapAlerts } from '@/components/GapAlerts';
import type { IconName } from '@/components/Icon';
import { RunningClock, StageClock } from '@/components/StageClock';
import { Badge, Button, Card, Grid, H1, H2, IconBox, Loading, Muted, NavCard, NoAccess, Progress, Row, Screen, Segmented, Split, T } from '@/components/ui';
import { useAutoEnd, useBackend, useBackendCtx, useCalls, useContest, useMyAccess, useParticipants, usePenalties, useScores } from '@/lib/BackendContext';
import { gridIssues, loadGrid } from '@/lib/grid';
import { allSeats, clockSeats, isShared, judgeName, roamingProgress, tablesText } from '@/lib/judges';
import { isLocked } from '@/lib/lock';
import { atStep, stageOf } from '@/lib/passage';
import { clockIndex, placeNow, stepsOf, tastingTables } from '@/lib/phases';
import { ranking } from '@/lib/scoring';
import { softName } from '@/lib/softName';
import { runningTimer } from '@/lib/timers';
import { CONTEST_STATUS_LABELS, type ContestStatus, type Participant, type PublishedResult, type ScoredMark, type Stage } from '@/lib/types';
import { C, font } from '@/theme/tokens';

export default function ContestHub() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const backend = useBackend();
  const contest = useContest(id);
  const access = useMyAccess(id);
  const isOrg = access?.role === 'organizer';
  const participants = useParticipants(id);
  const scores = useScores(id, undefined, isOrg);
  const penalties = usePenalties(id, isOrg);
  const calls = useCalls(id, isOrg)?.length ?? 0;
  useAutoEnd(contest, participants, scores as ScoredMark[], isOrg);
  const { removeMembership } = useBackendCtx();

  if (!isOrg) return <NoAccess />;

  if (contest === undefined) return <Loading />;
  if (contest === null) return <Screen><Muted>Concours introuvable.</Muted></Screen>;

  const count = (s: Stage) => participants.filter((p) => stageOf(contest, scores, p) === s).length;
  const steps = stepsOf(contest);
  const done = count('done');
  const active = participants.length - count('withdrawn');

  const emptySeats = contest.judges ? allSeats(contest).filter((s) => !s.judge).length : 0;
  const judgesSub = emptySeats > 0 ? `${emptySeats} siège${emptySeats > 1 ? 's' : ''} à remplir` : 'Placement et réserve';

  const noKeeper = !clockSeats(contest).length;

  const sections: { title: string; tiles: Tile[] }[] = [
    {
      title: 'Préparer',
      tiles: [
        contest.roles.length === 0
          ? { icon: 'settings', title: 'Gestion', sub: 'Grille à créer', href: 'setup?tab=notation', tone: 'warning' }
          : { icon: 'settings', title: 'Gestion', sub: noKeeper ? 'Chrono : choisir un juge' : 'Grille et tables', href: noKeeper ? 'setup?tab=parcours' : 'setup', tone: noKeeper ? 'warning' : undefined },
        { icon: 'swap', title: 'Juges', sub: judgesSub, href: 'judges', tone: emptySeats > 0 ? 'warning' : undefined },
        { icon: 'key', title: "Codes d'accès", sub: "Inviter l'équipe", href: 'access' },
        { icon: 'tablet', title: 'Appareils', sub: 'Tablettes connectées', href: 'devices' },
      ],
    },
    {
      title: 'Pendant le concours',
      tiles: [
        { icon: 'users', title: 'Participants', sub: 'Arrivées et passages', href: 'participants' },
        { icon: 'star', title: 'Noter', sub: 'À la place d\'un juge', href: 'judge' },
        { icon: 'mic', title: 'Speaker', sub: 'Infos en direct', href: 'speaker' },
        { icon: 'monitor', title: 'Affichage public', sub: 'Ordre et horaires', href: 'public' },
        { icon: 'hand', title: 'Appels', sub: calls ? `${calls} à traiter` : "Aucun appel de l'équipe", href: 'calls', tone: calls ? 'danger' : undefined },
      ],
    },
  ];

  const rows = ranking(contest, participants, scores, undefined, penalties);
  // Un type de jury sans aucune note ferait perdre tous ses points au candidat : on ne le publie pas.
  const ready = rows.filter((r) => r.perRole.every((x) => x.average !== null));
  // Copie figée du classement : le speaker la lit sans jamais avoir accès aux notes.
  const snapshot: PublishedResult[] = ranking(contest, participants, scores, (p) => ready.some((r) => r.participant.id === p.id), penalties).map((r) => ({
    rank: r.rank ?? 0,
    bib: r.participant.bib,
    name: r.participant.name,
    club: r.participant.club,
    category: r.participant.category,
    total: Math.round((r.total ?? 0) * 100) / 100,
  }));
  const line = (r: PublishedResult) => `${r.rank}|${r.bib}|${r.name}|${r.total}`;
  const outdated =
    !!contest.resultsPublished && !!penalties && scores.length > 0 && snapshot.map(line).join() !== (contest.publishedResults ?? []).map(line).join();

  const publish = () => {
    if (!penalties) return;
    const partial = ready.filter((r) => !r.complete);
    const out = participants.filter(
      (p) =>
        (p.status === 'done' || p.status === 'ongoing') &&
        !penalties.some((x) => x.participantId === p.id && x.kind === 'disqualified') &&
        !ready.some((r) => r.participant.id === p.id),
    );
    const go = () =>
      backend.updateContest(id, {
        resultsPublished: true,
        publishedResults: snapshot,
        // Les notes rouvertes se referment.
        reopened: {},
      });
    const undecided = ready.filter((r) => r.penalties.undecided);
    if (!partial.length && !out.length && !undecided.length) return go();
    const names = (list: Participant[]) => list.map((p) => p.name).join(', ');
    Alert.alert(
      partial.length || out.length ? 'Il manque des notes' : 'Temps à vérifier',
      [
        partial.length > 0 &&
          `Publiés avec une note en moins (un autre juge du même type a noté) : ${names(partial.map((r) => r.participant))}.`,
        undecided.length > 0 &&
          `Temps limite dépassé mais passage terminé tout seul, rien n'est retiré : ${names(undecided.map((r) => r.participant))}. Décide dans « Classement », « Pénalités ».`,
        out.length > 0 && `Pas publiés, un type de jury n'a donné aucune note : ${names(out)}.`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Publier quand même', onPress: go },
      ],
    );
  };

  const setStatus = (status: ContestStatus) => {
    const { blocking, weights } = gridIssues(loadGrid(contest));
    const todo = [...blocking, ...weights];
    if (status !== 'live' || contest.status === 'live' || !todo.length) return backend.updateContest(id, { status });
    Alert.alert('Grille à corriger avant de lancer', todo.slice(0, 6).join('\n'), [
      { text: 'Fermer', style: 'cancel' },
      { text: 'Ouvrir la grille', onPress: () => router.push(`/contest/${id}/setup?tab=notation` as never) },
    ]);
  };

  return (
    <Screen>
      <Split sideWidth={440} side={<>
          <Card>
            <H1>{contest.name}</H1>
            {!!contest.discipline && <Muted>{contest.discipline}</Muted>}
            <Segmented
              options={(['draft', 'live', 'finished'] as const).map((key) => ({ key, label: CONTEST_STATUS_LABELS[key] }))}
              value={contest.status}
              onChange={setStatus}
            />
            <Row wrap style={{ alignItems: 'flex-start' }}>
              <Stat label="Inscrits" value={count('registered')} />
              <Stat label="Arrivés" value={count('arrived')} />
              {steps.map((s, i) => (
                <Stat key={s.id} label={s.clock ? 'En cours' : s.name} value={s.clock ? count('ongoing') : atStep(contest, scores, participants, i).length} />
              ))}
              <Stat label="Terminés" value={done} />
            </Row>
            <Progress value={done} max={active} tone="success" />
            <Muted>
              {active === 0
                ? "Ajoute des participants pour commencer."
                : `${done} candidat${done > 1 ? 's' : ''} terminé${done > 1 ? 's' : ''} sur ${active} · ${scores.length} note${scores.length > 1 ? 's' : ''} reçue${scores.length > 1 ? 's' : ''}`}
            </Muted>
          </Card>

          <GapAlerts contest={contest} participants={participants} scores={scores} />

          {count('ongoing') > 0 && (
            <Card>
              <H2>En piste</H2>
              {participants
                .filter((p) => p.status === 'ongoing')
                .map((p) => (
                  <View key={p.id} style={{ gap: 4 }}>
                    <T style={{ fontWeight: '700' }}>
                      {p.bib}. {softName(p.name)}
                    </T>
                    <Row wrap>
                      <StageClock contest={contest} p={p} />
                      {contest.tables.length > 1 && <Muted>{contest.tables.find((t) => t.id === p.tableId)?.name}</Muted>}
                    </Row>
                  </View>
                ))}
            </Card>
          )}

          {participants.some((p) => p.status === 'arrived' && runningTimer(contest, p)) && (
            <Card>
              <H2>Avant le passage</H2>
              {participants
                .filter((p) => p.status === 'arrived' && runningTimer(contest, p))
                .map((p) => (
                  <View key={p.id} style={{ gap: 4 }}>
                    <T style={{ fontWeight: '700' }}>
                      {p.bib}. {softName(p.name)}
                    </T>
                    <Row wrap>
                      <RunningClock contest={contest} p={p} />
                      {contest.tables.length > 1 && <Muted>{contest.tables.find((t) => t.id === p.tableId)?.name}</Muted>}
                    </Row>
                  </View>
                ))}
            </Card>
          )}

          {steps.map((s, i) => {
            const here = i > clockIndex(contest) ? atStep(contest, scores, participants, i) : [];
            return (
              here.length > 0 && (
                <Card key={s.id}>
                  <H2>{s.name}</H2>
                  {here.map((p) => (
                    <View key={p.id}>
                      <T style={{ fontWeight: '700' }}>
                        {p.bib}. {softName(p.name)}
                      </T>
                      <RunningClock contest={contest} p={p} />
                      {!!s.apart && tastingTables(contest).length > 1 && <Muted>{tastingTables(contest).find((t) => t.id === placeNow(contest, p))?.name ?? 'Table à part à choisir'}</Muted>}
                    </View>
                  ))}
                </Card>
              )
            );
          })}

          {!!contest.roaming?.length && (
            <Card>
              <H2>Juges itinérants</H2>
              {roamingProgress(contest, participants, scores).map(({ seat, done: n, total }) => (
                <View key={seat.key}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <T style={{ fontWeight: '700', flexShrink: 1 }}>{seat.judge ? judgeName(seat.judge) : 'Pas encore placé'}</T>
                    <T style={{ fontWeight: '700' }}>
                      {n}/{total} noté{n > 1 ? 's' : ''}
                    </T>
                  </Row>
                  <Muted>
                    {seat.label}
                    {seat.phase === 'prep' ? '' : ` · ${tablesText(contest, seat.tableIds)}`}
                    {isShared(contest, seat.roleId) && contest.roaming!.filter((r) => r.roleId === seat.roleId).length > 1 ? ' · candidats partagés' : ''}
                  </Muted>
                </View>
              ))}
            </Card>
          )}

          </>}>
        {sections.map((sec) => (
          <View key={sec.title} style={{ gap: 12 }}>
            <H2>{sec.title}</H2>
            <Grid min={150} max={sec.tiles.length}>
              {sec.tiles.map((t) => (
                <TileCard key={t.href} tile={t} onPress={() => router.push(`/contest/${id}/${t.href}` as never)} />
              ))}
            </Grid>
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
              ? 'Le speaker voit le classement tel qu\'il était à la publication.'
              : 'Le speaker ne voit aucune note tant que tu ne publies pas.'}
          </Muted>
          {contest.resultsPublished && (
            <Muted>
              {isLocked(contest)
                ? 'Concours terminé : les notes sont verrouillées. Tu peux en rouvrir une dans « Classement ».'
                : 'Passe le concours à « Terminé » pour verrouiller les notes.'}
            </Muted>
          )}
          {outdated && (
            <>
              <T style={{ color: C.warningText, fontWeight: '700' }}>Le calcul a changé depuis la publication (note corrigée ou pénalité).</T>
              <Button title="Mettre à jour le classement publié" icon="refresh" variant="success" onPress={publish} />
            </>
          )}
          <Button
            title={contest.resultsPublished ? 'Masquer le classement' : 'Publier le classement'}
            variant={contest.resultsPublished ? 'secondary' : 'success'}
            disabled={!penalties}
            onPress={() => (contest.resultsPublished ? backend.updateContest(id, { resultsPublished: false, publishedResults: [] }) : publish())}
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
      </Split>
    </Screen>
  );
}

interface Tile {
  icon: IconName;
  title: string;
  sub: string;
  href: string;
  tone?: 'warning' | 'danger';
}

function TileCard({ tile, onPress }: { tile: Tile; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${tile.title}, ${tile.sub}`}
      onPress={onPress}
      style={({ pressed }) => ({ flexGrow: 1, opacity: pressed ? 0.7 : 1 })}>
      <Card style={{ flexGrow: 1, gap: 8 }}>
        <IconBox icon={tile.icon} tone={tile.tone} />
        <View>
          <T style={{ fontWeight: '700' }}>{tile.title}</T>
          <Muted style={tile.tone && { color: C.warningText, fontWeight: '700' }}>{tile.sub}</Muted>
        </View>
      </Card>
    </Pressable>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={{ flexGrow: 1, minWidth: 84, alignItems: 'center' }}>
      <T style={{ fontSize: font.xl, lineHeight: 32, fontWeight: '800' }}>{value}</T>
      <Muted style={{ fontSize: font.xs }}>{label}</Muted>
    </View>
  );
}
