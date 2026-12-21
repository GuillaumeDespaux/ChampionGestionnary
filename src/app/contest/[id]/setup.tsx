import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Button, Card, Chip, Field, H2, IconButton, Muted, NavCard, NoAccess, Row, Screen, Segmented, T } from '@/components/ui';
import { useBackend, useContest, useMyAccess } from '@/lib/BackendContext';
import { contestFields } from '@/lib/fields';
import { cleanPlacements } from '@/lib/judges';
import { fmt, roleMax } from '@/lib/scoring';
import { newId, type Contest, type Criterion, type JuryRole, type JuryTable } from '@/lib/types';
import { C } from '@/theme/tokens';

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
    const current = contest ?? draft;
    await backend.updateContest(id, {
      name: draft.name.trim(),
      discipline: draft.discipline.trim(),
      roles: draft.roles,
      seats: draft.seats,
      tables: draft.tables,
      // Un siège, une table ou un type supprimé libère les juges concernés.
      ...(current.judges && {
        judges: current.judges.map((j) => ({ ...j, roleIds: j.roleIds.filter((r) => draft.roles.some((x) => x.id === r)) })),
        placements: cleanPlacements({ ...current, seats: draft.seats, tables: draft.tables }),
      }),
    });
    router.back();
  };

  return (
    <Screen
      footer={
        <>
          {!valid && <Muted>Donne un nom à chaque type et à chaque critère, avec un nombre de points supérieur à 0.</Muted>}
          <Button big icon="check" title="Enregistrer" onPress={save} disabled={!valid} />
        </>
      }>
      <Card>
        <H2>Concours</H2>
        <Field label="Nom" value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} />
        <Field label="Discipline" value={draft.discipline} onChangeText={(discipline) => setDraft({ ...draft, discipline })} />
      </Card>

      <NavCard
        icon="users"
        title="Champs des participants"
        sub={['Numéro', 'Nom', 'Prénom', ...contestFields(contest ?? draft).map((f) => f.name)].join(', ')}
        onPress={() => router.push(`/contest/${id}/participants?fields=1`)}
      />

      <Card>
        <H2>Grille de notation · {fmt(total)} pts au total</H2>
        <Muted>
          Le juge met une note sur 100, ou répond Oui / Non. L'app convertit en points : 80 sur 100 pour un critère à 30 pts
          donne 24 pts. Le juge ne voit jamais les points.
        </Muted>
        {draft.roles.map((role) => {
          const open = openRole === role.id;
          return (
            <Card key={role.id} style={{ backgroundColor: C.cardAlt }}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpenRole(open ? null : role.id)}>
                <Row style={{ minHeight: 48 }}>
                  <View style={{ flex: 1 }}>
                    <T style={{ fontWeight: '700' }}>{role.name || 'Sans nom'}</T>
                    <Muted>
                    {role.criteria.length} critères · {fmt(roleMax(role))} pts ({total ? fmt((roleMax(role) / total) * 100, 1) : 0} %)
                    </Muted>
                  </View>
                  <Icon name={open ? 'down' : 'right'} color={C.muted} />
                </Row>
              </Pressable>
              {open && (
                <>
                  <Field label="Nom du type de jury" value={role.name} onChangeText={(name) => setRole(role.id, { name })} />
                  {role.criteria.map((c, i) => (
                    <View key={c.id} style={{ gap: 12, paddingTop: 16, borderTopWidth: 1, borderColor: C.border }}>
                      <Row style={{ justifyContent: 'space-between' }}>
                        <T style={{ fontWeight: '700' }}>Critère {i + 1}</T>
                        <IconButton
                          icon="trash"
                          tone="danger"
                          label={`Supprimer le critère ${c.name || i + 1}`}
                          onPress={() => setRole(role.id, { criteria: role.criteria.filter((x) => x.id !== c.id) })}
                        />
                      </Row>
                      <Field label="Nom" value={c.name} onChangeText={(name) => setCrit(role, c.id, { name })} />
                      <Row>
                        <Field
                          containerStyle={{ flex: 2 }}
                          label="Catégorie"
                          value={c.group}
                          onChangeText={(group) => setCrit(role, c.id, { group })}
                        />
                        <Field
                          containerStyle={{ flex: 1 }}
                          label="Points max"
                          value={String(c.max)}
                          keyboardType="numeric"
                          onChangeText={(v) => setCrit(role, c.id, { max: Number(v.replace(',', '.')) || 0 })}
                        />
                      </Row>
                      <Segmented
                        options={[
                          { key: 'percent', label: 'Note sur 100' },
                          { key: 'bool', label: 'Oui / Non' },
                        ]}
                        value={c.kind === 'bool' ? 'bool' : 'percent'}
                        onChange={(kind) => setCrit(role, c.id, { kind })}
                      />
                    </View>
                  ))}
                  <Row wrap>
                    <Button
                      icon="plus" title="Ajouter un critère"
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
          icon="plus" title="Ajouter un type de jury"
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
          Toutes les tables ont la même composition. Choisis le type de chaque siège.{' '}
          {draft.judges
            ? 'Tu choisis ensuite qui s\'y assoit dans « Juges ».'
            : "Après un ajout de siège ou de table, crée les nouveaux codes dans « Codes d'accès »."}
        </Muted>
        {draft.seats.map((seat, i) => (
          <View key={seat.id} style={{ gap: 8 }}>
            <Row style={{ justifyContent: 'space-between', minHeight: 48 }}>
              <T style={{ fontWeight: '700' }}>Siège {i + 1}</T>
              {draft.seats.length > 1 && (
                <IconButton
                  icon="close"
                  label={`Retirer le siège ${i + 1}`}
                  onPress={() => setDraft({ ...draft, seats: draft.seats.filter((s) => s.id !== seat.id) })}
                />
              )}
            </Row>
            <Row wrap>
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
            </Row>
          </View>
        ))}
        <Button
          icon="plus" title="Ajouter un siège"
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
                <IconButton
                  icon="trash"
                  tone="danger"
                  label="Supprimer"
                  onPress={() => setDraft({ ...draft, tables: draft.tables.filter((x) => x.id !== t.id) })}
                />
              )}
            </Row>
            {!draft.judges && <Row wrap>
              {draft.seats.map((seat, i) => (
                <View key={seat.id} style={{ flexGrow: 1, flexBasis: 240 }}>
                  <Field
                    label={seatLabel(i)}
                    value={t.judges[seat.id] ?? ''}
                    onChangeText={(v) => setTable(t.id, { judges: { ...t.judges, [seat.id]: v } })}
                  />
                </View>
              ))}
            </Row>}
          </Card>
        ))}
        <Button
          icon="plus" title="Ajouter une table"
          variant="secondary"
          onPress={() =>
            setDraft({
              ...draft,
              tables: [...draft.tables, { id: newId(), name: `Table ${draft.tables.length + 1}`, judges: {} }],
            })
          }
        />
      </Card>

    </Screen>
  );
}
