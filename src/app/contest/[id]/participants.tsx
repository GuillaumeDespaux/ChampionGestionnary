import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';

import { Badge, Button, Card, Chip, Empty, Field, H2, IconButton, Muted, NavCard, NoAccess, Row, Screen, STATUS_TONES, T } from '@/components/ui';
import { useBackend, useContest, useMyAccess, useParticipants, useScores } from '@/lib/BackendContext';
import { pickParticipantsFile } from '@/lib/importParticipants';
import { computeResult, fmt } from '@/lib/scoring';
import { STATUS_LABELS, type Participant, type ParticipantStatus } from '@/lib/types';
import { C, font } from '@/theme/tokens';

type Filter = 'all' | ParticipantStatus;
const ORDER: ParticipantStatus[] = ['ongoing', 'arrived', 'registered', 'done', 'withdrawn'];

export default function Participants() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const backend = useBackend();
  const contest = useContest(id);
  const access = useMyAccess(id);
  const isOrg = access?.role === 'organizer';
  const participants = useParticipants(id);
  // L'accueil ne lit jamais les notes (bloqué aussi par les règles Firestore).
  const scores = useScores(id, undefined, isOrg);

  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [club, setClub] = useState('');
  const [category, setCategory] = useState('');
  const [tableId, setTableId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [showMessage, setShowMessage] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const nextBib = useMemo(() => participants.reduce((m, p) => Math.max(m, p.bib), 0) + 1, [participants]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    // D'abord ceux qui demandent une action : en cours, arrivés, puis inscrits.
    return participants
      .filter(
        (p) =>
          (filter === 'all' || p.status === filter) &&
          (!q || p.name.toLowerCase().includes(q) || String(p.bib) === q || p.club.toLowerCase().includes(q)),
      )
      .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.bib - b.bib);
  }, [participants, filter, search]);

  if (!isOrg && access?.role !== 'reception') return <NoAccess />;
  if (!contest) return <Screen><Muted>Chargement…</Muted></Screen>;

  const singleTable = contest.tables.length === 1 ? contest.tables[0].id : null;
  const tableName = (tid: string | null) => contest.tables.find((t) => t.id === tid)?.name ?? 'Aucune table';

  const add = async () => {
    await backend.addParticipant(id, {
      bib: nextBib,
      name: name.trim(),
      club: club.trim(),
      category: category.trim(),
      tableId: tableId ?? singleTable,
    });
    setName('');
  };

  const importFile = async () => {
    setImporting(true);
    try {
      const rows = await pickParticipantsFile();
      if (!rows) return;
      if (!rows.length) {
        Alert.alert('Import', 'Aucun participant trouvé. Colonnes attendues : Nom, Prénom, Club, Catégorie, Dossard.');
        return;
      }
      let bib = nextBib;
      const used = new Set(participants.map((p) => p.bib));
      for (const [i, r] of rows.entries()) {
        const b = r.bib && !used.has(r.bib) ? r.bib : bib++;
        used.add(b);
        // Répartition automatique en tourniquet entre les tables.
        const t = contest.tables[i % contest.tables.length];
        await backend.addParticipant(id, { bib: b, name: r.name, club: r.club, category: r.category, tableId: t.id });
      }
      Alert.alert('Import terminé', `${rows.length} participant(s) ajouté(s).`);
    } catch (e) {
      Alert.alert('Import impossible', e instanceof Error ? e.message : String(e));
    } finally {
      setImporting(false);
    }
  };

  const update = (p: Participant, patch: Partial<Participant>) => backend.updateParticipant(id, p.id, patch);

  const cycleTable = (p: Participant) => {
    const i = contest.tables.findIndex((t) => t.id === p.tableId);
    update(p, { tableId: contest.tables[(i + 1) % contest.tables.length].id });
  };

  const start = (p: Participant) => {
    const tid = p.tableId ?? singleTable ?? contest.tables[0].id;
    const busy = participants.find((o) => o.status === 'ongoing' && o.tableId === tid && o.id !== p.id);
    const go = () => update(p, { status: 'ongoing', tableId: tid, startedAt: Date.now() });
    if (busy) {
      Alert.alert('Table occupée', `${busy.name} est déjà en cours sur ${tableName(tid)}. Démarrer quand même ?`, [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Démarrer', onPress: go },
      ]);
    } else go();
  };

  const counts = (s: ParticipantStatus) => participants.filter((p) => p.status === s).length;

  return (
    <Screen
      footer={
        !showAdd && <Button big icon="plus" title="Ajouter des participants" onPress={() => setShowAdd(true)} />
      }>
      {showAdd && (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>Nouveau participant · n° {nextBib}</H2>
            <IconButton icon="close" label="Fermer le formulaire" onPress={() => setShowAdd(false)} />
          </Row>
          <Field label="Nom" value={name} onChangeText={setName} />
          <Row>
            <Field containerStyle={{ flex: 1 }} label="Club" value={club} onChangeText={setClub} />
            <Field containerStyle={{ flex: 1 }} label="Catégorie" value={category} onChangeText={setCategory} />
          </Row>
          {!singleTable && (
            <Row wrap>
              {contest.tables.map((t) => (
                <Chip key={t.id} label={t.name} active={tableId === t.id} onPress={() => setTableId(t.id)} />
              ))}
            </Row>
          )}
          <Button big title="Ajouter" onPress={add} disabled={!name.trim()} />
          <Button
            title="Importer un fichier Excel ou CSV"
            icon="file"
            variant="secondary"
            loading={importing}
            onPress={importFile}
          />
          <Muted>
            La première ligne du fichier contient les titres : Nom, Prénom, Club, Catégorie, Dossard. Les dossards
            manquants sont numérotés à la suite.
          </Muted>
        </Card>
      )}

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

      <Field label="Rechercher" placeholder="Nom, dossard ou club" value={search} onChangeText={setSearch} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        <Chip label={`Tous (${participants.length})`} active={filter === 'all'} onPress={() => setFilter('all')} />
        {ORDER.map((s) => (
          <Chip key={s} label={`${STATUS_LABELS[s]} (${counts(s)})`} active={filter === s} onPress={() => setFilter(s)} />
        ))}
      </ScrollView>

      {visible.map((p) => {
        const r = computeResult(contest, p, scores);
        const open = menu === p.id;
        return (
          <Card key={p.id} style={p.status === 'ongoing' && { borderColor: C.warning, borderWidth: 2 }}>
            <Row style={{ alignItems: 'flex-start' }}>
              <View style={{ flex: 1, gap: 4 }}>
                <T style={{ fontWeight: '700', fontSize: font.lg, lineHeight: 26 }}>
                  {p.bib}. {p.name}
                </T>
                <Muted>
                  {[p.club, p.category, contest.tables.length > 1 && tableName(p.tableId)].filter(Boolean).join(' · ') ||
                    'Club non renseigné'}
                </Muted>
                {isOrg && r.received > 0 && (
                  <Muted>
                    {r.received} juge{r.received > 1 ? 's' : ''} sur {r.expected}
                    {r.total !== null ? ` · ${fmt(r.total)} pts` : ''}
                  </Muted>
                )}
              </View>
              <Badge label={STATUS_LABELS[p.status]} tone={STATUS_TONES[p.status]} />
            </Row>
            <Row>
              {p.status === 'registered' && (
                <Button
                  style={{ flex: 1 }}
                  icon="check"
                  title="Marquer arrivé"
                  onPress={() => update(p, { status: 'arrived', arrivedAt: Date.now() })}
                />
              )}
              {p.status === 'arrived' && (
                <Button style={{ flex: 1 }} icon="play" title="Démarrer" variant="warning" onPress={() => start(p)} />
              )}
              {p.status === 'ongoing' && (
                <Button
                  style={{ flex: 1 }}
                  icon="stop"
                  title="Terminer"
                  variant="success"
                  onPress={() => update(p, { status: 'done', endedAt: Date.now() })}
                />
              )}
              {(p.status === 'done' || p.status === 'withdrawn') && (
                <Button
                  style={{ flex: 1 }}
                  icon="undo"
                  title="Remettre en attente"
                  variant="ghost"
                  onPress={() => update(p, { status: 'arrived' })}
                />
              )}
              {p.status !== 'withdrawn' && p.status !== 'done' && (
                <IconButton
                  icon={open ? 'close' : 'more'}
                  label={open ? `Fermer les options de ${p.name}` : `Autres options pour ${p.name}`}
                  onPress={() => setMenu(open ? null : p.id)}
                />
              )}
            </Row>
            {open && p.status !== 'withdrawn' && p.status !== 'done' && (
              <Row wrap>
                {!singleTable && (
                  <Button title={`Table : ${tableName(p.tableId)}`} icon="swap" variant="secondary" onPress={() => cycleTable(p)} />
                )}
                <Button title="Déclarer forfait" variant="danger" onPress={() => update(p, { status: 'withdrawn' })} />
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
      {visible.length === 0 &&
        (participants.length === 0 ? (
          <Empty icon="users" title="Aucun participant" text="Ajoute-les un par un ou importe ton fichier d'inscriptions." />
        ) : (
          <Empty icon="users" title="Personne dans cette liste" text="Change de filtre ou efface la recherche." />
        ))}
    </Screen>
  );
}
