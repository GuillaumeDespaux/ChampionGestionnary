import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, View } from 'react-native';

import { FieldIcons } from '@/components/FieldIcons';
import { Badge, Button, Card, Chip, Empty, Muted, NoAccess, Progress, Row, Screen, T } from '@/components/ui';
import { useContest, useMyAccess, useParticipants, useScores } from '@/lib/BackendContext';
import { contestFields, fieldValue, filledFields, iconFields, valueText } from '@/lib/fields';
import { fmt, maxTotal, ranking, roleMax, scorePoints, toPoints } from '@/lib/scoring';
import { shareResults } from '@/lib/shareResults';
import type { Criterion } from '@/lib/types';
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
  if (!contest) return <Screen><Muted>Chargement…</Muted></Screen>;
  const max = maxTotal(contest);
  const title = (c: Criterion) => [c.group, c.name].filter(Boolean).join(' · ');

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
      {rows.length === 0 && (
        <Empty icon="trophy" title="Aucune note pour l'instant" text="Le classement se remplit dès qu'un juge valide." />
      )}
      {scores.length > 0 && (
        <Card>
          <T style={{ fontWeight: '700' }}>Garder ou envoyer les résultats</T>
          <Muted>Tout le classement et le détail par juge et par critère, sans tenir compte du filtre. Garde une copie avant de supprimer un concours.</Muted>
          <Row wrap>
            <Button title="Excel" icon="file" variant="secondary" loading={exporting === 'xlsx'} disabled={!!exporting} onPress={() => share('xlsx')} />
            <Button title="PDF" icon="file" variant="secondary" loading={exporting === 'pdf'} disabled={!!exporting} onPress={() => share('pdf')} />
          </Row>
        </Card>
      )}
      {rows.map((r) => {
        const detail = scores.filter((s) => s.participantId === r.participant.id && s.tableId === r.participant.tableId);
        return (
          <Card key={r.participant.id}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T style={{ fontSize: font.lg, lineHeight: 26, fontWeight: '800', flex: 1 }}>
                {r.rank}. {r.participant.name}
              </T>
              <Row>
                {!r.complete && <Badge label={`${r.received}/${r.expected} juges`} tone="warning" />}
                <T style={{ fontSize: font.xl, lineHeight: 30, fontWeight: '800', color: C.success }}>{fmt(r.total)}</T>
              </Row>
            </Row>
            <Progress value={r.total ?? 0} max={max} tone="success" />
            <Muted>{[`Dossard ${r.participant.bib}`, ...filledFields(contest, r.participant)].join(' · ')}</Muted>
            <FieldIcons fields={iconFields(contest, r.participant)} size={18} />
            <Muted>
              {r.perRole
                .map((pr) => `${pr.role.name} ${fmt(pr.average)}/${fmt(roleMax(pr.role))}`)
                .join('  ·  ')}
            </Muted>
            <Button
              title={open === r.participant.id ? 'Masquer le détail' : 'Voir le détail par juge'}
              variant="secondary"
              onPress={() => setOpen(open === r.participant.id ? null : r.participant.id)}
            />
            {open === r.participant.id &&
              detail.map((s) => {
                const role = contest.roles.find((x) => x.id === s.roleId);
                return (
                  <View key={s.id} style={{ paddingVertical: 4 }}>
                    <T style={{ fontWeight: '700' }}>
                      {role?.name} · {s.judgeName} : {fmt(scorePoints(contest, s))} pts
                    </T>
                    <Muted>
                      {role?.criteria
                        .map((c) =>
                          c.kind === 'bool'
                            ? `${title(c)} ${s.values[c.id] === 100 ? 'Oui' : s.values[c.id] === 0 ? 'Non' : '–'} (${fmt(toPoints(c, s.values[c.id]))})`
                            : `${title(c)} ${s.values[c.id] ?? '–'}/100 (${fmt(toPoints(c, s.values[c.id]))})`,
                        )
                        .join(' · ')}
                    </Muted>
                  </View>
                );
              })}
          </Card>
        );
      })}
    </Screen>
  );
}
