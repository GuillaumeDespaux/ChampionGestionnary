import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, C, Card, Chip, Field, H2, Muted, NoAccess, Row, Screen, T } from '@/components/ui';
import { useBackend, useContest, useMyAccess } from '@/lib/BackendContext';
import { fmt, roleMax } from '@/lib/scoring';
import { newId, type Contest, type Criterion, type JuryRole, type JuryTable } from '@/lib/types';

export default function Setup() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const backend = useBackend();
  const contest = useContest(id);
  const [draft, setDraft] = useState<Contest | null>(null);
  const [openRole, setOpenRole] = useState<string | null>(null);

  // Copie du concours dans un brouillon local une seule fois, pour ne pas écraser la saisie.
  useEffect(() => {
    if (contest && !draft) setDraft(contest);
  }, [contest, draft]);

  const access = useMyAccess(id);
  if (access?.role !== 'organizer') return <NoAccess />;
  if (!draft) return <Screen><Muted>Chargement…</Muted></Screen>;

  const setRole = (rid: string, patch: Partial<JuryRole>) =>
    setDraft({ ...draft, roles: draft.roles.map((r) => (r.id === rid ? { ...r, ...patch } : r)) });
  const setCrit = (role: JuryRole, cid: string, patch: Partial<Criterion>) =>
    setRole(role.id, { criteria: role.criteria.map((c) => (c.id === cid ? { ...c, ...patch } : c)) });
  const setTable = (tid: string, patch: Partial<JuryTable>) =>
    setDraft({ ...draft, tables: draft.tables.map((t) => (t.id === tid ? { ...t, ...patch } : t)) });
  const roleName = (rid: string) => draft.roles.find((r) => r.id === rid)?.name ?? '?';
  const seatLabel = (i: number) => `Siège ${i + 1} · ${roleName(draft.seats[i].roleId)}`;
  const total = draft.roles.reduce((s, r) => s + roleMax(r), 0);

  const valid =
    draft.name.trim() &&
    draft.roles.length > 0 &&
    draft.roles.every((r) => r.name.trim() && r.criteria.length > 0 && r.criteria.every((c) => c.name.trim() && c.max > 0)) &&
    draft.seats.length > 0 &&
    draft.tables.length > 0;

  const save = async () => {
    await backend.updateContest(id, {
      name: draft.name.trim(),
      discipline: draft.discipline.trim(),
      roles: draft.roles,
      seats: draft.seats,
      tables: draft.tables,
    });
    router.back();
  };

  return (
    <Screen>
      <Card>
        <H2>Concours</H2>
        <Field label="Nom" value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} />
        <Field label="Discipline" value={draft.discipline} onChangeText={(discipline) => setDraft({ ...draft, discipline })} />
      </Card>

      <Card>
        <H2>Grille de notation · {fmt(total)} pts au total</H2>
        <Muted>
          Chaque critère se note sur 100, ou en Oui / Non (Oui = tous les points, Non = 0). Touche « Sur 100 » pour
          basculer. L'app convertit en points : 80 % d'un critère à 30 pts = 24 pts. Le juge ne voit jamais les points.
          Si plusieurs juges ont le même type, on fait la moyenne entre eux, puis on additionne les types.
        </Muted>
        {draft.roles.map((role) => {
          const open = openRole === role.id;
          return (
            <Card key={role.id} style={{ backgroundColor: C.cardAlt }}>
              <Pressable onPress={() => setOpenRole(open ? null : role.id)}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T style={{ fontWeight: '800' }}>
                    {open ? '▾' : '▸'} {role.name || 'Sans nom'}
                  </T>
                  <Muted>
                    {role.criteria.length} critères · {fmt(roleMax(role))} pts ({total ? fmt((roleMax(role) / total) * 100, 1) : 0} %)
                  </Muted>
                </Row>
              </Pressable>
              {open && (
                <>
                  <Field label="Nom du type de jury" value={role.name} onChangeText={(name) => setRole(role.id, { name })} />
                  {role.criteria.map((c) => (
                    <Row key={c.id} style={{ alignItems: 'flex-end' }} wrap>
                      <View style={{ width: 130 }}>
                        <Field label="Catégorie" value={c.group} onChangeText={(group) => setCrit(role, c.id, { group })} />
                      </View>
                      <View style={{ flex: 1, minWidth: 160 }}>
                        <Field label="Critère" value={c.name} onChangeText={(name) => setCrit(role, c.id, { name })} />
                      </View>
                      <View style={{ width: 80 }}>
                        <Field
                          label="Pts max"
                          value={String(c.max)}
                          keyboardType="numeric"
                          onChangeText={(v) => setCrit(role, c.id, { max: Number(v.replace(',', '.')) || 0 })}
                        />
                      </View>
                      <Chip
                        label={c.kind === 'bool' ? 'Oui / Non' : 'Sur 100'}
                        active={c.kind === 'bool'}
                        onPress={() => setCrit(role, c.id, { kind: c.kind === 'bool' ? 'percent' : 'bool' })}
                      />
                      <Button
                        title="✕"
                        variant="danger"
                        style={{ marginBottom: 12 }}
                        onPress={() => setRole(role.id, { criteria: role.criteria.filter((x) => x.id !== c.id) })}
                      />
                    </Row>
                  ))}
                  <Row wrap>
                    <Button
                      title="+ Critère"
                      variant="secondary"
                      onPress={() =>
                        setRole(role.id, {
                          criteria: [
                            ...role.criteria,
                            { id: newId(), group: role.criteria.at(-1)?.group ?? '', name: '', max: 10, kind: 'percent' },
                          ],
                        })
                      }
                    />
                    <Button
                      title="Supprimer ce type"
                      variant="danger"
                      onPress={() =>
                        setDraft({
                          ...draft,
                          roles: draft.roles.filter((r) => r.id !== role.id),
                          seats: draft.seats.filter((s) => s.roleId !== role.id),
                        })
                      }
                    />
                  </Row>
                </>
              )}
            </Card>
          );
        })}
        <Button
          title="+ Type de jury"
          variant="secondary"
          onPress={() => {
            const rid = newId();
            setDraft({ ...draft, roles: [...draft.roles, { id: rid, name: 'Nouveau jury', criteria: [] }] });
            setOpenRole(rid);
          }}
        />
      </Card>

      <Card>
        <H2>Composition d'une table ({draft.seats.length} juges)</H2>
        <Muted>
          Toutes les tables ont la même composition. Choisis le type de chaque siège. Après un ajout de siège ou de table,
          crée les nouveaux codes dans « Codes d'accès ».
        </Muted>
        {draft.seats.map((seat, i) => (
          <Row key={seat.id} wrap>
            <T style={{ width: 80 }}>Siège {i + 1}</T>
            {draft.roles.map((r) => (
              <Chip
                key={r.id}
                label={r.name}
                active={seat.roleId === r.id}
                onPress={() =>
                  setDraft({ ...draft, seats: draft.seats.map((s) => (s.id === seat.id ? { ...s, roleId: r.id } : s)) })
                }
              />
            ))}
            {draft.seats.length > 1 && (
              <Button
                title="✕"
                variant="ghost"
                onPress={() => setDraft({ ...draft, seats: draft.seats.filter((s) => s.id !== seat.id) })}
              />
            )}
          </Row>
        ))}
        <Button
          title="+ Siège"
          variant="secondary"
          disabled={!draft.roles.length}
          onPress={() => setDraft({ ...draft, seats: [...draft.seats, { id: newId(), roleId: draft.roles[0].id }] })}
        />
      </Card>

      <Card>
        <H2>Tables : {draft.tables.length === 1 ? 'une seule' : draft.tables.length}</H2>
        {draft.tables.map((t) => (
          <Card key={t.id} style={{ backgroundColor: C.cardAlt }}>
            <Row style={{ alignItems: 'flex-end' }}>
              <View style={{ flex: 1 }}>
                <Field label="Nom de la table" value={t.name} onChangeText={(name) => setTable(t.id, { name })} />
              </View>
              {draft.tables.length > 1 && (
                <Button
                  title="✕"
                  variant="danger"
                  style={{ marginBottom: 12 }}
                  onPress={() => setDraft({ ...draft, tables: draft.tables.filter((x) => x.id !== t.id) })}
                />
              )}
            </Row>
            <Row wrap>
              {draft.seats.map((seat, i) => (
                <View key={seat.id} style={{ minWidth: 180, flex: 1 }}>
                  <Field
                    label={seatLabel(i)}
                    value={t.judges[seat.id] ?? ''}
                    onChangeText={(v) => setTable(t.id, { judges: { ...t.judges, [seat.id]: v } })}
                  />
                </View>
              ))}
            </Row>
          </Card>
        ))}
        <Button
          title="+ Table"
          variant="secondary"
          onPress={() =>
            setDraft({
              ...draft,
              tables: [...draft.tables, { id: newId(), name: `Table ${draft.tables.length + 1}`, judges: {} }],
            })
          }
        />
      </Card>

      <Button title="Enregistrer" onPress={save} disabled={!valid} big />
    </Screen>
  );
}
