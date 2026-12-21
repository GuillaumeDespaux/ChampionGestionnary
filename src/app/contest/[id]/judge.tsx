import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, TextInput, useWindowDimensions, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Badge, Button, Card, Chip, Empty, H1, H2, Muted, NavCard, NoAccess, Progress, Row, Screen, T } from '@/components/ui';
import { useBackend, useContest, useDevicePref, useMyAccess, useParticipants, useScores } from '@/lib/BackendContext';
import { filledFields } from '@/lib/fields';
import { pointsFor } from '@/lib/scoring';
import { scoreId, type Criterion } from '@/lib/types';
import { C, font, radius } from '@/theme/tokens';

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
  const [sentFor, setSentFor] = useState<string | null>(null);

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
        <H1>Choisis un siège</H1>
        <Muted>Pour noter à la place d'un juge. Le choix est mémorisé sur cet appareil.</Muted>
        {contest.tables.map((t) => (
          <View key={t.id} style={{ gap: 12 }}>
            <H2>{t.name}</H2>
            {contest.seats.map((s, i) => (
              <NavCard
                key={s.id}
                icon="star"
                title={t.judges[s.id] || `Siège ${i + 1}`}
                sub={contest.roles.find((r) => r.id === s.roleId)?.name}
                onPress={() => setSeat({ tableId: t.id, seatId: s.id })}
              />
            ))}
          </View>
        ))}
      </Screen>
    );
  }

  const groups = [...new Set(role.criteria.map((c) => c.group))];
  const total = pointsFor(role, values);
  const filled = role.criteria.filter((c) => values[c.id] !== undefined).length;
  const missing = role.criteria.length - filled;
  const currentInfo = current ? filledFields(contest, current, 'showToJudge') : [];
  const allFilled = role.criteria.every((c) => values[c.id] !== undefined);
  const setPct = (c: Criterion, v: number) => {
    setSentFor(null);
    setValues((cur) => ({ ...cur, [c.id]: Math.min(100, Math.max(0, Math.round(v))) }));
  };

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
      setSentFor(current.name);
    } finally {
      setSending(false);
    }
  };

  const wide = width > 800;

  return (
    <Screen
      header={
        <>
          <Row style={{ justifyContent: 'space-between' }}>
            <Muted style={{ flexShrink: 1 }}>
              {[table.name, role.name, table.judges[seat.seatId]].filter(Boolean).join(' · ')}
            </Muted>
            {isOrg && <Button title="Changer" icon="swap" variant="ghost" onPress={() => setSeat(null)} />}
          </Row>
          {current && (
            <>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <H1>
                    {current.bib}. {current.name}
                  </H1>
                  {currentInfo.length > 0 && <Muted>{currentInfo.join(' · ')}</Muted>}
                </View>
                <Badge
                  label={current.status === 'ongoing' ? 'En piste' : 'Terminé, à noter'}
                  tone={current.status === 'ongoing' ? 'warning' : 'success'}
                />
              </Row>
              <Progress value={filled} max={role.criteria.length} tone={allFilled ? 'success' : 'primary'} />
            </>
          )}
        </>
      }
      footer={
        current && (
          <>
            <Muted style={{ textAlign: 'center' }}>
              {sentFor
                ? `Note envoyée pour ${sentFor}`
                : allFilled
                  ? 'Tous les critères sont notés'
                  : `${filled} / ${role.criteria.length} critères notés, encore ${missing}`}
            </Muted>
            <Button
              big
              variant="success"
              icon="check"
              title={myScore ? 'Mettre à jour ma note' : 'Valider ma note'}
              loading={sending}
              disabled={!allFilled}
              onPress={submit}
            />
          </>
        )
      }>
      {queue.length > 1 && (
        <Row wrap>
          {queue.map((p) => (
            <Chip key={p.id} label={`${p.bib}. ${p.name}`} active={current?.id === p.id} onPress={() => setSelected(p.id)} />
          ))}
        </Row>
      )}

      {!current ? (
        <Empty
          icon="star"
          title="En attente du prochain candidat"
          text={`L'écran se met à jour tout seul dès qu'un passage démarre sur ${table.name}.`}
        />
      ) : (
        <>
          {myScore && <Muted>Tu as déjà noté ce candidat. Tu peux encore corriger ta note.</Muted>}
          {groups.map((g) => (
            <Card key={g}>
              <H2>{g}</H2>
              <View style={{ flexDirection: wide ? 'row' : 'column', flexWrap: wide ? 'wrap' : 'nowrap', gap: 20 }}>
                {role.criteria
                  .filter((c) => c.group === g)
                  .map((c) => (
                    <View key={c.id} style={{ gap: 8, width: wide ? '48%' : '100%' }}>
                      <T style={{ fontWeight: '600' }}>{c.name}</T>
                      {c.kind === 'bool' ? (
                        <Row>
                          <YesNo label="Oui" name={c.name} active={values[c.id] === 100} color={C.success} onPress={() => setPct(c, 100)} />
                          <YesNo label="Non" name={c.name} active={values[c.id] === 0} color={C.danger} onPress={() => setPct(c, 0)} />
                        </Row>
                      ) : (
                        <>
                          <Row>
                            <Button title="−5" variant="secondary" style={{ minHeight: 60, minWidth: 68 }} onPress={() => setPct(c, (values[c.id] ?? 0) - 5)} />
                            <TextInput
                              accessibilityLabel={`${c.name}, note sur 100`}
                              value={values[c.id] === undefined ? '' : String(values[c.id])}
                              onChangeText={(v) => {
                                const n = Number(v.replace(',', '.'));
                                if (v === '') setValues(({ [c.id]: _drop, ...rest }) => rest);
                                else if (!Number.isNaN(n)) setPct(c, n);
                              }}
                              keyboardType="number-pad"
                              selectTextOnFocus
                              placeholder="/ 100"
                              placeholderTextColor="#64748B"
                              style={{
                                flex: 1,
                                minWidth: 80,
                                minHeight: 60,
                                textAlign: 'center',
                                fontSize: font.xxl,
                                fontWeight: '800',
                                color: C.text,
                                backgroundColor: values[c.id] === undefined ? C.card : C.primarySoft,
                                borderRadius: radius.md,
                                borderWidth: 1,
                                borderColor: values[c.id] === undefined ? '#8A96A8' : C.primary,
                                paddingVertical: 4,
                              }}
                            />
                            <Button title="+5" variant="secondary" style={{ minHeight: 60, minWidth: 68 }} onPress={() => setPct(c, (values[c.id] ?? 0) + 5)} />
                          </Row>
                          <Row style={{ gap: 6 }}>
                            {QUICK.map((q) => (
                              <Pressable
                                key={q}
                                accessibilityRole="button"
                                accessibilityLabel={`${c.name} : ${q} sur 100`}
                                accessibilityState={{ selected: values[c.id] === q }}
                                onPress={() => setPct(c, q)}
                                style={{
                                  flex: 1,
                                  minHeight: 48,
                                  borderRadius: radius.sm,
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  backgroundColor: values[c.id] === q ? C.primary : C.neutralSoft,
                                }}>
                                <T style={{ fontWeight: '700', color: values[c.id] === q ? '#FFFFFF' : C.text }}>{q}</T>
                              </Pressable>
                            ))}
                          </Row>
                        </>
                      )}
                    </View>
                  ))}
              </View>
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}

/** Notes rapides : un appui, puis −5 / +5 pour ajuster. */
const QUICK = [0, 25, 50, 75, 100];

function YesNo({ label, name, active, color, onPress }: { label: string; name: string; active: boolean; color: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name} : ${label}`}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={{
        flex: 1,
        minHeight: 60,
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: radius.md,
        borderWidth: 2,
        borderColor: active ? color : C.border,
        backgroundColor: active ? color : C.card,
      }}>
      {active && <Icon name={label === 'Oui' ? 'check' : 'close'} color="#FFFFFF" />}
      <T style={{ fontSize: font.lg, lineHeight: 26, fontWeight: '700', color: active ? '#FFFFFF' : C.text }}>{label}</T>
    </Pressable>
  );
}
