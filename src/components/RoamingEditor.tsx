import { View } from 'react-native';

import { isRoaming } from '@/lib/judges';
import { newId, type Contest, type RoamingSeat } from '@/lib/types';
import { C } from '@/theme/tokens';

import { Button, Card, Chip, H2, IconButton, Muted, Row, Segmented, T } from './ui';

type Patch = Partial<Pick<Contest, 'seats' | 'roaming' | 'sharedRoleIds'>>;

/** Types de jury qui ne sont pas assis à une table : combien de juges, quelles tables, partage des candidats. */
export function RoamingEditor({ contest, onChange }: { contest: Contest; onChange: (patch: Patch) => void }) {
  const roaming = contest.roaming ?? [];
  const shared = contest.sharedRoleIds ?? [];
  const setSeat = (id: string, tableIds: string[]) => onChange({ roaming: roaming.map((r) => (r.id === id ? { ...r, tableIds } : r)) });
  const seat = (roleId: string): RoamingSeat => ({ id: newId(), roleId, tableIds: [] });

  /** Un type est soit assis, soit itinérant : passer de l'un à l'autre retire les anciens sièges. */
  const toggle = (roleId: string) =>
    isRoaming(contest, roleId)
      ? onChange({
          roaming: roaming.filter((r) => r.roleId !== roleId),
          sharedRoleIds: shared.filter((x) => x !== roleId),
          seats: [...contest.seats, { id: newId(), roleId }],
        })
      : onChange({
          roaming: [...roaming, seat(roleId)],
          sharedRoleIds: [...shared, roleId],
          seats: contest.seats.filter((s) => s.roleId !== roleId),
        });

  return (
    <Card>
      <H2>Juges itinérants</H2>
      <Muted>
        {"Pour un jury qui n'est pas assis à une table et passe de l'une à l'autre. Il peut avoir moins de juges que de tables, ou plus. Touche les types de jury concernés."}
      </Muted>
      <Row wrap>
        {contest.roles.map((r) => (
          <Chip key={r.id} label={r.name || 'Sans nom'} active={isRoaming(contest, r.id)} onPress={() => toggle(r.id)} />
        ))}
      </Row>
      {contest.roles
        .filter((r) => isRoaming(contest, r.id))
        .map((role) => {
          const seats = roaming.filter((r) => r.roleId === role.id);
          const one = shared.includes(role.id);
          return (
            <Card key={role.id} style={{ backgroundColor: C.cardAlt }}>
              <T style={{ fontWeight: '700' }}>
                {role.name} : {seats.length} juge{seats.length > 1 ? 's' : ''} pour {contest.tables.length} table{contest.tables.length > 1 ? 's' : ''}
              </T>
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
                  {contest.tables.length > 1 && (
                    <Row wrap>
                      <Chip label="Toutes les tables" active={!s.tableIds.length} onPress={() => setSeat(s.id, [])} />
                      {contest.tables.map((t) => (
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
              {uncovered(contest, seats).length > 0 && (
                <T style={{ color: C.danger }}>Aucun juge de {role.name} pour : {uncovered(contest, seats).join(', ')}.</T>
              )}
              <Button icon="plus" title="Ajouter un juge itinérant" variant="secondary" onPress={() => onChange({ roaming: [...roaming, seat(role.id)] })} />
            </Card>
          );
        })}
    </Card>
  );
}

const uncovered = (contest: Contest, seats: RoamingSeat[]) =>
  contest.tables.filter((t) => !seats.some((s) => !s.tableIds.length || s.tableIds.includes(t.id))).map((t) => t.name);
