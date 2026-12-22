import { DEFAULT_PENALTIES } from '@/lib/passage';
import { newId, type Contest, type PenaltyType } from '@/lib/types';
import { C } from '@/theme/tokens';

import { NumberField } from './GridEditor';
import { Button, Card, Field, H2, IconButton, Label, Muted, Row, Segmented } from './ui';

type Patch = Partial<Pick<Contest, 'timing' | 'penaltyTypes' | 'autoEnd'>>;

/** Temps limite, fin automatique et pénalités du concours. */
export function PassageRules({ contest, onChange }: { contest: Contest; onChange: (patch: Patch) => void }) {
  const timing = contest.timing ?? { limitMin: 0, points: 0, perMinute: false };
  const types = contest.penaltyTypes ?? DEFAULT_PENALTIES;
  const setTiming = (patch: Partial<typeof timing>) => onChange({ timing: { ...timing, ...patch } });
  const setType = (id: string, patch: Partial<PenaltyType>) => onChange({ penaltyTypes: types.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  return (
    <Card>
      <H2>Temps et pénalités</H2>
      <Muted>
        Le chrono part avec « Démarrer » et s'arrête avec « Terminer ». Les points sont retirés du total du candidat. Les juges et le speaker
        voient le temps, jamais les points retirés.
      </Muted>
      <NumberField label="Temps limite d'un passage, en minutes (0 = pas de limite)" value={timing.limitMin} onChange={(limitMin) => setTiming({ limitMin })} />
      {timing.limitMin > 0 && (
        <>
          <NumberField label="Points retirés si le temps est dépassé" value={timing.points} onChange={(points) => setTiming({ points })} />
          <Segmented
            options={[
              { key: 'once', label: 'Une seule fois' },
              { key: 'minute', label: 'Par minute commencée' },
            ]}
            value={timing.perMinute ? 'minute' : 'once'}
            onChange={(k) => setTiming({ perMinute: k === 'minute' })}
          />
        </>
      )}
      <Label>Quand tous les juges ont noté un candidat</Label>
      <Segmented
        options={[
          { key: 'auto', label: 'Terminer le passage' },
          { key: 'manual', label: 'Ne rien faire' },
        ]}
        value={contest.autoEnd === false ? 'manual' : 'auto'}
        onChange={(k) => onChange({ autoEnd: k === 'auto' })}
      />
      <Label>Autres pénalités</Label>
      {types.map((x) => (
        <Row key={x.id} style={{ alignItems: 'flex-end', borderTopWidth: 1, borderColor: C.border, paddingTop: 12 }}>
          <Field containerStyle={{ flex: 2 }} label="Nom" value={x.name} onChangeText={(name) => setType(x.id, { name })} />
          <NumberField containerStyle={{ flex: 1 }} label="Points" value={x.points} onChange={(points) => setType(x.id, { points })} />
          <IconButton icon="trash" tone="danger" label={`Supprimer la pénalité ${x.name}`} onPress={() => onChange({ penaltyTypes: types.filter((y) => y.id !== x.id) })} />
        </Row>
      ))}
      <Button icon="plus" title="Ajouter une pénalité" variant="secondary" onPress={() => onChange({ penaltyTypes: [...types, { id: newId(), name: '', points: 0 }] })} />
    </Card>
  );
}
