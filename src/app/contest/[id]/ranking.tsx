import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, View } from 'react-native';

import { FieldIcons } from '@/components/FieldIcons';
import { Badge, Button, Card, Chip, Empty, Grid, Loading, Muted, NoAccess, NumberBox, Progress, Row, Screen, Split, T } from '@/components/ui';
import { useContest, useMyAccess, useParticipants, useScores } from '@/lib/BackendContext';
import { contestFields, fieldValue, filledFields, iconFields, valueText } from '@/lib/fields';
import { fmt, maxTotal, ranking, roleMax, scorePoints, toPoints, type Result } from '@/lib/scoring';
import { shareResults } from '@/lib/shareResults';
import { softName } from '@/lib/softName';
import type { Contest, Criterion, Score } from '@/lib/types';
import { C, font } from '@/theme/tokens';

export default function Ranking() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const contest = useContest(id);
  const participants = useParticipants(id);
  const access = useMyAccess(id);
  const isOrg = access?.role === 'organizer';
  const scores = useScores(id, undefined, isOrg);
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
  const rows = useMemo(
    () =>
      contest
        ? ranking(contest, participants, scores, (p) => !filter || !value || valueText(fieldValue(p, filter.field)) === value)
        : [],
    [contest, participants, scores, filter, value],
  );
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
      await shareResults(kind, contest, participants, scores);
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
            scores={scores.filter((s) => s.participantId === r.participant.id && s.tableId === r.participant.tableId)}
            open={open === r.participant.id}
            onToggle={() => setOpen(open === r.participant.id ? null : r.participant.id)}
          />
        ))}
      </Split>
    </Screen>
  );
}

function ResultCard({ contest, r, max, scores, open, onToggle }: { contest: Contest; r: Result; max: number; scores: Score[]; open: boolean; onToggle: () => void }) {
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
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <T style={{ fontSize: font.xl, lineHeight: 30, fontWeight: '800', color: C.success }}>{fmt(r.total)}</T>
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
      <Button fit title={open ? 'Masquer le détail' : 'Voir le détail par juge'} icon={open ? 'up' : 'down'} variant="secondary" onPress={onToggle} />
      {open && (
        <Grid min={300} max={2}>
          {scores.map((s) => (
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
            </Card>
          ))}
        </Grid>
      )}
    </Card>
  );
}
