import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, View } from 'react-native';

import { FieldIcons } from '@/components/FieldIcons';
import { PenaltyEditor, PenaltyLines } from '@/components/PenaltyEditor';
import { ResetMarks } from '@/components/ResetMarks';
import { Badge, Button, Card, Chip, Empty, Grid, Loading, Muted, NoAccess, NumberBox, Progress, Row, Screen, Split, T } from '@/components/ui';
import { useContest, useMyAccess, useParticipants, usePenalties, useScored, useScoreLog, useScores, useBackend } from '@/lib/BackendContext';
import { contestFields, fieldValue, filledFields, iconFields, valueText } from '@/lib/fields';
import { countsFor } from '@/lib/phases';
import { computeResult, fmt, maxTotal, ranking, roleMax, scorePoints, toPoints, type Result } from '@/lib/scoring';
import { changeLines, isLocked, isReopened, reopenPatch } from '@/lib/lock';
import { shareResults } from '@/lib/shareResults';
import { softName } from '@/lib/softName';
import type { Contest, Criterion, Participant, Penalty, Score, ScoreChange, ScoredMark } from '@/lib/types';
import { C, font } from '@/theme/tokens';

const NONE: Penalty[] = [];

export default function Ranking() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const contest = useContest(id);
  const participants = useParticipants(id);
  const access = useMyAccess(id);
  const isOrg = access?.role === 'organizer';
  const scores = useScores(id, undefined, isOrg);
  const penalties = usePenalties(id, isOrg) ?? NONE;
  const log = useScoreLog(id, isOrg);
  const marks = useScored(id);
  const backend = useBackend();
  const [fieldId, setFieldId] = useState<string | null>(null);
  const [value, setValue] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'xlsx' | 'pdf' | null>(null);

  // Champs qui peuvent servir de filtre, avec les valeurs présentes.
  const filters = useMemo(
    () =>
      (contest ? contestFields(contest) : [])
        .filter((f) => f.kind === 'choice' || f.kind === 'text' || f.kind === 'bool' || f.kind === 'icon')
        .map((f) => ({
          field: f,
          values: [...new Set(participants.map((p) => valueText(fieldValue(p, f))).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'fr')),
        }))
        .filter((f) => f.values.length > 0),
    [contest, participants],
  );
  const filter = filters.find((f) => f.field.id === fieldId);
  const { rows, out } = useMemo(() => {
    const keep = (p: Participant) => !filter || !value || valueText(fieldValue(p, filter.field)) === value;
    return {
      rows: contest ? ranking(contest, participants, scores, keep, penalties) : [],
      out: participants.filter((p) => keep(p) && penalties.some((x) => x.participantId === p.id && x.kind === 'disqualified')),
    };
  }, [contest, participants, scores, penalties, filter, value]);
  const pickField = (f: string | null) => {
    setFieldId(f);
    setValue(null);
  };

  if (!isOrg) return <NoAccess />;
  if (!contest) return <Loading />;
  const max = maxTotal(contest);

  const share = async (kind: 'xlsx' | 'pdf') => {
    setExporting(kind);
    try {
      await shareResults(kind, contest, participants, scores, penalties);
    } catch (e) {
      Alert.alert('Export impossible', e instanceof Error ? e.message : String(e));
    } finally {
      setExporting(null);
    }
  };

  return (
    <Screen>
      <Split sideWidth={360} side={<>
          {filters.length > 0 && (
            <Row wrap>
              <Chip label="Tout le monde" active={!filter} onPress={() => pickField(null)} />
              {filters.map(({ field }) => (
                <Chip key={field.id} label={`Par ${field.name}`} active={filter?.field.id === field.id} onPress={() => pickField(field.id)} />
              ))}
            </Row>
          )}
          {filter && (
            <Row wrap>
              {filter.values.map((v) => (
                <Chip key={v} label={v} active={value === v} onPress={() => setValue(value === v ? null : v)} />
              ))}
            </Row>
          )}
          <Muted>
            Total sur {fmt(max)} pts. Quand plusieurs juges ont le même type, leurs notes sont moyennées.
          </Muted>
          {isLocked(contest) && <Muted>Les notes sont verrouillées. Pour en corriger une, ouvre le détail du candidat puis « Rouvrir la note ».</Muted>}
          {scores.length > 0 && (
            <Card>
              <T style={{ fontWeight: '700' }}>Garder ou envoyer les résultats</T>
              <Muted>Tout le classement et le détail par juge et par critère, sans tenir compte du filtre. Garde une copie avant de supprimer un concours.</Muted>
              <Row>
                <Button style={{ flex: 1 }} title="Excel" icon="file" variant="secondary" loading={exporting === 'xlsx'} disabled={!!exporting} onPress={() => share('xlsx')} />
                <Button style={{ flex: 1 }} title="PDF" icon="file" variant="secondary" loading={exporting === 'pdf'} disabled={!!exporting} onPress={() => share('pdf')} />
              </Row>
            </Card>
          )}
          </>}>
        {rows.length === 0 && (
          <Empty icon="trophy" title="Aucune note pour l'instant" text="Le classement se remplit dès qu'un juge valide." />
        )}
        {rows.map((r) => (
          <ResultCard
            key={r.participant.id}
            contest={contest}
            r={r}
            max={max}
            penalties={penalties}
            log={log}
            marks={marks}
            onReopen={(sid, on) => backend.updateContest(id, reopenPatch(contest, sid, on))}
            scores={scores.filter((s) => s.participantId === r.participant.id)}
            open={open === r.participant.id}
            onToggle={() => setOpen(open === r.participant.id ? null : r.participant.id)}
          />
        ))}
        {out.map((p) => (
          <DisqualifiedCard key={p.id} contest={contest} p={p} penalties={penalties} total={computeResult(contest, p, scores, penalties).total} />
        ))}
      </Split>
    </Screen>
  );
}

function DisqualifiedCard({ contest, p, penalties, total }: { contest: Contest; p: Participant; penalties: Penalty[]; total: number | null }) {
  const [edit, setEdit] = useState(false);
  return (
    <Card>
      <Row style={{ alignItems: 'flex-start' }}>
        <NumberBox value="–" tone="danger" />
        <View style={{ flex: 1, gap: 2 }}>
          <T style={{ fontSize: font.lg, lineHeight: 26, fontWeight: '800' }}>{softName(p.name)}</T>
          <Muted>
            Numéro {p.bib} · hors classement{total !== null ? ` · ${fmt(total)} pts` : ''}
          </Muted>
        </View>
      </Row>
      <PenaltyLines contest={contest} p={p} penalties={penalties} />
      {edit ? (
        <PenaltyEditor contest={contest} p={p} penalties={penalties} onClose={() => setEdit(false)} />
      ) : (
        <Button fit title="Pénalités" icon="flag" variant="secondary" onPress={() => setEdit(true)} />
      )}
    </Card>
  );
}

interface ResultCardProps {
  contest: Contest;
  r: Result;
  max: number;
  penalties: Penalty[];
  log: ScoreChange[];
  marks: ScoredMark[];
  scores: Score[];
  open: boolean;
  onToggle: () => void;
  onReopen: (scoreId: string, open: boolean) => void;
}

const clock = (at: number) => new Date(at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

function ResultCard({ contest, r, max, penalties, log, marks, scores, open, onToggle, onReopen }: ResultCardProps) {
  const [edit, setEdit] = useState(false);
  const [reset, setReset] = useState(false);
  const p = r.participant;
  const title = (c: Criterion) => [c.group, c.name].filter(Boolean).join(' · ');
  const mark = (c: Criterion, v: number | undefined) => (c.kind === 'bool' ? (v === 100 ? 'Oui' : v === 0 ? 'Non' : '–') : `${v ?? '–'}/100`);
  return (
    <Card>
      <Row style={{ alignItems: 'flex-start' }}>
        <NumberBox value={`${r.rank}`} tone={r.rank === 1 ? 'warning' : 'neutral'} />
        <View style={{ flex: 1, gap: 2 }}>
          <T style={{ fontSize: font.lg, lineHeight: 26, fontWeight: '800' }}>{softName(p.name)}</T>
          <Muted>Numéro {p.bib}</Muted>
          {r.tieBrokenBy && <Muted>Égalité départagée par {r.tieBrokenBy}</Muted>}
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <T style={{ fontSize: font.xl, lineHeight: 30, fontWeight: '800', color: C.success }}>{fmt(r.total)}</T>
          {r.penalties.points > 0 && <Muted>{fmt(r.gross)} avant pénalités</Muted>}
          {!r.complete && <Badge label={`${r.received}/${r.expected} juges`} tone="warning" />}
        </View>
      </Row>
      {filledFields(contest, p).length > 0 && <Muted>{filledFields(contest, p).join(' · ')}</Muted>}
      <FieldIcons fields={iconFields(contest, p)} size={18} />
      <Progress value={r.total ?? 0} max={max} tone="success" />
      <Row style={{ alignItems: 'flex-start' }}>
        {r.perRole.map((pr) => (
          <View key={pr.role.id} style={{ flex: 1 }}>
            <Muted>
              {pr.role.name} / {fmt(roleMax(pr.role))}
            </Muted>
            <T style={{ fontWeight: '700' }}>{fmt(pr.average)}</T>
          </View>
        ))}
      </Row>
      <PenaltyLines contest={contest} p={p} penalties={penalties} />
      {edit && <PenaltyEditor contest={contest} p={p} penalties={penalties} onClose={() => setEdit(false)} />}
      <Row wrap>
        <Button fit title={open ? 'Masquer le détail' : 'Voir le détail par juge'} icon={open ? 'up' : 'down'} variant="secondary" onPress={onToggle} />
        {!edit && <Button title="Pénalités" icon="flag" variant="ghost" onPress={() => setEdit(true)} />}
        {!reset && <Button title="Réinitialiser les notes" icon="undo" variant="ghost" onPress={() => setReset(true)} />}
      </Row>
      {reset && <ResetMarks contest={contest} p={p} scores={scores} marks={marks} penalties={penalties} onClose={() => setReset(false)} />}
      {open && (
        <Grid min={300} max={2}>
          {scores.filter((s) => countsFor(contest, s, p)).map((s) => (
            <Card key={s.id} style={{ backgroundColor: C.cardAlt, gap: 6 }}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ flex: 1 }}>
                  <T style={{ fontWeight: '700' }}>{softName(s.judgeName)}</T>
                  <Muted>{contest.roles.find((x) => x.id === s.roleId)?.name}</Muted>
                </View>
                <T style={{ fontWeight: '700' }}>{fmt(scorePoints(contest, s))} pts</T>
              </Row>
              {contest.roles
                .find((x) => x.id === s.roleId)
                ?.criteria.map((c) => (
                  <Row key={c.id} style={{ alignItems: 'flex-start', borderTopWidth: 1, borderColor: C.border, paddingTop: 6 }}>
                    <Muted style={{ flex: 1 }}>{title(c)}</Muted>
                    <Muted style={{ color: C.text, fontWeight: '700' }}>{mark(c, s.values[c.id])}</Muted>
                    <Muted style={{ width: 64, textAlign: 'right' }}>{fmt(toPoints(c, s.values[c.id]))} pts</Muted>
                  </Row>
                ))}
              {log
                .filter((x) => x.scoreId === s.id && (x.round ?? 0) === (s.round ?? 0))
                .sort((a, b) => a.at - b.at)
                .map((x) => (
                  <Muted key={x.id} style={{ color: C.warningText }}>
                    Corrigé à {clock(x.at)} par {x.by === 'organizer' ? "l'organisateur" : softName(x.judgeName) || 'le juge'} ·{' '}
                    {changeLines(contest.roles.find((y) => y.id === s.roleId), x).join(', ')}
                  </Muted>
                ))}
              {isReopened(contest, s.id) ? (
                <>
                  <Muted style={{ fontWeight: '700' }}>Note rouverte : le juge peut la corriger.</Muted>
                  <Button title="Refermer la note" icon="check" variant="secondary" onPress={() => onReopen(s.id, false)} />
                </>
              ) : (
                <Button title="Rouvrir la note" icon="undo" variant="ghost" onPress={() => onReopen(s.id, true)} />
              )}
            </Card>
          ))}
        </Grid>
      )}
    </Card>
  );
}
