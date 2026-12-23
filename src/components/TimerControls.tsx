import { Alert, View } from 'react-native';

import { useBackend } from '@/lib/BackendContext';
import { chronoNow } from '@/lib/clock';
import type { SeatInfo } from '@/lib/judges';
import { clockText } from '@/lib/passage';
import { busyAt, canRun, lastTimer, nextTimer, resumeTimer, runningTimer, runOf, startTimer, stopTimer } from '@/lib/timers';
import type { Contest, Participant } from '@/lib/types';

import { RunningClock } from './StageClock';
import { Button, Muted, Row } from './ui';

/** Chronos en plus d'un candidat : arrêter celui qui tourne, lancer le suivant. `seat` : le juge ; absent, l'organisateur. */
export function TimerControls({ contest, participants, p, seat, big }: { contest: Contest; participants: Participant[]; p: Participant; seat?: SeatInfo; big?: boolean }) {
  const backend = useBackend();
  const save = (patch: Partial<Participant>) => backend.updateParticipant(contest.id, p.id, patch);
  const running = runningTimer(contest, p);
  const next = nextTimer(contest, p, seat);
  const last = contest.resultsPublished ? undefined : lastTimer(contest, p, seat);
  if (!running && !next && !last) return null;

  const start = () => {
    if (!next) return;
    const patch = startTimer(contest, p, next, chronoNow(), seat);
    const busy = next.atClock ? busyAt(contest, participants, patch.tableId ?? p.tableId ?? '', p.id) : undefined;
    if (!busy) return save(patch);
    Alert.alert('Un chrono tourne déjà', `${busy.name} est encore à cette table. Lancer aussi « ${next.name} » pour ${p.name} ?`, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Lancer', onPress: () => save(patch) },
    ]);
  };

  return (
    <View style={{ gap: 8 }}>
      {running && (
        <Row wrap style={{ gap: 12 }}>
          <RunningClock contest={contest} p={p} style={{ alignSelf: 'center' }} />
          {(!seat || canRun(contest, running, seat, p)) && (
            <Button fit icon="stop" title={`Arrêter « ${running.name} »`} variant="danger" onPress={() => save(stopTimer(p, running, chronoNow(), seat))} />
          )}
        </Row>
      )}
      {last && (
        <Row wrap style={{ justifyContent: 'space-between' }}>
          <Muted style={{ flexShrink: 1 }}>
            {last.name} : arrêté à {clockText(runOf(p, last.id)!.endedAt! - runOf(p, last.id)!.startedAt)}
          </Muted>
          <Button
            fit
            icon="undo"
            title={`Reprendre « ${last.name} »`}
            variant="ghost"
            onPress={() =>
              Alert.alert(`Reprendre « ${last.name} » ?`, `Le chrono de ${p.name} continue depuis son départ, sans pause.`, [
                { text: 'Fermer', style: 'cancel' },
                { text: 'Reprendre', onPress: () => save(resumeTimer(p, last, seat)) },
              ])
            }
          />
        </Row>
      )}
      {next && <Button big={big} icon="play" title={`Démarrer « ${next.name} »${next.limitMin ? ` (${next.limitMin} min)` : ''}`} variant={big === false ? 'secondary' : 'warning'} onPress={start} />}
    </View>
  );
}
