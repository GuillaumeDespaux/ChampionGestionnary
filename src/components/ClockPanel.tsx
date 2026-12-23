import { useState } from 'react';
import { Alert, View } from 'react-native';

import { useBackend } from '@/lib/BackendContext';
import { chronoNow } from '@/lib/clock';
import { clockSeats, type SeatInfo } from '@/lib/judges';
import { byPassage, clockText, elapsed, endPatch, lastStopped, nextUp, prepMissing, stageOf, startPatch, undoPatch } from '@/lib/passage';
import { clockIndex, hasPrep, stepsOf } from '@/lib/phases';
import { allTimers, busyAt, canRun, lastTimer, mainName, nextTimer, runKeys, runningTimer } from '@/lib/timers';
import { softName } from '@/lib/softName';
import type { Contest, Participant, ScoredMark } from '@/lib/types';

import { StageClock } from './StageClock';
import { TimerControls } from './TimerControls';
import { Button, Card, H2, Muted, Row, T } from './ui';

/** Ce juge lance au moins un chrono : le principal, ou un chrono en plus. */
export const runsClocks = (contest: Contest, seat: SeatInfo) => clockSeats(contest).includes(seat.seatId) || allTimers(contest).some((t) => t.seats.includes(seat.seatId));

/** « le chrono », ou son nom quand le concours en a plusieurs. */
const mainTitle = (contest: Contest) => (allTimers(contest).length ? `« ${mainName(contest)} »` : 'le chrono');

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
        title={`Arrêter ${mainTitle(contest)}`}
        variant="danger"
        onPress={() => backend.updateParticipant(contest.id, p.id, { ...endPatch(chronoNow()), clockSeat: seat.seatId })}
      />
    </Row>
  );
}

/** Candidats de ce juge, dans l'ordre de passage : il lance leurs chronos l'un après l'autre, selon ceux que l'organisateur lui a confiés. */
export function ClockPanel({ contest, participants, marks, seat }: { contest: Contest; participants: Participant[]; marks: ScoredMark[]; seat: SeatInfo }) {
  const backend = useBackend();
  const [all, setAll] = useState(false);
  const main = clockSeats(contest).includes(seat.seatId);
  const ready = main ? nextUp(contest, participants, seat.tableIds) : [];
  // Un de ses chronos en plus tourne.
  const held = (p: Participant) => {
    const t = runningTimer(contest, p);
    return !!t && canRun(contest, t, seat, p);
  };
  const running = participants.filter(held);
  const waiting = participants
    .filter((p) => !held(p) && (ready.includes(p) || nextTimer(contest, p, seat)))
    // Celui qui a commencé passe d'abord : son chrono suivant est attendu.
    .sort((a, b) => Number(runKeys(b).length > 0) - Number(runKeys(a).length > 0) || byPassage(a, b));
  // Plus rien à lancer, mais un arrêt par erreur se rattrape tant que l'étape n'est pas finie.
  const ended = participants.filter((p) => !held(p) && !waiting.includes(p) && lastTimer(contest, p, seat) && stageOf(contest, marks, p) !== 'done').sort(byPassage);
  const stopped = !main || contest.resultsPublished ? undefined : lastStopped(participants, seat.tableIds);
  const prep = hasPrep(contest);
  const homeless = main && contest.tables.length > 1 && !prep ? participants.filter((p) => p.status === 'arrived' && !p.tableId).length : 0;
  // Un chrono tourne déjà partout : le bouton du suivant se fait discret, pour ne pas le toucher par erreur.
  const full = running.length > 0 || (main && seat.tableIds.every((id) => participants.some((p) => p.status === 'ongoing' && p.tableId === id)));
  const tableName = (id: string | null) => contest.tables.find((t) => t.id === id)?.name ?? '';

  const start = (p: Participant) => {
    const tableId = p.tableId ?? seat.tableIds[0];
    const busy = busyAt(contest, participants, tableId, p.id);
    const go = () => backend.updateParticipant(contest.id, p.id, { ...startPatch(tableId, chronoNow()), clockSeat: seat.seatId });
    const unmarked = prepMissing(contest, marks, p);
    if (!busy && !unmarked) return go();
    const why = [
      busy && `${busy.name} est ${busy.status === 'ongoing' ? 'en piste' : 'encore'}${tableName(tableId) && ` à ${tableName(tableId)}`}.`,
      unmarked && 'Il manque une note d\'avant le chrono.',
    ].filter(Boolean);
    Alert.alert(busy ? 'Un chrono tourne déjà' : 'Il manque une note', `${why.join(' ')} Lancer ${busy ? 'aussi ' : ''}${mainTitle(contest)} pour ${p.name} ?`, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Lancer', onPress: go },
    ]);
  };

  return (
    <Card>
      <H2>{allTimers(contest).length ? 'Chronos' : 'Chrono'}</H2>
      {running.map((p) => (
        <View key={p.id} style={{ gap: 8 }}>
          <Name p={p} table={seat.tableIds.length > 1 ? tableName(p.tableId) : ''} />
          <TimerControls contest={contest} participants={participants} p={p} seat={seat} />
        </View>
      ))}
      {waiting.length + running.length === 0 && !main && <Muted>Personne à chronométrer. Un candidat apparaît ici quand il arrive à ton étape.</Muted>}
      {waiting.length + running.length === 0 && main && <Muted>Personne n&apos;attend. Un candidat apparaît ici dès {prep ? `l'étape « ${stepsOf(contest)[clockIndex(contest) - 1].name} », avec sa table` : 'que l\'accueil le marque arrivé'}.</Muted>}
      {(all ? waiting : waiting.slice(0, 1)).map((p, i) => (
        <View key={p.id} style={{ gap: 8 }}>
          <Name p={p} first={i === 0 && !running.length && !runKeys(p).length} table={seat.tableIds.length > 1 ? tableName(p.tableId) : ''} />
          {ready.includes(p) && prepMissing(contest, marks, p) && <Muted>Il manque une note d&apos;avant le chrono.</Muted>}
          <TimerControls contest={contest} participants={participants} p={p} seat={seat} big={i === 0 && !full} />
          {ready.includes(p) &&
            (runningTimer(contest, p) ? null : nextTimer(contest, p, seat) ? (
              <Button fit icon="right" title={`Passer directement à ${mainTitle(contest)}`} variant="ghost" onPress={() => start(p)} />
            ) : (
              <Button big={i === 0 && !full} icon="play" title={i === 0 || allTimers(contest).length ? `Démarrer ${mainTitle(contest)}` : `Démarrer le n° ${p.bib}`} variant={i === 0 && !full ? 'warning' : 'secondary'} onPress={() => start(p)} />
            ))}
        </View>
      ))}
      {waiting.length > 1 && (
        <Button fit variant="ghost" icon={all ? 'close' : 'users'} title={all ? 'Voir seulement le suivant' : `Choisir un autre candidat (${waiting.length - 1})`} onPress={() => setAll(!all)} />
      )}
      {ended.map((p) => (
        <View key={p.id}>
          <Name p={p} table="" />
          <TimerControls contest={contest} participants={participants} p={p} seat={seat} />
        </View>
      ))}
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

function Name({ p, first, table }: { p: Participant; first?: boolean; table: string }) {
  return (
    <T style={{ fontWeight: '700' }}>
      {first ? 'Suivant : ' : ''}
      {p.bib}. {softName(p.name)}
      {table ? ` · ${table}` : ''}
    </T>
  );
}
