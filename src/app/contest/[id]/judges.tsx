import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import QRCode from 'react-native-qrcode-svg';
import { Alert, View } from 'react-native';

import { Badge, Button, Card, Chip, Empty, Field, Full, Grid, H2, IconButton, Label, Loading, Muted, NoAccess, Row, Screen, Segmented, T } from '@/components/ui';
import { missingCodes } from '@/lib/access';
import { useBackend, useCodes, useContest, useMyAccess, useParticipants, useScores } from '@/lib/BackendContext';
import { norm } from '@/lib/fields';
import { pickParticipantsFile } from '@/lib/importParticipants';
import { allSeats, byName, canHold, cleanPlacements, groupJudges, judgeName, planMoves, seatOf, tablesText, unscored, type SeatInfo } from '@/lib/judges';
import { allPlaces } from '@/lib/phases';
import { softName } from '@/lib/softName';
import { newId, type Contest, type JudgePerson, type PlacementChange } from '@/lib/types';
import { qrPayload } from '@/lib/useJoin';
import { C, font } from '@/theme/tokens';

type Tab = 'seats' | 'people' | 'log';
type Move = { seat: SeatInfo; to: JudgePerson | null };

export default function Judges() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const contest = useContest(id);
  const access = useMyAccess(id);
  const isOrg = access?.role === 'organizer';
  const scores = useScores(id, undefined, isOrg);

  if (!isOrg) return <NoAccess />;
  if (!contest) return <Loading />;
  if (!contest.judges) return <Upgrade contest={contest} locked={scores.length > 0} />;
  return <JudgeTabs contest={contest} judges={contest.judges} />;
}

function JudgeTabs({ contest, judges }: { contest: Contest; judges: JudgePerson[] }) {
  // Sans juge, on commence par la liste.
  const [tab, setTab] = useState<Tab>(judges.length ? 'seats' : 'people');
  return (
    <Screen
      header={
        <Segmented
          options={[
            { key: 'seats', label: 'Placement' },
            { key: 'people', label: `Juges (${judges.length})` },
            { key: 'log', label: 'Historique' },
          ]}
          value={tab}
          onChange={setTab}
        />
      }>
      {tab === 'seats' && <Seats contest={contest} judges={judges} />}
      {tab === 'people' && <People contest={contest} judges={judges} />}
      {tab === 'log' && <Log contestId={contest.id} />}
    </Screen>
  );
}

// ---------- Placement ----------

function Seats({ contest, judges }: { contest: Contest; judges: JudgePerson[] }) {
  const backend = useBackend();
  const participants = useParticipants(contest.id);
  const scores = useScores(contest.id);
  const [open, setOpen] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const seats = allSeats(contest);
  const free = judges.filter((j) => !seats.some((s) => s.judge?.id === j.id)).sort(byName);

  const toggle = (key: string) => {
    setOpen(open === key ? null : key);
    setReason('');
  };

  const apply = (moves: Move[]) => {
    const go = async () => {
      const { patch, log } = planMoves(contest, moves, reason);
      await backend.changePlacements(contest.id, patch, log);
      toggle(moves[0].seat.key);
    };
    // Prévenir si le juge qui part n'a pas noté tous les candidats passés à sa table.
    const late = moves.flatMap(({ seat }) => {
      if (!seat.judge) return [];
      const names = unscored(contest, participants, scores, seat).map((p) => (p.status === 'ongoing' ? `${p.name} (en piste)` : p.name));
      return names.length ? [`${judgeName(seat.judge)} n'a pas encore noté : ${names.join(', ')}.`] : [];
    });
    if (!late.length) return go();
    Alert.alert(
      'Notes manquantes',
      `${late.join('\n')}\n\nLe mieux est d'attendre sa note. Si tu changes maintenant, c'est le nouveau juge qui devra noter ce candidat.`,
      [
        { text: 'Attendre', style: 'cancel' },
        { text: 'Changer maintenant', style: 'destructive', onPress: go },
      ],
    );
  };

  const seatRow = (seat: SeatInfo) => {
    const role = contest.roles.find((r) => r.id === seat.roleId)?.name ?? 'Juge';
    const isOpen = open === seat.key;
    const fits = free.filter((j) => canHold(j, seat));
    // Siège occupé : échange, si chacun peut tenir le siège de l'autre. Siège vide : déplacement.
    const seated = seats.filter(
      (o) => o.key !== seat.key && o.judge && canHold(o.judge, seat) && (!seat.judge || canHold(seat.judge, o)),
    );
    return (
      <View key={seat.key} style={{ borderTopWidth: 1, borderColor: C.border, paddingTop: 12, gap: 12 }}>
        <Row>
          <View style={{ flex: 1 }}>
            <Muted>{!seat.roaming ? role : seat.phase === 'prep' ? `${seat.label} · Avant le chrono` : `${seat.label} · ${tablesText(contest, seat.tableIds)}`}</Muted>
            <T style={{ fontWeight: '700', fontSize: font.lg, color: seat.judge ? C.text : C.danger }}>
              {seat.judge ? softName(judgeName(seat.judge)) : 'Siège vide'}
            </T>
          </View>
          <Button
            title={isOpen ? 'Fermer' : seat.judge ? 'Remplacer' : 'Placer'}
            icon={isOpen ? 'close' : seat.judge ? 'swap' : 'plus'}
            variant={isOpen ? 'ghost' : seat.judge ? 'secondary' : 'primary'}
            onPress={() => toggle(seat.key)}
          />
        </Row>
        {isOpen && (
          <Card style={{ backgroundColor: C.cardAlt }}>
            {seat.judge && (
              <Field label="Raison (facultatif)" placeholder="Pause, malade, lien avec un candidat…" value={reason} onChangeText={setReason} />
            )}
            {fits.length > 0 && <T style={{ fontWeight: '700' }}>En réserve</T>}
            {fits.map((j) => (
              <Button key={j.id} title={judgeName(j)} icon="check" onPress={() => apply([{ seat, to: j }])} />
            ))}
            {seated.length > 0 && (
              <T style={{ fontWeight: '700' }}>{seat.judge ? 'Échanger avec' : 'Déplacer ici (son siège sera vide)'}</T>
            )}
            {seated.map((o) => (
              <Button
                key={o.key}
                title={`${judgeName(o.judge!)} · ${o.label}`}
                icon="swap"
                variant="secondary"
                onPress={() => apply([{ seat, to: o.judge! }, { seat: o, to: seat.judge ?? null }])}
              />
            ))}
            {!fits.length && !seated.length && <Muted>Aucun autre juge n'a la spécialité {role}.</Muted>}
            {seat.judge && (
              <Button title="Libérer le siège" variant="danger" onPress={() => apply([{ seat, to: null }])} />
            )}
          </Card>
        )}
      </View>
    );
  };

  return (
    <>
      <Muted>
        {free.length ? `En réserve : ${free.map(judgeName).join(', ')}.` : judges.length ? 'Aucun juge en réserve.' : 'Ajoute d\'abord les juges dans l\'onglet « Juges ».'}
      </Muted>
      <Grid min={360} max={3}>
      {allPlaces(contest).filter((t) => seats.some((x) => x.tableId === t.id)).map((t) => (
        <Card key={t.id}>
          <H2>{t.name}</H2>
          {seats.filter((x) => x.tableId === t.id).map(seatRow)}
        </Card>
      ))}
      {seats.some((x) => x.roaming) && (
        <Card>
          <H2>Juges itinérants</H2>
          <Muted>{"Ils passent de table en table. Leur nombre et leurs tables se règlent dans « Gestion »."}</Muted>
          {seats.filter((x) => x.roaming).map(seatRow)}
        </Card>
      )}
      </Grid>
    </>
  );
}

// ---------- Liste des juges ----------

function People({ contest, judges }: { contest: Contest; judges: JudgePerson[] }) {
  const backend = useBackend();
  const codes = useCodes(contest.id);
  const [editing, setEditing] = useState<string | null>(judges.length ? null : 'new');
  const [badge, setBadge] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  /** Types repliés. */
  const [folded, setFolded] = useState<string[]>([]);

  /** Enregistre la liste et crée les badges manquants. */
  const save = async (list: JudgePerson[]) => {
    await backend.updateContest(contest.id, { judges: list });
    const missing = missingCodes({ ...contest, judges: list }, codes).filter((c) => c.role === 'judge');
    // Un nom corrigé est repris sur le badge.
    const renamed = codes.flatMap((c) => {
      const j = list.find((x) => x.id === c.judgeId);
      return j && c.label !== judgeName(j) ? [{ ...c, label: judgeName(j) }] : [];
    });
    if (missing.length || renamed.length) await backend.addCodes(contest.id, [...missing, ...renamed]);
  };

  const remove = (j: JudgePerson) =>
    Alert.alert(`Supprimer ${judgeName(j)} ?`, 'Son badge ne marchera plus et sa tablette sera déconnectée. Ses notes déjà envoyées restent.', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: async () => {
          const list = judges.filter((x) => x.id !== j.id);
          const seat = seatOf(contest, j.id);
          const { log } = planMoves(contest, seat ? [{ seat, to: null }] : [], 'Juge supprimé de la liste');
          await backend.changePlacements(contest.id, { judges: list, placements: cleanPlacements({ ...contest, judges: list }) }, log);
          for (const c of codes.filter((x) => x.judgeId === j.id)) await backend.deleteCode(contest.id, c.code);
        },
      },
    ]);

  const importFile = async () => {
    setImporting(true);
    try {
      const sheet = await pickParticipantsFile([]);
      if (!sheet) return;
      const added = sheet.rows.map((r): JudgePerson => {
        const text = Object.entries(r.cells).find(([h]) => /specialit|jury|type|role/.test(norm(h)))?.[1] ?? '';
        const words = text.split(/[,;/]/).map(norm).filter(Boolean);
        const roleIds = contest.roles
          .filter((x) => words.some((w) => norm(x.name) === w || norm(x.name).replace(/^j(ury)? /, '') === w))
          .map((x) => x.id);
        return { id: newId(), lastName: r.lastName || r.firstName, firstName: r.lastName ? r.firstName : '', roleIds };
      });
      if (contest.roles.length === 1) added.forEach((j) => (j.roleIds = [contest.roles[0].id]));
      const known = new Set(judges.map((j) => norm(judgeName(j))));
      const fresh = added.filter((j) => !known.has(norm(judgeName(j))));
      if (fresh.length) await save([...judges, ...fresh]);
      const without = fresh.filter((j) => !j.roleIds.length).length;
      Alert.alert(
        'Import terminé',
        [
          `Juges ajoutés : ${fresh.length}.`,
          added.length > fresh.length && `Déjà dans la liste : ${added.length - fresh.length}.`,
          without > 0 && `Sans spécialité reconnue : ${without}. Modifie-les pour pouvoir les placer.`,
        ]
          .filter(Boolean)
          .join('\n'),
      );
      setEditing(null);
    } catch (e) {
      Alert.alert('Import impossible', e instanceof Error ? e.message : String(e));
    } finally {
      setImporting(false);
    }
  };

  return (
    <>
      {editing === 'new' ? (
        <JudgeForm
          key={judges.length}
          contest={contest}
          onSave={(j) => save([...judges, j])}
          onClose={() => setEditing(null)}
          extra={
            <>
              <Button title="Importer un fichier Excel ou CSV" icon="file" variant="secondary" loading={importing} onPress={importFile} />
              <Muted>Titres attendus sur la première ligne : Nom, Prénom, Spécialité{contest.roles.length ? ` (ex. ${contest.roles.map((r) => r.name).join(' ou ')})` : ''}.</Muted>
            </>
          }
        />
      ) : (
        <Button big fit icon="plus" title="Ajouter des juges" onPress={() => setEditing('new')} />
      )}
      {!judges.length && (
        <Empty icon="users" title="Aucun juge" text="Ajoute tous les juges, y compris les remplaçants. Tu les places ensuite aux tables." />
      )}
      {judges.length > 0 && groupJudges(contest, judges).map((g) => {
        const total = g.placed.length + g.reserve.length;
        const closed = folded.includes(g.roleId);
        return (
          <View key={g.roleId} style={{ gap: 12 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <H2>{g.name} ({total})</H2>
                <Muted>
                  {total ? `${g.placed.length} placé${g.placed.length > 1 ? 's' : ''} · ${g.reserve.length} en réserve` : 'Aucun juge de ce type.'}
                </Muted>
                {g.also.length > 0 && <Muted>Aussi en réserve pour ce type : {g.also.map((j) => softName(judgeName(j))).join(', ')}</Muted>}
              </View>
              {total > 0 && (
                <IconButton
                  icon={closed ? 'down' : 'up'}
                  label={`${closed ? 'Ouvrir' : 'Replier'} ${g.name}`}
                  onPress={() => setFolded(closed ? folded.filter((x) => x !== g.roleId) : [...folded, g.roleId])}
                />
              )}
            </Row>
            {!closed && <Grid max={3}>{[...g.placed.map((x) => x.judge), ...g.reserve].map(card)}</Grid>}
          </View>
        );
      })}
    </>
  );

  function card(j: JudgePerson) {
        if (editing === j.id)
          return (
            <Full key={j.id}>
            <JudgeForm
              contest={contest}
              judge={j}
              onSave={async (n) => {
                await save(judges.map((x) => (x.id === j.id ? n : x)));
                setEditing(null);
              }}
              onClose={() => setEditing(null)}
            />
            </Full>
          );
        const seat = seatOf(contest, j.id);
        const code = codes.find((c) => c.judgeId === j.id)?.code;
        const roles = contest.roles.filter((r) => j.roleIds.includes(r.id)).map((r) => r.name).join(', ');
        return (
          <Card key={j.id} style={{ justifyContent: 'space-between' }}>
            <View style={{ gap: 6 }}>
              <T style={{ fontWeight: '700', fontSize: font.lg }}>{softName(judgeName(j))}</T>
              <Muted style={!roles && { color: C.danger }}>{roles || 'Aucune spécialité'}</Muted>
              <Row wrap style={{ gap: 8 }}>
                <Badge label={seat ? seat.label : 'En réserve'} tone={seat ? 'success' : 'warning'} />
              </Row>
            </View>
            {badge === j.id && code && (
              <View style={{ alignItems: 'center', gap: 12, padding: 16 }}>
                <QRCode value={qrPayload(code)} size={240} />
                <T style={{ fontFamily: 'monospace', fontSize: font.xxl, lineHeight: 42, fontWeight: '700', letterSpacing: 4 }}>{code}</T>
              </View>
            )}
            <Row>
              {code ? (
                <Button
                  style={{ flex: 1 }}
                  icon="scan"
                  title={badge === j.id ? 'Masquer' : 'Badge'}
                  variant="secondary"
                  onPress={() => setBadge(badge === j.id ? null : j.id)}
                />
              ) : (
                <Button style={{ flex: 1 }} icon="plus" title="Créer son badge" onPress={() => save(judges)} />
              )}
              <IconButton icon="edit" tone="primary" label={`Modifier ${judgeName(j)}`} onPress={() => setEditing(j.id)} />
              <IconButton icon="trash" tone="danger" label={`Supprimer ${judgeName(j)}`} onPress={() => remove(j)} />
            </Row>
          </Card>
        );
  }
}

function JudgeForm({
  contest,
  judge,
  onSave,
  onClose,
  extra,
}: {
  contest: Contest;
  judge?: JudgePerson;
  onSave: (j: JudgePerson) => Promise<unknown>;
  onClose: () => void;
  extra?: React.ReactNode;
}) {
  const only = contest.roles.length === 1 ? [contest.roles[0].id] : [];
  const [lastName, setLastName] = useState(judge?.lastName ?? '');
  const [firstName, setFirstName] = useState(judge?.firstName ?? '');
  const [roleIds, setRoleIds] = useState<string[]>(judge?.roleIds ?? only);
  const [saving, setSaving] = useState(false);
  const seat = judge && seatOf(contest, judge.id);
  // On ne retire pas la spécialité du siège qu'il occupe.
  const conflict = !!seat && !roleIds.includes(seat.roleId);
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <H2>{judge ? 'Modifier le juge' : 'Nouveau juge'}</H2>
        <IconButton icon="close" label="Fermer le formulaire" onPress={onClose} />
      </Row>
      <Grid min={240} max={2}>
      <Field label="Nom *" value={lastName} onChangeText={setLastName} autoCapitalize="words" autoCorrect={false} />
      <Field label="Prénom" value={firstName} onChangeText={setFirstName} autoCapitalize="words" autoCorrect={false} />
      </Grid>
      <Label>Spécialités (une ou plusieurs) *</Label>
      {!contest.roles.length && <Muted style={{ color: C.warningText }}>Crée d&apos;abord tes types de jury dans « Gestion », onglet Notation : ils apparaissent ici.</Muted>}
      <Row wrap>
        {contest.roles.map((r) => (
          <Chip
            key={r.id}
            label={r.name}
            active={roleIds.includes(r.id)}
            onPress={() => setRoleIds(roleIds.includes(r.id) ? roleIds.filter((x) => x !== r.id) : [...roleIds, r.id])}
          />
        ))}
      </Row>
      {conflict && <T style={{ color: C.danger }}>Il est assis sur « {seat.label} ». Libère d'abord ce siège.</T>}
      <Button
        big
        title={judge ? 'Enregistrer' : 'Ajouter'}
        loading={saving}
        disabled={!lastName.trim() || !roleIds.length || conflict}
        onPress={async () => {
          setSaving(true);
          try {
            await onSave({ id: judge?.id ?? newId(), lastName: lastName.trim(), firstName: firstName.trim(), roleIds });
          } finally {
            setSaving(false);
          }
        }}
      />
      {extra}
    </Card>
  );
}

// ---------- Historique ----------

function Log({ contestId }: { contestId: string }) {
  const backend = useBackend();
  const [log, setLog] = useState<PlacementChange[]>([]);
  useEffect(() => backend.watchPlacementLog(contestId, setLog), [backend, contestId]);
  if (!log.length) return <Empty icon="swap" title="Aucun changement" text="Chaque placement ou remplacement sera noté ici, avec l'heure et la raison." />;
  return log.map((l) => (
    <Card key={l.id}>
      <Muted>{new Date(l.at).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</Muted>
      <T style={{ fontWeight: '700' }}>{l.seat}</T>
      <T>
        {l.from || 'Siège vide'} → {l.to || 'Siège vide'}
      </T>
      {!!l.reason && <Muted>Raison : {l.reason}</Muted>}
    </Card>
  ));
}

// ---------- Anciens concours ----------

function Upgrade({ contest, locked }: { contest: Contest; locked: boolean }) {
  const backend = useBackend();
  const codes = useCodes(contest.id);
  const [busy, setBusy] = useState(false);

  /** Un juge par nom déjà saisi, placé sur son siège, avec un badge personnel à la place du code de siège. */
  const convert = async () => {
    setBusy(true);
    try {
      const placements: Record<string, string> = {};
      const judges = allSeats(contest).map((s): JudgePerson => {
        const id = newId();
        placements[s.key] = id;
        const name = contest.tables.find((t) => t.id === s.tableId)?.judges[s.seatId]?.trim();
        return { id, lastName: name || s.label, firstName: '', roleIds: [s.roleId] };
      });
      const next = { ...contest, judges, placements };
      await backend.updateContest(contest.id, { judges, placements });
      await backend.addCodes(contest.id, missingCodes(next, codes).filter((c) => c.role === 'judge'));
      for (const c of codes.filter((x) => x.role === 'judge')) await backend.deleteCode(contest.id, c.code);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Card>
        <H2>Passer aux badges personnels</H2>
        <Muted>
          Ce concours utilise encore un code par siège. Avec un badge par juge, tu peux changer quelqu'un de table, faire entrer
          un remplaçant, et chacun peut prendre n'importe quelle tablette.
        </Muted>
        {locked ? (
          <T>Des notes sont déjà enregistrées : ce concours garde ses codes par siège jusqu'à la fin.</T>
        ) : (
          <>
            <Muted>Les juges déjà nommés sont repris à leur place. Les anciens codes de juge ne marcheront plus.</Muted>
            <Button big title="Passer aux badges" loading={busy} onPress={convert} />
          </>
        )}
      </Card>
    </Screen>
  );
}
