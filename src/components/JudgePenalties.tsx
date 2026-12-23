import { useState } from 'react';
import { Alert, View } from 'react-native';

import { useBackend, usePenalties } from '@/lib/BackendContext';
import { judgeName, type SeatInfo } from '@/lib/judges';
import { decision, DISQUALIFY, penaltiesFor, penaltiesOf, TIME, timePenaltyId } from '@/lib/passage';
import { follows } from '@/lib/phases';
import { softName } from '@/lib/softName';
import { newId, type Contest, type Participant, type Penalty } from '@/lib/types';
import { C } from '@/theme/tokens';

import { Button, Card, Chip, Field, H2, IconButton, Label, Muted, Row, T } from './ui';

/** Pénalités que l'organisateur laisse à ce juge. Jamais de points à l'écran : seulement le nom et le motif. */
export function JudgePenalties({ contest, participants, seat, current }: { contest: Contest; participants: Participant[]; seat: SeatInfo; current: Participant | null }) {
  const backend = useBackend();
  const allowed = penaltiesFor(contest, seat.seatId);
  const judge = seat.judge;
  const own = usePenalties(contest.id, !!judge && allowed.length > 0, judge?.id) ?? [];
  const [open, setOpen] = useState(false);
  const [number, setNumber] = useState('');
  const [typeId, setTypeId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  if (!judge || !allowed.length) return null;

  const mine = participants.filter((p) => follows(contest, seat, p) && p.status !== 'withdrawn');
  const found = mine.filter((p) => String(p.bib) === number.trim());
  const p = found.length === 1 ? found[0] : undefined;
  const type = allowed.find((x) => x.id === typeId);
  const late = allowed.some((x) => x.id === TIME) ? mine.filter((x) => penaltiesOf(contest, x, own).undecided) : [];
  const near = mine.filter((x) => x.status === 'ongoing' || x.id === current?.id);
  const nameOf = (id: string) => {
    const x = participants.find((y) => y.id === id);
    return x ? `${x.bib}. ${softName(x.name)}` : '';
  };

  const send = (target: Participant, id: string, x: Pick<Penalty, 'id' | 'kind' | 'name' | 'reason'>) =>
    backend.savePenalty(
      contest.id,
      decision(target.id, { ...x, points: contest.penaltyRights?.[id]?.points ?? 0, typeId: id, seatId: seat.seatId, judgeId: judge.id, judgeName: judgeName(judge) }),
    );
  const close = () => {
    setOpen(false);
    setTypeId(null);
    setReason('');
  };
  const apply = async () => {
    if (!p || !type) return;
    const out = type.id === DISQUALIFY;
    await send(p, type.id, { id: out ? `${p.id}_dq` : newId(), kind: out ? 'disqualified' : 'points', name: type.name, reason: reason.trim() });
    close();
  };
  const confirm = () => {
    if (!p || type?.id !== DISQUALIFY) return apply();
    Alert.alert(`Disqualifier ${p.name} ?`, 'Ce candidat sort du classement.', [
      { text: 'Fermer', style: 'cancel' },
      { text: 'Disqualifier', style: 'destructive', onPress: apply },
    ]);
  };

  return (
    <>
      {!contest.resultsPublished &&
        late.map((x) => (
          <Card key={x.id} style={{ backgroundColor: C.warningSoft }}>
            <T style={{ color: C.warningText, fontWeight: '700' }}>
              {x.bib}. {softName(x.name)} : temps dépassé ({penaltiesOf(contest, x, own).undecided?.reason})
            </T>
            <Muted>Le passage s&apos;est terminé tout seul après la dernière note. Confirme seulement si le candidat a vraiment dépassé.</Muted>
            <Button
              fit
              title="Confirmer le dépassement"
              variant="danger"
              onPress={() => send(x, TIME, { id: timePenaltyId(x.id), kind: 'timeCounted', name: 'Temps dépassé', reason: 'Dépassement confirmé' })}
            />
          </Card>
        ))}
      {open ? (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>Pénalité</H2>
            <IconButton icon="close" label="Fermer la pénalité" onPress={close} />
          </Row>
          <Field label="Numéro du candidat *" value={number} onChangeText={setNumber} keyboardType="number-pad" selectTextOnFocus />
          <Row wrap>
            {near.map((x) => (
              <Chip key={x.id} label={`${x.bib}. ${x.name}`} active={p?.id === x.id} onPress={() => setNumber(String(x.bib))} />
            ))}
          </Row>
          {p ? (
            <T style={{ fontWeight: '700' }}>{softName(p.name)}</T>
          ) : (
            !!number.trim() && (
              <Muted style={{ color: C.danger }}>
                {found.length ? "Deux candidats portent ce numéro : préviens l'organisateur." : "Aucun candidat avec ce numéro à tes tables."}
              </Muted>
            )
          )}
          <Label>Laquelle</Label>
          <Row wrap>
            {allowed
              .filter((x) => x.id !== TIME)
              .map((x) => (
                <Chip key={x.id} label={x.name} active={typeId === x.id} onPress={() => setTypeId(x.id)} />
              ))}
          </Row>
          <Field label="Motif *" value={reason} onChangeText={setReason} placeholder="Arrivé 15 min après l'appel…" />
          <Button title="Donner la pénalité" icon="flag" variant="danger" disabled={!p || !type || !reason.trim()} onPress={confirm} />
        </Card>
      ) : (
        !contest.resultsPublished &&
        allowed.some((x) => x.id !== TIME) && (
          <Button
            fit
            icon="flag"
            title="Pénalité"
            variant="secondary"
            onPress={() => {
              setNumber(current ? String(current.bib) : '');
              const choices = allowed.filter((x) => x.id !== TIME);
              setTypeId(choices.length === 1 ? choices[0].id : null);
              setOpen(true);
            }}
          />
        )
      )}
      {own.length > 0 && (
        <Card>
          <H2>Pénalités que tu as données</H2>
          {[...own]
            .sort((a, b) => b.at - a.at)
            .map((x) => (
              <Row key={x.id}>
                <View style={{ flex: 1 }}>
                  <T style={{ fontWeight: '700' }}>{nameOf(x.participantId)}</T>
                  <Muted>{[x.name, x.reason].filter(Boolean).join(' · ')}</Muted>
                </View>
                {!contest.resultsPublished && (
                  <Button title="Annuler" icon="undo" variant="ghost" onPress={() => backend.deletePenalty(contest.id, x.id)} />
                )}
              </Row>
            ))}
        </Card>
      )}
    </>
  );
}
