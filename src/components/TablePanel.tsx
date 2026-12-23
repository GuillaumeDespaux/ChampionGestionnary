import { useState } from 'react';
import { View } from 'react-native';

import { useBackend } from '@/lib/BackendContext';
import type { SeatInfo } from '@/lib/judges';
import { placeOf, stepsOf, tastingTables } from '@/lib/phases';
import { softName } from '@/lib/softName';
import { byLoad, byTasteLoad, picksTaste, seatPatch, tableFixed, tasteFixed, toSeat } from '@/lib/tables';
import type { Contest, Participant, ScoredMark } from '@/lib/types';
import { C } from '@/theme/tokens';

import { Button, Card, Chip, Field, H2, Muted, Row, T } from './ui';

const SHOWN = 4;

/** Donne sa table à un candidat, et sa table à part s'il y en a plusieurs. Pour le juge choisi par l'organisateur (`seat`), ou l'organisateur lui-même. */
export function TablePanel({ contest, participants, marks, seat }: { contest: Contest; participants: Participant[]; marks: ScoredMark[]; seat?: SeatInfo }) {
  const [number, setNumber] = useState('');
  const [all, setAll] = useState(false);
  const waiting = toSeat(contest, participants);
  const early = participants.filter((p) => p.status === 'registered' && !p.tableId).length;
  const found = number.trim() ? participants.filter((p) => String(p.bib) === number.trim()) : [];
  const nameOf = (p: Participant) =>
    [
      contest.tables.length > 1 && (contest.tables.find((t) => t.id === p.tableId)?.name ?? 'Sans table'),
      picksTaste(contest) && (tastingTables(contest).find((t) => t.id === placeOf(contest, true, p))?.name ?? 'Sans table à part'),
    ]
      .filter(Boolean)
      .join(' · ');
  const choice = (p: Participant, onDone?: () => void) => <Choice key={p.id} contest={contest} participants={participants} marks={marks} seat={seat} p={p} onDone={onDone} />;

  return (
    <Card>
      <H2>Tables à attribuer{waiting.length ? ` (${waiting.length})` : ''}</H2>
      {waiting.length === 0 ? (
        <Muted>Aucun candidat n&apos;attend de table.</Muted>
      ) : (
        <Muted>
          {picksTaste(contest)
            ? 'Choisis les tables, puis « Attribuer ». La moins chargée est déjà choisie. Entre parenthèses : le nombre de candidats.'
            : 'Touche une table. Entre parenthèses : le nombre de candidats, la moins chargée en premier.'}
        </Muted>
      )}
      {(all ? waiting : waiting.slice(0, SHOWN)).map((p) => (
        <View key={p.id} style={{ gap: 8, borderTopWidth: 1, borderColor: C.border, paddingTop: 12 }}>
          <T style={{ fontWeight: '700' }}>
            {p.bib}. {softName(p.name)}
          </T>
          {choice(p)}
        </View>
      ))}
      {waiting.length > SHOWN && (
        <Button fit variant="ghost" icon={all ? 'up' : 'down'} title={all ? 'Voir moins' : `Voir les autres (${waiting.length - SHOWN})`} onPress={() => setAll(!all)} />
      )}
      {early > 0 && (
        <Muted>
          {early} inscrit{early > 1 ? 's' : ''} pas encore arrivé{early > 1 ? 's' : ''}, sans table.
        </Muted>
      )}
      <Field label="Autre candidat, ou changer une table : son numéro" value={number} onChangeText={setNumber} keyboardType="number-pad" selectTextOnFocus />
      {!!number.trim() && !found.length && <Muted style={{ color: C.danger }}>Aucun candidat avec ce numéro.</Muted>}
      {found.map((p) => (
        <View key={p.id} style={{ gap: 8 }}>
          <T style={{ fontWeight: '700' }}>
            {softName(p.name)} · {nameOf(p)}
          </T>
          {choice(p, () => setNumber(''))}
        </View>
      ))}
    </Card>
  );
}

function Choice({ contest, participants, marks, seat, p, onDone }: { contest: Contest; participants: Participant[]; marks: ScoredMark[]; seat?: SeatInfo; p: Participant; onDone?: () => void }) {
  const backend = useBackend();
  const [table, setTable] = useState<string | null>(null);
  const [taste, setTaste] = useState<string | null>(null);
  const tables = byLoad(contest, participants);
  const tastes = byTasteLoad(contest, participants);
  const several = contest.tables.length > 1;
  const stuck = several ? tableFixed(p, marks) : null;
  const give = (to: Parameters<typeof seatPatch>[0]) => {
    backend.updateParticipant(contest.id, p.id, seatPatch(to, seat));
    onDone?.();
  };

  // Une seule table à choisir : une touche suffit.
  if (!picksTaste(contest))
    return stuck ? (
      <Muted>{stuck}</Muted>
    ) : (
      <Row wrap>
        {tables
          .filter((x) => x.table.id !== p.tableId)
          .map((x, i) => (
            <Button key={x.table.id} fit title={`${x.table.name} (${x.count})`} variant={i === 0 && !p.tableId ? 'primary' : 'secondary'} onPress={() => give({ tableId: x.table.id })} />
          ))}
      </Row>
    );

  const late = tasteFixed(p, marks);
  const toTable = table ?? p.tableId ?? tables[0].table.id;
  const toTaste = taste ?? placeOf(contest, true, p) ?? tastes[0].table.id;
  const patch = { ...(several && !stuck && toTable !== p.tableId && { tableId: toTable }), ...(!late && toTaste !== p.tasteId && { tasteId: toTaste }) };
  return (
    <>
      {several && (
        <>
          <Muted>Poste</Muted>
          {stuck ? (
            <Muted>{stuck}</Muted>
          ) : (
            <Row wrap>
              {contest.tables.map((t) => (
                <Chip key={t.id} label={`${t.name} (${tables.find((x) => x.table.id === t.id)?.count})`} active={toTable === t.id} onPress={() => setTable(t.id)} />
              ))}
            </Row>
          )}
        </>
      )}
      <Muted>{tasteTitle(contest)}</Muted>
      {late ? (
        <Muted>{late}</Muted>
      ) : (
        <Row wrap>
          {tastingTables(contest).map((t) => (
            <Chip key={t.id} label={`${t.name} (${tastes.find((x) => x.table.id === t.id)?.count})`} active={toTaste === t.id} onPress={() => setTaste(t.id)} />
          ))}
        </Row>
      )}
      {!(stuck && late) && <Button fit icon="check" title="Attribuer" disabled={!Object.keys(patch).length} onPress={() => give(patch)} />}
    </>
  );
}

/** « Table pour Finition, Contrôle » : les étapes qui se font aux tables à part. */
const tasteTitle = (contest: Contest) => `Table pour ${stepsOf(contest).filter((s) => s.apart).map((s) => s.name).join(', ')}`;
