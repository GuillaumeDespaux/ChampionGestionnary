import { View } from 'react-native';

import { clockSeats, keepSeats, seatChoices } from '@/lib/judges';
import { DEFAULT_PENALTIES, DISQUALIFY, TIME } from '@/lib/passage';
import { mainName } from '@/lib/timers';
import { newId, type Contest, type PenaltyType } from '@/lib/types';
import { C } from '@/theme/tokens';

import { NumberField } from './GridEditor';
import { Button, Card, Chip, Field, H2, IconButton, Label, Muted, Row, Segmented } from './ui';

type Patch = Partial<Pick<Contest, 'timing' | 'penaltyTypes' | 'autoEnd' | 'clockSeats' | 'penaltyRights' | 'steps'>>;

/** Sièges de jury à choisir : une composition de table, plus les itinérants. */
export function SeatChips({ contest, value, onChange }: { contest: Contest; value: string[]; onChange: (seats: string[]) => void }) {
  return (
    <Row wrap>
      {seatChoices(contest).map((c) => (
        <Chip key={c.id} label={c.label} active={value.includes(c.id)} onPress={() => onChange(value.includes(c.id) ? value.filter((x) => x !== c.id) : [...value, c.id])} />
      ))}
    </Row>
  );
}

/** Temps limite, fin automatique et pénalités du concours. */
export function PassageRules({ contest, onChange }: { contest: Contest; onChange: (patch: Patch) => void }) {
  const timing = contest.timing ?? { limitMin: 0, points: 0, perMinute: false };
  const types = contest.penaltyTypes ?? DEFAULT_PENALTIES;
  const setTiming = (patch: Partial<typeof timing>) => onChange({ timing: { ...timing, ...patch } });
  const setType = (id: string, patch: Partial<PenaltyType>) => onChange({ penaltyTypes: types.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const keepers = clockSeats(contest);
  const judges = seatChoices(contest).filter((c) => keepers.includes(c.id)).flatMap((c) => c.judges);
  // Les chronos d'avant le chrono principal restent aux mêmes juges que lui, tant qu'on ne les a pas confiés à d'autres.
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
  const setKeepers = (seats: string[]) =>
    onChange({
      clockSeats: seats,
      ...(contest.steps && { steps: contest.steps.map((s) => (s.clock && s.timers ? { ...s, timers: s.timers.map((t) => (same(keepSeats(contest, t.seats), keepers) ? { ...t, seats } : t)) } : s)) }),
    });
  const rights = (id: string, name: string) =>
    !!contest.judges && (
      <>
        <Muted>{name}, en plus de toi :</Muted>
        <SeatChips
          contest={contest}
          value={keepSeats(contest, contest.penaltyRights?.[id]?.seats)}
          onChange={(seats) => onChange({ penaltyRights: { ...contest.penaltyRights, [id]: { points: 0, ...contest.penaltyRights?.[id], seats } } })}
        />
      </>
    );
  return (
    <Card>
      <H2>Temps et pénalités</H2>
      <Muted>
        Les points sont retirés du total du candidat. Les juges et le speaker voient le temps, jamais les points retirés.
      </Muted>
      <Label>Chrono principal{contest.judges ? ` : ${mainName(contest)}` : ''}. Qui le lance et l&apos;arrête</Label>
      <SeatChips contest={contest} value={keepers} onChange={setKeepers} />
      {keepers.length ? (
        <Muted>
          {judges.length ? `Aujourd'hui : ${judges.join(', ')}. ` : ''}Chacun le fait pour ses tables. Si tu remplaces un juge, le remplaçant prend le relais. Tu peux
          toujours le faire aussi, dans « Participants ».
        </Muted>
      ) : (
        <Muted style={{ color: C.warningText }}>Aucun juge choisi : toi seul peux lancer et arrêter ce chrono, dans « Participants ».</Muted>
      )}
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
      {timing.limitMin > 0 && contest.autoEnd !== false && rights(TIME, 'Si un passage se termine tout seul en retard, qui peut confirmer le dépassement')}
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
        <View key={x.id} style={{ gap: 8, borderTopWidth: 1, borderColor: C.border, paddingTop: 12 }}>
          <Row style={{ alignItems: 'flex-end' }}>
            <Field containerStyle={{ flex: 2 }} label="Nom" value={x.name} onChangeText={(name) => setType(x.id, { name })} />
            <NumberField containerStyle={{ flex: 1 }} label="Points" value={x.points} onChange={(points) => setType(x.id, { points })} />
            <IconButton icon="trash" tone="danger" label={`Supprimer la pénalité ${x.name}`} onPress={() => onChange({ penaltyTypes: types.filter((y) => y.id !== x.id) })} />
          </Row>
          {rights(x.id, 'Qui peut la donner')}
        </View>
      ))}
      <Button icon="plus" title="Ajouter une pénalité" variant="secondary" onPress={() => onChange({ penaltyTypes: [...types, { id: newId(), name: '', points: 0 }] })} />
      {!!contest.judges && <Label>Disqualification</Label>}
      {rights(DISQUALIFY, 'Qui peut disqualifier')}
      {!!contest.judges && <Muted>Un juge donne une pénalité à ses tables, avec un motif. Il ne voit jamais les points, et tu peux toujours l'annuler.</Muted>}
    </Card>
  );
}
