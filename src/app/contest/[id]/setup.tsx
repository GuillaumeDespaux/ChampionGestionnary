import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';

import { GridEditor } from '@/components/GridEditor';
import { JourneyEditor } from '@/components/JourneyEditor';
import { PassageRules, SeatChips } from '@/components/PassageRules';
import { RankingRules } from '@/components/RankingRules';
import { RoamingEditor } from '@/components/RoamingEditor';
import { Button, Card, Chip, Field, H2, IconButton, Label, Loading, Muted, NavCard, NoAccess, Row, Screen, Split, T } from '@/components/ui';
import { useBackend, useContest, useMyAccess, useScored } from '@/lib/BackendContext';
import { contestFields } from '@/lib/fields';
import { buildRoles, gridIssues, loadGrid } from '@/lib/grid';
import { clockSeats, isRoaming, keepSeats, replan, seatChoices } from '@/lib/judges';
import { DEFAULT_GAP } from '@/lib/gaps';
import { isLocked } from '@/lib/lock';
import { DEFAULT_PENALTIES, penaltyRights } from '@/lib/passage';
import { allSteps, flowOf, hasApart, momentOf, settle, tastingTables } from '@/lib/phases';
import { tieLabel } from '@/lib/scoring';
import { givesTables, picksTaste, tableSeats } from '@/lib/tables';
import { newId, type Contest, type JuryTable } from '@/lib/types';
import { C } from '@/theme/tokens';

export default function Setup() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const backend = useBackend();
  const contest = useContest(id);
  const marks = useScored(id);
  const [raw, setDraft] = useState<Contest | null>(null);

  // Copie du concours dans un brouillon local une seule fois, pour ne pas écraser la saisie.
  useEffect(() => {
    if (contest && !raw) setDraft(loadGrid(contest));
  }, [contest, raw]);

  const access = useMyAccess(id);
  if (access?.role !== 'organizer') return <NoAccess />;
  if (!raw) return <Loading />;
  // Les sièges suivent les étapes : un jury placé avant le chrono n'est plus assis à une table.
  const draft = raw.judges ? settle(raw) : raw;

  const setTable = (tid: string, patch: Partial<JuryTable>) =>
    setDraft({ ...raw, tables: raw.tables.map((t) => (t.id === tid ? { ...t, ...patch } : t)) });
  const roleName = (rid: string) => draft.roles.find((r) => r.id === rid)?.name ?? '?';
  const seatLabel = (i: number) => `Siège ${i + 1} · ${roleName(draft.seats[i].roleId)}`;

  const issues = gridIssues(draft);
  // En préparation, on peut enregistrer des pourcentages pas encore à 100 pour finir plus tard : le lancement reste bloqué.
  const preparing = (contest ?? draft).status === 'draft';
  const missing = [
    !draft.name.trim() && 'Donne un nom au concours.',
    ...issues.blocking,
    ...(preparing ? [] : issues.weights),
    !draft.seats.length && !draft.roaming?.length && 'Ajoute au moins un siège de juge.',
  ].filter((x): x is string => !!x);
  const valid = !missing.length;
  const seatedRoles = draft.roles.filter((r) => !isRoaming(draft, r.id));
  const unused = seatedRoles.filter((r) => !draft.seats.some((s) => s.roleId === r.id));

  /** Ce qui change les totaux déjà calculés. */
  const gridKey = (c: Contest) => JSON.stringify([buildRoles(c), c.weighting ?? 'points', c.totalPoints ?? 100]);
  const gridChanged = !!contest && gridKey(draft) !== gridKey(loadGrid(contest));

  const confirmSave = () => {
    if (!gridChanged || !marks.length) return save();
    if (contest && isLocked(contest)) {
      Alert.alert('Grille verrouillée', 'Le concours est terminé et le classement publié. Masque le classement avant de changer la grille.');
      return;
    }
    const n = marks.length;
    Alert.alert(
      'Des notes existent déjà',
      `${n} note${n > 1 ? 's ont' : ' a'} été envoyée${n > 1 ? 's' : ''} avec la grille actuelle. Si tu changes la grille, tous les totaux et le classement seront recalculés, et un critère supprimé ou ajouté ne sera plus noté chez tous les candidats.`,
      [
        { text: 'Garder la grille actuelle', style: 'cancel' },
        {
          text: 'Changer quand même',
          style: 'destructive',
          onPress: () =>
            Alert.alert('Recalculer tout le classement ?', 'Dernière vérification : les juges devront peut-être noter à nouveau.', [
              { text: 'Annuler', style: 'cancel' },
              { text: 'Recalculer', style: 'destructive', onPress: () => save() },
            ]),
        },
      ],
    );
  };

  // Plus aucune étape aux tables à part : elles n'ont plus d'usage.
  const apart = hasApart(draft) ? tastingTables(draft).map((t, i) => ({ ...t, name: t.name.trim() || `Dégustation ${i + 1}` })) : [];
  const seatsAt = (away: boolean) => draft.seats.filter((s) => momentOf(draft, s.roleId).apart === away).length;
  const givers = tableSeats(draft);
  const giverNames = seatChoices(draft).filter((c) => givers.includes(c.id)).flatMap((c) => c.judges);

  // Un siège supprimé n'ouvre plus d'étape. Sans réglage, un ancien concours reste sans étapes.
  const steps = draft.steps && allSteps(draft).map((s, i) => ({ ...s, name: s.name.trim() || `Étape ${i + 1}`, ...(s.nextSeats && { nextSeats: keepSeats(draft, s.nextSeats) }) }));

  const save = async () => {
    const current = contest ?? draft;
    await backend.updateContest(id, {
      name: draft.name.trim(),
      discipline: draft.discipline.trim(),
      roles: buildRoles(draft),
      weighting: draft.weighting ?? 'points',
      totalPoints: draft.totalPoints ?? 100,
      seats: draft.seats,
      tables: draft.tables,
      ...(steps && { steps, flow: flowOf({ roles: draft.roles, steps }) }),
      tastingTables: apart,
      roaming: draft.roaming ?? [],
      sharedRoleIds: draft.sharedRoleIds ?? [],
      timing: draft.timing ?? { limitMin: 0, points: 0, perMinute: false },
      penaltyTypes: (draft.penaltyTypes ?? DEFAULT_PENALTIES).filter((x) => x.name.trim()),
      autoEnd: draft.autoEnd ?? true,
      clockSeats: clockSeats(draft),
      tableSeats: tableSeats(draft),
      penaltyRights: penaltyRights(draft),
      tieBreak: (draft.tieBreak ?? []).filter((k) => tieLabel(draft, k)),
      gapAlert: draft.gapAlert ?? DEFAULT_GAP,
      // Un siège, une table ou un type supprimé libère les juges concernés.
      ...(current.judges && {
        judges: current.judges.map((j) => ({ ...j, roleIds: j.roleIds.filter((r) => draft.roles.some((x) => x.id === r)) })),
        ...replan(current, { ...current, roles: draft.roles, ...(steps && { steps }), tastingTables: apart, seats: draft.seats, tables: draft.tables, roaming: draft.roaming }),
      }),
    });
    router.back();
  };

  return (
    <Screen
      footer={
        <>
          {(missing[0] ?? issues.weights[0]) && (
            <Muted style={{ color: valid ? C.warningText : C.danger }}>
              {valid ? 'À corriger avant de lancer le concours. ' : ''}
              {missing[0] ?? issues.weights[0]}
              {(valid ? issues.weights : missing).length > 1 ? ` (+ ${(valid ? issues.weights : missing).length - 1})` : ''}
            </Muted>
          )}
          <Button big icon="check" title="Enregistrer" onPress={confirmSave} disabled={!valid} />
        </>
      }>
      <Split
        side={
          <>
            <Card>
              <H2>Concours</H2>
              <Field label="Nom" value={draft.name} onChangeText={(name) => setDraft({ ...raw, name })} />
              <Field label="Discipline" value={draft.discipline} onChangeText={(discipline) => setDraft({ ...raw, discipline })} />
            </Card>
            <NavCard
              icon="users"
              title="Champs des participants"
              sub={['Numéro', 'Nom', 'Prénom', ...contestFields(contest ?? draft).map((f) => f.name)].join(', ')}
              onPress={() => router.push(`/contest/${id}/participants?fields=1`)}
            />
            <GridEditor
              grid={draft}
              onChange={(patch) => setDraft((d) => d && { ...d, ...patch })}
              onRemoveRole={(rid) =>
                setDraft({ ...raw, roles: raw.roles.filter((r) => r.id !== rid), seats: raw.seats.filter((s) => s.roleId !== rid),
                  roaming: raw.roaming?.filter((s) => s.roleId !== rid) })
              }
            />
          </>
        }>
        <Card>
          <H2>Composition d'une table ({draft.seats.length} juge{draft.seats.length > 1 ? 's' : ''})</H2>
          <Muted>
            Toutes les tables ont la même composition. Choisis le type de chaque siège.{' '}
            {apart.length > 0 && `${seatsAt(false)} à chaque table où l'on cuisine, ${seatsAt(true)} à chaque table à part. `}
            {draft.judges
              ? 'Tu choisis ensuite qui s\'y assoit dans « Juges ».'
              : "Après un ajout de siège ou de table, crée les nouveaux codes dans « Codes d'accès »."}
          </Muted>
          {draft.seats.map((seat, i) => (
            <View key={seat.id} style={{ gap: 8 }}>
              <Row style={{ justifyContent: 'space-between', minHeight: 48 }}>
                <T style={{ fontWeight: '700' }}>Siège {i + 1}</T>
                {(draft.seats.length > 1 || !!draft.roaming?.length) && (
                  <IconButton
                    icon="close"
                    label={`Retirer le siège ${i + 1}`}
                    onPress={() => setDraft({ ...raw, seats: raw.seats.filter((s) => s.id !== seat.id) })}
                  />
                )}
              </Row>
              <Row wrap>
                {seatedRoles.map((r) => (
                  <Chip
                    key={r.id}
                    label={r.name}
                    active={seat.roleId === r.id}
                    onPress={() =>
                      setDraft({ ...raw, seats: raw.seats.map((s) => (s.id === seat.id ? { ...s, roleId: r.id } : s)) })
                    }
                  />
                ))}
              </Row>
            </View>
          ))}
          {unused.length > 0 && (
            <T style={{ color: C.danger }}>
              Aucun juge pour {unused.map((r) => r.name).join(', ')} : ajoute un siège{draft.judges ? ' ou des juges itinérants' : ''}.
            </T>
          )}
          <Button
            icon="plus" title="Ajouter un siège"
            variant="secondary"
            disabled={!seatedRoles.length}
            onPress={() => setDraft({ ...raw, seats: [...raw.seats, { id: newId(), roleId: seatedRoles[0].id }] })}
          />
        </Card>
        {draft.judges && <JourneyEditor contest={draft} marked={marks.length > 0} onChange={(patch) => setDraft((d) => d && { ...d, ...patch })} />}
        <PassageRules contest={draft} onChange={(patch) => setDraft((d) => d && { ...d, ...patch })} />
        <RankingRules contest={draft} onChange={(patch) => setDraft((d) => d && { ...d, ...patch })} />
        {draft.judges && <RoamingEditor contest={draft} onChange={(patch) => setDraft({ ...raw, ...patch })} />}
        <Card>
          <H2>{apart.length ? 'Tables où l\'on cuisine' : 'Tables'} : {draft.tables.length === 1 ? 'une seule' : draft.tables.length}</H2>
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
                    onPress={() => setDraft({ ...raw, tables: raw.tables.filter((x) => x.id !== t.id) })}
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
                ...raw,
                tables: [...raw.tables, { id: newId(), name: `Table ${draft.tables.length + 1}`, judges: {} }],
              })
            }
          />
          {givesTables(draft) && (
            <>
              <Label>Qui attribue la table aux candidats</Label>
              <SeatChips contest={draft} value={givers} onChange={(seats) => setDraft({ ...raw, tableSeats: seats })} />
              <Muted>
                {givers.length
                  ? `${giverNames.length ? `Aujourd'hui : ${giverNames.join(', ')}. ` : ''}Un juge choisi place les candidats à toutes les tables${picksTaste(draft) ? ', tables à part comprises' : ''}. Tu peux toujours le faire aussi, dans « Participants ».`
                  : 'Aucun juge choisi : toi seul attribues les tables, dans « Participants ».'}
                {' '}L'accueil ne choisit jamais la table.
              </Muted>
            </>
          )}
        </Card>
      </Split>
    </Screen>
  );
}
