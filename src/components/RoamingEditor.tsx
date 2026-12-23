import { View } from 'react-native';

import { isRoaming } from '@/lib/judges';
import { resize } from '@/lib/newContest';
import { momentOf, phaseOf, placesFor } from '@/lib/phases';
import { newId, type Contest, type JuryTable, type RoamingSeat } from '@/lib/types';
import { C } from '@/theme/tokens';

import { Card, Chip, H2, IconButton, Muted, Row, Segmented, Stepper, T } from './ui';

type Patch = Partial<Pick<Contest, 'seats' | 'roaming' | 'sharedRoleIds'>>;

const seat = (roleId: string): RoamingSeat => ({ id: newId(), roleId, tableIds: [] });

/** Ce type de jury quitte la composition des tables : un juge itinérant, et une note par candidat suffit. */
const roam = (contest: Contest, roleId: string): Patch => ({
  roaming: [...(contest.roaming ?? []), seat(roleId)],
  sharedRoleIds: [...(contest.sharedRoleIds ?? []), roleId],
  seats: contest.seats.filter((s) => s.roleId !== roleId),
});

/** Types de jury qui ne sont pas assis à une table : combien de juges, quelles tables, partage des candidats. `saved` : ce qui est déjà enregistré. */
export function RoamingEditor({ contest, saved, onChange }: { contest: Contest; saved: Contest; onChange: (patch: Patch) => void }) {
  const roaming = contest.roaming ?? [];
  const shared = contest.sharedRoleIds ?? [];
  const setSeat = (id: string, tableIds: string[]) => onChange({ roaming: roaming.map((r) => (r.id === id ? { ...r, tableIds } : r)) });

  /** Un type est soit assis, soit itinérant : passer de l'un à l'autre retire les anciens sièges. */
  const toggle = (roleId: string) =>
    isRoaming(contest, roleId)
      ? onChange({
          roaming: roaming.filter((r) => r.roleId !== roleId),
          sharedRoleIds: shared.filter((x) => x !== roleId),
          seats: [...contest.seats, { id: newId(), roleId }],
        })
      : onChange(roam(contest, roleId));

  return (
    <Card>
      <H2>Juges itinérants</H2>
      <Muted>
        {"Pour un jury qui n'est pas assis à une table et passe de l'une à l'autre. Il peut avoir moins de juges que de tables, ou plus. Touche les types de jury concernés."}
      </Muted>
      <Row wrap>
        {contest.roles.filter((r) => phaseOf(contest, r.id) !== 'prep').map((r) => (
          <Chip key={r.id} label={r.name || 'Sans nom'} active={isRoaming(contest, r.id)} onPress={() => toggle(r.id)} />
        ))}
      </Row>
      {contest.roles
        .filter((r) => isRoaming(contest, r.id))
        .map((role) => {
          const seats = roaming.filter((r) => r.roleId === role.id);
          const one = shared.includes(role.id);
          const prep = phaseOf(contest, role.id) === 'prep';
          const tables = placesFor(contest, momentOf(contest, role.id).apart);
          const missing = prep ? [] : uncovered(tables, seats);
          return (
            <Card key={role.id} style={{ backgroundColor: C.cardAlt }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T style={{ fontWeight: '700', flexShrink: 1 }}>
                  {role.name} : {seats.length} juge{seats.length > 1 ? 's' : ''} {prep ? 'avant le chrono, sans table' : `pour ${tables.length} table${tables.length > 1 ? 's' : ''}`}
                </T>
                <Stepper
                  label={`Juges itinérants ${role.name}`}
                  value={seats.length}
                  onChange={(n) => {
                    const next = resize(seats, n, (saved.roaming ?? []).filter((r) => r.roleId === role.id && !roaming.some((x) => x.id === r.id)), () => seat(role.id));
                    onChange({ roaming: [...roaming.filter((r) => r.roleId !== role.id), ...next] });
                  }}
                />
              </Row>
              {seats.length > 1 && (
                <>
                  <T style={{ fontWeight: '600', fontSize: 15 }}>Chaque candidat est noté par</T>
                  <Segmented
                    options={[
                      { key: 'one', label: 'Un seul juge' },
                      { key: 'all', label: 'Tous' },
                    ]}
                    value={one ? 'one' : 'all'}
                    onChange={(v) => onChange({ sharedRoleIds: v === 'one' ? [...shared, role.id] : shared.filter((x) => x !== role.id) })}
                  />
                  <Muted>
                    {one
                      ? 'Les juges se partagent les candidats : le premier qui note suffit.'
                      : 'Chaque juge note tous les candidats de ses tables, puis on fait la moyenne.'}
                  </Muted>
                </>
              )}
              {seats.map((s, i) => (
                <View key={s.id} style={{ gap: 8, borderTopWidth: 1, borderColor: C.border, paddingTop: 12 }}>
                  <Row style={{ justifyContent: 'space-between', minHeight: 48 }}>
                    <T style={{ fontWeight: '700' }}>Itinérant {i + 1}</T>
                    {seats.length > 1 && (
                      <IconButton
                        icon="close"
                        label={`Retirer le juge itinérant ${i + 1} de ${role.name}`}
                        onPress={() => onChange({ roaming: roaming.filter((r) => r.id !== s.id) })}
                      />
                    )}
                  </Row>
                  {!prep && tables.length > 1 && (
                    <Row wrap>
                      <Chip label="Toutes les tables" active={!s.tableIds.length} onPress={() => setSeat(s.id, [])} />
                      {tables.map((t) => (
                        <Chip
                          key={t.id}
                          label={t.name}
                          active={s.tableIds.includes(t.id)}
                          onPress={() => setSeat(s.id, s.tableIds.includes(t.id) ? s.tableIds.filter((x) => x !== t.id) : [...s.tableIds, t.id])}
                        />
                      ))}
                    </Row>
                  )}
                </View>
              ))}
              {missing.length > 0 && (
                <T style={{ color: C.danger }}>Aucun juge de {role.name} pour : {missing.join(', ')}.</T>
              )}
            </Card>
          );
        })}
    </Card>
  );
}

const uncovered = (tables: JuryTable[], seats: RoamingSeat[]) =>
  tables.filter((t) => !seats.some((s) => !s.tableIds.length || s.tableIds.includes(t.id))).map((t) => t.name);
