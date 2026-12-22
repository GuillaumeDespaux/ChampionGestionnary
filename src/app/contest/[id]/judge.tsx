import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, TextInput, useWindowDimensions, View } from 'react-native';

import { FieldIcons } from '@/components/FieldIcons';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card, Chip, Empty, H1, H2, Muted, NavCard, NoAccess, Progress, Row, Screen, T } from '@/components/ui';
import { useBackend, useContest, useDevicePref, useMyAccess, useParticipants, useScored, useScores } from '@/lib/BackendContext';
import { filledFields, iconFields } from '@/lib/fields';
import { PATH_SEP } from '@/lib/grid';
import { findJudge, judgeName, seatKey, seatOf } from '@/lib/judges';
import { pointsFor } from '@/lib/scoring';
import { scoreId, type Criterion, type JuryTable } from '@/lib/types';
import { useDrafts } from '@/lib/useDrafts';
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
  // Badge personnel : l'organisateur décide du siège, l'écran suit tout seul.
  const judgeId = access?.role === 'judge' ? (access.judgeId ?? null) : null;
  const placed = contest && judgeId ? seatOf(contest, judgeId) : undefined;
  const seat: MySeat | null = judgeId
    ? placed
      ? { tableId: placed.tableId, seatId: placed.seatId }
      : null
    : access?.role === 'judge' && access.tableId && access.seatId
      ? { tableId: access.tableId, seatId: access.seatId }
      : isOrg
        ? orgSeat
        : null;
  // Un juge ne lit que ses propres notes (requête filtrée, imposée par les règles Firestore).
  const scores = useScores(id, judgeId ? { judgeId } : seat, !!judgeId || !!seat);
  // Candidats déjà notés pour ce siège par un autre juge (avant un remplacement) : je ne les renote pas.
  const marks = useScored(id);
  // Candidat affiché. `manual` : choisi par le juge, sinon gardé automatiquement tant qu'il n'est pas noté.
  const [selected, setSelected] = useState<{ id: string; manual: boolean } | null>(null);
  const { drafts, ready, setDraft } = useDrafts(
    seat ? `championnat.drafts.${id}.${seat.tableId}.${seat.seatId}.${judgeId ?? 'siege'}` : null,
  );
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
    const sid = (pid: string) => scoreId(pid, seat.tableId, seat.seatId);
    const other = (pid: string) => !!judgeId && marks.some((m) => m.id === sid(pid) && m.judgeId !== judgeId);
    const done = (pid: string) => other(pid) || scores.some((s) => s.id === sid(pid));
    return [...mine.filter((p) => p.status === 'ongoing' && !other(p.id)), ...mine.filter((p) => p.status === 'done' && !done(p.id))];
  }, [participants, scores, seat, marks, judgeId]);

  const scoreOf = (pid: string) => (seat ? scores.find((s) => s.id === scoreId(pid, seat.tableId, seat.seatId)) : undefined);
  // Le démarrage du candidat suivant ne change jamais l'écran d'un juge qui n'a pas validé sa note.
  const held = queue.find((p) => p.id === selected?.id);
  const current =
    (held && (selected?.manual || drafts[held.id] || !scoreOf(held.id)) ? held : undefined) ??
    queue.find((p) => drafts[p.id]) ??
    queue.find((p) => !scoreOf(p.id)) ??
    queue[0] ??
    null;
  if (ready && current && current.id !== selected?.id) setSelected({ id: current.id, manual: false });
  const myScore = current ? scoreOf(current.id) : undefined;
  const draft = current ? drafts[current.id] : undefined;
  const values = draft ?? myScore?.values ?? {};
  const waiting = queue.find((p) => p.status === 'ongoing' && p.id !== current?.id && !scoreOf(p.id));

  if (!isOrg && access?.role !== 'judge') return <NoAccess />;
  if (!contest || (seat && !ready)) return <Screen><Muted>Chargement…</Muted></Screen>;
  if (judgeId && !contest.judges?.some((j) => j.id === judgeId))
    return <Screen><Muted>Tu n'es plus dans la liste des juges. Vois avec l'organisateur.</Muted></Screen>;
  if (judgeId && !placed)
    return (
      <Screen>
        <H1>{access?.label ?? 'Juge'}</H1>
        <Empty
          icon="star"
          title="En attente d'une table"
          text="L'organisateur ne t'a pas encore placé. Garde cet écran ouvert : il change tout seul dès que tu as une table."
        />
      </Screen>
    );
  if (!isOrg && (!table || !seatDef || !role))
    return <Screen><Muted>Ce siège n'existe plus. Demande un nouveau code à l'organisateur.</Muted></Screen>;

  const nameAt = (t: JuryTable, sid: string) => {
    const j = findJudge(contest, contest.placements?.[seatKey(t.id, sid)]);
    return j ? judgeName(j) : (t.judges[sid] ?? '');
  };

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
                title={nameAt(t, s.id) || `Siège ${i + 1}`}
                sub={contest.roles.find((r) => r.id === s.roleId)?.name}
                onPress={() => setSeat({ tableId: t.id, seatId: s.id })}
              />
            ))}
          </View>
        ))}
      </Screen>
    );
  }

  // Un bloc par catégorie du premier niveau, avec tous ses sous-critères. Une catégorie sans sous-critère a son propre bloc.
  const blocks: { key: string; title: string; items: Criterion[] }[] = [];
  for (const c of role.criteria) {
    const title = c.group.split(PATH_SEP)[0];
    const block = title ? blocks.find((b) => b.title === title) : undefined;
    if (block) block.items.push(c);
    else blocks.push({ key: c.id, title, items: [c] });
  }
  const total = pointsFor(role, values);
  const filled = role.criteria.filter((c) => values[c.id] !== undefined).length;
  const missing = role.criteria.length - filled;
  const currentInfo = current ? filledFields(contest, current, 'showToJudge') : [];
  const allFilled = role.criteria.every((c) => values[c.id] !== undefined);
  const change = (f: (cur: Record<string, number>) => Record<string, number>) => {
    if (current) setDraft(current.id, (cur) => f(cur ?? myScore?.values ?? {}));
  };
  const setPct = (c: Criterion, v: number) => {
    setSentFor(null);
    change((cur) => ({ ...cur, [c.id]: Math.min(100, Math.max(0, Math.round(v))) }));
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
        // L'organisateur qui corrige une note la laisse au nom de son auteur.
        judgeId: myScore?.judgeId ?? judgeId ?? contest.placements?.[seatKey(seat.tableId, seat.seatId)] ?? null,
        judgeName: myScore?.judgeName || nameAt(table, seat.seatId),
        values,
        points: total,
        submittedAt: Date.now(),
      });
      setDraft(current.id, null);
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
              {[table.name, role.name, nameAt(table, seat.seatId)].filter(Boolean).join(' · ')}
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
                  <FieldIcons fields={iconFields(contest, current, 'showToJudge')} size={18} labels />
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
            <Chip key={p.id} label={`${p.bib}. ${p.name}`} active={current?.id === p.id} onPress={() => setSelected({ id: p.id, manual: true })} />
          ))}
        </Row>
      )}
      {current && current.status === 'done' && waiting && (
        <Muted>
          {waiting.bib}. {waiting.name} est en piste. Valide d'abord cette note, ou touche son nom : ce que tu as commencé est gardé.
        </Muted>
      )}

      {!current ? (
        <Empty
          icon="star"
          title="En attente du prochain candidat"
          text={`L'écran se met à jour tout seul dès qu'un passage démarre sur ${table.name}.`}
        />
      ) : (
        <>
          {myScore && !draft && <Muted>Tu as déjà noté ce candidat. Tu peux encore corriger ta note.</Muted>}
          {myScore && draft && (
            <Card>
              <Muted>Ta correction n'est pas encore envoyée.</Muted>
              <Button title="Annuler la correction" icon="undo" variant="secondary" onPress={() => setDraft(current.id, null)} />
            </Card>
          )}
          {blocks.map((b) => (
            <Card key={b.key}>
              {!!b.title && <H2>{b.title}</H2>}
              <View style={{ flexDirection: wide ? 'row' : 'column', flexWrap: wide ? 'wrap' : 'nowrap', gap: 20 }}>
                {b.items.map((c) => (
                    <View key={c.id} style={{ gap: 8, width: wide ? '48%' : '100%' }}>
                      {b.title ? (
                        <T style={{ fontWeight: '600' }}>{[...c.group.split(PATH_SEP).slice(1), c.name].join(PATH_SEP)}</T>
                      ) : (
                        <H2>{c.name}</H2>
                      )}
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
                                if (v === '') change(({ [c.id]: _drop, ...rest }) => rest);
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
