import { Alert, View } from 'react-native';

import { useBackend } from '@/lib/BackendContext';
import type { SeatInfo } from '@/lib/judges';
import { atStep, missingHere, stepPatch } from '@/lib/passage';
import { follows, nextStep, stepsOf } from '@/lib/phases';
import { timersLeft } from '@/lib/timers';
import { softName } from '@/lib/softName';
import type { Contest, Participant, ScoredMark } from '@/lib/types';

import { Button, Card, H2, Muted, T } from './ui';

/** Fait passer un candidat à l'étape suivante, après confirmation s'il manque des notes. `seat` : le juge qui le décide ; absent, l'organisateur. */
export function StepButton({ contest, marks, p, seat }: { contest: Contest; marks: ScoredMark[]; p: Participant; seat?: SeatInfo }) {
  const backend = useBackend();
  const next = nextStep(contest, p);
  if (!next) return null;
  const left = missingHere(contest, marks, p).length;
  const clocks = timersLeft(contest, p).map((t) => t.name);
  const go = () => backend.updateParticipant(contest.id, p.id, stepPatch(contest, p, seat));
  const why = [
    left > 0 && `${left} note${left > 1 ? 's manquent' : ' manque'} encore à cette étape. Ces juges pourront toujours noter après.`,
    clocks.length > 0 && `Pas encore arrêté : ${clocks.join(', ')}.`,
  ].filter(Boolean);
  return (
    <Button
      icon="right"
      title={`Passer à « ${next.name} »`}
      variant={seat && !why.length ? 'primary' : 'secondary'}
      onPress={() =>
        why.length
          ? Alert.alert(left ? 'Il manque des notes' : 'Un chrono n\'est pas fini', `${why.join(' ')} Passer ${p.name} à « ${next.name} » ?`, [
              { text: 'Annuler', style: 'cancel' },
              { text: 'Passer', onPress: go },
            ])
          : go()
      }
    />
  );
}

/** Étapes que ce juge fait avancer à la main, choisi par l'organisateur. */
export function StepPanel({ contest, participants, marks, seat }: { contest: Contest; participants: Participant[]; marks: ScoredMark[]; seat: SeatInfo }) {
  return stepsOf(contest).map((s, i) => {
    if (!s.manual || !s.nextSeats?.includes(seat.seatId)) return null;
    // À sa propre étape, seulement ceux qu'il suit, une fois sa note donnée : avant, la grille passe d'abord.
    const mine = (p: Participant) => follows(contest, seat, p) && !missingHere(contest, marks, p).some((x) => x.key === seat.key);
    const here = atStep(contest, marks, participants, i).filter((p) => nextStep(contest, p) && (seat.step !== i || mine(p)));
    if (!here.length) return null;
    return (
      <Card key={s.id}>
        <H2>À faire avancer : {s.name}</H2>
        {here.map((p) => {
          const left = missingHere(contest, marks, p).length;
          return (
            <View key={p.id} style={{ gap: 8 }}>
              <T style={{ fontWeight: '700' }}>
                {p.bib}. {softName(p.name)}
              </T>
              <Muted>{left ? `${left} note${left > 1 ? 's' : ''} encore attendue${left > 1 ? 's' : ''}` : 'Toutes les notes sont là'}</Muted>
              <StepButton contest={contest} marks={marks} p={p} seat={seat} />
            </View>
          );
        })}
      </Card>
    );
  });
}
