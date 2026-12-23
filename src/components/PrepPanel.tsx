import { useState } from 'react';
import { View } from 'react-native';

import { useBackend } from '@/lib/BackendContext';
import { chronoNow } from '@/lib/clock';
import type { SeatInfo } from '@/lib/judges';
import { byPassage, inPrep, isExpected, prepPatch } from '@/lib/passage';
import { currentStep, PREP, stepsOf } from '@/lib/phases';
import { softName } from '@/lib/softName';
import type { Contest, Participant, ScoredMark } from '@/lib/types';
import { C } from '@/theme/tokens';

import { Button, Card, H2, Muted, Row, T } from './ui';

const SHOWN = 4;

/** Le juge de la première étape, si elle est avant le chrono, y fait entrer les candidats arrivés. */
export function PrepPanel({ contest, participants, marks, seat }: { contest: Contest; participants: Participant[]; marks: ScoredMark[]; seat: SeatInfo }) {
  const backend = useBackend();
  const { name } = stepsOf(contest)[0];
  const [all, setAll] = useState(false);
  const expected = participants.filter(isExpected).sort(byPassage);
  // Entré par erreur : il peut ressortir tant qu'il n'est pas noté.
  const inside = participants.filter((p) => inPrep(p) && currentStep(contest, p) === 0 && !marks.some((m) => m.participantId === p.id && m.tableId === PREP)).sort(byPassage);
  const move = (p: Participant, enter: boolean) => backend.updateParticipant(contest.id, p.id, prepPatch(enter, chronoNow(), seat.seatId));

  return (
    <Card>
      <H2>{name} : faire entrer{expected.length ? ` (${expected.length})` : ''}</H2>
      {expected.length === 0 && <Muted>Personne n&apos;attend. Un candidat apparaît ici dès que l&apos;accueil le marque arrivé.</Muted>}
      {(all ? expected : expected.slice(0, SHOWN)).map((p, i) => (
        <Row key={p.id} style={{ justifyContent: 'space-between' }}>
          <T style={{ fontWeight: '700', flexShrink: 1 }}>
            {p.bib}. {softName(p.name)}
          </T>
          <Button fit title="Faire entrer" variant={i === 0 ? 'primary' : 'secondary'} onPress={() => move(p, true)} />
        </Row>
      ))}
      {expected.length > SHOWN && (
        <Button fit variant="ghost" icon={all ? 'up' : 'down'} title={all ? 'Voir moins' : `Voir les autres (${expected.length - SHOWN})`} onPress={() => setAll(!all)} />
      )}
      {inside.length > 0 && (
        <View style={{ gap: 8, borderTopWidth: 1, borderColor: C.border, paddingTop: 12 }}>
          <Muted>Entrés, pas encore notés</Muted>
          {inside.map((p) => (
            <Row key={p.id} style={{ justifyContent: 'space-between' }}>
              <T style={{ flexShrink: 1 }}>
                {p.bib}. {softName(p.name)}
              </T>
              <Button fit icon="undo" title="Annuler l'entrée" variant="ghost" onPress={() => move(p, false)} />
            </Row>
          ))}
        </View>
      )}
    </Card>
  );
}
