import { useState } from 'react';
import { Alert, View } from 'react-native';

import { useBackend, useConnection } from '@/lib/BackendContext';
import { getDeviceName } from '@/lib/device';
import { penaltiesOf } from '@/lib/passage';
import { makeDeletion, makeReset } from '@/lib/reset';
import { fmt, scorePoints } from '@/lib/scoring';
import { softName } from '@/lib/softName';
import type { Contest, MarksReset, Participant, Penalty, Score, ScoredMark } from '@/lib/types';
import { allTimers, runKeys } from '@/lib/timers';
import { C } from '@/theme/tokens';

import { Button, Card, Chip, Field, H2, IconButton, Muted, Row, T } from './ui';

const many = (n: number, one: string) => `${n} ${one}${n > 1 ? 's' : ''}`;
const clock = (at: number) => new Date(at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** Efface les notes d'un candidat pour le faire renoter. Organisateur seulement. */
export function ResetMarks({
  contest,
  p,
  scores,
  marks,
  penalties,
  onClose,
}: {
  contest: Contest;
  p: Participant;
  scores: Score[];
  marks: ScoredMark[];
  penalties: Penalty[];
  onClose: () => void;
}) {
  const backend = useBackend();
  const connection = useConnection();
  const [withPenalties, setWithPenalties] = useState(false);
  const [redo, setRedo] = useState(false);
  const [reason, setReason] = useState('');
  const [bib, setBib] = useState('');
  const [saving, setSaving] = useState(false);

  const mine = scores.filter((s) => s.participantId === p.id);
  const given = penalties.filter((x) => x.participantId === p.id && (x.kind === 'points' || x.kind === 'disqualified'));
  const late = penaltiesOf(contest, p, penalties).lines.some((l) => l.auto);
  // Hors ligne, une note arrivée entre-temps ne serait ni vue ni effacée.
  const offline = connection !== 'online';

  const apply = async () => {
    setSaving(true);
    try {
      const { reset, patch } = makeReset(p, scores, penalties, { penalties: withPenalties, redo }, {
        uid: backend.deviceUid(),
        device: await getDeviceName(),
        reason: reason.trim(),
        at: Date.now(),
      });
      await backend.resetMarks(contest.id, reset, marks.filter((m) => m.participantId === p.id).map((m) => m.id), patch);
      onClose();
    } catch (e) {
      Alert.alert('Remise à zéro impossible', e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={{ backgroundColor: C.cardAlt }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <H2>Réinitialiser les notes</H2>
        <IconButton icon="close" label="Fermer la remise à zéro" onPress={onClose} />
      </Row>
      {contest.resultsPublished ? (
        <Muted>Le classement est publié. Masque-le d&apos;abord, puis reviens ici.</Muted>
      ) : (
        <>
          <T>
            {many(mine.length, 'note')} de {softName(p.name)} {mine.length > 1 ? 'seront effacées' : 'sera effacée'}
            {mine.length > 0 && ` : ${mine.map((s) => s.judgeName).join(', ')}`}. Les juges pourront noter ce candidat à nouveau.
          </T>
          <Row wrap>
            {given.length > 0 && (
              <Chip label={`Effacer aussi ${many(given.length, 'pénalité')}`} active={withPenalties} onPress={() => setWithPenalties(!withPenalties)} />
            )}
            {(!!p.startedAt || runKeys(p).length > 0) && p.status !== 'withdrawn' && (
              <Chip label="Refaire le passage, chrono à zéro" active={redo} onPress={() => setRedo(!redo)} />
            )}
          </Row>
          {redo && <Muted>Il redevient « Arrivé » et attend son tour.</Muted>}
          {late && !redo && <Muted>Son temps dépassé reste compté, car le chrono est gardé.</Muted>}
          <Field label="Motif *" value={reason} onChangeText={setReason} placeholder="Erreur de candidat, passage à refaire…" />
          <Field label={`Tape son numéro (${p.bib}) pour confirmer *`} value={bib} onChangeText={setBib} keyboardType="number-pad" />
          {offline && <T style={{ color: C.danger }}>Cette tablette est hors ligne. Attends le retour du réseau.</T>}
          <Button
            title="Réinitialiser les notes"
            icon="trash"
            variant="danger"
            loading={saving}
            disabled={offline || !reason.trim() || bib.trim() !== String(p.bib)}
            onPress={apply}
          />
        </>
      )}
    </Card>
  );
}

/** Remises à zéro déjà faites pour ce candidat, avec les notes effacées. */
export function ResetLines({ contest, p, resets }: { contest: Contest; p: Participant; resets: MarksReset[] }) {
  const [open, setOpen] = useState(false);
  const mine = resets.filter((x) => x.participantId === p.id).sort((a, b) => b.at - a.at);
  if (!mine.length) return null;
  return (
    <View style={{ gap: 6 }}>
      {mine.map((x) => (
        <View key={x.id} style={{ gap: 2 }}>
          <Muted style={{ color: C.warningText }}>
            Notes réinitialisées à {clock(x.at)}
            {x.device ? ` (tablette ${x.device})` : ''} : {x.reason}
          </Muted>
          {open && <Erased contest={contest} x={x} />}
        </View>
      ))}
      <Button fit title={open ? 'Masquer les notes effacées' : 'Voir les notes effacées'} icon={open ? 'up' : 'down'} variant="ghost" onPress={() => setOpen(!open)} />
    </View>
  );
}

/** Tout ce qu'une remise à zéro ou une suppression a effacé. */
function Erased({ contest, x }: { contest: Contest; x: MarksReset }) {
  return (
    <>
            {x.marks.map((s) => {
              const role = contest.roles.find((r) => r.id === s.roleId);
              return (
                <Muted key={s.id}>
                  {softName(s.judgeName)}
                  {role ? `, ${role.name}` : ''} : {fmt(scorePoints(contest, s))} pts (
                  {Object.entries(s.values)
                    .map(([k, v]) => `${role?.criteria.find((c) => c.id === k)?.name ?? 'Critère supprimé'} ${fmt(v)}`)
                    .join(', ')}
                  )
                </Muted>
              );
            })}
          {x.penalties.map((y) => (
              <Muted key={y.id}>
                Pénalité effacée : {[y.name || (y.kind === 'timeWaived' ? 'Temps dépassé non compté' : ''), y.points > 0 && `−${fmt(y.points)} pts`, y.reason, y.judgeName].filter(Boolean).join(' · ')}
              </Muted>
            ))}
          {!!x.clock?.startedAt && (
            <Muted>
              Chrono effacé : départ à {clock(x.clock.startedAt)}
              {x.clock.endedAt ? `, fin à ${clock(x.clock.endedAt)}` : ''}
            </Muted>
          )}
          {Object.entries(x.timers ?? {}).map(([id, run]) => (
            <Muted key={id}>
              Chrono effacé, « {allTimers(contest).find((t) => t.id === id)?.name ?? 'supprimé'} » : départ à {clock(run.startedAt)}
              {run.endedAt ? `, fin à ${clock(run.endedAt)}` : ''}
            </Muted>
          ))}
    </>
  );
}

/** Supprime un participant, avec ses notes et ses pénalités. Organisateur seulement. */
export function DeleteParticipant({ contest, p, scores, marks, penalties, onClose }: { contest: Contest; p: Participant; scores: Score[]; marks: ScoredMark[]; penalties: Penalty[]; onClose: () => void }) {
  const backend = useBackend();
  const offline = useConnection() !== 'online';
  const [reason, setReason] = useState('');
  const [bib, setBib] = useState('');
  const [saving, setSaving] = useState(false);
  const mine = marks.filter((m) => m.participantId === p.id);
  const given = penalties.filter((x) => x.participantId === p.id);
  const lost = [mine.length > 0 && many(mine.length, 'note'), given.length > 0 && many(given.length, 'pénalité'), (!!p.startedAt || runKeys(p).length > 0) && 'son chrono'].filter(Boolean);

  const apply = async () => {
    setSaving(true);
    try {
      const who = { uid: backend.deviceUid(), device: await getDeviceName(), reason: reason.trim() || 'Sans motif', at: Date.now() };
      await backend.deleteParticipant(contest.id, makeDeletion(p, scores, penalties, who), mine.map((m) => m.id));
      onClose();
    } catch (e) {
      Alert.alert('Suppression impossible', e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={{ backgroundColor: C.cardAlt }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <H2>Supprimer {softName(p.name)}</H2>
        <IconButton icon="close" label="Fermer la suppression" onPress={onClose} />
      </Row>
      {contest.resultsPublished ? (
        <Muted>Le classement est publié. Masque-le d&apos;abord, puis reviens ici.</Muted>
      ) : (
        <>
          {lost.length > 0 ? (
            <T style={{ color: C.danger, fontWeight: '700' }}>Attention, tu effaces aussi : {lost.join(', ')}. Il sort du classement.</T>
          ) : (
            <T>Sa fiche disparaît de toutes les tablettes.</T>
          )}
          <Muted>On ne peut pas annuler. S&apos;il abandonne, choisis plutôt « Déclarer forfait ». La suppression reste notée en bas de « Participants », où tu peux ensuite l&apos;effacer.</Muted>
          <Field label="Motif (facultatif)" value={reason} onChangeText={setReason} placeholder="Inscrit deux fois, erreur de saisie…" />
          <Field label={`Tape son numéro (${p.bib}) pour confirmer *`} value={bib} onChangeText={setBib} keyboardType="number-pad" />
          {offline && <T style={{ color: C.danger }}>Cette tablette est hors ligne. Attends le retour du réseau.</T>}
          <Button title="Supprimer" icon="trash" variant="danger" loading={saving} disabled={offline || bib.trim() !== String(p.bib)} onPress={apply} />
        </>
      )}
    </Card>
  );
}

/** Participants supprimés, avec ce qui a été effacé. L'organisateur peut effacer une ligne ou toute la liste. */
export function DeletedList({ contest, resets }: { contest: Contest; resets: MarksReset[] }) {
  const [open, setOpen] = useState(false);
  /** Ligne à effacer, ou 'all' pour toute la liste. */
  const [erasing, setErasing] = useState<string | null>(null);
  const list = resets.filter((x) => x.deleted).sort((a, b) => b.at - a.at);
  if (!list.length) return null;
  const close = () => setErasing(null);
  return (
    <Card>
      <Button
        fit
        title={`Participants supprimés (${list.length})`}
        icon={open ? 'up' : 'down'}
        variant="ghost"
        onPress={() => {
          setOpen(!open);
          close();
        }}
      />
      {open &&
        list.map((x) => (
          <View key={x.id} style={{ gap: 2 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T style={{ flex: 1, fontWeight: '700' }}>
                {x.deleted!.bib}. {softName(x.deleted!.name)}
              </T>
              {erasing !== x.id && (
                <IconButton icon="trash" tone="danger" label={`Effacer définitivement ${softName(x.deleted!.name)}`} onPress={() => setErasing(x.id)} />
              )}
            </Row>
            <Muted>
              Supprimé à {clock(x.at)}
              {x.device ? ` (tablette ${x.device})` : ''} : {x.reason}
            </Muted>
            <Erased contest={contest} x={x} />
            {erasing === x.id && <EraseDeleted contest={contest} list={[x]} word={String(x.deleted!.bib)} onClose={close} />}
          </View>
        ))}
      {open &&
        list.length > 1 &&
        (erasing === 'all' ? (
          <EraseDeleted contest={contest} list={list} word="EFFACER" onClose={close} />
        ) : (
          <Button fit title="Tout effacer" icon="trash" variant="ghost" onPress={() => setErasing('all')} />
        ))}
    </Card>
  );
}

/** Confirmation : `word` est à retaper. Seules les lignes montrées partent, pas une suppression arrivée entre-temps. */
function EraseDeleted({ contest, list, word, onClose }: { contest: Contest; list: MarksReset[]; word: string; onClose: () => void }) {
  const backend = useBackend();
  const offline = useConnection() !== 'online';
  // Figée à l'ouverture.
  const [targets] = useState(list);
  const [typed, setTyped] = useState('');
  const [saving, setSaving] = useState(false);
  const one = targets.length === 1 ? targets[0].deleted! : null;

  const apply = async () => {
    setSaving(true);
    try {
      await backend.eraseDeleted(contest.id, targets.map((x) => x.participantId));
      onClose();
    } catch (e) {
      Alert.alert('Effacement impossible', e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={{ backgroundColor: C.cardAlt }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <H2>{one ? `Effacer ${softName(one.name)}` : `Effacer les ${targets.length} participants supprimés`}</H2>
        </View>
        <IconButton icon="close" label="Fermer l'effacement" onPress={onClose} />
      </Row>
      <T style={{ color: C.danger, fontWeight: '700' }}>
        {one ? 'Son nom, ses' : 'Leurs noms, leurs'} anciennes notes et tout l&apos;historique disparaissent pour de bon. On ne peut pas annuler.
      </T>
      <Muted>Le classement et les autres participants ne changent pas.</Muted>
      <Field
        label={one ? `Tape son numéro (${word}) pour confirmer *` : `Tape ${word} pour confirmer *`}
        value={typed}
        onChangeText={setTyped}
        keyboardType={one ? 'number-pad' : 'default'}
        autoCapitalize="characters"
        autoCorrect={false}
      />
      {offline && <T style={{ color: C.danger }}>Cette tablette est hors ligne. Attends le retour du réseau.</T>}
      <Button title="Effacer définitivement" icon="trash" variant="danger" loading={saving} disabled={offline || typed.trim().toUpperCase() !== word} onPress={apply} />
    </Card>
  );
}
