import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { TextInput, useWindowDimensions, View } from 'react-native';

import { Badge, Button, C, Card, Chip, H1, H2, Muted, Row, Screen, T } from '@/components/ui';
import { useBackend, useContest, useDevicePref, useParticipants, useScores } from '@/lib/BackendContext';
import { fmt, pointsFor, roleMax, toPoints } from '@/lib/scoring';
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
  const scores = useScores(id);
  const { width } = useWindowDimensions();
  const [seat, setSeat] = useDevicePref<MySeat | null>(`judge2.${id}`, null);
  const [selected, setSelected] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, number>>({});
  const [sending, setSending] = useState(false);

  const table = contest?.tables.find((t) => t.id === seat?.tableId);
  const seatDef = contest?.seats.find((s) => s.id === seat?.seatId);
  const role = contest?.roles.find((r) => r.id === seatDef?.roleId);

  // À noter : en piste sur ma table, puis terminés que je n'ai pas encore notés.
  const queue = useMemo(() => {
    if (!seat) return [];
    const mine = participants.filter((p) => p.tableId === seat.tableId);
    const done = (pid: string) => scores.some((s) => s.id === scoreId(pid, seat.tableId, seat.seatId));
    return [...mine.filter((p) => p.status === 'ongoing'), ...mine.filter((p) => p.status === 'done' && !done(p.id))];
  }, [participants, scores, seat]);

  const current = participants.find((p) => p.id === selected) ?? queue[0] ?? null;
  const myScore = current && seat ? scores.find((s) => s.id === scoreId(current.id, seat.tableId, seat.seatId)) : undefined;
  const tableScores = current && seat ? scores.filter((s) => s.participantId === current.id && s.tableId === seat.tableId) : [];

  useEffect(() => {
    setValues(myScore?.values ?? {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, myScore?.submittedAt]);

  if (!contest) return <Screen><Muted>Chargement…</Muted></Screen>;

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
        <Button title="Changer" variant="ghost" onPress={() => setSeat(null)} />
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
            <Muted>
              Juges de la table ayant validé : {tableScores.length}/{contest.seats.length}
              {myScore ? ' · Vous avez déjà noté : vous pouvez corriger' : ''}
            </Muted>
          </Card>

          {groups.map((g) => (
            <Card key={g}>
              <H2>{g}</H2>
              <View style={{ flexDirection: wide ? 'row' : 'column', flexWrap: wide ? 'wrap' : 'nowrap', gap: 10 }}>
                {role.criteria
                  .filter((c) => c.group === g)
                  .map((c) => (
                    <View key={c.id} style={[{ gap: 6, paddingVertical: 4 }, { width: wide ? '48%' : '100%' }]}>
                      <Row style={{ justifyContent: 'space-between' }}>
                        <T style={{ flexShrink: 1 }}>{c.name}</T>
                        <Muted>
                          {values[c.id] === undefined ? '–' : fmt(toPoints(c, values[c.id]))} / {c.max} pts
                        </Muted>
                      </Row>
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
                    </View>
                  ))}
              </View>
            </Card>
          ))}

          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <H2>Total {role.name}</H2>
              <T style={{ fontSize: 30, fontWeight: '800' }}>
                {fmt(total)} <T style={{ color: C.muted }}>/ {fmt(roleMax(role))} pts</T>
              </T>
            </Row>
            <Button
              big
              variant="success"
              title={sending ? 'Envoi…' : myScore ? 'Mettre à jour ma note' : 'Valider ma note'}
              disabled={!allFilled || sending}
              onPress={submit}
            />
            {!allFilled && <Muted>Notez tous les critères (sur 100) pour valider.</Muted>}
          </Card>
        </>
      )}
    </Screen>
  );
}
