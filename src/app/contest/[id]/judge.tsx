import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { TextInput, useWindowDimensions, View } from 'react-native';

import { Badge, Button, C, Card, Chip, H1, H2, Muted, NoAccess, Row, Screen, T } from '@/components/ui';
import { useBackend, useContest, useDevicePref, useMyAccess, useParticipants, useScores } from '@/lib/BackendContext';
import { pointsFor } from '@/lib/scoring';
import { scoreId, type Criterion } from '@/lib/types';

interface MySeat {
  tableId: string;
  seatId: string;
}

export default function Judge() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const backend = useBackend();
  const contest = useContest(id);
  const participants = useParticipants(id);
  const { width } = useWindowDimensions();
  const access = useMyAccess(id);
  const isOrg = access?.role === 'organizer';
  // Le juge est lié à son siège par son code. L'organisateur peut choisir un siège (test, remplacement).
  const [orgSeat, setSeat] = useDevicePref<MySeat | null>(`judge2.${id}`, null);
  const seat: MySeat | null =
    access?.role === 'judge' && access.tableId && access.seatId
      ? { tableId: access.tableId, seatId: access.seatId }
      : isOrg
        ? orgSeat
        : null;
  // Un juge ne lit que ses propres notes (requête filtrée, imposée par les règles Firestore).
  const scores = useScores(id, seat, !!seat);
  const [selected, setSelected] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, number>>({});
  const [sending, setSending] = useState(false);

  const table = contest?.tables.find((t) => t.id === seat?.tableId);
  const seatDef = contest?.seats.find((s) => s.id === seat?.seatId);
  const role = contest?.roles.find((r) => r.id === seatDef?.roleId);

  // Le juge ne voit que des notes sur 100 : la conversion en points (pointsFor) reste interne.
  // À noter : en piste sur ma table, puis terminés que je n'ai pas encore notés.
  const queue = useMemo(() => {
    if (!seat) return [];
    const mine = participants.filter((p) => p.tableId === seat.tableId);
    const done = (pid: string) => scores.some((s) => s.id === scoreId(pid, seat.tableId, seat.seatId));
    return [...mine.filter((p) => p.status === 'ongoing'), ...mine.filter((p) => p.status === 'done' && !done(p.id))];
  }, [participants, scores, seat]);

  const current = participants.find((p) => p.id === selected) ?? queue[0] ?? null;
  const myScore = current && seat ? scores.find((s) => s.id === scoreId(current.id, seat.tableId, seat.seatId)) : undefined;

  useEffect(() => {
    setValues(myScore?.values ?? {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, myScore?.submittedAt]);

  if (!isOrg && access?.role !== 'judge') return <NoAccess />;
  if (!contest) return <Screen><Muted>Chargement…</Muted></Screen>;
  if (!isOrg && (!table || !seatDef || !role))
    return <Screen><Muted>Ce siège n'existe plus. Demande un nouveau code à l'organisateur.</Muted></Screen>;

  if (!seat || !table || !seatDef || !role) {
    return (
      <Screen>
        <H1>Qui êtes-vous ?</H1>
        <Muted>Ce choix est mémorisé sur cet appareil.</Muted>
        {contest.tables.map((t) => (
          <Card key={t.id}>
            <H2>{t.name}</H2>
            <Row wrap>
              {contest.seats.map((s, i) => (
                <Button
                  key={s.id}
                  big
                  style={{ flexGrow: 1, minWidth: 200 }}
                  title={`${contest.roles.find((r) => r.id === s.roleId)?.name ?? ''} · ${t.judges[s.id] || `Siège ${i + 1}`}`}
                  onPress={() => setSeat({ tableId: t.id, seatId: s.id })}
                />
              ))}
            </Row>
          </Card>
        ))}
      </Screen>
    );
  }

  const groups = [...new Set(role.criteria.map((c) => c.group))];
  const total = pointsFor(role, values);
  const allFilled = role.criteria.every((c) => values[c.id] !== undefined);
  const setPct = (c: Criterion, v: number) =>
    setValues((cur) => ({ ...cur, [c.id]: Math.min(100, Math.max(0, Math.round(v))) }));

  const submit = async () => {
    if (!current) return;
    setSending(true);
    try {
      await backend.submitScore(id, {
        id: scoreId(current.id, seat.tableId, seat.seatId),
        participantId: current.id,
        tableId: seat.tableId,
        seatId: seat.seatId,
        roleId: role.id,
        judgeName: table.judges[seat.seatId] ?? '',
        values,
        points: total,
        submittedAt: Date.now(),
      });
      setSelected(null);
    } finally {
      setSending(false);
    }
  };

  const wide = width > 800;

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <T style={{ fontWeight: '700', flexShrink: 1 }}>
          {table.name} · {role.name} · {table.judges[seat.seatId]}
        </T>
        {isOrg && <Button title="Changer" variant="ghost" onPress={() => setSeat(null)} />}
      </Row>

      {queue.length > 1 && (
        <Row wrap>
          {queue.map((p) => (
            <Chip key={p.id} label={`#${p.bib} ${p.name}`} active={current?.id === p.id} onPress={() => setSelected(p.id)} />
          ))}
        </Row>
      )}

      {!current ? (
        <Card style={{ alignItems: 'center', paddingVertical: 48 }}>
          <H2>En attente du prochain candidat…</H2>
          <Muted>L'écran se met à jour tout seul dès que la régie lance un passage sur {table.name}.</Muted>
        </Card>
      ) : (
        <>
          <Card style={{ borderColor: C.warning }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flexShrink: 1 }}>
                <H1>
                  #{current.bib} {current.name}
                </H1>
                <Muted>{[current.club, current.category].filter(Boolean).join(' · ')}</Muted>
              </View>
              <Badge
                label={current.status === 'ongoing' ? 'EN PISTE' : 'Terminé – à noter'}
                color={current.status === 'ongoing' ? C.warning : C.success}
              />
            </Row>
            {myScore && <Muted>Vous avez déjà noté ce candidat : vous pouvez corriger.</Muted>}
          </Card>

          {groups.map((g) => (
            <Card key={g}>
              <H2>{g}</H2>
              <View style={{ flexDirection: wide ? 'row' : 'column', flexWrap: wide ? 'wrap' : 'nowrap', gap: 10 }}>
                {role.criteria
                  .filter((c) => c.group === g)
                  .map((c) => (
                    <View key={c.id} style={[{ gap: 6, paddingVertical: 4 }, { width: wide ? '48%' : '100%' }]}>
                      <T>{c.name}</T>
                      {c.kind === 'bool' ? (
                        <Row>
                          <Button
                            title="Oui"
                            big
                            variant={values[c.id] === 100 ? 'success' : 'secondary'}
                            style={{ flex: 1 }}
                            onPress={() => setPct(c, 100)}
                          />
                          <Button
                            title="Non"
                            big
                            variant={values[c.id] === 0 ? 'danger' : 'secondary'}
                            style={{ flex: 1 }}
                            onPress={() => setPct(c, 0)}
                          />
                        </Row>
                      ) : (
                      <Row>
                          <Button title="−5" variant="secondary" onPress={() => setPct(c, (values[c.id] ?? 0) - 5)} />
                          <TextInput
                            value={values[c.id] === undefined ? '' : String(values[c.id])}
                            onChangeText={(v) => {
                              const n = Number(v.replace(',', '.'));
                              if (v === '') setValues(({ [c.id]: _drop, ...rest }) => rest);
                              else if (!Number.isNaN(n)) setPct(c, n);
                            }}
                            keyboardType="number-pad"
                            placeholder="/100"
                            placeholderTextColor={C.muted}
                            style={{
                              flex: 1,
                              minWidth: 80,
                              textAlign: 'center',
                              fontSize: 26,
                              fontWeight: '800',
                              color: C.text,
                              backgroundColor: C.bg,
                              borderRadius: 10,
                              borderWidth: 1,
                              borderColor: C.border,
                              paddingVertical: 8,
                            }}
                          />
                          <Button title="+5" onPress={() => setPct(c, (values[c.id] ?? 0) + 5)} />
                        </Row>
                      )}
                    </View>
                  ))}
              </View>
            </Card>
          ))}

          <Card>

            <Button
              big
              variant="success"
              title={sending ? 'Envoi…' : myScore ? 'Mettre à jour ma note' : 'Valider ma note'}
              disabled={!allFilled || sending}
              onPress={submit}
            />
            {!allFilled && <Muted>Notez tous les critères (sur 100 ou Oui / Non) pour valider.</Muted>}
          </Card>
        </>
      )}
    </Screen>
  );
}
