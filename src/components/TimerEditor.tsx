import { View } from 'react-native';

import { keepSeats, seatChoices } from '@/lib/judges';
import { newId, type Contest, type Step, type StepTimer } from '@/lib/types';
import { C } from '@/theme/tokens';

import { NumberField } from './GridEditor';
import { SeatChips } from './PassageRules';
import { Button, Field, IconButton, Label, Muted, Row, Segmented, T } from './ui';

/** Chronos en plus d'une étape, l'un après l'autre. `guarded` : on ne les ajoute, déplace ou supprime plus quand des notes existent. */
export function TimerEditor({ contest, step, guarded, onChange }: { contest: Contest; step: Step; guarded: (go: () => void) => void; onChange: (timers: StepTimer[]) => void }) {
  const timers = step.timers ?? [];
  const set = (id: string, patch: Partial<StepTimer>) => onChange(timers.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  const up = (i: number) => {
    const next = [...timers];
    next.splice(i - 1, 0, ...next.splice(i, 1));
    onChange(next);
  };
  return (
    <>
      <Label>{step.clock ? 'Chronos avant le chrono principal' : 'Chronos de cette étape'}</Label>
      {timers.map((t, i) => {
        const keepers = keepSeats(contest, t.seats);
        const names = seatChoices(contest).filter((c) => keepers.includes(c.id)).flatMap((c) => c.judges);
        const name = t.name.trim() || `Chrono ${i + 1}`;
        return (
          <View key={t.id} style={{ gap: 8, borderTopWidth: 1, borderColor: C.border, paddingTop: 12 }}>
            <Row style={{ alignItems: 'flex-end' }}>
              <Field containerStyle={{ flex: 2 }} label="Nom du chrono" value={t.name} onChangeText={(v) => set(t.id, { name: v })} />
              <NumberField containerStyle={{ flex: 1 }} label="Minutes" value={t.limitMin} onChange={(limitMin) => set(t.id, { limitMin })} />
              {i > 0 && <IconButton icon="up" label={`Monter le chrono ${name}`} onPress={() => guarded(() => up(i))} />}
              <IconButton icon="trash" tone="danger" label={`Supprimer le chrono ${name}`} onPress={() => guarded(() => onChange(timers.filter((x) => x.id !== t.id)))} />
            </Row>
            {t.limitMin > 0 ? (
              <>
                <NumberField label={`Points retirés si « ${name} » dépasse (0 = aucun)`} value={t.points} onChange={(points) => set(t.id, { points })} />
                {t.points > 0 && (
                  <Segmented
                    options={[
                      { key: 'once', label: 'Une seule fois' },
                      { key: 'minute', label: 'Par minute commencée' },
                    ]}
                    value={t.perMinute ? 'minute' : 'once'}
                    onChange={(k) => set(t.id, { perMinute: k === 'minute' })}
                  />
                )}
              </>
            ) : (
              <Muted>0 minute : pas de temps limite.</Muted>
            )}
            <T>Qui le lance et l&apos;arrête</T>
            <SeatChips contest={contest} value={keepers} onChange={(seats) => set(t.id, { seats })} />
            {keepers.length ? (
              <Muted>{names.length ? `Aujourd'hui : ${names.join(', ')}. ` : ''}Tu peux toujours le faire aussi, dans « Participants ».</Muted>
            ) : (
              <Muted style={{ color: C.warningText }}>Aucun juge choisi : toi seul peux le lancer, dans « Participants ».</Muted>
            )}
          </View>
        );
      })}
      <Button
        fit
        icon="plus"
        title="Ajouter un chrono"
        variant="secondary"
        onPress={() =>
          guarded(() =>
            // Le même juge que le chrono principal, le plus souvent : l'organisateur peut changer.
            onChange([...timers, { id: newId(), name: '', limitMin: 3, points: 0, perMinute: false, seats: step.clock ? keepSeats(contest, contest.clockSeats) : [] }]),
          )
        }
      />
    </>
  );
}
