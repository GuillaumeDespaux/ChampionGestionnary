import { useState } from 'react';
import { View } from 'react-native';

import { useBackend } from '@/lib/BackendContext';
import { DEFAULT_PENALTIES, decision, penaltiesOf, timePenaltyId } from '@/lib/passage';
import { fmt } from '@/lib/scoring';
import { newId, type Contest, type Participant, type Penalty } from '@/lib/types';
import { C } from '@/theme/tokens';

import { NumberField } from './GridEditor';
import { Button, Card, Chip, Field, IconButton, Label, Muted, Row, T } from './ui';

/** Pénalités d'un candidat et motifs, à lire seulement (organisateur). */
export function PenaltyLines({ contest, p, penalties }: { contest: Contest; p: Participant; penalties: Penalty[] }) {
  const { lines, disqualified, undecided } = penaltiesOf(contest, p, penalties);
  if (!lines.length && !disqualified && !undecided) return null;
  return (
    <View style={{ gap: 2 }}>
      {disqualified && <T style={{ color: C.danger, fontWeight: '700' }}>Disqualifié : {disqualified}</T>}
      {lines.map((l) => (
        <Muted key={l.id} style={{ color: C.danger }}>
          −{fmt(l.points)} pts · {[l.name, l.reason].filter(Boolean).join(' · ')}
        </Muted>
      ))}
      {undecided && (
        <Muted style={{ color: C.warningText, fontWeight: '700' }}>
          Temps à vérifier ({undecided.reason}) : le passage s'est terminé tout seul. Rien n'est retiré pour l'instant.
        </Muted>
      )}
    </View>
  );
}

/** Appliquer, retirer une pénalité, disqualifier. Organisateur seulement. */
export function PenaltyEditor({ contest, p, penalties, onClose }: { contest: Contest; p: Participant; penalties: Penalty[]; onClose: () => void }) {
  const backend = useBackend();
  const types = (contest.penaltyTypes ?? DEFAULT_PENALTIES).filter((x) => x.name.trim());
  const [typeId, setTypeId] = useState<string | null>(null);
  const [points, setPoints] = useState(0);
  const [reason, setReason] = useState('');
  const { lines, disqualified, undecided, waived, waivedTimers } = penaltiesOf(contest, p, penalties);
  const out = typeId === 'dq';
  const type = types.find((x) => x.id === typeId);
  const put = (x: Partial<Penalty> & Pick<Penalty, 'id' | 'kind'>) =>
    backend.savePenalty(contest.id, decision(p.id, x));
  const pick = (id: string, pts: number) => {
    setTypeId(id);
    setPoints(pts);
  };
  const apply = async () => {
    await put(
      out
        ? { id: `${p.id}_dq`, kind: 'disqualified', name: 'Disqualification', reason: reason.trim() }
        : { id: newId(), kind: 'points', name: type?.name ?? 'Autre', points, reason: reason.trim() },
    );
    setTypeId(null);
    setReason('');
  };
  const time = timePenaltyId(p.id);
  return (
    <Card style={{ backgroundColor: C.cardAlt }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T style={{ fontWeight: '700', flex: 1 }}>Pénalités de {p.name}</T>
        <IconButton icon="close" label="Fermer les pénalités" onPress={onClose} />
      </Row>
      {undecided && (
        <>
          <T style={{ color: C.warningText }}>
            Temps dépassé ({undecided.reason}), mais le passage s'est terminé tout seul après la dernière note. Faut-il compter ce dépassement ?
          </T>
          <Row wrap>
            <Button title={`Retirer ${fmt(undecided.points)} pts`} variant="danger" onPress={() => put({ id: time, kind: 'timeCounted' })} />
            <Button title="Ne rien retirer" variant="secondary" onPress={() => put({ id: time, kind: 'timeWaived' })} />
          </Row>
        </>
      )}
      {waived && (
        <Row>
          <Muted style={{ flex: 1 }}>Dépassement de temps non compté.</Muted>
          <Button title="Le compter" variant="secondary" onPress={() => put({ id: time, kind: 'timeCounted' })} />
        </Row>
      )}
      {waivedTimers.map((t) => (
        <Row key={t.id}>
          <Muted style={{ flex: 1 }}>{t.name} : dépassement non compté.</Muted>
          <Button title="Le compter" variant="secondary" onPress={() => put({ id: t.id, kind: 'timeCounted' })} />
        </Row>
      ))}
      {lines.map((l) => (
        <Row key={l.id}>
          <View style={{ flex: 1 }}>
            <T style={{ fontWeight: '700' }}>
              {l.name} : −{fmt(l.points)} pts
            </T>
            {!!l.reason && <Muted>{l.reason}</Muted>}
          </View>
          <IconButton
            icon="trash"
            tone="danger"
            label={`Annuler la pénalité ${l.name}`}
            onPress={() => (l.auto ? put({ id: l.id, kind: 'timeWaived' }) : backend.deletePenalty(contest.id, l.id))}
          />
        </Row>
      ))}
      {disqualified ? (
        <Row>
          <T style={{ flex: 1, color: C.danger, fontWeight: '700' }}>Disqualifié : {disqualified}</T>
          <Button title="Annuler" icon="undo" variant="secondary" onPress={() => backend.deletePenalty(contest.id, `${p.id}_dq`)} />
        </Row>
      ) : (
        <>
          <Label>Ajouter</Label>
          <Row wrap>
            {types.map((x) => (
              <Chip key={x.id} label={`${x.name} −${fmt(x.points)}`} active={typeId === x.id} onPress={() => pick(x.id, x.points)} />
            ))}
            <Chip label="Autre" active={typeId === 'autre'} onPress={() => pick('autre', 0)} />
            <Chip label="Disqualifier" active={out} onPress={() => pick('dq', 0)} />
          </Row>
          {typeId && (
            <>
              {!out && <NumberField label="Points retirés du total" value={points} onChange={setPoints} />}
              <Field label="Motif *" value={reason} onChangeText={setReason} placeholder="Arrivé 15 min après l'appel…" />
              <Button title={out ? 'Disqualifier' : `Retirer ${fmt(points)} pts`} variant="danger" disabled={!reason.trim() || (!out && !points)} onPress={apply} />
              {!reason.trim() && <Muted>Écris le motif pour continuer.</Muted>}
            </>
          )}
        </>
      )}
      <Muted>Les juges ne voient jamais ces points. Un juge autorisé voit seulement les pénalités qu'il a données.</Muted>
    </Card>
  );
}
