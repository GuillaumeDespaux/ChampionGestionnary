import { useState } from 'react';
import { Alert, View } from 'react-native';

import { useBackend } from '@/lib/BackendContext';
import { chronoNow } from '@/lib/clock';
import type { SeatInfo } from '@/lib/judges';
import { clockText, elapsed, endPatch, lastStopped, nextUp, prepMissing, startPatch, undoPatch } from '@/lib/passage';
import { clockIndex, hasPrep, stepsOf } from '@/lib/phases';
import { softName } from '@/lib/softName';
import type { Contest, Participant, ScoredMark } from '@/lib/types';

import { StageClock } from './StageClock';
import { Button, Card, H2, Muted, Row, T } from './ui';

/** Chrono d'un candidat en piste, avec « Arrêter » pour le juge choisi par l'organisateur. */
export function StopClock({ contest, p, seat, size }: { contest: Contest; p: Participant; seat: SeatInfo | null; size?: number }) {
  const backend = useBackend();
  if (!seat) return <StageClock contest={contest} p={p} size={size} />;
  return (
    <Row wrap style={{ gap: 12 }}>
      <StageClock contest={contest} p={p} style={{ alignSelf: 'center' }} />
      <Button
        fit
        icon="stop"
        title="Arrêter le chrono"
        variant="danger"
        onPress={() => backend.updateParticipant(contest.id, p.id, { ...endPatch(chronoNow()), clockSeat: seat.seatId })}
      />
    </Row>
  );
}

/** Candidats arrivés aux tables de ce juge, dans l'ordre de passage : il lance leur chrono. */
export function ClockPanel({ contest, participants, marks, seat }: { contest: Contest; participants: Participant[]; marks: ScoredMark[]; seat: SeatInfo }) {
  const backend = useBackend();
  const [all, setAll] = useState(false);
  const waiting = nextUp(contest, participants, seat.tableIds);
  const stopped = contest.resultsPublished ? undefined : lastStopped(participants, seat.tableIds);
  const prep = hasPrep(contest);
  const homeless = contest.tables.length > 1 && !prep ? participants.filter((p) => p.status === 'arrived' && !p.tableId).length : 0;
  // Un chrono tourne déjà partout : le bouton du suivant se fait discret, pour ne pas le toucher par erreur.
  const running = seat.tableIds.every((id) => participants.some((p) => p.status === 'ongoing' && p.tableId === id));
  const tableName = (id: string | null) => contest.tables.find((t) => t.id === id)?.name ?? '';

  const start = (p: Participant) => {
    const tableId = p.tableId ?? seat.tableIds[0];
    const busy = participants.find((o) => o.status === 'ongoing' && o.tableId === tableId);
    const go = () => backend.updateParticipant(contest.id, p.id, { ...startPatch(tableId, chronoNow()), clockSeat: seat.seatId });
    const unmarked = prepMissing(contest, marks, p);
    if (!busy && !unmarked) return go();
    const why = [
      busy && `${busy.name} est en piste${tableName(tableId) && ` à ${tableName(tableId)}`}.`,
      unmarked && 'Il manque une note d\'avant le chrono.',
    ].filter(Boolean);
    Alert.alert(busy ? 'Un chrono tourne déjà' : 'Il manque une note', `${why.join(' ')} Lancer ${busy ? 'aussi celui' : 'le chrono'} de ${p.name} ?`, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Lancer', onPress: go },
    ]);
  };

  return (
    <Card>
      <H2>Chrono</H2>
      {waiting.length === 0 && <Muted>Personne n&apos;attend. Un candidat apparaît ici dès {prep ? `l'étape « ${stepsOf(contest)[clockIndex(contest) - 1].name} », avec sa table` : 'que l\'accueil le marque arrivé'}.</Muted>}
      {(all ? waiting : waiting.slice(0, 1)).map((p, i) => (
        <View key={p.id} style={{ gap: 8 }}>
          <T style={{ fontWeight: '700' }}>
            {i === 0 ? 'Suivant : ' : ''}
            {p.bib}. {softName(p.name)}
            {seat.tableIds.length > 1 ? ` · ${tableName(p.tableId)}` : ''}
          </T>
          {prepMissing(contest, marks, p) && <Muted>Il manque une note d&apos;avant le chrono.</Muted>}
          <Button big={i === 0 && !running} icon="play" title={i === 0 ? 'Démarrer le chrono' : `Démarrer le n° ${p.bib}`} variant={i === 0 && !running ? 'warning' : 'secondary'} onPress={() => start(p)} />
        </View>
      ))}
      {waiting.length > 1 && (
        <Button fit variant="ghost" icon={all ? 'close' : 'users'} title={all ? 'Voir seulement le suivant' : `Choisir un autre candidat (${waiting.length - 1})`} onPress={() => setAll(!all)} />
      )}
      {homeless > 0 && (
        <Muted>
          {homeless} candidat{homeless > 1 ? 's arrivés' : ' arrivé'} sans table : on doit d&apos;abord {homeless > 1 ? 'leur' : 'lui'} en attribuer une.
        </Muted>
      )}
      {stopped && (
        <Row wrap style={{ justifyContent: 'space-between' }}>
          <Muted style={{ flexShrink: 1 }}>
            {stopped.bib}. {softName(stopped.name)} : arrêté à {clockText(elapsed(stopped, 0) ?? 0)}
          </Muted>
          <Button
            fit
            icon="undo"
            title="Reprendre le chrono"
            variant="ghost"
            onPress={() =>
              Alert.alert('Reprendre le chrono ?', `${stopped.name} est de nouveau en piste. Le chrono continue depuis son départ, sans pause.`, [
                { text: 'Fermer', style: 'cancel' },
                { text: 'Reprendre', onPress: () => backend.updateParticipant(contest.id, stopped.id, { ...undoPatch(stopped), clockSeat: seat.seatId }) },
              ])
            }
          />
        </Row>
      )}
    </Card>
  );
}
