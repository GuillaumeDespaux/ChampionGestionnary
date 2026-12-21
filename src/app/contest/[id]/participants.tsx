import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, View } from 'react-native';

import { Badge, Button, C, Card, Chip, Field, H2, Muted, NoAccess, Row, Screen, STATUS_COLORS, T } from '@/components/ui';
import { useBackend, useContest, useMyAccess, useParticipants, useScores } from '@/lib/BackendContext';
import { pickParticipantsFile } from '@/lib/importParticipants';
import { computeResult, fmt } from '@/lib/scoring';
import { STATUS_LABELS, type Participant, type ParticipantStatus } from '@/lib/types';

type Filter = 'all' | ParticipantStatus;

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
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (contest && message === null) setMessage(contest.speakerMessage);
  }, [contest, message]);

  const nextBib = useMemo(() => participants.reduce((m, p) => Math.max(m, p.bib), 0) + 1, [participants]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return participants.filter(
      (p) =>
        (filter === 'all' || p.status === filter) &&
        (!q || p.name.toLowerCase().includes(q) || String(p.bib) === q || p.club.toLowerCase().includes(q)),
    );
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
    <Screen>
      {isOrg && (
      <Card>
        <H2>Message pour le speaker</H2>
        <Field
          label="Affiché en direct sur l'écran speaker"
          value={message ?? ''}
          onChangeText={setMessage}
          placeholder="Pause de 10 min, remise des prix à 18h…"
          multiline
        />
        <Button
          title="Envoyer au speaker"
          variant="secondary"
          disabled={message === contest.speakerMessage}
          onPress={() => backend.updateContest(id, { speakerMessage: message ?? '' })}
        />
      </Card>
      )}

      <Row wrap>
        <Chip label={`Tous (${participants.length})`} active={filter === 'all'} onPress={() => setFilter('all')} />
        {(['registered', 'arrived', 'ongoing', 'done', 'withdrawn'] as const).map((s) => (
          <Chip key={s} label={`${STATUS_LABELS[s]} (${counts(s)})`} active={filter === s} onPress={() => setFilter(s)} />
        ))}
      </Row>
      <Field label="Rechercher (nom, dossard, club)" value={search} onChangeText={setSearch} />

      <Button title={showAdd ? 'Fermer' : '+ Ajouter des participants'} variant="secondary" onPress={() => setShowAdd(!showAdd)} />
      {showAdd && (
        <Card>
          <H2>Ajouter (dossard n° {nextBib})</H2>
          <Field label="Nom" value={name} onChangeText={setName} />
          <Row>
            <Field label="Club" value={club} onChangeText={setClub} />
            <Field label="Catégorie" value={category} onChangeText={setCategory} />
          </Row>
          {!singleTable && (
            <Row wrap>
              {contest.tables.map((t) => (
                <Chip key={t.id} label={t.name} active={tableId === t.id} onPress={() => setTableId(t.id)} />
              ))}
            </Row>
          )}
          <Button title="Ajouter" onPress={add} disabled={!name.trim()} />
          <Muted>
            Ou importer un fichier Excel (.xlsx) ou CSV : 1re ligne = en-têtes (Nom, Prénom, Club/Établissement,
            Catégorie, Dossard). Les dossards manquants sont numérotés à la suite.
          </Muted>
          <Button
            title={importing ? 'Import…' : '📄 Importer un fichier Excel / CSV'}
            variant="secondary"
            onPress={importFile}
            disabled={importing}
          />
        </Card>
      )}

      {visible.map((p) => {
        const r = computeResult(contest, p, scores);
        return (
          <Card key={p.id} style={{ borderLeftWidth: 6, borderLeftColor: STATUS_COLORS[p.status] }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flexShrink: 1 }}>
                <T style={{ fontWeight: '700', fontSize: 18 }}>
                  #{p.bib} {p.name}
                </T>
                <Muted>
                  {[p.club, p.category].filter(Boolean).join(' · ') || '—'} · {tableName(p.tableId)}
                </Muted>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Badge label={STATUS_LABELS[p.status]} color={STATUS_COLORS[p.status]} />
                {isOrg && (
                  <Muted>
                    Juges {r.received}/{r.expected}
                    {r.total !== null ? ` · ${fmt(r.total)} pts` : ''}
                  </Muted>
                )}
              </View>
            </Row>
            <Row wrap>
              {p.status === 'registered' && (
                <Button title="✓ Arrivé" onPress={() => update(p, { status: 'arrived', arrivedAt: Date.now() })} />
              )}
              {p.status === 'arrived' && <Button title="▶ Démarrer" variant="warning" onPress={() => start(p)} />}
              {p.status === 'ongoing' && (
                <Button title="■ Terminer" variant="success" onPress={() => update(p, { status: 'done', endedAt: Date.now() })} />
              )}
              {(p.status === 'done' || p.status === 'withdrawn') && (
                <Button title="↺ Remettre en attente" variant="ghost" onPress={() => update(p, { status: 'arrived' })} />
              )}
              {!singleTable && p.status !== 'done' && (
                <Button title={`⇄ ${tableName(p.tableId)}`} variant="ghost" onPress={() => cycleTable(p)} />
              )}
              {p.status !== 'withdrawn' && p.status !== 'done' && (
                <Button title="Forfait" variant="ghost" onPress={() => update(p, { status: 'withdrawn' })} />
              )}
              {p.status === 'registered' && (
                <Button
                  title="🗑"
                  variant="ghost"
                  onPress={() =>
                    Alert.alert('Supprimer ?', p.name, [
                      { text: 'Annuler', style: 'cancel' },
                      { text: 'Supprimer', style: 'destructive', onPress: () => backend.deleteParticipant(id, p.id) },
                    ])
                  }
                />
              )}
            </Row>
          </Card>
        );
      })}
      {visible.length === 0 && <Muted>Aucun participant dans cette liste.</Muted>}
      <View style={{ height: 1, backgroundColor: C.border }} />
    </Screen>
  );
}
