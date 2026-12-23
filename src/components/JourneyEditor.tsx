import { Alert, View } from 'react-native';

import { isRoaming } from '@/lib/judges';
import { PHASE_LABELS, phaseOf, tastingTables } from '@/lib/phases';
import { newId, type Contest, type JuryPhase } from '@/lib/types';

import { roam } from './RoamingEditor';
import { Button, Card, Field, H2, IconButton, Label, Muted, Row, Segmented, T } from './ui';

type Patch = Partial<Pick<Contest, 'phases' | 'tastingTables' | 'seats' | 'roaming' | 'sharedRoleIds'>>;

/** Le parcours du candidat : quand note chaque type de jury, et où se fait la dégustation. `marked` : des notes existent déjà. */
export function JourneyEditor({ contest, marked, onChange }: { contest: Contest; marked: boolean; onChange: (patch: Patch) => void }) {
  const tasting = tastingTables(contest);
  const tasters = contest.roles.filter((r) => phaseOf(contest, r.id) === 'tasting');
  const guarded = (go: () => void) =>
    marked ? Alert.alert('Des notes existent déjà', 'Le parcours ne change plus : des notes déjà envoyées ne compteraient plus.') : go();

  const setPhase = (roleId: string, phase: JuryPhase) =>
    guarded(() =>
      onChange({
        phases: { ...contest.phases, [roleId]: phase },
        // En préparation, le candidat n'a pas encore de table : ce juge ne peut pas y être assis.
        ...(phase === 'prep' && !isRoaming(contest, roleId) && roam(contest, roleId)),
      }),
    );
  const append = () => onChange({ tastingTables: [...tasting, { id: newId(), name: `Dégustation ${tasting.length + 1}`, judges: {} }] });

  // Avec une seule table de dégustation, elle n'est pas écrite sur les fiches : en ajouter une obligerait à replacer les candidats déjà notés.
  const add = () => (tasting.length === 1 ? guarded(append) : append());

  return (
    <Card>
      <H2>Parcours du candidat</H2>
      <Muted>Arrivé, en préparation, en cours, dégustation, terminé. Choisis quand chaque type de jury note : son écran s&apos;ouvre à ce moment-là, pas avant.</Muted>
      {contest.roles.map((r) => (
        <View key={r.id} style={{ gap: 8 }}>
          <T style={{ fontWeight: '700' }}>{r.name || 'Sans nom'}</T>
          <Segmented
            options={(['prep', 'live', 'tasting'] as const).map((key) => ({ key, label: PHASE_LABELS[key] }))}
            value={phaseOf(contest, r.id)}
            onChange={(phase) => setPhase(r.id, phase)}
          />
        </View>
      ))}
      <Muted>« Avant le chrono » : le jury fait entrer les candidats en préparation et les note là. Il n&apos;est pas lié à une table.</Muted>
      {tasters.length > 0 && (
        <>
          <Label>Où se fait la dégustation</Label>
          <Segmented
            options={[
              { key: 'same', label: 'À la table du passage' },
              { key: 'apart', label: 'À une table à part' },
            ]}
            value={tasting.length ? 'apart' : 'same'}
            onChange={(k) => (k === 'apart') !== !!tasting.length && guarded(() => (k === 'apart' ? add() : onChange({ tastingTables: [] })))}
          />
          {tasting.map((t) => (
            <Row key={t.id} style={{ alignItems: 'flex-end' }}>
              <Field
                containerStyle={{ flex: 1 }}
                label="Nom de la table de dégustation"
                value={t.name}
                onChangeText={(name) => onChange({ tastingTables: tasting.map((x) => (x.id === t.id ? { ...x, name } : x)) })}
              />
              {tasting.length > 1 && (
                <IconButton icon="trash" tone="danger" label={`Supprimer ${t.name}`} onPress={() => guarded(() => onChange({ tastingTables: tasting.filter((x) => x.id !== t.id) }))} />
              )}
            </Row>
          ))}
          {tasting.length > 0 && (
            <>
              <Button icon="plus" title="Ajouter une table de dégustation" variant="secondary" onPress={add} />
              <Muted>
                {tasters.map((r) => r.name).join(', ')} : ces sièges sont à chaque table de dégustation, plus aux tables où l&apos;on cuisine.
                {tasting.length > 1 ? ' Celui qui attribue les tables choisit les deux en même temps.' : ''}
              </Muted>
            </>
          )}
        </>
      )}
    </Card>
  );
}
