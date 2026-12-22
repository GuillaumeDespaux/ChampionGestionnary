import { useState } from 'react';
import { View } from 'react-native';

import { useBackend } from '@/lib/BackendContext';
import type { SeatInfo } from '@/lib/judges';
import { softName } from '@/lib/softName';
import { byLoad, seatPatch, tableFixed, toSeat } from '@/lib/tables';
import type { Contest, Participant, ScoredMark } from '@/lib/types';
import { C } from '@/theme/tokens';

import { Button, Card, Field, H2, Muted, Row, T } from './ui';

const SHOWN = 4;

/** Donne une table aux candidats arrivés. Pour le juge choisi par l'organisateur (`seat`), ou l'organisateur lui-même. */
export function TablePanel({ contest, participants, marks, seat }: { contest: Contest; participants: Participant[]; marks: ScoredMark[]; seat?: SeatInfo }) {
  const backend = useBackend();
  const [number, setNumber] = useState('');
  const [all, setAll] = useState(false);
  const waiting = toSeat(participants);
  const early = participants.filter((p) => p.status === 'registered' && !p.tableId).length;
  const tables = byLoad(contest, participants);
  const found = number.trim() ? participants.filter((p) => String(p.bib) === number.trim()) : [];

  const choices = (p: Participant) => (
    <Row wrap>
      {tables
        .filter(({ table }) => table.id !== p.tableId)
        .map(({ table, count }, i) => (
          <Button
            key={table.id}
            fit
            title={`${table.name} (${count})`}
            // La moins chargée est proposée en premier.
            variant={i === 0 && !p.tableId ? 'primary' : 'secondary'}
            onPress={() => {
              backend.updateParticipant(contest.id, p.id, seatPatch(table.id, seat));
              setNumber('');
            }}
          />
        ))}
    </Row>
  );

  return (
    <Card>
      <H2>Tables à attribuer{waiting.length ? ` (${waiting.length})` : ''}</H2>
      {waiting.length === 0 ? (
        <Muted>Tous les candidats arrivés ont une table.</Muted>
      ) : (
        <Muted>Touche une table. Entre parenthèses : le nombre de candidats, la moins chargée en premier.</Muted>
      )}
      {(all ? waiting : waiting.slice(0, SHOWN)).map((p) => (
        <View key={p.id} style={{ gap: 8, borderTopWidth: 1, borderColor: C.border, paddingTop: 12 }}>
          <T style={{ fontWeight: '700' }}>
            {p.bib}. {softName(p.name)}
          </T>
          {choices(p)}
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
      {found.map((p) => {
        const fixed = tableFixed(p, marks);
        return (
          <View key={p.id} style={{ gap: 8 }}>
            <T style={{ fontWeight: '700' }}>
              {softName(p.name)} · {contest.tables.find((t) => t.id === p.tableId)?.name ?? 'Sans table'}
            </T>
            {fixed ? <Muted>{fixed}</Muted> : choices(p)}
          </View>
        );
      })}
    </Card>
  );
}
