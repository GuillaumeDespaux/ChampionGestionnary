import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';

import { GridEditor } from '@/components/GridEditor';
import { JourneyEditor } from '@/components/JourneyEditor';
import { PassageRules, SeatChips } from '@/components/PassageRules';
import { RankingRules } from '@/components/RankingRules';
import { RoamingEditor } from '@/components/RoamingEditor';
import { Button, Card, Field, H2, IconButton, Label, Loading, Muted, NavCard, NoAccess, Row, Screen, Split, Stepper, T, Tabs } from '@/components/ui';
import { useBackend, useContest, useMyAccess, useParticipants, useScored } from '@/lib/BackendContext';
import { contestFields } from '@/lib/fields';
import { buildRoles, gridIssues, loadGrid } from '@/lib/grid';
import { clockSeats, isRoaming, keepSeats, replan, seatChoices } from '@/lib/judges';
import { DEFAULT_GAP } from '@/lib/gaps';
import { isLocked } from '@/lib/lock';
import { DEFAULT_PENALTIES, penaltyRights } from '@/lib/passage';
import { allSteps, flowOf, hasApart, momentOf, settle, tastingTables } from '@/lib/phases';
import { MAX_TABLES, resize, resizeTables } from '@/lib/newContest';
import { DEFAULT_RECENT } from '@/lib/recent';
import { tieLabel } from '@/lib/scoring';
import { givesTables, picksTaste, tableSeats } from '@/lib/tables';
import { newId, type Contest, type JuryTable } from '@/lib/types';
import { C } from '@/theme/tokens';

const TABS = [
  { key: 'concours', label: 'Concours' },
  { key: 'notation', label: 'Notation' },
  { key: 'parcours', label: 'Parcours' },
  { key: 'tables', label: 'Tables' },
] as const;
type Tab = (typeof TABS)[number]['key'];
/** Juges d'un même type à une table. */
const MAX_SEATS = 20;

export default function Setup() {
  const { id, tab: asked } = useLocalSearchParams<{ id: string; tab?: string }>();
  // Le brouillon est commun à tous les onglets : en changer ne perd rien, et « Enregistrer » enregistre tout.
  const [tab, setTab] = useState<Tab>(TABS.find((t) => t.key === asked)?.key ?? 'concours');
  const backend = useBackend();
  const contest = useContest(id);
  const marks = useScored(id);
  const participants = useParticipants(id);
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
  /** Ajoute des sièges de ce type à la fin, ou retire les derniers. */
  const setSeats = (roleId: string, count: number) => {
    const mine = raw.seats.filter((s) => s.roleId === roleId);
    const saved = (contest?.seats ?? []).filter((s) => s.roleId === roleId && !raw.seats.some((x) => x.id === s.id));
    const next = resize(mine, count, saved, () => ({ id: newId(), roleId }));
    setDraft({ ...raw, seats: [...raw.seats.filter((s) => s.roleId !== roleId || next.includes(s)), ...next.filter((s) => !mine.includes(s))] });
  };
  /** Un nouveau type de jury a tout de suite un juge par table : l'organisateur change le nombre dans « Tables ». */
  const changeGrid = (patch: Partial<Contest>) => {
    const added = (patch.roles ?? []).filter((r) => !raw.roles.some((x) => x.id === r.id)).map((r) => ({ id: newId(), roleId: r.id }));
    setDraft({ ...raw, ...patch, ...(added.length > 0 && { seats: [...raw.seats, ...added] }) });
  };
  const roleName = (rid: string) => draft.roles.find((r) => r.id === rid)?.name ?? '?';
  const seatLabel = (i: number) => `Siège ${i + 1} · ${roleName(draft.seats[i].roleId)}`;

  const issues = gridIssues(draft);
  // En préparation, on peut enregistrer des pourcentages pas encore à 100 pour finir plus tard : le lancement reste bloqué.
  const preparing = (contest ?? draft).status === 'draft';
  const at = (where: Tab, texts: (string | false)[]) => texts.filter((x): x is string => !!x).map((text) => ({ tab: where, text }));
  const weights = at('notation', issues.weights);
  const missing = [
    ...at('concours', [!draft.name.trim() && 'Donne un nom au concours.']),
    ...at('notation', issues.blocking),
    ...(preparing ? [] : weights),
    ...at('tables', [!draft.seats.length && !draft.roaming?.length && 'Ajoute au moins un siège de juge.']),
  ];
  const valid = !missing.length;
  const toFix = valid ? weights : missing;
  const seatedRoles = draft.roles.filter((r) => !isRoaming(draft, r.id));
  const unused = seatedRoles.filter((r) => !draft.seats.some((s) => s.roleId === r.id));

  /** Ce qui change les totaux déjà calculés. */
  const gridKey = (c: Contest) => JSON.stringify([buildRoles(c), c.weighting ?? 'points', c.totalPoints ?? 100]);
  const gridChanged = !!contest && gridKey(draft) !== gridKey(loadGrid(contest));

  /** Tables retirées où des candidats sont déjà attendus ou passés. */
  const busy = [...(contest?.tables ?? []), ...(contest?.tastingTables ?? [])].filter(
    (t) => ![...draft.tables, ...(draft.tastingTables ?? [])].some((x) => x.id === t.id) && participants.some((p) => p.tableId === t.id || p.tasteId === t.id),
  );

  const confirmSave = () => {
    if (!busy.length) return checkGrid();
    Alert.alert('Des candidats sont sur une table retirée', `${busy.map((t) => t.name).join(', ')} : ces candidats n'auront plus de table, et les notes déjà données à cette table ne compteront plus.`, [
      { text: 'Garder les tables', style: 'cancel' },
      { text: 'Retirer quand même', style: 'destructive', onPress: () => checkGrid() },
    ]);
  };

  const checkGrid = () => {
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
  const apart = hasApart(draft) ? tastingTables(draft).map((t, i) => ({ ...t, name: t.name.trim() || `Table à part ${i + 1}` })) : [];
  const seatsAt = (away: boolean) => draft.seats.filter((s) => momentOf(draft, s.roleId).apart === away).length;
  const givers = tableSeats(draft);
  const giverNames = seatChoices(draft).filter((c) => givers.includes(c.id)).flatMap((c) => c.judges);

  // Un siège supprimé n'ouvre plus d'étape. Sans réglage, un ancien concours reste sans étapes.
  const steps = draft.steps && allSteps(draft).map((s, i) => ({ ...s, name: s.name.trim() || `Étape ${i + 1}`, ...(s.nextSeats && { nextSeats: keepSeats(draft, s.nextSeats) }), ...(s.timers && { timers: s.timers.map((t, n) => ({ ...t, name: t.name.trim() || `Chrono ${n + 1}`, seats: keepSeats(draft, t.seats) })) }) }));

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
      recentMarks: draft.recentMarks ?? DEFAULT_RECENT,
      // Un siège, une table ou un type supprimé libère les juges concernés.
      ...(current.judges && {
        judges: current.judges.map((j) => ({ ...j, roleIds: j.roleIds.filter((r) => draft.roles.some((x) => x.id === r)) })),
        ...replan(current, { ...current, roles: draft.roles, ...(steps && { steps }), tastingTables: apart, seats: draft.seats, tables: draft.tables, roaming: draft.roaming }),
      }),
    });
    router.back();
  };

  const patchDraft = (patch: Partial<Contest>) => setDraft((d) => d && { ...d, ...patch });

  return (
    <Screen
      topKey={tab}
      header={
        <Tabs
          options={TABS.map((t) => ({ ...t, alert: toFix.some((x) => x.tab === t.key) || (t.key === 'tables' && unused.length > 0) }))}
          value={tab}
          onChange={setTab}
        />
      }
      footer={
        <>
          {!!toFix.length && (
            <Muted style={{ color: valid ? C.warningText : C.danger }}>
              {valid ? 'À corriger avant de lancer le concours. ' : ''}
              {toFix[0].tab !== tab && `Onglet ${TABS.find((t) => t.key === toFix[0].tab)?.label} : `}
              {toFix[0].text}
              {toFix.length > 1 ? ` (+ ${toFix.length - 1})` : ''}
            </Muted>
          )}
          <Button big icon="check" title="Enregistrer" onPress={confirmSave} disabled={!valid} />
        </>
      }>
      {tab === 'concours' && (
        <Split
          side={
            <Card>
              <H2>Concours</H2>
              <Field label="Nom" value={draft.name} onChangeText={(name) => setDraft({ ...raw, name })} />
              <Field label="Discipline" value={draft.discipline} onChangeText={(discipline) => setDraft({ ...raw, discipline })} />
            </Card>
          }>
          <NavCard
            icon="users"
            title="Champs des participants"
            sub={['Numéro', 'Nom', 'Prénom', ...contestFields(contest ?? draft).map((f) => f.name)].join(', ')}
            onPress={() => router.push(`/contest/${id}/participants?fields=1`)}
          />
        </Split>
      )}
      {tab === 'notation' && (
        <Split
          side={
            <GridEditor
              grid={draft}
              onChange={changeGrid}
              onRemoveRole={(rid) =>
                setDraft({ ...raw, roles: raw.roles.filter((r) => r.id !== rid), seats: raw.seats.filter((s) => s.roleId !== rid),
                  roaming: raw.roaming?.filter((s) => s.roleId !== rid) })
              }
            />
          }>
          <RankingRules contest={draft} onChange={patchDraft} />
        </Split>
      )}
      {tab === 'parcours' && (draft.judges ? (
        <Split side={<JourneyEditor contest={draft} saved={contest ?? raw} marked={marks.length > 0} onChange={patchDraft} />}>
          <PassageRules contest={draft} onChange={patchDraft} />
        </Split>
      ) : (
        <PassageRules contest={draft} onChange={patchDraft} />
      ))}
      {tab === 'tables' && (
        <Split
          side={
            <Card>
              <H2>Composition d'une table ({draft.seats.length} juge{draft.seats.length > 1 ? 's' : ''})</H2>
              <Muted>
                Toutes les tables ont la même composition. Choisis combien de juges de chaque type s&apos;y assoient.{' '}
                {apart.length > 0 && `${seatsAt(false)} à chaque table du passage, ${seatsAt(true)} à chaque table à part. `}
                {draft.judges
                  ? 'Tu choisis ensuite qui s\'y assoit dans « Juges ».'
                  : "Après un ajout de siège ou de table, crée les nouveaux codes dans « Codes d'accès »."}
              </Muted>
              {!draft.roles.length && <Muted style={{ color: C.warningText }}>Crée d'abord tes types de jury dans l'onglet Notation.</Muted>}
              {seatedRoles.map((r) => {
                const count = draft.seats.filter((x) => x.roleId === r.id).length;
                return (
                  <Row key={r.id} style={{ justifyContent: 'space-between' }}>
                    <T style={{ fontWeight: '700', flexShrink: 1 }}>{r.name || 'Sans nom'}</T>
                    <Stepper label={`Juges ${r.name}`} value={count} min={0} max={MAX_SEATS} onChange={(n) => setSeats(r.id, n)} />
                  </Row>
                );
              })}
              {unused.length > 0 && (
                <T style={{ color: C.danger }}>
                  Aucun juge pour {unused.map((r) => r.name).join(', ')} : ajoute un siège{draft.judges ? ' ou des juges itinérants' : ''}.
                </T>
              )}
            </Card>
          }>
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flexShrink: 1 }}>
                <H2>{apart.length ? 'Tables du passage' : 'Tables'}</H2>
              </View>
              <Stepper
                label="Tables"
                value={draft.tables.length}
                max={Math.max(MAX_TABLES, draft.tables.length)}
                onChange={(n) => setDraft({ ...raw, tables: resizeTables(raw.tables, n, contest?.tables) })}
              />
            </Row>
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
          {draft.judges && <RoamingEditor contest={draft} saved={contest ?? raw} onChange={(patch) => setDraft({ ...raw, ...patch })} />}
        </Split>
      )}
    </Screen>
  );
}
