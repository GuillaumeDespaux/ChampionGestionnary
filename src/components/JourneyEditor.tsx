import { Alert, View } from 'react-native';

import { keepSeats, seatChoices } from '@/lib/judges';
import { MAX_TABLES, resizeTables } from '@/lib/newContest';
import { allSteps, tastingTables, withClock } from '@/lib/phases';
import { newId, type Contest, type Step } from '@/lib/types';
import { C } from '@/theme/tokens';

import { SeatChips } from './PassageRules';
import { TimerEditor } from './TimerEditor';
import { Badge, Button, Card, Chip, Field, H2, IconButton, Label, Muted, Row, Segmented, Stepper, T } from './ui';

const APART = 'Table à part';

type Patch = Partial<Pick<Contest, 'steps' | 'tastingTables'>>;

/** Le parcours du candidat : l'organisateur range les étapes et choisit qui note à chacune. `saved` : ce qui est déjà enregistré. `marked` : des notes existent déjà. */
export function JourneyEditor({ contest, saved, marked, onChange }: { contest: Contest; saved: Contest; marked: boolean; onChange: (patch: Patch) => void }) {
  const steps = allSteps(contest);
  const clock = steps.findIndex((s) => s.clock);
  const apart = tastingTables(contest);
  const usesApart = steps.some((s, i) => i > clock && !!s.apart);
  const guarded = (go: () => void) =>
    marked ? Alert.alert('Des notes existent déjà', "L'ordre des étapes ne change plus : des notes déjà envoyées ne compteraient plus.") : go();

  const set = (id: string, patch: Partial<Step>) => onChange({ steps: steps.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  const move = (from: number, to: number) =>
    guarded(() => {
      const next = [...steps];
      next.splice(to, 0, ...next.splice(from, 1));
      onChange({ steps: next });
    });
  /** Les jurys ne bougent pas : seul le chrono change d'étape. */
  const giveClock = (id: string) => guarded(() => onChange({ steps: withClock(steps, id) }));
  /** Un type de jury n'est que dans une étape. Le retirer d'une étape le ramène à celle du chrono. */
  const toggle = (step: Step, roleId: string) =>
    guarded(() => {
      const to = !step.roleIds.includes(roleId) ? step.id : steps[clock].id;
      onChange({ steps: steps.map((s) => ({ ...s, roleIds: [...s.roleIds.filter((r) => r !== roleId), ...(s.id === to ? [roleId] : [])] })) });
    });
  const setApart = (step: Step, on: boolean) =>
    !!step.apart !== on &&
    guarded(() => onChange({ steps: steps.map((s) => (s.id === step.id ? { ...s, apart: on } : s)), ...(on && !apart.length && { tastingTables: resizeTables([], 1, saved.tastingTables, APART) }) }));
  // Avec une seule table à part, elle n'est pas écrite sur les fiches : en ajouter une obligerait à replacer les candidats déjà notés.
  const setTables = (count: number) => {
    const go = () => onChange({ tastingTables: resizeTables(apart, count, saved.tastingTables, APART) });
    return apart.length === 1 || count < apart.length ? guarded(go) : go();
  };

  return (
    <Card>
      <H2>Parcours du candidat</H2>
      <Muted>
        Range les étapes dans l&apos;ordre que tu veux. L&apos;écran d&apos;un jury s&apos;ouvre quand le candidat arrive à son étape, pas avant. Dans une même étape, les jurys notent en même
        temps. Pour déplacer un jury, touche-le dans sa nouvelle étape. Chaque étape peut avoir ses propres chronos.
      </Muted>
      {marked && <Muted style={{ color: C.warningText }}>Des notes existent déjà : l&apos;ordre, les jurys, les lieux et le nombre de chronos ne changent plus.</Muted>}
      {steps.map((s, i) => {
        // Une étape sans jury ni chrono est sautée : la suite est la prochaine étape qui en a un.
        const next = steps.slice(i + 1).find((x) => x.clock || x.roleIds.length || x.timers?.length);
        const skipped = !s.clock && !s.roleIds.length && !s.timers?.length;
        const chooses = !s.clock && !skipped && !!next && !next.clock;
        const keepers = keepSeats(contest, s.nextSeats);
        const names = seatChoices(contest).filter((c) => keepers.includes(c.id)).flatMap((c) => c.judges);
        return (
          <Card key={s.id} style={{ backgroundColor: C.cardAlt }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Row style={{ flexShrink: 1 }}>
                <T style={{ fontWeight: '700' }}>Étape {i + 1}</T>
                {s.clock && <Badge label="Chrono principal" tone="warning" />}
              </Row>
              <Row style={{ gap: 4 }}>
                {i > 0 && <IconButton icon="up" label={`Monter l'étape ${s.name}`} onPress={() => move(i, i - 1)} />}
                {i < steps.length - 1 && <IconButton icon="down" label={`Descendre l'étape ${s.name}`} onPress={() => move(i, i + 1)} />}
                {!s.clock && (
                  <IconButton icon="trash" tone="danger" label={`Supprimer l'étape ${s.name}`} onPress={() => guarded(() => onChange({ steps: steps.filter((x) => x.id !== s.id) }))} />
                )}
              </Row>
            </Row>
            {!s.clock && !marked && <Button fit icon="clock" title="Mettre le chrono principal ici" variant="secondary" onPress={() => giveClock(s.id)} />}
            <Field label="Nom de l'étape" value={s.name} onChangeText={(name) => set(s.id, { name })} />
            <Label>Qui note</Label>
            {!contest.roles.length && <Muted>Crée d&apos;abord tes types de jury dans l&apos;onglet Notation : ils apparaissent ici.</Muted>}
            <Row wrap>
              {contest.roles.map((r) => (
                <Chip key={r.id} label={r.name || 'Sans nom'} active={s.roleIds.includes(r.id)} onPress={() => toggle(s, r.id)} />
              ))}
            </Row>
            {skipped && <Muted style={{ color: C.warningText }}>Aucun jury ni chrono : cette étape est sautée.</Muted>}
            {i === steps.findIndex((x) => x.clock || x.roleIds.length || x.timers?.length) && i < clock && !s.roleIds.length && (
              <Muted style={{ color: C.warningText }}>Aucun jury ne note ici : toi seul y fais entrer les candidats, dans « Participants ».</Muted>
            )}
            {i < clock && s.roleIds.length > 0 && <Muted>Avant le chrono, le candidat n&apos;a pas encore de table : ces juges notent sans être assis à une table.</Muted>}
            {i > clock && !skipped && (
              <>
                <Label>Où</Label>
                <Segmented
                  options={[
                    { key: 'same', label: 'À la table du passage' },
                    { key: 'apart', label: 'À une table à part' },
                  ]}
                  value={s.apart ? 'apart' : 'same'}
                  onChange={(k) => setApart(s, k === 'apart')}
                />
              </>
            )}
            {chooses && (
              <>
                <Label>Passer à « {next.name} »</Label>
                <Segmented
                  options={[
                    { key: 'auto', label: s.timers?.length ? 'Dès que tout est fini' : 'Dès la dernière note' },
                    { key: 'manual', label: 'Un juge le décide' },
                  ]}
                  value={s.manual ? 'manual' : 'auto'}
                  onChange={(k) => set(s.id, { manual: k === 'manual' })}
                />
                {s.manual && (
                  <>
                    <SeatChips contest={contest} value={keepers} onChange={(nextSeats) => set(s.id, { nextSeats })} />
                    {keepers.length ? (
                      <Muted>{names.length ? `Aujourd'hui : ${names.join(', ')}. ` : ''}Tu peux toujours le faire aussi, dans « Participants ».</Muted>
                    ) : (
                      <Muted style={{ color: C.warningText }}>Aucun juge choisi : toi seul fais avancer les candidats, dans « Participants ».</Muted>
                    )}
                  </>
                )}
              </>
            )}
            <TimerEditor contest={contest} step={s} guarded={guarded} onChange={(timers) => set(s.id, { timers })} />
            {!skipped && !chooses && (
              <Muted>
                {s.clock
                  ? next
                    ? `« ${next.name} » s'ouvre à l'arrêt du chrono.`
                    : "Dernière étape : le candidat est terminé à l'arrêt du chrono."
                  : next
                    ? `« ${next.name} » commence au départ du chrono.`
                    : `Dernière étape : le candidat est terminé quand toutes ses notes sont arrivées${s.timers?.length ? ' et ses chronos arrêtés' : ''}.`}
              </Muted>
            )}
          </Card>
        );
      })}
      <Button
        icon="plus"
        title="Ajouter une étape"
        variant="secondary"
        onPress={() => guarded(() => onChange({ steps: [...steps, { id: newId(), name: `Étape ${steps.length + 1}`, roleIds: [], ...(usesApart && { apart: true }) }] }))}
      />
      {usesApart && (
        <>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flexShrink: 1 }}>
              <Label>Tables à part, communes à toutes les étapes qui en utilisent</Label>
            </View>
            <Stepper label="Tables à part" value={Math.max(1, apart.length)} max={Math.max(MAX_TABLES, apart.length)} onChange={setTables} />
          </Row>
          {apart.map((t) => (
            <Row key={t.id} style={{ alignItems: 'flex-end' }}>
              <Field
                containerStyle={{ flex: 1 }}
                label="Nom de la table à part"
                value={t.name}
                onChangeText={(name) => onChange({ tastingTables: apart.map((x) => (x.id === t.id ? { ...x, name } : x)) })}
              />
              {apart.length > 1 && (
                <IconButton icon="trash" tone="danger" label={`Supprimer ${t.name}`} onPress={() => guarded(() => onChange({ tastingTables: apart.filter((x) => x.id !== t.id) }))} />
              )}
            </Row>
          ))}
          {apart.length > 1 && <Muted>Celui qui attribue les tables choisit le poste et la table à part en même temps.</Muted>}
        </>
      )}
    </Card>
  );
}
