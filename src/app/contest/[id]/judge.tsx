import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, TextInput, View } from 'react-native';

import { CallButton } from '@/components/CallButton';
import { ClockPanel, runsClocks, StopClock } from '@/components/ClockPanel';
import { RunningClock } from '@/components/StageClock';
import { PrepPanel } from '@/components/PrepPanel';
import { FieldIcons } from '@/components/FieldIcons';
import { Icon } from '@/components/Icon';
import { JudgePenalties } from '@/components/JudgePenalties';
import { RecentMarks } from '@/components/RecentMarks';
import { StepPanel } from '@/components/StepPanel';
import { TablePanel } from '@/components/TablePanel';
import { Badge, Button, Card, Chip, Empty, Grid, H1, H2, IconButton, Loading, Muted, NavCard, NoAccess, NumberBox, Progress, Row, Screen, Segmented, T, useLayout } from '@/components/ui';
import { useAutoEnd, useBackend, useContest, useDevicePref, useMyAccess, useParticipants, useScored, useScores } from '@/lib/BackendContext';
import { filledFields, iconFields } from '@/lib/fields';
import { PATH_SEP } from '@/lib/grid';
import { allSeats, clockSeats, judgeName, seatDone, seatOf, tablesText, type SeatInfo } from '@/lib/judges';
import { chronoNow } from '@/lib/clock';
import { canScore, isReopened, scoreChange } from '@/lib/lock';
import { endPatch, isExpected, stageLabel, stageOf } from '@/lib/passage';
import { allPlaces, canMark, clockIndex, follows, hasTasting, markTable, stepsOf } from '@/lib/phases';
import { recentLine, recentScores } from '@/lib/recent';
import { pointsFor } from '@/lib/scoring';
import { givesTables, tableSeats } from '@/lib/tables';
import { softName } from '@/lib/softName';
import { canRun, runningTimer } from '@/lib/timers';
import { scoreId, type Contest, type Criterion, type Participant, type Score } from '@/lib/types';
import { useArrivalSignal } from '@/lib/useArrivalSignal';
import { useDrafts } from '@/lib/useDrafts';
import { C, font, radius } from '@/theme/tokens';

/** tableId vide : juge itinérant, la table est celle du candidat. */
interface MySeat {
  tableId: string;
  seatId: string;
}

/** Ce que le juge attend, selon son étape. */
function waitingText(contest: Contest, seat: SeatInfo): { screen: string; list: string } {
  const before = stepsOf(contest)[seat.step - 1]?.name;
  if (seat.phase === 'live') return { screen: "L'écran se met à jour tout seul dès qu'un passage démarre", list: "La liste se remplit toute seule dès qu'un passage démarre." };
  if (seat.step === 0) return { screen: "L'écran se met à jour tout seul dès qu'un candidat est entré", list: 'La liste se remplit dès que tu fais entrer un candidat.' };
  if (seat.step === clockIndex(contest) + 1)
    return { screen: "La note s'ouvre toute seule dès que le chrono d'un candidat s'arrête", list: "La liste se remplit toute seule dès que le chrono d'un candidat s'arrête." };
  return { screen: `La note s'ouvre toute seule dès qu'un candidat a fini l'étape « ${before} »`, list: `La liste se remplit toute seule dès qu'un candidat a fini l'étape « ${before} ».` };
}

export default function Judge() {
  // L'écran reste allumé : le juge attend souvent le candidat suivant sans toucher la tablette.
  useKeepAwake();
  const { id } = useLocalSearchParams<{ id: string }>();
  const backend = useBackend();
  const contest = useContest(id);
  const participants = useParticipants(id);
  const { tablet } = useLayout();
  const access = useMyAccess(id);
  const isOrg = access?.role === 'organizer';
  // Le juge est lié à son siège par son code. L'organisateur peut choisir un siège (test, remplacement).
  const [orgSeat, setSeat] = useDevicePref<MySeat | null>(`judge2.${id}`, null);
  // Badge personnel : l'organisateur décide du siège, l'écran suit tout seul.
  const judgeId = access?.role === 'judge' ? (access.judgeId ?? null) : null;
  const placed = contest && judgeId ? seatOf(contest, judgeId) : undefined;
  const seat: MySeat | null = judgeId
    ? placed
      ? { tableId: placed.tableId, seatId: placed.seatId }
      : null
    : access?.role === 'judge' && access.tableId && access.seatId
      ? { tableId: access.tableId, seatId: access.seatId }
      : isOrg
        ? orgSeat
        : null;
  // Un juge ne lit que ses propres notes (requête filtrée, imposée par les règles Firestore).
  const scores = useScores(id, judgeId ? { judgeId } : seat, !!judgeId || !!seat);
  // Candidats déjà notés pour ce siège par un autre juge (avant un remplacement) : je ne les renote pas.
  const marks = useScored(id);
  useAutoEnd(contest, participants, marks, !!seat);
  const [sound, setSound] = useDevicePref('judge.sound', true);
  // Candidat affiché. `manual` : choisi par le juge, sinon gardé automatiquement tant qu'il n'est pas noté.
  const [selected, setSelected] = useState<{ id: string; manual: boolean } | null>(null);
  const { drafts, ready, setDraft } = useDrafts(
    seat ? `championnat.drafts.${id}.${seat.tableId}.${seat.seatId}.${judgeId ?? 'siege'}` : null,
  );
  const [sending, setSending] = useState(false);
  const [filter, setFilter] = useState<'todo' | 'all'>('todo');
  const [sentFor, setSentFor] = useState<string | null>(null);

  const info = contest && seat ? allSeats(contest).find((s) => s.tableId === seat.tableId && s.seatId === seat.seatId) : undefined;
  const role = contest?.roles.find((r) => r.id === info?.roleId);
  const roaming = !!info?.roaming;
  // Choisi par l'organisateur pour lancer et arrêter le chrono à ses tables.
  const clockSeat = contest && info && clockSeats(contest).includes(info.seatId) ? info : null;

  // Choisi pour attribuer les tables, la sienne et les autres.
  const tableSeat = contest && givesTables(contest) && info && tableSeats(contest).includes(info.seatId) ? info : null;

  // Le juge ne voit que des notes sur 100 : la conversion en points (pointsFor) reste interne.
  const phase = info?.phase ?? 'live';
  const sid = (p: Participant) => (contest && seat && info ? scoreId(p.id, markTable(contest, info, p), seat.seatId) : '');
  const scoreOf = (p: Participant) => scores.find((s) => s.id === sid(p));
  // Après une remise à zéro, le brouillon commencé avant ne revient pas.
  const draftKey = (p: Participant) => (p.markRound ? `${p.id}#${p.markRound}` : p.id);
  const draftOf = (p: Participant) => drafts[draftKey(p)];
  // Noté par le juge que je remplace : sa note reste, je ne peux pas la refaire.
  const byOther = (p: Participant) => !!judgeId && !scoreOf(p) && marks.some((m) => m.id === sid(p) && m.judgeId !== judgeId);
  const followed = participants.filter((p) => !!contest && !!info && follows(contest, info, p));
  // Ceux qu'il peut noter maintenant : leur parcours est arrivé à son étape.
  const mine = followed.filter((p) => !!contest && !!info && canMark(contest, info.step, p));
  // Dans l'ordre où ils arrivent devant lui.
  if (phase === 'tasting') mine.sort((a, b) => (a.endedAt ?? 0) - (b.endedAt ?? 0));
  // En piste à mes tables. Le jury de table note souvent le candidat d'avant : il suit ici le temps du suivant.
  const onStage = phase === 'prep' ? [] : followed.filter((p) => p.status === 'ongoing');
  const arriving = phase === 'prep' ? participants.filter(isExpected) : phase === 'tasting' ? mine : onStage;
  useArrivalSignal(info && participants.length ? arriving.map((p) => p.id) : null, sound);
  // À noter : en piste sur ma table, puis terminés que je n'ai pas encore notés.
  const queue = roaming
    ? []
    : [...mine.filter((p) => p.status === 'ongoing' && !byOther(p)), ...mine.filter((p) => p.status === 'done' && !byOther(p) && (!scoreOf(p) || (!!contest && isReopened(contest, sid(p)))))];
  // Juge itinérant : il choisit dans la liste de toutes ses tables, par numéro.
  const roster = !roaming ? [] : phase === 'live' ? [...mine].sort((a, b) => a.bib - b.bib) : phase === 'prep' ? [...mine].sort((a, b) => (a.prepAt ?? 0) - (b.prepAt ?? 0)) : mine;
  const todo = (p: Participant) =>
    !!contest && !!info && !scoreOf(p) && !byOther(p) && (!!draftOf(p) || !seatDone(contest, marks, info, p));

  // Le démarrage du candidat suivant ne change jamais l'écran d'un juge qui n'a pas validé sa note.
  const held = queue.find((p) => p.id === selected?.id);
  const current = roaming
    ? (roster.find((p) => p.id === selected?.id && !byOther(p)) ?? null)
    : ((held && (selected?.manual || draftOf(held) || !scoreOf(held)) ? held : undefined) ??
      queue.find((p) => draftOf(p)) ??
      queue.find((p) => !scoreOf(p)) ??
      queue[0] ??
      null);
  if (ready && current && current.id !== selected?.id) setSelected({ id: current.id, manual: false });
  const myScore = current ? scoreOf(current) : undefined;
  const locked = !!contest && !!current && !canScore(contest, sid(current));
  const draft = current ? draftOf(current) : undefined;
  const values = draft ?? myScore?.values ?? {};
  const waiting = queue.find((p) => p.status === 'ongoing' && p.id !== current?.id && !scoreOf(p));

  if (!isOrg && access?.role !== 'judge') return <NoAccess />;
  if (!contest || (seat && !ready)) return <Loading />;
  if (judgeId && !contest.judges?.some((j) => j.id === judgeId))
    return <Screen><Muted>Tu n'es plus dans la liste des juges. Vois avec l'organisateur.</Muted></Screen>;
  if (judgeId && !placed)
    return (
      <Screen>
        <Row style={{ justifyContent: 'space-between' }}>
          <H1>{access?.label ?? 'Juge'}</H1>
          <CallButton contestId={id} />
        </Row>
        <Empty
          icon="star"
          title="En attente d'une table"
          text="L'organisateur ne t'a pas encore placé. Garde cet écran ouvert : il change tout seul dès que tu as une table."
        />
      </Screen>
    );
  if (!isOrg && (!info || !role))
    return <Screen><Muted>Ce siège n'existe plus. Demande un nouveau code à l'organisateur.</Muted></Screen>;

  const nameOf = (x: SeatInfo) =>
    x.judge ? judgeName(x.judge) : (contest.tables.find((t) => t.id === x.tableId)?.judges[x.seatId] ?? '');

  if (!seat || !info || !role) {
    return (
      <Screen>
        <H1>Choisis un siège</H1>
        <Muted>Pour noter à la place d'un juge. Le choix est mémorisé sur cet appareil.</Muted>
        <Grid max={3}>
        {[...allPlaces(contest).map((t) => ({ id: t.id, name: t.name })), { id: '', name: 'Juges itinérants' }].map((t) => {
          const seats = allSeats(contest).filter((x) => x.tableId === t.id);
          return (
            seats.length > 0 && (
              <Card key={t.id}>
                <H2>{t.name}</H2>
                {seats.map((x, i) => (
                  <NavCard
                    key={x.key}
                    icon="star"
                    title={nameOf(x) || (x.roaming ? x.label : `Siège ${i + 1}`)}
                    sub={contest.roles.find((r) => r.id === x.roleId)?.name}
                    onPress={() => setSeat({ tableId: x.tableId, seatId: x.seatId })}
                  />
                ))}
              </Card>
            )
          );
        })}
        </Grid>
      </Screen>
    );
  }

  // Un bloc par catégorie du premier niveau, avec tous ses sous-critères. Une catégorie sans sous-critère a son propre bloc.
  const blocks: { key: string; title: string; items: Criterion[] }[] = [];
  for (const c of role.criteria) {
    const title = c.group.split(PATH_SEP)[0];
    const block = title ? blocks.find((b) => b.title === title) : undefined;
    if (block) block.items.push(c);
    else blocks.push({ key: c.id, title, items: [c] });
  }
  // Ses propres notes, pour garder le même niveau d'exigence d'un candidat à l'autre.
  const recent = recentScores(contest, scores, role.id, current?.id);
  const total = pointsFor(role, values);
  const filled = role.criteria.filter((c) => values[c.id] !== undefined).length;
  const missing = role.criteria.length - filled;
  const currentInfo = current ? filledFields(contest, current, 'showToJudge') : [];
  const allFilled = role.criteria.every((c) => values[c.id] !== undefined);
  const change = (f: (cur: Record<string, number>) => Record<string, number>) => {
    if (current && !locked) setDraft(draftKey(current), (cur) => f(cur ?? myScore?.values ?? {}));
  };
  const setPct = (c: Criterion, v: number) => {
    setSentFor(null);
    change((cur) => ({ ...cur, [c.id]: Math.min(100, Math.max(0, Math.round(v))) }));
  };

  const submit = async () => {
    const tableId = current && markTable(contest, info, current);
    if (!current || !tableId || locked) return;
    setSending(true);
    try {
      const score: Score = {
        id: sid(current),
        participantId: current.id,
        tableId,
        seatId: seat.seatId,
        roleId: role.id,
        // L'organisateur qui corrige une note la laisse au nom de son auteur.
        judgeId: myScore?.judgeId ?? judgeId ?? info.judge?.id ?? null,
        judgeName: myScore?.judgeName || nameOf(info),
        values,
        points: total,
        submittedAt: Date.now(),
        ...(current.markRound && { round: current.markRound }),
      };
      await backend.submitScore(id, score, scoreChange(myScore, score, isOrg ? 'organizer' : 'judge'));
      setDraft(draftKey(current), null);
      setSelected(null);
      setSentFor(current.name);
      // Il note puis arrête le chrono : sans l'arrêt, l'étape suivante ne s'ouvre pas.
      if (clockSeat && !myScore && current.status === 'ongoing' && hasTasting(contest))
        Alert.alert('Note enregistrée', `Le chrono tourne encore pour ${current.name}. L'arrêter ? « ${stepsOf(contest)[clockIndex(contest) + 1].name} » commence à l'arrêt.`, [
          { text: 'Pas encore', style: 'cancel' },
          { text: 'Arrêter le chrono', onPress: () => backend.updateParticipant(id, current.id, { ...endPatch(chronoNow()), clockSeat: clockSeat.seatId }) },
        ]);
    } finally {
      setSending(false);
    }
  };

  const place = phase === 'prep' ? '' : tablesText(contest, info.tableIds);
  const nameAt = (tid: string | null) => allPlaces(contest).find((t) => t.id === tid)?.name ?? '';
  const tableOf = (p: Participant) => nameAt(p.tableId);
  /** Où il en est, vu de ce juge. */
  const stepOf = (p: Participant) => (p.status === 'ongoing' ? 'En piste' : stageLabel(contest, marks, p));

  return (
    <Screen
      wideFooter
      topKey={current?.id}
      header={
        <>
          <Row style={{ justifyContent: 'space-between' }}>
            <Muted style={{ flexShrink: 1 }}>
              {[place, role.name, nameOf(info)].filter(Boolean).join(' · ')}
            </Muted>
            <Row>
              <CallButton contestId={id} />
              <IconButton
                icon={sound ? 'bell' : 'bellOff'}
                label={sound ? 'Couper le son à l\'arrivée d\'un candidat' : 'Remettre le son à l\'arrivée d\'un candidat'}
                onPress={() => setSound(!sound)}
              />
              {isOrg && <Button title="Changer" icon="swap" variant="ghost" onPress={() => setSeat(null)} />}
            </Row>
          </Row>
          {onStage
            .filter((p) => p.id !== current?.id)
            .map((p) => (
              <Row key={p.id} wrap style={{ gap: 8 }}>
                <Muted style={{ fontWeight: '700', flexShrink: 1 }}>
                  En piste{(roaming ? info.tableIds.length > 1 : phase === 'tasting') && tableOf(p) ? `, ${tableOf(p)}` : ''} : {p.bib}. {softName(p.name)}
                </Muted>
                <StopClock contest={contest} p={p} seat={clockSeat} size={15} />
              </Row>
            ))}
          {followed
            // Celui qui le lance l'a déjà, avec ses boutons.
            .filter((p) => {
              const t = runningTimer(contest, p);
              return t && !canRun(contest, t, info, p);
            })
            .map((p) => (
              <Row key={p.id} wrap style={{ gap: 8 }}>
                <Muted style={{ fontWeight: '700', flexShrink: 1 }}>
                  {p.bib}. {softName(p.name)}
                </Muted>
                <RunningClock contest={contest} p={p} size={15} />
              </Row>
            ))}
          {current && (
            <>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <H1>
                    {current.bib}. {softName(current.name)}
                  </H1>
                  {(roaming || phase === 'tasting') && !!tableOf(current) && <Muted style={{ fontWeight: '700' }}>{tableOf(current)}</Muted>}
                  {currentInfo.length > 0 && <Muted>{currentInfo.join(' · ')}</Muted>}
                  <FieldIcons fields={iconFields(contest, current, 'showToJudge')} size={18} labels />
                </View>
                <Badge
                  label={current.status === 'ongoing' ? 'En piste' : myScore ? 'Déjà noté' : stageOf(contest, marks, current) === 'done' ? 'Terminé, à noter' : 'À noter'}
                  tone={current.status === 'ongoing' ? 'warning' : current.status === 'arrived' ? 'primary' : 'success'}
                />
              </Row>
              {current.status === 'ongoing' && <StopClock contest={contest} p={current} seat={clockSeat} />}
              <Progress value={filled} max={role.criteria.length} tone={allFilled ? 'success' : 'primary'} />
            </>
          )}
        </>
      }
      footer={
        current && (
          <View style={{ flexDirection: tablet ? 'row' : 'column', alignItems: tablet ? 'center' : 'stretch', gap: 8 }}>
            <Muted style={tablet ? { flex: 1 } : { textAlign: 'center' }}>
              {locked
                ? 'Classement publié : les notes sont verrouillées'
                : sentFor
                ? `Note enregistrée pour ${sentFor}`
                : allFilled
                  ? 'Tous les critères sont notés'
                  : `${filled} / ${role.criteria.length} critères notés, encore ${missing}`}
            </Muted>
            <Button
              big
              variant="success"
              icon="check"
              title={myScore ? 'Mettre à jour ma note' : 'Valider ma note'}
              loading={sending}
              disabled={!allFilled || locked}
              onPress={submit}
              style={tablet && { width: 420 }}
            />
          </View>
        )
      }>
      {!isOrg && phase === 'prep' && info.step === 0 && !current && <PrepPanel contest={contest} participants={participants} marks={marks} seat={info} />}
      {!isOrg && <StepPanel contest={contest} participants={participants} marks={marks} seat={info} />}
      {runsClocks(contest, info) && <ClockPanel contest={contest} participants={participants} marks={marks} seat={info} />}
      {tableSeat && phase !== 'prep' && <TablePanel contest={contest} participants={participants} marks={marks} seat={tableSeat} />}
      {!isOrg && info && <JudgePenalties contest={contest} participants={participants} seat={info} current={current} />}
      {roaming && current && <Button fit title="Retour à la liste" icon="left" variant="secondary" onPress={() => setSelected(null)} />}
      {queue.length > 1 && (
        <Row wrap>
          {queue.map((p) => (
            <Chip key={p.id} label={`${p.bib}. ${p.name}`} active={current?.id === p.id} onPress={() => setSelected({ id: p.id, manual: true })} />
          ))}
        </Row>
      )}
      {current && current.status === 'done' && waiting && (
        <Muted>
          {waiting.bib}. {waiting.name} est en piste. Valide d'abord cette note, ou touche son nom : ce que tu as commencé est gardé.
        </Muted>
      )}

      {!current && roster.length > 0 ? (
        <>
          <Segmented
            options={[
              { key: 'todo', label: `À noter (${roster.filter(todo).length})` },
              { key: 'all', label: `Tous (${roster.length})` },
            ]}
            value={filter}
            onChange={setFilter}
          />
          {!!sentFor && <Muted>Note enregistrée pour {sentFor}</Muted>}
          {filter === 'todo' && !roster.some(todo) && (
            <Empty icon="check" title="Tout est noté" text={waitingText(contest, info).list} />
          )}
          <Grid max={3}>
          {roster
            .filter((p) => filter === 'all' || todo(p))
            .map((p) => {
              const state = draftOf(p)
                ? 'Commencé, pas envoyé'
                : scoreOf(p)
                  ? 'Noté par toi'
                  : todo(p)
                    ? 'À noter'
                    : 'Noté par un autre juge';
              const title = softName(p.name);
              const sub = [tableOf(p), stepOf(p), state].filter(Boolean).join(' · ');
              return byOther(p) ? (
                <Card key={p.id}>
                  <Row>
                    <NumberBox value={p.bib} />
                    <View style={{ flex: 1 }}>
                      <T style={{ fontWeight: '700' }}>{title}</T>
                      <Muted>{sub}</Muted>
                    </View>
                  </Row>
                </Card>
              ) : (
                <NavCard
                  key={p.id}
                  icon="star"
                  number={p.bib}
                  tone={scoreOf(p) ? 'success' : 'primary'}
                  title={title}
                  sub={sub}
                  onPress={() => {
                    setSentFor(null);
                    setSelected({ id: p.id, manual: true });
                  }}
                />
              );
            })}
          </Grid>
        </>
      ) : !current ? (
        <Empty
          icon="star"
          title="En attente du prochain candidat"
          text={`${waitingText(contest, info).screen}${place ? ` : ${place}` : ''}.`}
        />
      ) : (
        <>
          {locked && (
            <Card>
              <T style={{ fontWeight: '700' }}>Les notes sont verrouillées</T>
              <Muted>Le concours est terminé et le classement publié. Seul l'organisateur peut rouvrir une note, dans « Classement ».</Muted>
            </Card>
          )}
          {!locked && isReopened(contest, sid(current)) && <Muted style={{ color: C.warningText, fontWeight: '700' }}>L'organisateur a rouvert cette note : tu peux la corriger.</Muted>}
          {myScore && !draft && !locked && !isReopened(contest, sid(current)) && <Muted>Tu as déjà noté ce candidat. Tu peux encore corriger ta note.</Muted>}
          {!!current.markRound && !myScore && <Muted style={{ color: C.warningText, fontWeight: '700' }}>L&apos;organisateur a remis ses notes à zéro : note à nouveau ce candidat.</Muted>}
          {myScore && draft && (
            <Card>
              <Muted>Ta correction n'est pas encore envoyée.</Muted>
              <Button title="Annuler la correction" icon="undo" variant="secondary" onPress={() => setDraft(draftKey(current), null)} />
            </Card>
          )}
          {blocks.map((b) => (
            <Card key={b.key}>
              {!!b.title && <H2>{b.title}</H2>}
              <Grid min={330} gap={20} max={3}>
                {b.items.map((c) => (
                    <View key={c.id} style={{ gap: 8 }}>
                      {b.title ? (
                        <T style={{ fontWeight: '600' }}>{[...c.group.split(PATH_SEP).slice(1), c.name].join(PATH_SEP)}</T>
                      ) : (
                        <H2>{c.name}</H2>
                      )}
                      {recentLine(c, recent) && <Muted>{recentLine(c, recent)}</Muted>}
                      {c.kind === 'bool' ? (
                        <Row>
                          <YesNo label="Oui" name={c.name} active={values[c.id] === 100} color={C.success} onPress={() => setPct(c, 100)} />
                          <YesNo label="Non" name={c.name} active={values[c.id] === 0} color={C.danger} onPress={() => setPct(c, 0)} />
                        </Row>
                      ) : (
                        <>
                          <Row>
                            <Button title="−5" variant="secondary" style={{ minHeight: 60, minWidth: 68 }} onPress={() => setPct(c, (values[c.id] ?? 0) - 5)} />
                            <TextInput
                              accessibilityLabel={`${c.name}, note sur 100`}
                              value={values[c.id] === undefined ? '' : String(values[c.id])}
                              onChangeText={(v) => {
                                const n = Number(v.replace(',', '.'));
                                if (v === '') change(({ [c.id]: _drop, ...rest }) => rest);
                                else if (!Number.isNaN(n)) setPct(c, n);
                              }}
                              keyboardType="number-pad"
                              selectTextOnFocus
                              placeholder="/ 100"
                              placeholderTextColor={C.placeholder}
                              style={{
                                flex: 1,
                                minWidth: 80,
                                minHeight: 60,
                                textAlign: 'center',
                                fontSize: font.xxl,
                                fontWeight: '800',
                                color: C.text,
                                backgroundColor: values[c.id] === undefined ? C.card : C.primarySoft,
                                borderRadius: radius.md,
                                borderWidth: 1,
                                borderColor: values[c.id] === undefined ? C.inputBorder : C.primary,
                                paddingVertical: 4,
                              }}
                            />
                            <Button title="+5" variant="secondary" style={{ minHeight: 60, minWidth: 68 }} onPress={() => setPct(c, (values[c.id] ?? 0) + 5)} />
                          </Row>
                          <Row style={{ gap: 6 }}>
                            {QUICK.map((q) => (
                              <Pressable
                                key={q}
                                accessibilityRole="button"
                                accessibilityLabel={`${c.name} : ${q} sur 100`}
                                accessibilityState={{ selected: values[c.id] === q }}
                                onPress={() => setPct(c, q)}
                                style={{
                                  flex: 1,
                                  minHeight: 48,
                                  borderRadius: radius.sm,
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  backgroundColor: values[c.id] === q ? C.primary : C.neutralSoft,
                                }}>
                                <T style={{ fontWeight: '700', color: values[c.id] === q ? '#FFFFFF' : C.text }}>{q}</T>
                              </Pressable>
                            ))}
                          </Row>
                        </>
                      )}
                    </View>
                  ))}
              </Grid>
            </Card>
          ))}
        </>
      )}
      <RecentMarks role={role} recent={recent} participants={participants} />
      {/* Avant le chrono : faire entrer, noter, puis donner les tables. */}
      {tableSeat && phase === 'prep' && !current && <TablePanel contest={contest} participants={participants} marks={marks} seat={tableSeat} />}
    </Screen>
  );
}

/** Notes rapides : un appui, puis −5 / +5 pour ajuster. */
const QUICK = [0, 25, 50, 75, 100];

function YesNo({ label, name, active, color, onPress }: { label: string; name: string; active: boolean; color: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name} : ${label}`}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={{
        flex: 1,
        minHeight: 60,
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: radius.md,
        borderWidth: 2,
        borderColor: active ? color : C.border,
        backgroundColor: active ? color : C.card,
      }}>
      {active && <Icon name={label === 'Oui' ? 'check' : 'close'} color="#FFFFFF" />}
      <T style={{ fontSize: font.lg, lineHeight: 26, fontWeight: '700', color: active ? '#FFFFFF' : C.text }}>{label}</T>
    </Pressable>
  );
}
