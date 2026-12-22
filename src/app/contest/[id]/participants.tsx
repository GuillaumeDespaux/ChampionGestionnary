import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';

import { FieldsEditor } from '@/components/FieldsEditor';
import { FieldIcons } from '@/components/FieldIcons';
import { GapAlerts } from '@/components/GapAlerts';
import { OrderEditor } from '@/components/OrderEditor';
import { ParticipantForm } from '@/components/ParticipantForm';
import { PenaltyEditor, PenaltyLines } from '@/components/PenaltyEditor';
import { ResetLines, ResetMarks } from '@/components/ResetMarks';
import { TablePanel } from '@/components/TablePanel';
import { StageClock } from '@/components/StageClock';
import { Badge, Button, Card, Chip, Empty, Field, Full, Grid, H2, IconButton, Loading, Muted, NavCard, NoAccess, NumberBox, Row, Screen, Split, STATUS_TONES, T } from '@/components/ui';
import { useAutoEnd, useBackend, useContest, useMyAccess, useParticipants, usePenalties, useResets, useScored, useScores } from '@/lib/BackendContext';
import { chronoNow } from '@/lib/clock';
import { contestFields, duplicateBibs, fieldNameError, filledFields, hasQuantities, iconFields, listName, makeField, missingRequired, norm, parseCell, parseQuantities, participantData } from '@/lib/fields';
import { fieldForHeader, pickParticipantsFile } from '@/lib/importParticipants';
import { byPassage, canUnarrive, endPatch, isWaiting, requeuePatch, startPatch, unarrivePatch, undoPatch, withdrawPatch } from '@/lib/passage';
import { getDeviceName } from '@/lib/device';
import { softName } from '@/lib/softName';
import { tableSeats } from '@/lib/tables';
import { computeResult, fmt, hasMarks, strayMarks } from '@/lib/scoring';
import { STATUS_LABELS, type FieldValue, type Participant, type ParticipantField, type ParticipantStatus, type Quantities } from '@/lib/types';
import { C, font } from '@/theme/tokens';

type Filter = 'all' | ParticipantStatus;
const ORDER: ParticipantStatus[] = ['ongoing', 'arrived', 'registered', 'done', 'withdrawn'];
// L'accueil attend ceux qui ne sont pas encore là.
const RECEPTION_ORDER: ParticipantStatus[] = ['registered', 'arrived', 'ongoing', 'done', 'withdrawn'];

export default function Participants() {
  const { id, fields: openFields } = useLocalSearchParams<{ id: string; fields?: string }>();
  const backend = useBackend();
  const contest = useContest(id);
  const access = useMyAccess(id);
  const isOrg = access?.role === 'organizer';
  const participants = useParticipants(id);
  // L'accueil ne lit jamais les notes (bloqué aussi par les règles Firestore).
  const scores = useScores(id, undefined, isOrg);
  // Sans les notes elles-mêmes : l'accueil peut le lire aussi.
  const marks = useScored(id);
  const penalties = usePenalties(id, isOrg) ?? [];
  const resets = useResets(id, isOrg);
  useAutoEnd(contest, participants, marks, isOrg);

  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [showFields, setShowFields] = useState(openFields === '1');
  const [editing, setEditing] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [showOrder, setShowOrder] = useState(false);
  const [penalising, setPenalising] = useState<string | null>(null);
  const [resetting, setResetting] = useState<string | null>(null);
  const [showMessage, setShowMessage] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const nextBib = useMemo(() => participants.reduce((m, p) => Math.max(m, p.bib), 0) + 1, [participants]);

  const order = isOrg ? ORDER : RECEPTION_ORDER;
  const visible = useMemo(() => {
    const q = norm(search);
    // D'abord ceux qui demandent une action : en cours, arrivés, puis inscrits.
    return participants
      .filter(
        (p) =>
          (filter === 'all' || p.status === filter) &&
          (!q ||
            String(p.bib) === q ||
            norm([p.name, listName(p), ...(contest ? [...filledFields(contest, p), ...iconFields(contest, p).map((f) => f.name)] : [])].join(' ')).includes(q)),
      )
      .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || (isWaiting(a) ? byPassage(a, b) : a.bib - b.bib));
  }, [contest, participants, filter, search, order]);

  if (!isOrg && access?.role !== 'reception') return <NoAccess />;
  if (!contest) return <Loading />;

  const singleTable = contest.tables.length === 1 ? contest.tables[0].id : null;
  const tableName = (tid: string | null) => contest.tables.find((t) => t.id === tid)?.name ?? 'Sans table';

  const homeless = singleTable ? 0 : participants.filter((p) => isWaiting(p) && !p.tableId).length;

  const twins = duplicateBibs(participants);
  const fields = contestFields(contest);
  const saveFields = (next: ParticipantField[]) => backend.updateContest(id, { participantFields: next });

  const importFile = async () => {
    setImporting(true);
    try {
      const sheet = await pickParticipantsFile(fields);
      if (!sheet) return;
      const { rows, headers } = sheet;
      if (!rows.length) {
        Alert.alert('Import', 'Aucun participant trouvé. La première ligne doit contenir au moins le titre « Nom ».');
        return;
      }
      const unknown = headers.filter(
        (h, i) => !fieldForHeader(h, fields) && !fieldNameError(h, fields) && headers.findIndex((x) => norm(x) === norm(h)) === i,
      );
      // Une colonne inconnue devient un champ texte.
      const use = [...fields, ...unknown.map((h) => makeField(h, 'text'))];
      if (use.length > fields.length) await saveFields(use);

      let bib = nextBib;
      let incomplete = 0;
      const used = new Set(participants.map((p) => p.bib));
      for (const [i, r] of rows.entries()) {
        while (used.has(bib)) bib++;
        const b = r.bib && !used.has(r.bib) ? r.bib : bib;
        used.add(b);
        const values: Record<string, FieldValue> = {};
        const quantities: Quantities = {};
        for (const [header, cell] of Object.entries(r.cells)) {
          const f = cell ? fieldForHeader(header, use) : undefined;
          if (f) values[f.id] = parseCell(f, cell);
          if (f && hasQuantities(f)) quantities[f.id] = parseQuantities(cell, f.unit!).quantities;
        }
        if (missingRequired(use, values).length) incomplete++;
        // Répartition automatique en tourniquet, sauf si un juge attribue les tables.
        const t = !singleTable && tableSeats(contest).length ? null : contest.tables[i % contest.tables.length];
        await backend.addParticipant(id, {
          ...participantData(r.lastName || r.firstName, r.lastName ? r.firstName : '', values, quantities),
          bib: b,
          tableId: t?.id ?? null,
        });
      }
      Alert.alert(
        'Import terminé',
        [
          `Participants ajoutés : ${rows.length}.`,
          unknown.length > 0 && `Champs créés : ${unknown.join(', ')}.`,
          incomplete > 0 && `Fiches avec un champ obligatoire vide : ${incomplete}.`,
        ]
          .filter(Boolean)
          .join('\n'),
      );
    } catch (e) {
      Alert.alert('Import impossible', e instanceof Error ? e.message : String(e));
    } finally {
      setImporting(false);
    }
  };

  const update = (p: Participant, patch: Partial<Participant>) => backend.updateParticipant(id, p.id, patch);

  const cycleTable = (p: Participant) => {
    if (hasMarks(p, marks)) {
      Alert.alert(
        'Changement de table impossible',
        `${p.name} a déjà une note à ${tableName(p.tableId)}. En changeant de table, cette note ne compterait plus.`,
      );
      return;
    }
    const i = contest.tables.findIndex((t) => t.id === p.tableId);
    update(p, { tableId: contest.tables[(i + 1) % contest.tables.length].id });
  };

  const unarrive = (p: Participant) =>
    Alert.alert('Annuler son arrivée ?', `${p.bib}. ${p.name} redevient « Inscrit ». Tu pourras le marquer arrivé à nouveau.`, [
      { text: 'Fermer', style: 'cancel' },
      { text: "Annuler l'arrivée", onPress: async () => update(p, unarrivePatch(p, Date.now(), await getDeviceName())) },
    ]);

  const start = (p: Participant) => {
    const tid = p.tableId ?? singleTable;
    if (!tid) {
      Alert.alert('Sans table', `Attribue d'abord une table à ${p.name}.`);
      return;
    }
    const busy = participants.find((o) => o.status === 'ongoing' && o.tableId === tid && o.id !== p.id);
    const go = () => update(p, startPatch(tid, chronoNow()));
    if (busy) {
      Alert.alert('Table occupée', `${busy.name} est déjà en cours sur ${tableName(tid)}. Démarrer quand même ?`, [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Démarrer', onPress: go },
      ]);
    } else go();
  };

  const cancelEnd = (p: Participant) => {
    const what = p.status === 'withdrawn' ? 'le forfait' : 'la fin du passage';
    if (contest.resultsPublished) {
      Alert.alert('Classement déjà publié', `Pour annuler ${what} de ${p.name}, masque d'abord le classement.`);
      return;
    }
    Alert.alert(
      `Annuler ${what} ?`,
      p.status === 'withdrawn' ? `${p.name} revient dans la liste comme avant.` : `${p.name} est de nouveau en piste. Son chrono continue depuis son départ, sans pause.`,
      [
        { text: 'Fermer', style: 'cancel' },
        { text: 'Oui, annuler', onPress: () => update(p, undoPatch(p)) },
      ],
    );
  };

  const counts = (s: ParticipantStatus) => participants.filter((p) => p.status === s).length;

  return (
    <Screen
      topKey={showAdd && 'add'}
      footer={
        !showAdd && !showFields && !editing && <Button big icon="plus" title={isOrg ? 'Ajouter des participants' : 'Ajouter un retardataire'} onPress={() => setShowAdd(true)} />
      }>
      <Split sideWidth={380} side={<>
          {twins.length > 0 && (
            <Card style={{ borderColor: C.danger, borderWidth: 2, backgroundColor: C.dangerSoft }}>
              <T style={{ color: C.danger, fontWeight: '700' }}>
                {twins.length > 1 ? 'Numéros en double' : 'Numéro en double'} : {twins.join(', ')}
              </T>
              <Muted>Corrige un des participants avec le crayon. Touche un numéro pour les afficher.</Muted>
              <Row wrap>
                {twins.map((b) => (
                  <Chip
                    key={b}
                    label={`N° ${b}`}
                    active={search === String(b)}
                    onPress={() => {
                      setFilter('all');
                      setSearch(search === String(b) ? '' : String(b));
                    }}
                  />
                ))}
              </Row>
            </Card>
          )}
          {showAdd && (
            <ParticipantForm
              contest={contest}
              participants={participants}
              arrived={!isOrg}
              onSubmit={async (data) => {
                await backend.addParticipant(id, { ...data, tableId: data.tableId ?? null }, !isOrg);
                if (!isOrg) setShowAdd(false);
              }}
              onClose={() => setShowAdd(false)}>
              {isOrg && <>
              <Button
                title="Importer un fichier Excel ou CSV"
                icon="file"
                variant="secondary"
                loading={importing}
                onPress={importFile}
              />
              <Muted>
                La première ligne du fichier contient les titres : Dossard, Nom, Prénom, puis le nom de tes champs. Dans une
                colonne de type liste, sépare les valeurs par des virgules. Une colonne inconnue devient un nouveau champ.
              </Muted>
              </>}
            </ParticipantForm>
          )}

          {isOrg &&
            (showFields ? (
              <FieldsEditor fields={fields} onChange={saveFields} onClose={() => setShowFields(false)} />
            ) : (
              <NavCard
                icon="settings"
                title="Champs des participants"
                sub={['Numéro', 'Nom', 'Prénom', ...fields.map((f) => f.name)].join(', ')}
                onPress={() => setShowFields(true)}
              />
            ))}

          {isOrg && homeless > 0 && <TablePanel contest={contest} participants={participants} marks={marks} />}

          {isOrg && <GapAlerts contest={contest} participants={participants} scores={scores} />}

          {isOrg && (showOrder ? (
            <OrderEditor contest={contest} participants={participants} onClose={() => setShowOrder(false)} />
          ) : (
            <NavCard icon="swap" title="Ordre de passage" sub="Avancer ou reculer un candidat" onPress={() => setShowOrder(true)} />
          ))}

          {isOrg &&
            (showMessage ? (
              <Card>
                <Row style={{ justifyContent: 'space-between' }}>
                  <H2>Message au speaker</H2>
                  <IconButton icon="close" label="Fermer le message" onPress={() => setShowMessage(false)} />
                </Row>
                <Field
                  label="S'affiche tout de suite sur son écran"
                  value={message ?? contest.speakerMessage}
                  onChangeText={setMessage}
                  placeholder="Pause de 10 min, remise des prix à 18 h…"
                  multiline
                />
                <Button
                  title="Envoyer au speaker"
                  disabled={message === null || message === contest.speakerMessage}
                  onPress={() => backend.updateContest(id, { speakerMessage: message ?? '' })}
                />
              </Card>
            ) : (
              <NavCard
                icon="mic"
                title="Message au speaker"
                sub={contest.speakerMessage || 'Aucun message affiché'}
                onPress={() => setShowMessage(true)}
              />
            ))}
          </>}>
        <Field label="Rechercher" placeholder="Nom, numéro, ville…" value={search} onChangeText={setSearch} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, alignItems: 'center' }}>
          <Chip label={`Tous (${participants.length})`} active={filter === 'all'} onPress={() => setFilter('all')} />
          {order.map((s) => (
            <Chip key={s} label={`${STATUS_LABELS[s]} (${counts(s)})`} active={filter === s} onPress={() => setFilter(s)} />
          ))}
        </ScrollView>

        <Grid min={340} max={3}>
        {visible.map((p) => {
          const r = computeResult(contest, p, scores, penalties);
          const open = menu === p.id;
          const stray = strayMarks(p, marks);
          const info = filledFields(contest, p).slice(0, 3);
          if (editing === p.id)
            return (
              <Full key={p.id}>
              <ParticipantForm
                contest={contest}
                participants={participants}
                editing={p}
                onSubmit={async (data) => {
                  await update(p, data);
                  setEditing(null);
                }}
                onClose={() => setEditing(null)}
              />
              </Full>
            );
          return (
            <Card key={p.id} style={[{ justifyContent: 'space-between' }, p.status === 'ongoing' && { borderColor: C.warning, borderWidth: 2 }, twins.includes(p.bib) && { borderColor: C.danger, borderWidth: 2 }]}>
              <View style={{ gap: 8 }}>
                <Row style={{ alignItems: 'flex-start' }}>
                  <NumberBox value={p.bib} tone={twins.includes(p.bib) ? 'danger' : 'neutral'} />
                  <View style={{ flex: 1, gap: 6 }}>
                    <T style={{ fontWeight: '700', fontSize: font.lg, lineHeight: 26 }}>{softName(listName(p))}</T>
                    <Row wrap style={{ gap: 8 }}>
                      <Badge label={STATUS_LABELS[p.status]} tone={STATUS_TONES[p.status]} />
                      {!singleTable && <Muted style={{ fontWeight: '600' }}>{tableName(p.tableId)}</Muted>}
                    </Row>
                  </View>
                </Row>
                {(p.status === 'ongoing' || (p.status === 'done' && !!contest.timing?.limitMin)) && <StageClock contest={contest} p={p} />}
                {isOrg && <PenaltyLines contest={contest} p={p} penalties={penalties} />}
                {isOrg && <ResetLines contest={contest} p={p} resets={resets} />}
                {p.arrivalUndos?.map((u) => (
                  <Muted key={u.at}>
                    Arrivée annulée à {new Date(u.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                    {u.device ? ` (tablette ${u.device})` : ''}
                  </Muted>
                ))}
                {twins.includes(p.bib) && (
                  <T style={{ color: C.danger, fontWeight: '700' }}>
                    Numéro {p.bib} en double avec {participants.filter((x) => x.bib === p.bib && x.id !== p.id).map((x) => x.name).join(', ')}
                  </T>
                )}
                {info.length > 0 && <Muted>{info.join(' · ')}</Muted>}
                <FieldIcons fields={iconFields(contest, p)} size={18} />
                {stray.length > 0 && (
                  <T style={{ color: C.danger }}>
                    {stray.length} note{stray.length > 1 ? 's' : ''} hors classement, donnée{stray.length > 1 ? 's' : ''} à{' '}
                    {[...new Set(stray.map((m) => tableName(m.tableId)))].join(', ')}. Remets ce candidat à cette table pour
                    {stray.length > 1 ? ' les' : ' la'} compter.
                  </T>
                )}
                {isOrg && r.received > 0 && (
                  <Muted>
                    {r.received} juge{r.received > 1 ? 's' : ''} sur {r.expected}
                    {r.total !== null ? ` · ${fmt(r.total)} pts` : ''}
                  </Muted>
                )}
              </View>
              <Row>
                {p.status === 'registered' && (
                  <Button
                    style={{ flex: 1 }}
                    icon="check"
                    title="Marquer arrivé"
                    onPress={() => update(p, { status: 'arrived', arrivedAt: Date.now() })}
                  />
                )}
                {isOrg && p.status === 'arrived' && (
                  <Button style={{ flex: 1 }} icon="play" title="Démarrer" variant="warning" onPress={() => start(p)} />
                )}
                {isOrg && p.status === 'ongoing' && (
                  <Button
                    style={{ flex: 1 }}
                    icon="stop"
                    title="Terminer"
                    variant="success"
                    onPress={() => update(p, endPatch(chronoNow()))}
                  />
                )}
                {isOrg && (p.status === 'done' || p.status === 'withdrawn') && (
                  <Button
                    style={{ flex: 1 }}
                    icon="undo"
                    title={p.status === 'done' ? 'Annuler la fin' : 'Annuler le forfait'}
                    variant="ghost"
                    onPress={() => cancelEnd(p)}
                  />
                )}
                {!isOrg && canUnarrive(p, marks) && (
                  <Button style={{ flex: 1 }} icon="undo" title="Annuler l'arrivée" variant="secondary" onPress={() => unarrive(p)} />
                )}
                {isOrg || p.status === 'registered' || canUnarrive(p, marks) ? (
                  <IconButton icon="edit" tone="primary" label={`Modifier ${p.name}`} onPress={() => setEditing(p.id)} />
                ) : (
                  <Button style={{ flex: 1 }} icon="edit" title="Corriger les infos" variant="secondary" onPress={() => setEditing(p.id)} />
                )}
                {isOrg && (
                  <IconButton
                    icon={open ? 'close' : 'more'}
                    label={open ? `Fermer les options de ${p.name}` : `Autres options pour ${p.name}`}
                    onPress={() => setMenu(open ? null : p.id)}
                  />
                )}
              </Row>
              {penalising === p.id && <PenaltyEditor contest={contest} p={p} penalties={penalties} onClose={() => setPenalising(null)} />}
              {resetting === p.id && (
                <ResetMarks contest={contest} p={p} scores={scores} marks={marks} penalties={penalties} onClose={() => setResetting(null)} />
              )}
              {open && (
                <Row wrap>
                  <Button
                    title="Pénalités"
                    icon="flag"
                    variant="secondary"
                    onPress={() => {
                      setPenalising(p.id);
                      setMenu(null);
                    }}
                  />
                  {marks.some((m) => m.participantId === p.id) && (
                    <Button
                      title="Réinitialiser les notes"
                      icon="undo"
                      variant="danger"
                      onPress={() => {
                        setResetting(p.id);
                        setMenu(null);
                      }}
                    />
                  )}
                  {p.status === 'done' && !contest.resultsPublished && !hasMarks(p, marks) && (
                    <Button title="Refaire passer plus tard" icon="undo" variant="secondary" onPress={() => update(p, requeuePatch())} />
                  )}
                  {canUnarrive(p, marks) && <Button title="Annuler l'arrivée" icon="undo" variant="secondary" onPress={() => unarrive(p)} />}
                  {!singleTable && p.status !== 'withdrawn' && p.status !== 'done' && (
                    <Button title={`Table : ${tableName(p.tableId)}`} icon="swap" variant="secondary" onPress={() => cycleTable(p)} />
                  )}
                  {p.status !== 'withdrawn' && p.status !== 'done' && (
                    <Button title="Déclarer forfait" variant="danger" onPress={() => update(p, withdrawPatch(p))} />
                  )}
                  {p.status === 'registered' && (
                    <Button
                      title="Supprimer"
                      icon="trash"
                      variant="danger"
                      onPress={() =>
                        Alert.alert('Supprimer ?', p.name, [
                          { text: 'Annuler', style: 'cancel' },
                          { text: 'Supprimer', style: 'destructive', onPress: () => backend.deleteParticipant(id, p.id) },
                        ])
                      }
                    />
                  )}
                </Row>
              )}
            </Card>
          );
        })}
        </Grid>
        {visible.length === 0 &&
          (participants.length === 0 ? (
            <Empty icon="users" title="Aucun participant" text={isOrg ? "Ajoute-les un par un ou importe ton fichier d'inscriptions." : "L'organisateur n'a encore inscrit personne."} />
          ) : (
            <Empty icon="users" title="Personne dans cette liste" text="Change de filtre ou efface la recherche." />
          ))}
      </Split>
    </Screen>
  );
}
